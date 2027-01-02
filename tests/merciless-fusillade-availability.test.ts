import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,openingRosterStratagemOptions,rosterStratagemTargets,rosterStratagemPayments,movementPhaseKey,
 attackBoostWeaponGrant,attackBoostRollEffects,chaosPackPartners,baseDistance,boardModelProfile,type Seat,type Snapshot} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';

const load=async(name:string,faction:string,points:number,weapons:string[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],points,
 models:{models:{0:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}}));
const rule='Merciless Fusillade';
async function fixture(seat:Seat){
 const enemy=seat===1?2:1;
 const ck=await load('Knight Ruinator','Chaos Knights',325,['Darkflame lance','Terrorpulse missiles','Fellbore']);
 const nec=await load('Canoptek Doomstalker','Necrons',125,['Doomsday blaster','Twin gauss flayer','Doomstalker limbs']);
 let s=applyAction(initial,[],seat,{type:'setRoster',roster:ck,armyFaction:'Chaos Knights',detachments:['Helhunt Lance']}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:nec,armyFaction:'Necrons'}).state;
 s={...s,firstPlayer:seat,active:seat,round:2,phase:2,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},
 scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}}};
 s.phaseOpening=movementPhaseKey(s);
 const source=s.models!.find(m=>m.owner===seat)!,target=s.models!.find(m=>m.owner===enemy)!;
 source.position={x:10,y:20};target.position={x:45,y:20};source.angle=target.angle=0;
 return {s,source,target,enemy};
}

test('registered Merciless Fusillade is absent without a legal opponent and actual shooting phase can advance, both seats',async()=>{
 for(const seat of [1,2] as const){
  const {s,source,target,enemy}=await fixture(seat);
  // Both actual Knight ranged profiles are 18 inches, far target is outside.
  assert.deepEqual(boardModelProfile(s,source)!.weapons!.filter(w=>w.range!==null).map(w=>w.range),[18,18]);
  assert.deepEqual(rosterStratagemTargets(s,seat,rule,true),[]);
  assert.ok(!openingRosterStratagemOptions(s,seat).some(o=>o.rule===rule));
  assert.throws(()=>applyAction(s,[],seat,{type:'useRosterStratagem',rule,units:[seat+'-0'],enemyTarget:enemy+'-0'}));
  const ended=applyAction(s,[],seat,{type:'request'}).state;
  assert.equal(ended.pending?.type,'transition');assert.equal(ended.scores?.[seat]?.cp,3);
  const offboard=structuredClone(s);offboard.models!.find(m=>m.id===target.id)!.position=null;
  assert.ok(!openingRosterStratagemOptions(offboard,seat).some(o=>o.rule===rule));
  const dead=structuredClone(s);const victim=dead.models!.find(m=>m.id===target.id)!;victim.position={x:24,y:20};victim.wounds=0;
  assert.ok(!openingRosterStratagemOptions(dead,seat).some(o=>o.rule===rule));
 }
});

test('registered Merciless Fusillade still offers payable exact target and applies native sustained hits, both seats',async()=>{
 for(const seat of [1,2] as const){
  const {s,source,target,enemy}=await fixture(seat);target.position={x:24,y:20};
  const option=openingRosterStratagemOptions(s,seat).find(o=>o.rule===rule);
  assert.ok(option);assert.deepEqual(option.targets.map(t=>t.unit),[seat+'-0']);
  assert.deepEqual(option.targets[0].enemyTargets?.map(t=>t.unit),[enemy+'-0']);
  const payment=rosterStratagemPayments(s,seat,[seat+'-0'],rule)[0];assert.ok(payment);
  assert.throws(()=>applyAction(s,[],seat,{type:'request'}),/Merciless Fusillade/);
  assert.throws(()=>applyAction(s,[],seat,{type:'useRosterStratagem',rule,units:[seat+'-0'],enemyTarget:seat+'-0'}));
  const paid=applyAction(s,[],seat,{type:'useRosterStratagem',rule,units:[seat+'-0'],enemyTarget:enemy+'-0',discount:payment.discount}).state;
  assert.equal(paid.scores?.[seat]?.cp,2);
  assert.equal(attackBoostWeaponGrant(paid,source,false,[target])?.sustainedHits,1);
  assert.ok(!openingRosterStratagemOptions(paid,seat).some(o=>o.rule===rule));
  const decline=applyAction(s,[],seat,{type:'declineOpeningRosterStratagem',rule}).state;
  assert.equal(decline.scores?.[seat]?.cp,3);assert.ok(!openingRosterStratagemOptions(decline,seat).some(o=>o.rule===rule));
 }
});

