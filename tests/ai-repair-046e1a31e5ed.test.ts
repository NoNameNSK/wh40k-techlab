import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, coherenceCasualtyUnits, movementPhaseKey, openingRosterStratagemOptions,
  sporeMineProfile, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';

test('resolve the Fight opening before removing isolated models from the opposing unit',()=>{
  const first=applyAction(initial,[],1,{type:'setRoster',detachments:['Canoptek Court'],roster:[
    {name:'Cryptek',models:[{...sporeMineProfile,name:'Cryptek',keywords:['NECRONS','CRYPTEK']}]},
  ]}).state;
  const ready=applyAction(first,[],2,{type:'setRoster',roster:[
    {name:'Marines',models:[{...sporeMineProfile,name:'Marine',keywords:['INFANTRY'],count:2}]},
  ]}).state;
  const bounds=(left:number,right:number)=>[{x:left,y:1},{x:right,y:1},{x:right,y:39},{x:left,y:39}];
  const state:Snapshot={...ready,firstPlayer:1,round:5,active:1,phase:4,
    setup:{defender:1,sideWinner:1,ready:[]},
    scores:{1:{primary:0,secondary:0,cp:2}},
    layout:{id:'matrix',name:'Matrix',objectives:[],terrain:[],zones:{defender:bounds(1,22),attacker:bounds(36,59)}},
    models:ready.models!.map((model,index)=>({...model,position:{x:12+index*14,y:20}}))};
  state.phaseOpening=movementPhaseKey(state);
  assert.equal(coherenceCasualtyUnits(state).length,1);
  const rule='Cynosure of Eradication';
  assert.equal(openingRosterStratagemOptions(state,1)[0]?.rule,rule);
  const choose=(s:Snapshot,actor:Seat)=>candidates({state:s,turnStart:state,actor,layouts:[state.layout!]})[0]?.action;
  const remove=choose({...state,phaseOpening:undefined},2)!;
  assert.equal(remove.type,'removeCoherenceCasualty');
  assert.throws(()=>applyAction(state,[],2,remove),/Cynosure of Eradication/);
  assert.equal(choose(state,2),undefined);
  const opening=choose(state,1)!;
  assert.deepEqual(opening,{type:'declineOpeningRosterStratagem',rule});
  const after=applyAction(state,[],1,opening).state;
  assert.deepEqual(choose(after,2),remove);
  assert.equal(coherenceCasualtyUnits(applyAction(after,[],2,remove).state).length,0);
});
