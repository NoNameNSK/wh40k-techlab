import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,sporeMineProfile,type Snapshot} from '@techlab/protocol';
import {candidates} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

test('Unnatural Aggression ranks a legal charge and still offers a legal decline',()=>{
  const roster=[{name:'Necron Warriors',models:[{...sporeMineProfile,name:'Warrior',keywords:['NECRONS','INFANTRY']}]}];
  const first=applyAction(initial,[],1,{type:'setRoster',detachments:['Cursed Legion'],roster}).state;
  const ready=applyAction(first,[],2,{type:'setRoster',roster}).state;
  const state:Snapshot={...ready,active:2,firstPlayer:1,round:2,phase:3,
    models:ready.models!.map((m,i)=>({...m,position:{x:20+i*5,y:20}})),
    scores:{1:{primary:0,secondary:0,cp:2}}};
  const offered=applyAction(state,[],2,{type:'request'}).state;
  assert.equal(offered.outOfPhaseCharge?.rule,'Unnatural Aggression');
  const frame={state:offered,turnStart:state,layouts:[]};
  assert.deepEqual(candidates({...frame,actor:2}),[]);
  for(const aowPressure of [true,false]){
    const options=candidates({...frame,actor:1,tacticalPolicy:{...activeTacticalPolicy,aowPressure}});
    assert.equal(options.length,2);
    const paid=withRecordedMatchRandom([6,6],()=>applyAction(offered,[],1,options[0].action)).state;
    assert.equal(paid.charges?.['1-0']?.countercharge,'unnaturalAggression');
    assert.equal(paid.scores?.[1]?.cp,0);
    const declined=applyAction(offered,[],1,options[1].action).state;
    assert.equal(declined.outOfPhaseCharge,undefined);
    assert.equal(declined.scores?.[1]?.cp,2);
  }
});
