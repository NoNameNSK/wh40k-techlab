import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {initial,movementPhaseKey,fliesForMove,type Snapshot,type Seat,type Roster,type Command} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {generateCandidates,ordinaryReformTerrainIssue} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
type Move=Extract<Command['action'],{type:'reformUnit'}>;
const key=(id:string)=>id.split('-').slice(0,2).join('-');
const members=(s:Snapshot,a:Move)=>s.models!.filter(m=>key(m.id)===key(a.id)&&m.wounds>0&&m.position);
const terrain=(s:Snapshot,a:Move)=>ordinaryReformTerrainIssue(s,members(s,a)[0].owner,members(s,a),a.moves);
const apply=(s:Snapshot,seat:Seat,a:Move)=>withEvaluationSeed(0x50524143,()=>applyAction(structuredClone(s),[],seat,a,s.layout?[s.layout]:[],s.missions?.pack).state);
test('real v423 normal movement rejects every prior terrain-invalid proposal without losing or reordering the 24 actual legal options',async()=>{
 const x=JSON.parse(await readFile(new URL('./fixtures/practice-reform-terrain-real.json',import.meta.url),'utf8')) as {version:string;observationSha:string;sourcePrefixSha:string;seat:Seat;observation:Snapshot;expectedCandidateSha:string;expectedProbes:number;records:{action:Command['action'];valid:boolean;afterSha?:string;error?:string}[]};
 assert.equal(x.version,'normal-reform-terrain-preflight-v1');assert.match(x.sourcePrefixSha,/^[a-f0-9]{64}$/);
 const s=x.observation;
 assert.equal(contentHash(s),x.observationSha);assert.equal(s.rosterSources,undefined);
 assert.equal(s.missions?.privateChoices,undefined);assert.equal(s.setup?.privateFormations,undefined);
 assert.equal(x.records.length,70);let rejected=0;
 for(const r of x.records){
  if(r.action.type!=='reformUnit')continue;
  const issue=terrain(s,r.action);
  if(r.valid)assert.equal(issue,undefined,'never prune a real prior legal candidate');
  else{assert.ok(issue);assert.match(r.error??'',/твёрд/);rejected++;}
 }
 assert.equal(rejected,46);
 // Directly test the old authoritative engine still rejects one path and
 // one endpoint, even though the planner now skips their expensive probe.
 for(const phrase of ['маршрут пересекает','Конечная позиция пересекает']){
  const r=x.records.find(r=>r.action.type==='reformUnit'&&!r.valid&&r.error?.includes(phrase))!;
  assert.equal(r.action.type,'reformUnit');assert.throws(()=>apply(s,x.seat,r.action as Move),error=>String(error)===r.error);
 }
 let probes=0;
 const c=generateCandidates(s,x.seat,{layouts:[s.layout!],missionPack:s.missions!.pack,maxCandidates:24,maxEngineProbes:230,seed:0x50524143,clock:()=>0,onEngineProbe:()=>probes++});
 assert.equal(probes,x.expectedProbes);assert.equal(c.length,24);assert.equal(contentHash(c),x.expectedCandidateSha);
 assert.deepEqual(c.map(c=>c.action),[...x.records.filter(r=>r.valid&&r.action.type!=='request').map(r=>r.action),...x.records.filter(r=>r.valid&&r.action.type==='request').map(r=>r.action)]);
 assert.equal(contentHash(s),x.observationSha);
});
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const roster=(name:string,keywords:string[],rules:string[]=[]):Roster=>[{name,models:[{name,count:1,movement:20,wounds:12,toughness:8,save:3,leadership:7,oc:1,keywords,rules,
 footprint:{shape:'round',diameter:32},weapons:[{name:'Boltgun',range:24,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]}];
const setup=(keywords:string[],rules:string[]=[]):Snapshot=>{
 let s=applyAction(initial,[],1,{type:'setRoster',roster:roster('Alpha',keywords,rules)}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:roster('Beta',['INFANTRY'])}).state;
 s={...s,firstPlayer:1,active:1,phase:1,round:1,pending:null,layout:{id:'wall',name:'Wall',objectives:[],
 terrain:[{name:'Solid wall',category:'dense',polygon:rect(22,18,2,4),height:3,solids:[{polygon:rect(22,18,2,4),bottom:0,top:3}],platforms:[]}]}};
 s.models![0].position={x:20,y:20};s.models![1].position={x:50,y:20};return s;
};
const move=(s:Snapshot,position:{x:number;y:number;z?:number},waypoints?:{x:number;y:number}[]):Move=>({type:'reformUnit',id:s.models![0].id,moves:[{id:s.models![0].id,position,angle:0,...(waypoints?{waypoints}:{})}]});
test('normal ground vehicle cannot cross a solid wall, but legal detour, infantry and FLY crossing stay available',()=>{
 const s=setup(['VEHICLE']),a=move(s,{x:26,y:20});
 assert.match(terrain(s,a)??'',/маршрут пересекает/);assert.throws(()=>apply(s,1,a),/маршрут пересекает/);
 const detour=move(s,{x:26,y:20},[{x:20,y:16},{x:26,y:16}]);assert.equal(terrain(s,detour),undefined);assert.deepEqual(apply(s,1,detour).models![0].position,{x:26,y:20});
 const infantry=setup(['INFANTRY']),infMove=move(infantry,{x:26,y:20});assert.equal(terrain(infantry,infMove),undefined);assert.deepEqual(apply(infantry,1,infMove).models![0].position,{x:26,y:20});
 const flying=setup(['VEHICLE','FLY']);flying.skyMoves={'1-0':{phase:movementPhaseKey(flying),penalty:0}};
 assert.equal(fliesForMove(flying,flying.models![0]),true);const fly=move(flying,{x:26,y:20});
 assert.equal(terrain(flying,fly),undefined);assert.deepEqual(apply(flying,1,fly).models![0].position,{x:26,y:20});
 const titan=setup(['VEHICLE','TITANIC'],['Titanic Strides']),stride=move(titan,{x:26,y:20});
 assert.equal(terrain(titan,stride),undefined);assert.deepEqual(apply(titan,1,stride).models![0].position,{x:26,y:20});
 for(const x of [s,infantry,flying,titan]){
  const blocked=move(x,{x:23,y:20});assert.match(terrain(x,blocked)??'',/твёрдую секцию/);assert.throws(()=>apply(x,1,blocked),/твёрдую секцию/);
 }
 assert.equal(terrain(s,move(s,{x:23,y:20,z:1})),undefined,'elevated route remains engine-only');
 const pending={...s,manualMovementDraft:'1-0'};assert.equal(terrain(pending,a),undefined,'manual draft remains engine-only');
});
