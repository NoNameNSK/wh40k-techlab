import assert from 'node:assert/strict';
import {test} from 'node:test';
import {commandBattleShockTests,initial,neuralDisruptionTargets,type Command,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';

const use=(s:Snapshot,seat:1|2,a:Command['action'])=>applyAction(s,[],seat,a).state;
test('Neural Disruption cannot replace the active player’s ordinary Battle-shock step',async()=>{
  const card=async(name:string,models:Record<string,{name:string;number:number}>)=>(await prepareRoster({
    armyData:{card:{name,models:{models}}},
  }))[0];
  const [source,own,enemy]=await Promise.all([
    card('Neurolictor',{n:{name:'Neurolictor',number:1}}),
    card('Termagants',{g:{name:'Termagant',number:10}}),
    card('Intercessor Squad',{s:{name:'Intercessor Sergeant',number:1},i:{name:'Intercessor',number:4}}),
  ]);
  const ready=use(use(initial,1,{type:'setRoster',roster:[source,own]}),2,{type:'setRoster',roster:[enemy]});
  const s:Snapshot={...ready,round:2,phase:0,active:1,firstPlayer:1,phaseOpening:'2:1:0',externalForcedMorale:{2:true},
    models:ready.models!.map((m,i)=>({...m,wounds:i>=3&&i<=10?0:m.maxWounds,
      position:i>=3&&i<=10?null:i===0?{x:20,y:14}:i<3?{x:30+i*1.5,y:29}:{x:30+(i-11)*1.6,y:14}}))};
  const id='1-0-0-0', action={type:'useNeuralDisruption',id,target:'2-0'} as const;
  assert.deepEqual(commandBattleShockTests(s,1).map(t=>t.unit),['1-1']);
  assert.equal(neuralDisruptionTargets(s,1,id).size,0);
  assert.throws(()=>use(s,1,action),/Neural Disruption/);
  const step=use(s,1,{type:'request'});
  assert.equal(step.commandBattleShockStep,'2:1:0');
  assert.equal(neuralDisruptionTargets(step,1,id).size,0);
  const passed=use(step,1,{type:'rollBattleShock',id:'1-1-0-0',dice:[6,6]});
  assert.equal(commandBattleShockTests(passed,1).length,0);
  assert.deepEqual([...neuralDisruptionTargets(passed,1,id).keys()],['2-0']);
  const forced=use(passed,1,action);
  assert.equal(forced.forcedMoraleWindow?.owner,2);
  const failed=use(forced,2,{type:'resolveForcedMorale',dice:[1,1]});
  assert.equal(failed.battleShockResults?.at(-1)?.rule,'Neural Disruption');
  assert.equal(failed.battleShockResults?.at(-1)?.passed,false);
  assert.equal(neuralDisruptionTargets(failed,1,id).size,0);
  assert.equal(commandBattleShockTests(failed,2).length,0);
  assert.equal(use(failed,1,{type:'request'}).pending?.type,'transition');
});
