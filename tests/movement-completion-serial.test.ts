import {test} from 'node:test';
import assert from 'node:assert/strict';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';
import {withCommandMatchRandom,withEvaluationSeed} from '../apps/server/match-random.ts';
import {initial,layout,missionPack,movementPhaseKey,boardModelProfile,hasModelRule,snapshot,type Seat,type Snapshot,type ModelProfile,type Roster} from '@techlab/protocol';
const infantry:ModelProfile={name:'Test infantry',count:1,movement:6,oc:2,wounds:2,keywords:['Infantry'],footprint:{shape:'round',diameter:32}};
const units:Roster=[{name:'First mover',points:60,models:[infantry]},{name:'Second mover',points:60,models:[infantry]}];
const board=layout.parse({id:'movement-serial-test',name:'Movement serial test',terrain:[],objectives:[{name:'First objective',marker:{x:20,y:20}},{name:'Second objective',marker:{x:40,y:20}}]});
const pack=missionPack.parse({name:'Test',dispositions:['A','B'],primary:{A:{A:'Surveil the Foe',B:'Surveil the Foe'},B:{A:'Sabotage',B:'Sabotage'}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'plunder',name:'Plunder'}]});
const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
const seatOther=(seat:Seat)=>(3-seat) as Seat;
function move(state:Snapshot,seat:Seat,id:string,x:number,y:number){
 const tape:number[]=[];
 const result=withCommandMatchRandom(tape,()=>withEvaluationSeed(1234,()=>applyAction(state,[],seat,{type:'moveUnit',id,position:{x,y}})));
 return {...result,tape};
}
function legalComplete(s:Snapshot,unit:string){
 assert.deepEqual(s.lastMovement?.units,[unit]);
 assert.equal(s.lastMovement?.phase,movementPhaseKey(s));
 assert.equal(s.normalMoveCompleted?.[unit],movementPhaseKey(s));
 assert.ok(!s.pending);
}
for(const seat of [1,2] as const)test(`Surveil seat ${seat}: consecutive distinct legal normal movers each clear only the reached enemy operation marker`,()=>{
 const opposing=seatOther(seat);
 let s=applyAction(initial,[],seat,{type:'setRoster',roster:structuredClone(units)}).state;
 s=applyAction(s,[],opposing,{type:'setRoster',roster:[{name:'Observer',models:[structuredClone(infantry)]}]}).state;
 s={...s,layout:board,firstPlayer:seat,active:seat,round:2,phase:1,
   missions:{pack,queued:[],players:{1:{...common,primary:seat===1?'Surveil the Foe':'Sabotage'},2:{...common,primary:seat===2?'Surveil the Foe':'Sabotage'}}},
   missionObjectiveTokens:[{owner:opposing,objective:0,kind:'triangulated',turn:4},{owner:opposing,objective:1,kind:'triangulated',turn:4},{owner:seat,objective:0,kind:'manual',turn:4}]};
 const first=s.models!.find(m=>m.owner===seat&&m.unit==='First mover')!,second=s.models!.find(m=>m.owner===seat&&m.unit==='Second mover')!;
 first.position={x:15,y:20};second.position={x:35,y:20};
 const firstResult=move(s,seat,first.id,19,20);
 legalComplete(firstResult.state,seat+'-0');
 assert.deepEqual(firstResult.state.models!.find(m=>m.id===first.id)!.position,{x:19,y:20,z:0});
 assert.deepEqual(firstResult.state.missionObjectiveTokens?.map(t=>[t.owner,t.objective]),[[opposing,1],[seat,0]]);
 assert.deepEqual(firstResult.tape,[]);
 // No action of any kind between the two completed moves.
 const secondResult=move(firstResult.state,seat,second.id,39,20);
 legalComplete(secondResult.state,seat+'-1');
 assert.deepEqual(secondResult.state.models!.find(m=>m.id===second.id)!.position,{x:39,y:20,z:0});
 assert.deepEqual(secondResult.tape,[]);
 console.log('SURVEIL_SOURCE_PROOF',JSON.stringify({seat,first:firstResult.state.lastMovement,second:secondResult.state.lastMovement,firstTokens:firstResult.state.missionObjectiveTokens,secondTokens:secondResult.state.missionObjectiveTokens,firstLabel:firstResult.label,secondLabel:secondResult.label}));
 assert.deepEqual(secondResult.state.missionObjectiveTokens?.map(t=>[t.owner,t.objective]),[[seat,0]]);
 assert.equal(secondResult.state.lastMovement!.serial,firstResult.state.lastMovement!.serial!+1);
 assert.equal(secondResult.state.movementCompletionSerial,secondResult.state.lastMovement!.serial);
});
const caster=await prepareRoster({order:['source'],armyData:{source:{name:'Cadian Castellan',points:75,enhancements:['Tripwires'],models:{models:{source:{name:'Cadian Castellan',number:1,weapons:[{name:'Laspistol',number:1},{name:'Chainsword',number:1}]}}}}}});
for(const seat of [1,2] as const)test(`Tripwires enemy mover seat ${seat}: both distinct consecutive completed infantry Normal moves trigger the 8 inch bearer rule`,()=>{
 const defender=seatOther(seat);
 let state=applyAction(initial,[],defender,{type:'setRoster',armyFaction:'Astra Militarum',detachments:['Recon Element'],roster:structuredClone(caster)}).state;
 state=applyAction(state,[],seat,{type:'setRoster',roster:structuredClone(units)}).state;
 state={...state,firstPlayer:seat,active:seat,round:2,phase:1};
 const source=state.models!.find(m=>m.owner===defender)!,first=state.models!.find(m=>m.owner===seat&&m.unit==='First mover')!,second=state.models!.find(m=>m.owner===seat&&m.unit==='Second mover')!;
 assert.ok(hasModelRule(boardModelProfile(state,source)!, 'Tripwires'));
 source.position={x:10,y:10};first.position={x:18,y:10};second.position={x:18,y:14};
 const one=move(state,seat,first.id,16,10);
 legalComplete(one.state,seat+'-0');assert.deepEqual(one.tape,[5]);
 assert.match(one.label,/Tripwires/);assert.ok(one.state.tripwires?.[seat+'-0']);
 const two=move(one.state,seat,second.id,16,14);
 legalComplete(two.state,seat+'-1');
 console.log('TRIPWIRES_SOURCE_PROOF',JSON.stringify({seat,first:one.state.lastMovement,second:two.state.lastMovement,tapeFirst:one.tape,tapeSecond:two.tape,firstTripwires:one.state.tripwires,secondTripwires:two.state.tripwires,firstLabel:one.label,secondLabel:two.label}));
 assert.deepEqual(two.tape,[5]);
 assert.match(two.label,/Tripwires/);assert.ok(two.state.tripwires?.[seat+'-1']);
 assert.equal(two.state.tripwires?.[seat+'-0'],one.state.tripwires?.[seat+'-0']);
 assert.equal(two.state.lastMovement!.serial,one.state.lastMovement!.serial!+1);
 assert.equal(two.state.movementCompletionSerial,two.state.lastMovement!.serial);
});

