import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,boardModelProfile,hasModelRule,coherence,movementPhaseKey,type Roster,type Snapshot,type Seat,type Command} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withExactMatchRandom,withCommandMatchRandom} from '../apps/server/match-random.ts';
import {generateCandidates} from '../apps/server/practice/candidates.ts';
import {buildTurnPlan,positionFeatures,scoreCandidate} from '../apps/server/practice/strategy.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const frozenPristine={
 "1:dynamic:true": {
  "seat": 1,
  "kind": "dynamic",
  "crossed": true,
  "hash": "0a08521029185d47b82a35479e85f05150fd4131b3b561d0a15b3c3cf80f0e7e",
  "impacts": [
   {
    "owner": 1,
    "source": "1-0-0-0",
    "rule": "Internal Grenade Racks",
    "targets": [
     "2-0"
    ]
   }
  ]
 },
 "1:dynamic:false": {
  "seat": 1,
  "kind": "dynamic",
  "crossed": false,
  "hash": "95d3743425e6e338fce2155cf6b32b2e7a76230e9a1bbdc880fb8fa9bd3a0fca"
 },
 "1:native:true": {
  "seat": 1,
  "kind": "native",
  "crossed": true,
  "hash": "37e9079418b29a392029255bc79a9d0886f200dae88aeb8ad6ad9e98b55d1387",
  "impacts": [
   {
    "owner": 1,
    "source": "1-0-0-0",
    "rule": "Swooping Predator",
    "targets": [
     "2-0"
    ]
   }
  ]
 },
 "1:native:false": {
  "seat": 1,
  "kind": "native",
  "crossed": false,
  "hash": "ecd1797e00cc5cec61c9d6e400c7af55641f62f23312cbfe3d3f2e457193de4d"
 },
 "1:none:true": {
  "seat": 1,
  "kind": "none",
  "crossed": true,
  "hash": "9a8b6b4d857a36e6fd0ae1b1d93cc69e228eec1d54f44a15621c418c49fa46dd"
 },
 "1:none:false": {
  "seat": 1,
  "kind": "none",
  "crossed": false,
  "hash": "cb845eb9277806c1976f27710f081be27cd5c93eb9ed1f7eb3a2c8b633e82ff4"
 },
 "2:dynamic:true": {
  "seat": 2,
  "kind": "dynamic",
  "crossed": true,
  "hash": "682372c0e26f450efef8d04774da10e3435a8f4252ba5bd4f749dc5c8aece12f",
  "impacts": [
   {
    "owner": 2,
    "source": "2-0-0-0",
    "rule": "Internal Grenade Racks",
    "targets": [
     "1-0"
    ]
   }
  ]
 },
 "2:dynamic:false": {
  "seat": 2,
  "kind": "dynamic",
  "crossed": false,
  "hash": "9f6fe9829783e4221d847292a991361027985346a25cedf5b5a441bd6fc776f9"
 },
 "2:native:true": {
  "seat": 2,
  "kind": "native",
  "crossed": true,
  "hash": "cde6b12c65694f8d3d10e498a556de67f63a62d9ae36c862e25490e59448e22a",
  "impacts": [
   {
    "owner": 2,
    "source": "2-0-0-0",
    "rule": "Swooping Predator",
    "targets": [
     "1-0"
    ]
   }
  ]
 },
 "2:native:false": {
  "seat": 2,
  "kind": "native",
  "crossed": false,
  "hash": "d837ef4947abc4106b04c46c99ad51755d06b649ebf4f6e5fbfefda92c19e2b3"
 },
 "2:none:true": {
  "seat": 2,
  "kind": "none",
  "crossed": true,
  "hash": "5df341ed6fe317b1a8b8abe69d9b2285fdfcb920df1c7edae2df6c1fd4ded312"
 },
 "2:none:false": {
  "seat": 2,
  "kind": "none",
  "crossed": false,
  "hash": "c5711126075208215386b52d7b573ac18be494a02e1b75947305b03f020f3f23"
 },
 "1:dynamic:generation": {
  "seat": 1,
  "kind": "dynamic",
  "control": "generation",
  "length": 10,
  "probes": 10,
  "candidateSha": "75e3db6423515c29bb41e108f3b94db3c9fb9b3a1818ced1c8a275ad9067131a",
  "previewsSha": "e2580ac70dfc8deb5b07ab8506100c884a5be523cb416975913892e12a53452f",
  "draws": 1,
  "entropySha": "080a9ed428559ef602668b4c00f114f1a11c3f6b02a435f0bdc154578e4d7f22",
  "planSha": "64d8a38ab5cbd24782feb63067f8a8275e4414d95ce5226c4fd4234b21ab2c63"
 },
 "1:none:generation": {
  "seat": 1,
  "kind": "none",
  "control": "generation",
  "length": 10,
  "probes": 10,
  "candidateSha": "2e9b4fea86fb141cba748dbbe9966392b1648fffd5effcc871d161b334a9246b",
  "previewsSha": "bb480a9d8f45be9f4a57307efbe433195f39ef8ec70512c74abd7e9081da2b2f",
  "draws": 1,
  "entropySha": "080a9ed428559ef602668b4c00f114f1a11c3f6b02a435f0bdc154578e4d7f22",
  "planSha": "a5c1db5f54e2164753addd21686605bba6273f3aa93d568cb670d113cc408875"
 },
 "2:dynamic:generation": {
  "seat": 2,
  "kind": "dynamic",
  "control": "generation",
  "length": 10,
  "probes": 10,
  "candidateSha": "ae0823ca137596e4de26575fa6503b8eec15fdbad4ef0b8a4f5956ba34a32326",
  "previewsSha": "b239b21a92f8d59da323b2371fd218c474c10bde32399533fc92cf6ceb46e43b",
  "draws": 1,
  "entropySha": "080a9ed428559ef602668b4c00f114f1a11c3f6b02a435f0bdc154578e4d7f22",
  "planSha": "576c4569abb169ac1b2885d6645c73e3e3510d3361670d238c1fbec6ff8d5e87"
 },
 "2:none:generation": {
  "seat": 2,
  "kind": "none",
  "control": "generation",
  "length": 10,
  "probes": 10,
  "candidateSha": "696159b9240af663e0989566709c82bbc690b919fc789743c221b674077355b6",
  "previewsSha": "d71745cc5954a20f83fd49c83335de867c7366b85daa6da8bfc97bc0f7df049c",
  "draws": 1,
  "entropySha": "080a9ed428559ef602668b4c00f114f1a11c3f6b02a435f0bdc154578e4d7f22",
  "planSha": "7b331d018e7258abf5cb7cdda73c8152dbbc5e578ed1cfb890c81c5c50ecd96a"
 }
} as const;
const profile=(name:string,keywords:string[],rules:string[]=[],count=1)=>({name,count,movement:12,wounds:5,toughness:5,save:3,leadership:7,oc:1,keywords,rules,footprint:{shape:'round' as const,diameter:25},weapons:[{name:'Claw',range:null,attacks:1,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]});
const roster=(name:string,keywords:string[],rules:string[]=[],count=1):Roster=>[{name,models:[profile(name,keywords,rules,count)]}];
const make=(seat:Seat,kind:'dynamic'|'native'|'none',crossed:boolean,group=false)=>{
 const enemy=(seat===1?2:1) as Seat;
 let s=applyAction(initial,[],seat,{type:'setRoster',roster:roster('Flyer',["T'AU EMPIRE",'BATTLESUIT','CHARACTER','FLY'],kind==='native'?['Swooping Predator']:[],group?2:1)}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:[...roster('Enemy',['INFANTRY']),...roster('Untouched',['INFANTRY'])]}).state;
 s={...s,firstPlayer:seat,active:seat,phase:1,round:2,pending:null,layout:{id:'flat',name:'flat',terrain:[],objectives:[]}};
 if(kind==='dynamic'){s.rosterDetachments={...s.rosterDetachments,[seat]:['Retaliation Cadre']};s.armies![seat]![0].enhancements=['Internal Grenade Racks'];if(s.rosterSources?.[seat])s.rosterSources[seat]![0].enhancements=['Internal Grenade Racks'];}
 const own=s.models!.filter(m=>m.owner===seat),targets=s.models!.filter(m=>m.owner===enemy);
 own.forEach((m,i)=>{m.position={x:20,y:20+i*1.5};m.angle=0;});
 targets[0].position={x:24,y:crossed?20:32};targets[1].position={x:24,y:37};
 return {s,own,enemy};
};
const apply=(s:Snapshot,seat:Seat,a:Command['action'])=>withExactMatchRandom([],()=>applyAction(structuredClone(s),[],seat,a,s.layout?[s.layout]:[]).state);
// Frozen pristine hashes predate movementCompletionSerial. These one-step
// fixtures start with no prior movement; keep every historical field (including
// lastMovement.serial) and require the new identity contract separately.
const historicalPristineHash=(before:Snapshot,next:Snapshot,seat:Seat,unit:string)=>{
 assert.equal(before.movementCompletionSerial,undefined);
 assert.equal(before.lastMovement,undefined);
 const phase=movementPhaseKey(before);
 const completed=next.normalMoveCompleted?.[unit]===phase;
 if(completed){
  assert.equal(next.movementCompletionSerial,1);
  assert.deepEqual(next.lastMovement,{phase,units:[unit],serial:1});
  const members=next.models?.filter(model=>model.owner===seat&&model.id.startsWith(unit+'-')&&model.position&&model.wounds>0)??[];
  assert.ok(members.length>0&&coherence(members));
 }else{
  assert.equal(next.movementCompletionSerial,undefined);
  assert.equal(next.lastMovement,undefined);
 }
 const {movementCompletionSerial: _newIdentity, ...pristine}=next;
 return contentHash(pristine);
};

