import assert from 'node:assert/strict';
import test from 'node:test';
import Fastify from 'fastify';
import { z } from 'zod';
import { initial, type Room, type Snapshot } from '@techlab/protocol';
import { localCodexGame, localCodexState } from '../apps/server/local-codex-game.ts';
import { registerLocalCodex } from '../apps/server/local-codex-routes.ts';
import { MatchError, applyAction } from '../apps/server/match.ts';

const roomCode='ABCDEF1234';
const snapshot = { ...initial, firstPlayer:2, active:2, round:1, phase:0 } as Snapshot;
const match = (state=snapshot):Room => ({code:roomCode, seats:2, version:4, snapshot:state, codexOpponent:true, events:[]});
const token='a'.repeat(43);

test('Codex cannot end a monster Normal Move in engagement range of enemy infantry', () => {
  const profile = { name: 'Termagant', count: 1, movement: 6, wounds: 1, toughness: 3, save: 5, oc: 1,
    keywords: ['INFANTRY'], footprint: { shape: 'round' as const, diameter: 25.4 } };
  const human = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Termagants', models: [profile] }] }).state;
  const both = applyAction(human, [], 2, { type: 'setRoster', roster: [{ name: 'Haruspex',
    models: [{ ...profile, name: 'Haruspex', keywords: ['MONSTER'], wounds: 14 }] }] }).state;
  const state: Snapshot = { ...both, firstPlayer: 2, active: 2, round: 2, phase: 1, phaseOpening: '2:2:1',
    models: both.models?.map(model => ({ ...model, position: { x: model.owner === 1 ? 25 : 20, y: 20 } })) };
  const room = match(state);
  const game = localCodexGame(room, state, []);
  const move = { type: 'moveUnit' as const, id: '2-0-0-0', position: { x: 23.3, y: 20 } };
  assert.throws(() => game.command(move), /Haruspex.*зоне боя/);
  assert.equal(game.command({ ...move, position: { x: 21, y: 20 } }).action.type, 'moveUnit');
  const oldState = applyAction(state, [], 2, move).state;
  assert.throws(() => applyAction(oldState, [], 2, { type: 'request' }), /зоне боя/);
  assert.equal(localCodexGame(match(oldState), oldState, []).command({ ...move, position: { x: 21, y: 20 } }).action.type, 'moveUnit');
});

test('Terror of Khorne hands the opening window to Codex before the human fight activation', () => {
  const profile = { name: 'Fighter', count: 1, movement: 6, wounds: 3, toughness: 4, save: 4, oc: 1,
    keywords: [], footprint: { shape: 'round' as const, diameter: 25.4 } };
  const human = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Human squad', models: [profile] }] }).state;
  const both = applyAction(human, [], 2, { type: 'setRoster', roster: [{ name: 'Fiend',
    models: [{ ...profile, rules: ['Terror of Khorne'] }] }] }).state;
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, round: 2, phase: 4, phaseOpening: '2:1:4',
    models: both.models?.map(model => ({ ...model, position: { x: model.owner === 1 ? 20 : 21.5, y: 20 } })) };
  const room = match(state);
  assert.equal(localCodexState(room, state).state, 'codex');
  const action = localCodexGame(room, state, []).choices()[0]?.action;
  assert.deepEqual(action, { type: 'useMoraleAbility', id: '2-0-0-0', rule: 'Terror of Khorne', target: '1-0' });
});