for(const seat of [1,2] as const)test(`seat ${seat}: old snapshot serial migrates across ordinary recency clear, rejected move and no-op reaction cannot repeat effects`,()=>{
 const defender=seatOther(seat);
 let state=applyAction(initial,[],defender,{type:'setRoster',armyFaction:'Astra Militarum',detachments:['Recon Element'],roster:structuredClone(caster)}).state;
 state=applyAction(state,[],seat,{type:'setRoster',roster:structuredClone(units)}).state;
 state={...state,firstPlayer:seat,active:seat,round:2,phase:1};
 const source=state.models!.find(m=>m.owner===defender)!,first=state.models!.find(m=>m.owner===seat&&m.unit==='First mover')!,second=state.models!.find(m=>m.owner===seat&&m.unit==='Second mover')!;
 source.position={x:10,y:10};first.position={x:18,y:10};second.position={x:18,y:14};
 const one=move(state,seat,first.id,16,10);
 legalComplete(one.state,seat+'-0');assert.deepEqual(one.tape,[5]);
 const legacy=structuredClone(one.state);delete legacy.movementCompletionSerial;
 legacy.lastMovement!.serial=17;
 const before=structuredClone(legacy);
 assert.throws(()=>move(legacy,seat,first.id,15,10));
 assert.deepEqual(legacy,before);
 const tape:number[]=[];
 const unrelated=withCommandMatchRandom(tape,()=>withEvaluationSeed(1234,()=>applyAction(legacy,[],seat,{type:'roll',count:1})));
 assert.deepEqual(tape,[5]);assert.ok(!unrelated.state.lastMovement);assert.equal(unrelated.state.movementCompletionSerial,17);
 assert.doesNotMatch(unrelated.label,/Tripwires/);
 assert.deepEqual(unrelated.state.tripwires,one.state.tripwires);
 const roundtrip=snapshot.parse(unrelated.state);
 assert.equal(roundtrip.movementCompletionSerial,17);
 const two=move(roundtrip,seat,second.id,16,14);
 legalComplete(two.state,seat+'-1');assert.deepEqual(two.tape,[5]);
 assert.equal(two.state.lastMovement!.serial,18);assert.equal(two.state.movementCompletionSerial,18);
 assert.ok(two.state.tripwires?.[seat+'-1']);
});