for(const seat of [1,2] as const)for(const kind of ['dynamic','native','none'] as const)for(const crossed of [true,false]){
 test('live effective crossing '+seat+' '+kind+' '+crossed,async()=>{
  const {s,own,enemy}=make(seat,kind,crossed,kind!=='dynamic');
  const rule=kind==='dynamic'?'Internal Grenade Racks':kind==='native'?'Swooping Predator':undefined;
  if(kind==='dynamic'){assert.equal(hasModelRule(s.armies![seat]![0].models[0],rule!),false);assert.equal(hasModelRule(boardModelProfile(s,own[0])!,rule!),true);}
  const sky=await apply(s,seat,{type:'takeToTheSkies',id:own[0].id,enabled:true});
  const moves=own.map(m=>({id:m.id,position:{x:28,y:m.position!.y}}));
  const out=await apply(sky,seat,{type:'reformUnit',id:own[0].id,moves});
  assert.deepEqual(out.moveImpacts,rule&&crossed?[{owner:seat,source:own[0].id,rule,targets:[enemy+'-0']}]:undefined);
  assert.equal(out.models!.find(m=>m.id===own[0].id)!.position!.x,28);
  const proof={seat,kind,crossed,hash:historicalPristineHash(sky,out,seat,own[0].id.split('-').slice(0,2).join('-')),...(out.moveImpacts===undefined?{}:{impacts:out.moveImpacts})};
  assert.deepEqual(proof,frozenPristine[`${seat}:${kind}:${crossed}`]);
 });
}