test('local match rejects mutation that bypasses rolls or score, and only proposes the result at the final window', () => {
  const room=match();
  const ai=localCodexGame(room, room.snapshot, []);
  for(const action of [
    {type:'proposeScore', category:'primary', value:45},
    {type:'roll', count:3}, {type:'setRosterDetachments', detachments:[]},
    {type:'rollback', version:1}, {type:'endMatch'}]) {
    assert.throws(() => ai.command(action), MatchError);
  }
  const final=match({...snapshot, round:5, phase:4, finalScoring:true});
  const done=localCodexGame(final, final.snapshot, []);
  assert.equal(done.choices()[0]?.action.type,'endMatch');
  const offered=applyAction(final.snapshot,[],2,done.command({type:'endMatch'}).action).state;
  assert.equal(offered.finished,undefined);
  assert.equal(offered.pending?.type,'finish');
  assert.equal(localCodexState(final,offered).state,'player');
  const verified=applyAction(offered,[],1,{type:'approve'}).state;
  assert.ok(verified.finished);
  assert.equal(localCodexState(final,verified).state,'finished');
});

test('HTTP bridge binds one room and seat, publishes accepted reducer actions and rejects stale or foreign requests', async t => {
  let room=match(), published=0, writes=0, reads=0;
  const app=Fastify();
  t.after(() => app.close());
  app.setErrorHandler((error, _request, reply) => {
    if(error instanceof MatchError) return reply.code(error.status).send({error:error.message});
    if(error instanceof z.ZodError) return reply.code(400).send({error:'invalid'});
    return reply.code(500).send(error);
  });
  registerLocalCodex(app,{token, layouts:[], publish:()=>{published++;},view:(state,seat)=>{
    assert.equal(seat,2);return state;
  },db:{
    state:async code=>{reads++;assert.equal(code,roomCode);return room;},
    turnStartingState:async()=>undefined,
    dispatch:async (code,seat,command,_layout,_pack,reason,_plan,exact)=>{
      assert.equal(code,roomCode); assert.equal(seat,2); assert.equal(reason,'Локальный Codex'); assert.equal(exact,true);
      assert.equal(command.version,room.version);
      const next=applyAction(room.snapshot,[],seat,command.action).state;
      room={...room,version:room.version+1,snapshot:next}; writes++;
      return {version:room.version, room, duplicate:false};
    },
  }});
  const call = (payload:object,headers:Record<string,string>={host:'localhost:4233',authorization:'Bearer '+token}) =>
    app.inject({method:'POST',url:'/api/local-codex/'+roomCode,headers,payload});
  assert.equal((await call({op:'status'},{host:'localhost:4233'})).statusCode,403);
  assert.equal((await call({op:'status'},{host:'not-local.example',authorization:'Bearer '+token})).statusCode,403);
  assert.equal((await call({op:'status'},{host:'localhost:4233',origin:'https://not-local.example',authorization:'Bearer '+token})).statusCode,403);
  assert.equal(reads,0);
  const status=await call({op:'status'});
  assert.equal(status.statusCode,200,status.body);
  assert.equal(status.json().state,'codex');
  assert.equal(status.json().context.seat,2);
  assert.equal((await call({op:'act',version:3,action:{type:'request'}})).statusCode,409);
  assert.equal((await call({op:'query',version:4,queries:[{tool:'schema',action:'request'}]})).statusCode,200);
  assert.equal((await call({op:'choices',version:4})).statusCode,200);
  assert.equal((await call({op:'act',version:4,action:{type:'proposeScore',category:'primary',value:45}})).statusCode,409);
  assert.equal(writes,0);
  const accepted=await call({op:'act',version:4,action:{type:'request'}});
  assert.equal(accepted.statusCode,200,accepted.body);
  assert.equal(accepted.json().version,5);
  assert.equal(writes,1);
  assert.equal(published,1);
  assert.equal((await call({op:'status'})).json().state,'codex');
  assert.equal((await call({op:'act',version:5,action:{type:'approve'}})).statusCode,200);
  assert.equal((await call({op:'status'})).json().state,'player');
  assert.equal((await call({op:'act',version:6,action:{type:'approve'}})).statusCode,409);
  room={...room,codexOpponent:undefined};
  assert.equal((await call({op:'status'})).statusCode,404);
});

