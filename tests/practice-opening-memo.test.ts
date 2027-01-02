import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,movementPhaseKey,openingRosterStratagemOptions,type Seat,type Snapshot} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction,previewOpeningRosterOptions,withPracticeOpeningRosterMemo} from '../apps/server/match.ts';
import {generateCandidates,decisionOwners} from '../apps/server/practice/candidates.ts';

const rule='Merciless Fusillade';
const load=async(name:string,faction:string,points:number,weapons:string[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],points,
models:{models:{0:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}}));
async function stateFor(seat:Seat):Promise<Snapshot>{
 const enemy=seat===1?2:1;
 const ck=await load('Knight Ruinator','Chaos Knights',325,['Darkflame lance','Terrorpulse missiles','Fellbore']);
 const nec=await load('Canoptek Doomstalker','Necrons',125,['Doomsday blaster','Twin gauss flayer','Doomstalker limbs']);
 let s=applyAction(initial,[],seat,{type:'setRoster',roster:ck,armyFaction:'Chaos Knights',detachments:['Helhunt Lance']}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:nec,armyFaction:'Necrons'}).state;
 s={...s,firstPlayer:seat,active:seat,round:2,phase:2,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}}};
 s.phaseOpening=movementPhaseKey(s);
 const a=s.models!.find(m=>m.owner===seat)!,b=s.models!.find(m=>m.owner===enemy)!;
 a.position={x:10,y:20};b.position={x:45,y:20};
 return s;
}
test('opening cache cannot hide real mandatory offer after any state/actor mutation or returned-option edit, both seats',async()=>{
 for(const seat of [1,2] as const){
  const s=await stateFor(seat),enemy=seat===1?2:1,target=s.models!.find(m=>m.owner===enemy)!;
  const far=structuredClone(s);
  withPracticeOpeningRosterMemo(s,()=>{
   assert.deepEqual(previewOpeningRosterOptions(s,seat),[]);
   // Success is reusable only for the exact byte-identical state.
   assert.equal(applyAction(s,[],seat,{type:'request'}).state.pending?.type,'transition');
   assert.equal(applyAction(s,[],seat,{type:'request'}).state.pending?.type,'transition');
   // Exact same object identity is insufficient: moving the target
   // creates a different snapshot and actual opening offer.
   target.position={x:24,y:20};
   assert.ok(previewOpeningRosterOptions(s,seat).some(o=>o.rule===rule));
   assert.deepEqual(previewOpeningRosterOptions(s,enemy),openingRosterStratagemOptions(s,enemy));
   assert.throws(()=>applyAction(s,[],seat,{type:'request'}),/Merciless Fusillade/);
   const resolved=applyAction(s,[],seat,{type:'declineOpeningRosterStratagem',rule}).state;
   assert.deepEqual(previewOpeningRosterOptions(resolved,seat),[]);
   assert.equal(applyAction(resolved,[],seat,{type:'request'}).state.pending?.type,'transition');
   const equal=structuredClone(far);
   assert.deepEqual(previewOpeningRosterOptions(equal,seat),[]);
  });
  // A new decision on the now-positive source must not inherit the
  // previous decision's cache. Caller can mutate its own returned copy.
  const positive=structuredClone(s);
  withPracticeOpeningRosterMemo(s,()=>{
   const offers=previewOpeningRosterOptions(s,seat);
   assert.ok(offers.some(o=>o.rule===rule));
   offers.length=0;
   assert.ok(previewOpeningRosterOptions(s,seat).some(o=>o.rule===rule));
   assert.throws(()=>applyAction(s,[],seat,{type:'request'}),/Merciless Fusillade/);
   assert.deepEqual(decisionOwners(s),[seat]);
   const choices=generateCandidates(s,seat);
   assert.ok(choices.some(c=>c.action.type==='declineOpeningRosterStratagem'&&c.action.rule===rule));
   assert.ok(choices.every(c=>c.action.type==='declineOpeningRosterStratagem'||c.action.type==='useRosterStratagem'));
   assert.deepEqual(generateCandidates(s,enemy),[]);
   const poor=structuredClone(s);poor.scores![seat].cp=0;
   assert.deepEqual(previewOpeningRosterOptions(poor,seat),openingRosterStratagemOptions(poor,seat));
  });
  assert.deepEqual(s,positive);
  assert.throws(()=>withPracticeOpeningRosterMemo(s,()=>{previewOpeningRosterOptions(s,seat);throw Error('controlled scope exit');}),/controlled scope exit/);
  // Outside the scope, authoritative validation still recomputes and denies.
  assert.throws(()=>applyAction(s,[],seat,{type:'request'}),/Merciless Fusillade/);
 }
});