for(const seat of [1,2] as const)for(const kind of ['dynamic','none'] as const){
 test('fixed legal candidate and score parity '+seat+' '+kind,async()=>{
  const {s,own}=make(seat,kind,true,kind==='none');
  const sky=await apply(s,seat,{type:'takeToTheSkies',id:own[0].id,enabled:true});
  const initialSha=contentHash(sky),plan=buildTurnPlan(sky,seat),before=positionFeatures(sky,seat),draws:number[]=[];
  let probes=0;
  const previews:unknown[]=[];
  const result=withCommandMatchRandom(draws,()=>generateCandidates(sky,seat,{clock:()=>0,seed:0x72812f15,maxCandidates:24,maxEngineProbes:230,onEngineProbe:()=>probes++,onLegalCandidate(c,next){
   if(next)previews.push({candidate:c,successorSha:historicalPristineHash(sky,next,seat,own[0].id.split('-').slice(0,2).join('-')),score:scoreCandidate(sky,next,seat,c.action,plan,'balanced',{before,after:positionFeatures(next,seat)}).score});
   else previews.push({candidate:c});
  }}));
  assert.equal(contentHash(sky),initialSha);assert.ok(result.length>0);assert.equal(previews.length,result.length);
  const proof={seat,kind,control:'generation',length:result.length,probes,candidateSha:contentHash(result),previewsSha:contentHash(previews),draws:draws.length,entropySha:contentHash(draws),planSha:contentHash(plan)};
  assert.deepEqual(proof,frozenPristine[`${seat}:${kind}:generation`]);
 });
}
