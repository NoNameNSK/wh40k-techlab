import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {generateCandidates,ordinaryOverrunEndpointIssue} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const read=async(name:string)=>JSON.parse(await readFile(new URL('./fixtures/'+name,import.meta.url),'utf8'));
const pos=(await read('practice-overrun-terrain-arc-real.json')).snapshot as P.Snapshot, neg=await read('practice-overrun-inaccessible-real.json') as P.Snapshot;
type Reform=Extract<P.Command['action'],{type:'reformUnit'}>;
const rows=await read('practice-overrun-endpoint-probes-real.json') as {source:string;masks:{id:string;maskSha:string;attempts:{action:Reform;accepted:boolean;reason?:string}[]}[]};
const opts=(s:P.Snapshot)=>({layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,clock:()=>0,maxEngineProbes:256,seed:0x43414e44});
const apply=(s:P.Snapshot,a:P.Command['action'])=>withEvaluationSeed(0x43414e44,()=>applyAction(structuredClone(s),[],1,a,opts(s).layouts,opts(s).missionPack).state);
const positiveAction=rows.masks[0].attempts.find(a=>a.accepted)!.action;
test('all 330 omitted old singleton Overrun probes were actually illegal, no old legal candidate lost or reordered',()=>{
 assert.equal(rows.source,'46df57e8613531600917aa300313d582ff795d47');let rejected=0,accepted=0;
 for(const row of rows.masks){
  const s=structuredClone(row.id==='v166'?pos:neg),before=structuredClone(s);
  assert.equal(contentHash(s),row.maskSha);
  for(const {action,accepted:wasLegal} of row.attempts){
   assert.equal(action.type,'reformUnit');assert.equal(action.fightMove,'overrun');
   const reason=ordinaryOverrunEndpointIssue(s,1,action);
   if(wasLegal){accepted++;assert.equal(reason,undefined);assert.doesNotThrow(()=>apply(s,action));}
   else {rejected++;assert.ok(reason);assert.throws(()=>apply(s,action));}
  }
  let probes=0;const result=generateCandidates(s,1,{...opts(s),onEngineProbe:()=>probes++});
  assert.deepEqual(result.map(c=>c.action),row.attempts.filter(a=>a.accepted).map(a=>a.action));assert.equal(probes,result.length);
  assert.deepEqual(s,before);
 }
 assert.equal(rejected,330);assert.equal(accepted,1);
});
test('real v166 now reaches the same engine-validated legal arc at one probe, while wall case still does not pass',()=>{
 for(const s of [pos,neg]){
  let probes=0;const result=generateCandidates(s,1,{...opts(s),maxEngineProbes:1,onEngineProbe:()=>probes++});
  if(s===pos){assert.deepEqual(result.map(c=>c.action),[positiveAction]);assert.equal(probes,1);}
  else {assert.deepEqual(result,[]);assert.equal(probes,0);assert.equal(P.canPassFight(s,1),false);}
 }
});
test('singleton endpoint proof defers multi-model / partial / repeat states and preserves retained enemies',()=>{
 assert.equal(ordinaryOverrunEndpointIssue(pos,1,positiveAction),undefined);
 const s=structuredClone(pos),m=s.models!.find(x=>x.id===positiveAction.id)!;
 s.models!.push({...m,id:'1-7-0-1',position:{x:m.position!.x,y:m.position!.y+1}});
 const rejected=rows.masks[0].attempts.find(x=>!x.accepted)!.action;
 assert.ok(ordinaryOverrunEndpointIssue(pos,1,rejected));
 assert.equal(ordinaryOverrunEndpointIssue(s,1,rejected),undefined);
 const two={...rejected,moves:[...rejected.moves,{id:'1-7-0-1',position:{x:m.position!.x,y:m.position!.y+1}}]};
 assert.equal(ordinaryOverrunEndpointIssue(s,1,two),undefined);
 const repeat={...pos,riseToChallenge:{id:m.id}} as P.Snapshot;assert.equal(ordinaryOverrunEndpointIssue(repeat,1,rejected),undefined);
 const retained=structuredClone(pos),enemy=retained.models!.find(x=>x.id==='2-0-0-0')!;
 enemy.wounds=0;retained.retainedFighters={...retained.retainedFighters,[enemy.id]:'Animalistic Rage'};
 assert.ok(P.fightGeometryModels(retained).find(x=>x.id===enemy.id)?.wounds);
 assert.equal(ordinaryOverrunEndpointIssue(retained,1,positiveAction),undefined);
 // This proof is about the completed destination, not the path or
 // traversal mode; an unrelated waypoint cannot change its verdict.
 assert.equal(ordinaryOverrunEndpointIssue(pos,1,{...positiveAction,moves:[{...positiveAction.moves[0],waypoints:[m.position!]}]}),undefined);
});