test('one room and seat remain bound through all five rounds and human confirmation', () => {
  let room=match({...snapshot, firstPlayer:1, active:1});
  let actions=0, mine=0, theirs=0;
  const rounds=new Set<number>();
  while (!room.snapshot.finished && actions < 220) {
    const view=room.snapshot, state=localCodexState(room,view);
    const ai=state.state==='codex';
    const actor=ai?2:1;
    const payload = view.pending ? {type:'approve'} as const : {type:'request'} as const;
    const action=ai ? localCodexGame(room,view,[]).command(payload).action : payload;
    const next=applyAction(view,[],actor,action).state;
    rounds.add(next.round);
    room={...room,version:room.version+1,snapshot:next};
    assert.equal(room.code,roomCode);
    actions++;
    if(ai)mine++;else theirs++;
  }
  assert.ok(room.snapshot.finished,'engine has finished');
  assert.deepEqual([...rounds],[1,2,3,4,5]);
  assert.ok(mine>35&&theirs>35);
});

test('an attack consequence on the human turn is assigned to its actual owner', () => {
  const state={...snapshot, active:1, phase:2,
    postShotChoice:[{owner:2, source:'2-0-0-0', rule:'Prophet of Destruction',targets:['2-1']}]} as Snapshot;
  assert.equal(localCodexState(match(state),state).state,'codex');
  const human={...state, active:2, postShotChoice:[{...state.postShotChoice![0],owner:1}]} as Snapshot;
  assert.equal(localCodexState(match(human),human).state,'player');
});

test('Sanctified Flames is resolved before the other player can skip a reactive move', () => {
  const profile = { name: 'Infantry', count: 1, movement: 6, wounds: 3, toughness: 4, save: 4, oc: 1, leadership: 7,
    keywords: ['INFANTRY'], footprint: { shape: 'round' as const, diameter: 25.4 } };
  const one = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Human squad', models: [profile] }] }).state;
  const both = applyAction(one, [], 2, { type: 'setRoster', roster: [{ name: 'Witchseeker Squad',
    models: [{ ...profile, rules: ['Sanctified Flames'] }] }] }).state;
  const state: Snapshot = { ...both, firstPlayer: 2, active: 2, round: 1, phase: 2, phaseOpening: '1:2:2',
    models: both.models!.map(model => ({ ...model, position: { x: model.owner === 1 ? 25 : 20, y: 20 } })),
    proximityMove: { owner: 1, trigger: '2-0', options: [{ unit: '1-0', rule: 'Lethal Surge', reactionRules: ['Lethal Surge'] }] },
    postShotChoice: [{ owner: 2, source: '2-0-0-0', rule: 'Sanctified Flames', targets: ['1-0'] }] };
  const skip = { type: 'skipProximityMove' as const, unit: '1-0' };
  assert.throws(() => applyAction(state, [], 1, skip), /Sanctified Flames/);
  const game = localCodexGame(match(state), state, []);
  assert.equal(game.state.state, 'codex');
  const action = game.choices()[0]?.action;
  assert.deepEqual(action, { type: 'resolvePostShotImpact', id: '2-0-0-0', target: '1-0' });
  const after = applyAction(state, [], 2, game.command(action).action).state;
  assert.equal(localCodexState(match(after), after).state, 'player');
  assert.equal(applyAction(after, [], 1, skip).state.proximityMove, undefined);

  const reversed: Snapshot = { ...state, active: 1, proximityMove: { owner: 2, trigger: '1-0',
    options: [{ unit: '2-0', rule: 'Lethal Surge', reactionRules: ['Lethal Surge'] }] },
    postShotChoice: [{ owner: 1, source: '1-0-0-0', rule: 'Sanctified Flames', targets: ['2-0'] }] };
  assert.equal(localCodexState(match(reversed), reversed).state, 'player');
  const passed = applyAction(reversed, [], 1, { type: 'resolvePostShotImpact', id: '1-0-0-0' }).state;
  assert.equal(localCodexState(match(passed), passed).state, 'codex');
});