async function hungryFixture(seat:Seat,partner:boolean){
 const enemy=seat===1?2:1;
 const ck=await load('War Dog Stalker','Chaos Knights',135,['Avenger chaincannon','Diabolus heavy stubber','Slaughterclaw']);
 const nec=await load('Canoptek Doomstalker','Necrons',125,['Doomsday blaster','Twin gauss flayer','Doomstalker limbs']);
 let s=applyAction(initial,[],seat,{type:'setRoster',roster:partner?[ck[0],structuredClone(ck[0])]:ck,armyFaction:'Chaos Knights',detachments:['Houndpack Lance']}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:nec,armyFaction:'Necrons'}).state;
 s={...s,firstPlayer:seat,active:seat,round:2,phase:4,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},
 scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}}};
 s.phaseOpening=movementPhaseKey(s);
 const own=s.models!.filter(m=>m.owner===seat),target=s.models!.find(m=>m.owner===enemy)!;
 own[0].position={x:20,y:20};target.position={x:24.2,y:20};own[0].angle=target.angle=0;
 if(partner){own[1].position={x:28.4,y:20};own[1].angle=0;}
 assert.ok(baseDistance(own[0],target)<1);
 return {s,own,target,enemy};
}

test('registered Hungry for Combat needs a jointly eligible War Dog partner; no partner means no opening offer, both seats',async()=>{
 for(const seat of [1,2] as const){
  const rule='Hungry for Combat',{s,own,target,enemy}=await hungryFixture(seat,false);
  assert.deepEqual(chaosPackPartners(s,seat,seat+'-0',enemy+'-0'),[]);
  assert.deepEqual(rosterStratagemTargets(s,seat,rule,true),[]);
  assert.ok(!openingRosterStratagemOptions(s,seat).some(o=>o.rule===rule));
  assert.throws(()=>applyAction(s,[],seat,{type:'useRosterStratagem',rule,units:[seat+'-0'],enemyTarget:enemy+'-0'}));
  // A real compulsory fight movement can proceed without a phantom
  // stratagem prompt; it does not modify the player's CP.
  const moved=applyAction(s,[],seat,{type:'passFightMovement',step:'pileIn'}).state;
  assert.ok(moved.fightMovement?.pileIn.passes.includes(seat));assert.equal(moved.scores?.[seat]?.cp,3);
 }
});

test('registered Hungry for Combat still offers and applies to shared enemy with valid real War Dog partner, both seats',async()=>{
 for(const seat of [1,2] as const){
  const rule='Hungry for Combat',{s,own,target,enemy}=await hungryFixture(seat,true);
  assert.deepEqual(chaosPackPartners(s,seat,seat+'-0',enemy+'-0').map(p=>p.unit),[seat+'-1']);
  const option=openingRosterStratagemOptions(s,seat).find(o=>o.rule===rule);
  assert.ok(option);assert.deepEqual(option.targets.find(t=>t.unit===seat+'-0')?.enemyTargets?.map(t=>t.unit),[enemy+'-0']);
  const payment=rosterStratagemPayments(s,seat,[seat+'-0'],rule)[0];assert.ok(payment);
  const use={type:'useRosterStratagem' as const,rule:rule as 'Hungry for Combat',units:[seat+'-0'],beneficiaries:[seat+'-1'],enemyTarget:enemy+'-0',discount:payment.discount};
  assert.throws(()=>applyAction(s,[],seat,{...use,beneficiaries:[]}));
  const far=structuredClone(s);far.models!.find(m=>m.id===own[1].id)!.position={x:55,y:20};
  assert.ok(!openingRosterStratagemOptions(far,seat).some(o=>o.rule===rule));
  assert.throws(()=>applyAction(far,[],seat,use));
  const paid=applyAction(s,[],seat,use).state;
  assert.equal(paid.scores?.[seat]?.cp,2);
  const weapon=boardModelProfile(paid,own[1])!.weapons!.find(w=>w.range===null)!;
  assert.equal(attackBoostRollEffects(paid,own[1],[target],weapon)?.criticalHit,5);
 }
});
