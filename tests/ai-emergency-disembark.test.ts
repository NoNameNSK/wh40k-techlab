import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';
import {candidates} from '../apps/server/ai-policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {type Snapshot} from '@techlab/protocol';

test('game 120063: an impossible emergency placement offers a legal individual casualty, preserving the rest',()=>{
 const state:Snapshot=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-emergency-disembark-120063.json.gz',import.meta.url))).toString());
 const choose=(snapshot:Snapshot)=>candidates({state:snapshot,turnStart:state,actor:1,layouts:[state.layout!],autoFinish:true,profile:'territory'});
 const apply=(snapshot:Snapshot,action:ReturnType<typeof choose>[number]['action'])=>applyAction(snapshot,[],1,action,[state.layout!],state.missions?.pack).state;
 const passengers=(s:Snapshot)=>s.models?.filter(m=>m.id.startsWith('1-1-')&&m.wounds>0)??[];
 let current=state;
 let casualties=0;
 while(true){
  const choices=choose(current);
  const landing=choices.find(c=>c.action.type==='arriveUnit')?.action;
  if(landing){
   assert.ok(choices.every(c=>c.action.type!=='destroyUnplacedPassenger'));
   assert.ok(casualties>0);
   const survivors=passengers(apply(current,landing));
   assert.ok(survivors.length>0);
   assert.equal(survivors.length,passengers(state).length-casualties);
   assert.ok(survivors.every(m=>m.position));
   break;
  }
  const fallback=choices[0]?.action;
  assert.equal(fallback?.type,'destroyUnplacedPassenger');
  assert.ok(fallback);
  const remaining=passengers(current).length;
  current=apply(current,fallback);
  assert.equal(passengers(current).length,remaining-1);
  assert.ok(remaining>1,'some passengers can legally survive');
  casualties++;
 }
});
