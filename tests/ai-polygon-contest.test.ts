import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,layout,missionPack,type ModelProfile,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {probePolygonContest} from '../apps/server/ai-polygon-contest.ts';
import {matchRandomInt,withEvaluationSeed} from '../apps/server/match-random.ts';

const board=layout.parse({id:'polygon-test',name:'polygon',terrain:[],objectives:[{name:'Центральная цель 1',
  marker:{x:30,y:20},areas:[[{x:24,y:18},{x:36,y:18},{x:36,y:22},{x:24,y:22}]]}]});
const pack=missionPack.parse({name:'Probe rules',dispositions:['A','B'],primary:{A:{A:'Vital Link',B:'Vital Link'},B:{A:'Vital Link',B:'Vital Link'}},
  secondary:[{id:'cleanse',name:'Cleanse'},{id:'beacon',name:'Beacon'}]});
const model:ModelProfile={name:'Scout',oc:3,count:1,movement:12,wounds:2,footprint:{shape:'round',diameter:32},keywords:['INFANTRY']};
function scene(defenderOC=3):Snapshot {
 const set=(s:Snapshot,owner:1|2,oc:number)=>applyAction(s,[],owner,{type:'setRoster',roster:[{name:'Scout',models:[{...model,oc}]}]},[board],pack).state;
 const r=set(set(initial,1,defenderOC),2,3);
 return {...r,firstPlayer:1,active:2,round:2,phase:1,pending:null,layout:board,
  models:r.models?.map(m=>({...m,position:{x:m.owner===1?35:15,y:20}}))};
}
const lost=(s:Snapshot)=>effectiveControl(s)[0].controller!==1;

test('probe returns a reducer-verified tie, not an invented point transfer',()=>{
 const s=scene();
 assert.equal(effectiveControl(s)[0].controller,1);
 const chance=withEvaluationSeed(19,()=>{
  const product=probePolygonContest(s,0,3,lost,6);
  assert.ok(product.winner);
  assert.deepEqual(effectiveControl(product.winner.state)[0].oc,{1:3,2:3});
  assert.equal(effectiveControl(product.winner.state)[0].controller,null);
  assert.ok(product.routes<=6);
  return matchRandomInt(1,7);
 });
 assert.equal(chance,withEvaluationSeed(19,()=>matchRandomInt(1,7)));
 assert.equal(effectiveControl(s)[0].controller,1);
});
test('an individual challenger with insufficient OC is no witness against a stronger holder',()=>{
 const s=scene(4);
 const probe=probePolygonContest(s,0,4,lost,6);
 assert.equal(probe.routes,0);
 assert.equal(probe.winner,undefined);
});
test('probe is bounded and cannot act outside Movement',()=>{
 assert.ok(probePolygonContest(scene(),0,3,lost,1).routes<=1);
 assert.equal(probePolygonContest({...scene(),phase:2},0,3,lost,1).routes,0);
});