for(const seat of [1,2] as const)test(`seat ${seat}: only valid completion advances safe counter, draft and phase change never create stale Tripwires`,()=>{
 const defender=seatOther(seat);
 let state=applyAction(initial,[],defender,{type:'setRoster',armyFaction:'Astra Militarum',detachments:['Recon Element'],roster:structuredClone(caster)}).state;
 state=applyAction(state,[],seat,{type:'setRoster',roster:structuredClone(units)}).state;
 state={...state,firstPlayer:seat,active:seat,round:2,phase:1};
 const source=state.models!.find(m=>m.owner===defender)!,first=state.models!.find(m=>m.owner===seat&&m.unit==='First mover')!,second=state.models!.find(m=>m.owner===seat&&m.unit==='Second mover')!;
 source.position={x:10,y:10};first.position={x:18,y:10};second.position={x:18,y:14};
 const one=move(state,seat,first.id,16,10);
 assert.deepEqual(one.tape,[5]);assert.equal(one.state.movementCompletionSerial,1);
 // Malformed snapshots fail closed, even if called directly outside the wire schema.
 for(const bad of [-1,Number.MAX_SAFE_INTEGER+1,1.5,null] as const){
  const invalid={...one.state,movementCompletionSerial:bad} as Snapshot,before=structuredClone(invalid);
  assert.equal(snapshot.safeParse(invalid).success,false);
  assert.throws(()=>move(invalid,seat,second.id,16,14),/счётчик завершённых перемещений/);
  assert.deepEqual(invalid,before);
 }
 for(const former of [-1,null] as const){
  const invalidLegacy={...one.state,lastMovement:{...one.state.lastMovement!,serial:former}} as Snapshot,beforeLegacy=structuredClone(invalidLegacy);
  assert.equal(snapshot.safeParse(invalidLegacy).success,false);
  assert.throws(()=>move(invalidLegacy,seat,second.id,16,14),/счётчик завершённых перемещений/);
  assert.deepEqual(invalidLegacy,beforeLegacy);
 }
 const overflow={...one.state,movementCompletionSerial:Number.MAX_SAFE_INTEGER},beforeOverflow=structuredClone(overflow);
 assert.equal(snapshot.safeParse(overflow).success,true);
 const tape:number[]=[];
 assert.throws(()=>withCommandMatchRandom(tape,()=>applyAction(overflow,[],seat,{type:'moveUnit',id:second.id,position:{x:16,y:14}})),/Исчерпан счётчик/);
 assert.deepEqual(overflow,beforeOverflow);assert.deepEqual(tape,[]);
 // A genuine incomplete singleton route consumes movement but no completion id.
 const draftTape:number[]=[];
 const draft=withCommandMatchRandom(draftTape,()=>applyAction(one.state,[],seat,{type:'placeModel',id:second.id,position:{x:17,y:14},continueMove:true}));
 assert.equal(draft.state.manualMovementDraft,seat+'-1');assert.equal(draft.state.movementCompletionSerial,1);
 assert.equal(draft.state.lastMovement,undefined);assert.deepEqual(draftTape,[]);assert.doesNotMatch(draft.label,/Tripwires/);
 const completionTape:number[]=[];
 const completed=withCommandMatchRandom(completionTape,()=>withEvaluationSeed(1234,()=>applyAction(draft.state,[],seat,{type:'checkUnit',id:second.id})));
 legalComplete(completed.state,seat+'-1');assert.equal(completed.state.movementCompletionSerial,2);assert.deepEqual(completionTape,[5]);
 // No actual new move in phase request/approval; the immediate record expires.
 const requested=applyAction(completed.state,[],seat,{type:'request'}).state;
 assert.equal(requested.movementCompletionSerial,2);assert.equal(requested.lastMovement,undefined);
 let advanced=requested;
 for(const actor of [defender,seat,defender] as const){
  if(advanced.phase!==1)break;
  advanced=applyAction(advanced,[],actor,{type:'approve'}).state;
  assert.equal(advanced.movementCompletionSerial,2);assert.equal(advanced.lastMovement,undefined);
 }
 assert.equal(advanced.phase,2);
});
