import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canUnleashShadowInTheWarp, commandBattleShockTests, initial, type Command, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

const shadow={type:'unleashShadowInTheWarp'} as const;
const use=(s: Snapshot, seat:1|2, a: Command['action'])=>applyAction(s,[],seat,a).state;
async function fixture(depleted:boolean):Promise<Snapshot>{
  const card=async(name:string, rows:Record<string,{name:string;number:number}>)=>(await prepareRoster({
    armyData:{card:{name,models:{models:rows}}},
  }))[0];
  const neuro=await card('Neurotyrant',{n:{name:'Neurotyrant',number:1}});
  const unit=await card('Intercessor Squad',{s:{name:'Intercessor Sergeant',number:1},i:{name:'Intercessor',number:4}});
  const ready=use(use(initial,1,{type:'setRoster',roster:[neuro]}),2,{type:'setRoster',roster:[unit]});
  return {...ready,round:2,phase:0,active:2,firstPlayer:1,phaseOpening:'2:2:0',
    armyFactions:{1:'Tyranids',2:'Adeptus Astartes'},externalForcedMorale:{2:true}, models:ready.models!.map((m,i)=>({
      ...m,position:depleted&&i>2?null:{x:i===0?13:39+i*1.5,y:19},wounds:depleted&&i>2?0:m.maxWounds,
    }))};
}

test('Shadow waits for mandatory ordinary tests and cannot clear shock in the stale step',async()=>{
  const s=await fixture(true);
  assert.equal(canUnleashShadowInTheWarp(s,1),false);
  assert.throws(()=>use(s,1,shadow),/Shadow in the Warp/);
  const step=use(s,2,{type:'request'});
  assert.equal(canUnleashShadowInTheWarp(step,1),false);
  const failed=use(step,2,{type:'rollBattleShock',id:'2-0-0-0',dice:[1,1]});
  assert.equal(canUnleashShadowInTheWarp(failed,1),true);
  const passed=use(use(failed,1,shadow),2,{type:'resolveForcedMorale',dice:[6,6]});
  assert.deepEqual(passed.battleShockResults?.map(r=>r.passed),[false,true]);
  assert.equal(passed.models!.find(m=>m.id==='2-0-0-0')?.battleShocked,true);
  assert.equal(commandBattleShockTests(passed,2).length,0);
});

test('Shadow cannot reopen the empty ordinary step; the next turn can clear it',async()=>{
  const s=await fixture(false);
  assert.equal(canUnleashShadowInTheWarp(s,1),true);
  const failed=use(use(s,1,shadow),2,{type:'resolveForcedMorale',dice:[1,1]});
  assert.equal(commandBattleShockTests(failed,2).length,0);
  assert.throws(()=>use(failed,2,{type:'rollBattleShock',id:'2-0-0-0',dice:[6,6]}),/проверку/);
  assert.equal(use(failed,2,{type:'request'}).pending?.type,'transition');
  const next={...failed,round:3,phaseOpening:'3:2:0'};
  assert.equal(commandBattleShockTests(next,2).length,1);
  const passed=use(next,2,{type:'rollBattleShock',id:'2-0-0-0',dice:[6,6]});
  assert.equal(passed.models!.find(m=>m.id==='2-0-0-0')?.battleShocked,false);
});
