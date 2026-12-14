import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, missionPack, type Snapshot } from '@techlab/protocol';
import { actionableTacticalCards, candidates, playerView } from '../apps/server/ai-policy.ts';
import { buildRosterTurnPlan, rosterPlanMissionKey } from '../apps/server/ai-roster-plan.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { applyAction } from '../apps/server/match.ts';

const pack = missionPack.parse({name:'Mission priority test', dispositions:['A','B'],
  primary:{A:{A:'Sabotage',B:'Sabotage'},B:{A:'Sabotage',B:'Sabotage'}},
  secondary:[{id:'centre-ground',name:'Centre Ground',fixed:true},{id:'beacon',name:'Beacon',fixed:true},
    {id:'cleanse',name:'Cleanse'}],scoring:{primaryMax:45,secondaryMax:45,fixedCardMax:6,secondaryPerRound:10}});
const board = layout.parse({id:'test',name:'Test',terrain:[],objectives:[
  {name:'Центральная цель 1',marker:{x:30,y:22}},{name:'Домашняя цель защитника 2',marker:{x:20,y:40}}]});
function setup(mode: 'fixed' | 'tactical', active = ['centre-ground']): Snapshot {
  const model={name:'Infantry',count:1,movement:8,oc:2,wounds:3,toughness:4,save:5,keywords:['INFANTRY'],
    footprint:{shape:'round' as const,diameter:32}};
  const a=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Scouts',points:80,models:[model]}]}).state;
  return {...a,layout:board,firstPlayer:1,active:1,round:2,phase:4,
    models:a.models!.map(m=>({...m,position:{x:22,y:22}})),
    missions:{pack,queued:[],players:{1:{mode,active,spent:[],earned:{},replaced:false,primary:'Sabotage'},
      2:{mode,active:[],spent:[],earned:{},replaced:false,primary:'Sabotage'}}}};
}
const score = (s: Snapshot) => applyAction(s,[],1,{type:'scoreSecondary',card:'centre-ground',points:3},
  [board],pack).state;

test('a fixed mission still counts next turn after real VP were earned; stop only at the card cap', () => {
  const s=setup('fixed');
  assert.deepEqual(actionableTacticalCards(s,1),['centre-ground']);
  const first=score(s);
  assert.equal(first.missions?.players?.[1]?.earned['centre-ground'],3);
  assert.deepEqual(actionableTacticalCards(first,1),[]);
  const next={...first,round:3,phase:1};
  assert.deepEqual(actionableTacticalCards(next,1),['centre-ground']);
  const second=score({...next,phase:4});
  assert.equal(second.missions?.players?.[1]?.earned['centre-ground'],6);
  assert.deepEqual(actionableTacticalCards({...second,round:4},1),[]);
});

test('card priorities follow the turn and round cap; final scoring has its own window', () => {
  const s=setup('fixed');
  const first=score(s);
  const atRoundCap={...s,scoringByRound:{1:{'2':{primary:0,secondary:10}}}};
  assert.deepEqual(actionableTacticalCards(atRoundCap,1),[]);
  assert.deepEqual(actionableTacticalCards({...atRoundCap,finalScoring:true},1),['centre-ground']);
  const final=score({...first,finalScoring:true});
  assert.deepEqual(actionableTacticalCards(final,1),[]);
  assert.deepEqual(actionableTacticalCards({...s,scores:{1:{primary:0,secondary:45,cp:0}}},1),[]);
});

test('already-awarded tactical cards stop diverting a unit before cleanup and clear its cached plan', async () => {
  const s=setup('tactical',['centre-ground','beacon']);
  const awarded=applyAction(s,[],1,{type:'adjustMissionVP',card:'centre-ground',delta:1},[board],pack).state;
  assert.ok(awarded.missions?.players?.[1]?.active.includes('centre-ground'));
  assert.deepEqual(actionableTacticalCards(awarded,1),['beacon']);
  const roster=await understandRoster(s,1);
  assert.deepEqual(buildRosterTurnPlan(s,roster).secondary,['centre-ground','beacon']);
  assert.deepEqual(buildRosterTurnPlan(awarded,roster).secondary,['beacon']);
  assert.notEqual(rosterPlanMissionKey(s,1),rosterPlanMissionKey(awarded,1));
  const rank=(state:Snapshot)=>candidates({state:playerView({...state,phase:1}),turnStart:state,actor:1,
    layouts:[board],missions:pack,profile:'territory'});
  assert.deepEqual(rank(awarded),rank({...awarded,missions:{...awarded.missions!,players:{
    ...awarded.missions!.players!, 1:{...awarded.missions!.players![1]!,active:['beacon']},
  }}}));
});

test('cache invalidates when the engine selects a Beacon carrier but not on an unrelated score', () => {
  const s=setup('tactical',['beacon']);
  const player=s.missions!.players![1]!;
  const assigned={...s,missions:{...s.missions!,players:{...s.missions!.players!,1:{...player,beaconUnit:'1-0'}}}};
  assert.notEqual(rosterPlanMissionKey(s,1),rosterPlanMissionKey(assigned,1));
  assert.equal(rosterPlanMissionKey(s,1),rosterPlanMissionKey({...s,scores:{1:{primary:2,secondary:0,cp:0}}},1));
});
