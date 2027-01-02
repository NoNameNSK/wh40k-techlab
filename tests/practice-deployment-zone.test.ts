import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {initial,hasInfiltrators,fitsZone,oversizedDeploymentAtOwnEdge,type Snapshot,type Seat,type Roster,type Command} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {initialDeploymentGridZoneIssue,generateCandidates} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';

type Grid=Extract<Command['action'],{type:'deployGrid'}>;
const key=(id:string)=>id.split('-').slice(0,2).join('-');
const members=(s:Snapshot,a:Grid)=>s.models!.filter(m=>key(m.id)===key(a.id)&&m.wounds>0);
const check=(s:Snapshot,a:Grid)=>initialDeploymentGridZoneIssue(s,members(s,a)[0].owner,members(s,a),a.placements!);
const apply=(s:Snapshot,seat:Seat,a:Grid)=>withEvaluationSeed(0x50524143,()=>applyAction(structuredClone(s),[],seat,a,s.layout?[s.layout]:[],s.missions?.pack).state);
test('real stopped published deployment masks reject exactly prior invalid grids, preserve complete legal ordered candidates',async()=>{
 const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-deployment-zone-real.json',import.meta.url),'utf8')) as {
 version:string;rows:{id:string;observation:Snapshot;observationSha:string;sourceTapeSha:string;seat:Seat;knownRejected:Grid;knownLegal:Grid;rejection:string;expectedCandidateSha:string;expectedCandidateCount:number;expectedEngineProbes:number}[]};
 assert.equal(fixture.version,'initial-deployment-zone-regression-v1');assert.equal(fixture.rows.length,3);
 for(const row of fixture.rows){
  const s=row.observation,seat=row.seat;
  assert.equal(contentHash(s),row.observationSha);assert.match(row.sourceTapeSha,/^[a-f0-9]{64}$/);
  assert.equal(s.rosterSources,undefined);assert.equal(s.setup?.privateFormations,undefined);assert.equal(s.missions?.privateChoices,undefined);
  const issue=check(s,row.knownRejected);assert.ok(issue);assert.equal('Error: '+issue,row.rejection);
  assert.throws(()=>apply(s,seat,row.knownRejected),error=>String(error)===row.rejection);
  assert.equal(check(s,row.knownLegal),undefined);
  const legal=apply(s,seat,row.knownLegal);assert.ok(legal.setup?.deployment?.completed.includes(key(row.knownLegal.id)));
  let probes=0;
  const c=generateCandidates(s,seat,{layouts:[s.layout!],missionPack:s.missions!.pack,maxCandidates:24,maxEngineProbes:230,clock:()=>0,seed:0x50524143,onEngineProbe:()=>probes++});
  assert.equal(probes,row.expectedEngineProbes);assert.equal(c.length,row.expectedCandidateCount);
  assert.equal(contentHash(c),row.expectedCandidateSha,row.id);
  assert.equal(contentHash(s),row.observationSha);
 }
});
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const roster=(name:string,count:number):Roster=>[{name,models:[{name,count,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords:['INFANTRY'],
 footprint:{shape:'round',diameter:32},weapons:[{name:'Boltgun',range:24,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]}];
const setup=(count=2):Snapshot=>{
 let s=applyAction(initial,[],1,{type:'setRoster',roster:roster('Alpha',count)}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:roster('Beta',1)}).state;
 return {...s,pending:null,layout:{id:'plain',name:'Plain',terrain:[],objectives:[],zones:{defender:rect(0,0,12,44),attacker:rect(48,0,12,44)}},
 setup:{sideWinner:1,defender:1,ready:[],declared:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}},deployment:{next:1,completed:[],skip:[]}}};
};
function grid(s:Snapshot,points:{x:number;y:number}[]):Grid{
 const m=s.models!.filter(m=>m.owner===1),placements=m.map((m,i)=>({id:m.id,position:points[i],angle:0}));
 return {type:'deployGrid',id:m[0].id,position:points[0],modelsPerRow:m.length,angle:0,placements,finish:true};
}
test('whole-zone preflight respects actual native and formation Infiltrators, enemy clearance, and partial drafts',()=>{
 const s=setup(),a=grid(s,[{x:11,y:20},{x:12.5,y:20}]),g=members(s,a),zone=s.layout!.zones!.defender;
 assert.equal(fitsZone(g[0],a.placements![0].position,0,zone),true);
 assert.equal(fitsZone(g[1],a.placements![1].position,0,zone),false);
 assert.match(check(s,a)??'',/Infiltrators/);assert.throws(()=>apply(s,1,a),/Infiltrators/);
 const native=structuredClone(s);native.armies![1]![0].models[0].rules=['Infiltrators'];
 assert.ok(hasInfiltrators(native,members(native,a)));assert.equal(check(native,a),undefined);
 assert.ok(apply(native,1,a).setup?.deployment?.completed.includes('1-0'));
 // Synthetic revealed formation control: the actual shared rule grants
 // infiltration from a registered informantNetwork selection, even
 // when the models themselves do not print the native rule.
 const granted=structuredClone(s);granted.setup!.formations![1]!.informantNetwork=[0];
 assert.ok(hasInfiltrators(granted,members(granted,a)));assert.equal(check(granted,a),undefined);
 assert.ok(apply(granted,1,a).setup?.deployment?.completed.includes('1-0'));
 const near=grid(native,[{x:41,y:20},{x:42.5,y:20}]);
 assert.match(check(native,near)??'',/8″/);assert.throws(()=>apply(native,1,near),/8″/);
 const partial=structuredClone(s);partial.models![0].position={x:11,y:20};partial.setup!.deployment!.drafting='1-0';
 assert.equal(check(partial,a),undefined,'uncertain draft remains authoritative engine-only');
});
test('oversized own-edge exception not pruned; zone-only proof does not authorize terrain wall placement',()=>{
 const s=setup(1),m=s.models![0];m.shape='hull';m.width=181;m.length=232;
 const half=m.width/50.8; s.layout!.zones!.defender=rect(0,12,2*half-.1,18);
 const legal=grid(s,[{x:half,y:20}]);
 assert.ok(oversizedDeploymentAtOwnEdge(m,legal.position,0,s.layout!.zones!.defender));
 assert.equal(check(s,legal),undefined);
 assert.ok(apply(s,1,legal).setup?.deployment?.completed.includes('1-0'));
 const wrong=grid(s,[{x:half+.05,y:20}]);assert.match(check(s,wrong)??'',/Infiltrators/);assert.throws(()=>apply(s,1,wrong),/Infiltrators/);
 const terrain=setup(1);
 terrain.layout!.terrain=[{name:'Solid wall',category:'dense',polygon:rect(8,18,2,4),height:3,solids:[{polygon:rect(8,18,2,4),bottom:0,top:3}],platforms:[]}];
 const block=grid(terrain,[{x:9,y:20}]);assert.equal(check(terrain,block),undefined);
 assert.throws(()=>apply(terrain,1,block),/твёрдую секцию/);
});
