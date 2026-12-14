import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initial, layout, type Snapshot } from '@techlab/protocol';
import { compareAggressiveDeployment } from '../apps/server/ai-deployment.ts';
import { candidates, playerView, prioritizeFavorableTrades, prematureAggression, type Decision } from '../apps/server/ai-policy.ts';
import { tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { evaluationSearchLimits, evaluationAssignment } from '../scripts/ai-match-assignment.ts';

test('take the closest deployment with an exit, not a projected wipe or a trapped corner', () => {
  const safe = {front:18, lossShare:.12, exit:4};
  const closer = {front:12, lossShare:.25, exit:2};
  const trap = {front:8, lossShare:.05, exit:0};
  const exposed = {front:6, lossShare:.95, exit:5};
  assert.deepEqual([safe, closer, trap, exposed].sort(compareAggressiveDeployment),[closer,safe,trap,exposed]);
  assert.ok(compareAggressiveDeployment({...exposed,lossShare:.7},exposed)<0);
});

test('a fresh exposure to return fire is vetoed unless the attack pays for the risk', () => {
  assert.equal(prematureAggression(5, 0, .7, 0, 135), true);
  assert.equal(prematureAggression(5, 0, .7, 76, 135), false);
  assert.equal(prematureAggression(5, 5, .7, 0, 135), false);
});

test('a profitable shot goes before a mission, but a losing attack does not', () => {
  const mission:Decision={action:{type:'beginCleanse',unit:'1-0',objective:0}};
  const shot:Decision={action:{type:'proposeShot',attacker:'1-0-0-0',weapon:0,target:'2-0-0-0'},trade:35};
  const poor:Decision={...shot,trade:-20};
  assert.deepEqual(prioritizeFavorableTrades([mission,shot,poor]),[shot,mission,poor]);
  assert.deepEqual(prioritizeFavorableTrades([mission,poor]),[mission,poor]);
});

test('the shipped aggressive policy supplies a positive trade for a legal attack', () => {
  const profile={name:'Fighter',count:1,wounds:6,toughness:4,save:5,movement:7,oc:1,keywords:['INFANTRY'],
    footprint:{shape:'round' as const,diameter:32},weapons:[
      {name:'Gun',range:24,attacks:12,hit:2,strength:8,ap:-3,damage:2,count:1,keywords:[]},
    ]};
  const one=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Fighter',points:80,models:[profile]}]}).state;
  const both=applyAction(one,[],2,{type:'setRoster',roster:[{name:'Target',points:160,models:[{...profile,weapons:[]}]}]}).state;
  const board=layout.parse({id:'t',name:'test',terrain:[],objectives:[{name:'Centre',marker:{x:30,y:22}}]});
  const state:Snapshot={...both,firstPlayer:1,active:1,phase:2,layout:board,
    models:both.models!.map(m=>({...m,position:{x:m.owner===1?20:34,y:22}}))};
  const aggressive=tacticalPolicySchema.parse(JSON.parse(readFileSync(new URL('../data/ai-aggression.json',import.meta.url),'utf8')));
  const frame={state,turnStart:state,actor:1 as const,layouts:[board]};
  const a=candidates({...frame,tacticalPolicy:aggressive}).find(d=>d.action.type==='proposeShot');
  const b=candidates({...frame,tacticalPolicy:{...aggressive,aggressiveTrade:false}}).find(d=>d.action.type==='proposeShot');
  assert.ok(a&&typeof a.trade==='number'&&a.trade>0);
  assert.equal(b?.trade,undefined);
  assert.doesNotThrow(()=>applyAction(state,[],1,a.action,[board]));
});

test('the same search limits are the default and mirrored pairs cover both rosters', () => {
  assert.deepEqual(evaluationSearchLimits(true,5),[5,5]);
  assert.deepEqual(evaluationSearchLimits(false,5),[0,0]);
  assert.deepEqual(evaluationSearchLimits(true,5,'0'),[5,0]);
  const games=[0,1,2,3].map(i=>evaluationAssignment(i,true));
  assert.equal(new Set(games.map(x=>x.candidateArmy+':'+x.candidateSeat)).size,4);
});

test('the acting seat cannot see the final form of an enemy pending a secret split', () => {
  const setup=(name:string)=>applyAction(initial,[],1,{type:'setRoster',roster:[{name,models:[
    {name,count:1,wounds:1,movement:6,oc:1,footprint:{shape:'round',diameter:32},keywords:['Infantry']},
  ]}]}).state;
  const original=setup('Original');
  const mask=(secret:string)=>{const actual=setup(secret);return playerView({...actual,
    privateFormationSplits:{1:{army:original.armies![1]!,models:original.models!,labels:[]}}},2);};
  assert.deepEqual(mask('Secret A'),mask('Secret B'));
  assert.equal(mask('Secret B').armies![1]![0].name,'Original');
});

test('the practice room and the core selector dispatch the same favorable shot in a recorded-style position', {timeout:20000}, async () => {
  const { practiceOpponent } = await import('../apps/server/ai-room.ts');
  const profile={name:'Fighter',count:1,wounds:6,toughness:4,save:5,movement:7,oc:1,keywords:['INFANTRY'],
    footprint:{shape:'round' as const,diameter:32},weapons:[
      {name:'Gun',range:24,attacks:12,hit:2,strength:8,ap:-3,damage:2,count:1,keywords:[]},
    ]};
  const one=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Target',points:160,models:[{...profile,weapons:[]}]}]}).state;
  const both=applyAction(one,[],2,{type:'setRoster',roster:[{name:'Fighter',points:80,models:[profile]}]}).state;
  const board=layout.parse({id:'t',name:'test',terrain:[],objectives:[{name:'Centre',marker:{x:30,y:22}}]});
  const state:Snapshot={...both,firstPlayer:2,active:2,phase:2,layout:board,
    models:both.models!.map(m=>({...m,position:{x:m.owner===2?20:34,y:22}}))};
  const policy=tacticalPolicySchema.parse(JSON.parse(readFileSync(new URL('../data/ai-aggression.json',import.meta.url),'utf8')));
  const view=playerView(state,2);
  const core=candidates({state:view,turnStart:view,actor:2,layouts:[board],tacticalPolicy:policy,
    profile:'territory',automaticMissionScoring:true})[0];
  assert.ok(core?.action.type==='proposeShot');
  const room={code:'training',seats:2,version:1,snapshot:state,events:[],practice:'listhammer'} as const;
  await new Promise<void>((resolve,reject)=>{
    const db={
      turnStartingState:async()=>undefined,
      replayEvents:async()=>[],
      dispatch:async(_code:string,seat:import('@techlab/protocol').Seat,command:import('@techlab/protocol').Command)=>{
        assert.equal(seat,2);
        assert.deepEqual(command.action,core.action);
        const result=applyAction(state,[],seat,command.action,[board]);
        return {room:{...room,version:2,snapshot:{...result.state,finished:'Test end'}}};
      },
    } as unknown as Parameters<typeof practiceOpponent>[0];
    practiceOpponent(db,[board],undefined,()=>resolve(),reject,policy,{firstRound:1,maxSearches:0})({...room,events:[]});
  });
});
