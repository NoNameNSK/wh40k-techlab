import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {declaredChargeModifiers} from '../apps/server/charge-modifiers.ts';
import {initial,chargeLimit,chargePenaltyTotal,chargeForSelectedTargets,gravInhibitorChargeTargets,chargeTargetsAfterRoll,cpTurn,snapshot,command,type Seat,type Snapshot} from '@techlab/protocol';
const gear=(name:string,number=1)=>({name,number});const stocks=['Pulse carbine','Pulse pistol','Close combat weapon'].map(x=>gear(x));
const raw=(drone=1,where:'leader'|'ordinary'='leader',conflict?:string,unit='Pathfinder Team')=>({armyData:{unit:{name:unit,points:85,keywords:['T’AU EMPIRE','INFANTRY'],models:{models:{leader:{name:'Pathfinder Shas’ui',number:1,weapons:[...stocks,gear('Shield Drone'),gear('Gun Drone'),...(conflict?[gear(conflict)]:[]),...(drone&&where==='leader'?[gear('Grav-inhibitor Drone',drone)]:[])]},ordinary:{name:'Pathfinder',number:9,weapons:[...stocks,...(drone&&where==='ordinary'?[gear('Grav-inhibitor Drone',drone)]:[])]}}}}}});
const reco=await prepareRoster(raw());const plain=await prepareRoster(raw(0));
const fix=(defender:Seat, withDrone=true, second=false, secondHasDrone=false)=>{
 const active=(3-defender) as Seat, enemy={name:'Synthetic charging infantry',models:[{...plain[0].models[0],name:'Charging Infantry',count:1,keywords:['INFANTRY'],rules:[],wargear:undefined,unresolvedWeapons:undefined,shieldDrones:undefined}]};
 let s=applyAction(initial,[],defender,{type:'setRoster',roster:[(withDrone?reco:plain)[0],...(second?[(secondHasDrone?reco:plain)[0]]:[])]}).state;
 s=applyAction(s,[],active,{type:'setRoster',roster:[enemy]}).state;
 s={...s,firstPlayer:active,active,phase:3,round:1,scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}},models:s.models!.map(m=>({...m,position:null}))};
 const attacker=s.models!.find(m=>m.owner===active)!;attacker.position={x:11.3,y:20};
 for (const [index,unit] of [0,1].entries()) {let n=0;for(const m of s.models!.filter(m=>m.id.startsWith(`${defender}-${unit}-`))){m.position={x:20+1.1*(n%3),y:20+index*5+1.1*Math.floor(n/3)};n++;}}
 const target=`${defender}-0`;return{s,active,defender,attacker,target,charger:`${active}-0`,leader:s.models!.find(m=>m.id===`${defender}-0-0-0`)!};
};
const roll=(f:ReturnType<typeof fix>,targets=[f.target],dice:[number,number]=[4,4])=>withRecordedMatchRandom(dice,()=>applyAction(f.s,[],f.active,{type:'rollCharge',id:f.attacker.id,targets})).state;
test('exact source gear is typed, no unresolved or phantom weapon, source reprepare idempotent, shields preserved',async()=>{
 assert.equal(reco[0].models[0].gravInhibitorDrone,true);assert.equal(reco[0].models[0].shieldDrones,1);assert.equal(reco[0].models[0].wounds,1);assert.ok(!reco[0].models[0].unresolvedWeapons?.length);assert.ok(!reco[0].models[0].weapons?.some(w=>w.name==='Grav-inhibitor Drone'));assert.ok(reco[0].models[0].weapons?.some(w=>w.name.startsWith('Gun Drone')));
 const wire=command.shape.action.parse({type:'setRoster',roster:reco});assert.equal(wire.type==='setRoster'&&wire.roster[0].models[0].gravInhibitorDrone,true);
 assert.deepEqual(await prepareRoster(reco),reco);assert.equal(plain[0].models[0].gravInhibitorDrone,undefined);
 for(const [n,w,c,u] of [[2,'leader',undefined,'Pathfinder Team'],[1,'ordinary',undefined,'Pathfinder Team'],[1,'leader','Recon Drone','Pathfinder Team'],[1,'leader','Pulse Accelerator Drone','Pathfinder Team'],[1,'leader',undefined,'Strike Team']] as const)await assert.rejects(prepareRoster(raw(n,w,c,u)),/Grav-inhibitor Drone/);
 const malformed=raw();const item=malformed.armyData.unit.models.models.leader.weapons.at(-1)!;Object.assign(item,{count:2});await assert.rejects(prepareRoster(malformed),/Grav-inhibitor Drone/);
 const forge=structuredClone(reco);forge[0].models[0].gravInhibitorDrone=undefined;forge[0].models[1].gravInhibitorDrone=true;
 assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:forge}),/Grav-inhibitor Drone/);assert.throws(()=>applyAction(initial,[],2,{type:'setRoster',roster:[{...reco[0],name:'Strike Team'}]}),/Grav-inhibitor Drone/);
 const duplicate=structuredClone(reco);duplicate[0].models.push(duplicate[0].models[0]);assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:duplicate}),/Grav-inhibitor Drone/);
 for(const altered of [{keywords:['INFANTRY','ADEPTUS ASTARTES']},{sourceUnit:'Strike Team'},{wargear:['Grav-inhibitor Drone']},{rules:['Pulse Accelerator Drone']},{count:2}]){
  const invalid=structuredClone(reco);Object.assign(invalid[0].models[0],altered);assert.throws(()=>applyAction(initial,[],2,{type:'setRoster',roster:invalid}),/Grav-inhibitor Drone/);
 }
 const fake=structuredClone(plain);fake[0].models[0].rules=['Grav-inhibitor Drone'];assert.equal(fake[0].models[0].gravInhibitorDrone,undefined);
 assert.doesNotThrow(()=>applyAction(initial,[],1,{type:'setRoster',roster:fake}));
});
for(const defender of [1,2] as const){
 test(`seat${defender} authority real declaration [4,4] now fails, plain succeeds; reroll preserves selection`,()=>{
  const f=fix(defender);assert.equal(f.leader.wounds,2);assert.equal(declaredChargeModifiers(f.s,f.active,[f.attacker],[f.target]).gravInhibitorTargets?.[0],f.target);
  const state=roll(f);const c=state.charges![f.charger];assert.deepEqual(c.gravInhibitorTargets,[f.target]);assert.equal(chargeLimit(c),6);assert.equal(c.failed,true);assert.deepEqual(snapshot.parse(state).charges![f.charger].gravInhibitorTargets,[f.target]);
  const control=fix(defender,false);const original=roll(control).charges![control.charger];assert.equal(chargeLimit(original),8);assert.equal(original.failed,undefined);assert.equal(original.gravInhibitorTargets,undefined);
  state.models!.find(m=>m.id===f.leader.id)!.wounds=0;
  const rerolled=withRecordedMatchRandom([6,6],()=>applyAction(state,[],f.active,{type:'rerollCharge',id:f.attacker.id})).state.charges![f.charger];assert.equal(chargeLimit(rerolled),10);assert.equal(rerolled.failed,undefined);assert.deepEqual(rerolled.gravInhibitorTargets,[f.target]);
 });
 test(`seat${defender} living target, dead/offboard/unselected/foreign and multiple targets`,()=>{
  const f=fix(defender,true,true);const second=`${defender}-1`;
  assert.deepEqual(gravInhibitorChargeTargets(f.s,f.attacker,[f.target,second,f.target,f.charger]),[f.target]);assert.equal(gravInhibitorChargeTargets(f.s,f.attacker,[second]),undefined);
  const both=roll(f,[f.target,second],[6,6]).charges![f.charger];assert.deepEqual(both.gravInhibitorTargets,[f.target]);assert.equal(chargeLimit(both),10);
  const plainOnly=roll(f,[second],[6,6]).charges![f.charger];assert.equal(chargeLimit(plainOnly),12);
  const two=fix(defender,true,true,true);const bothDrones=roll(two,[two.target,second],[6,6]).charges![two.charger];assert.deepEqual(bothDrones.gravInhibitorTargets,[two.target,second]);assert.equal(chargeLimit(bothDrones),10);
  f.leader.wounds=0;assert.equal(gravInhibitorChargeTargets(f.s,f.attacker,[f.target]),undefined);assert.equal(chargeLimit(roll(f,[f.target],[6,6]).charges![f.charger]),12);
  f.leader.wounds=2;f.leader.position=null;assert.equal(gravInhibitorChargeTargets(f.s,f.attacker,[f.target]),undefined);
 });
 test(`seat${defender} actual post-roll target choice recomputes; retained prior selection survives bearer death`,()=>{
  const f=fix(defender,true,true);const second=`${defender}-1`;
  const state=roll(f,[],[6,6]);const c=state.charges![f.charger];assert.equal(c.gravInhibitorTargets,undefined);
  const selected=applyAction(state,[],f.active,{type:'chooseChargeTargets',id:f.attacker.id,targets:[f.target]}).state;
  assert.deepEqual(selected.charges![f.charger].gravInhibitorTargets,[f.target]);assert.equal(chargeLimit(selected.charges![f.charger]),10);
  selected.models!.find(m=>m.id===f.leader.id)!.wounds=0;
  assert.equal(chargeLimit(chargeForSelectedTargets(selected,f.attacker,selected.charges![f.charger],[f.target])),10);
  const switched=applyAction(selected,[],f.active,{type:'chooseChargeTargets',id:f.attacker.id,targets:[second]}).state;
  assert.equal(switched.charges![f.charger].gravInhibitorTargets,undefined);assert.equal(chargeLimit(switched.charges![f.charger]),12);
  assert.equal(chargeLimit(chargeForSelectedTargets(switched,f.attacker,switched.charges![f.charger],[f.target])),12);
 });
 test(`seat${defender} Heroic Intervention target rule actual countercharge`,()=>{
  const f=fix(defender);const acting=f.active;f.s.active=defender;f.s.firstPlayer=defender;f.s.pending={type:'transition',approvals:[],reaction:acting};f.attacker.position={x:14.8,y:20};
  f.s.charges={[f.target]:{phase:`1:${defender}:3`,moved:true,successful:true,target:`${acting}-1`,dice:[3,3]}};
  const state=withRecordedMatchRandom([3,3],()=>applyAction(f.s,[],acting,{type:'rollCountercharge',id:f.attacker.id,mode:'defend',targets:[f.target]})).state;
  assert.deepEqual(state.charges![f.charger].gravInhibitorTargets,[f.target]);assert.equal(chargeLimit(state.charges![f.charger]),4);assert.equal(state.scores?.[acting]?.cp,2);
 });
}
test('noncumulative arithmetic with existing penalties/rune and all-modifier-ignore',()=>{
 const f=fix(1), c=roll(f,[f.target],[6,6]).charges![f.charger];for(const p of [undefined,1,2,3])for(const rune of [undefined,true] as const){const x={...c,penalty:p,runesOfFortune:rune};assert.equal(chargePenaltyTotal(x),Math.max((p??0)+(rune?2:0),2));assert.equal(chargeLimit(x),12-Math.max((p??0)+(rune?2:0),2));const no={...x,gravInhibitorTargets:undefined};assert.equal(chargeLimit(no),12-(p??0)-(rune?2:0));}
 f.s.rosterStratagemEffects={['Inexorable:'+f.charger]:String(cpTurn(f.s))};assert.equal(gravInhibitorChargeTargets(f.s,f.attacker,[f.target]),undefined);
});
for(const defender of [1,2] as const)test(`seat${defender} actual Photon Grenades paid window combines with drone without stacking; selection retained`,()=>{
 const f=fix(defender);f.s.rosterDetachments={[defender]:['Kauyon']};f.s.externalForcedMorale={[f.active]:true};
 // The extra known existing −1 is independently additive with Photon; drone cannot stack.
 f.s.neocapacitorPenalty={[f.charger]:cpTurn(f.s)};
 const offer=applyAction(f.s,[],f.active,{type:'rollCharge',id:f.attacker.id,targets:[f.target]}).state;
 assert.ok(offer.pendingChargeDeclaration);assert.deepEqual(offer.gravInhibitorSelections?.[f.charger]?.targets,[f.target]);assert.deepEqual(snapshot.parse(offer).gravInhibitorSelections?.[f.charger]?.targets,[f.target]);
 // Synthetic casualty strictly after legal target selection; unit still has nine living models.
 offer.models!.find(m=>m.id===f.leader.id)!.wounds=0;
 const paid=applyAction(offer,[],defender,{type:'useRosterStratagem',rule:'Photon Grenades',units:[f.target]}).state;
 assert.equal(paid.scores?.[defender]?.cp,2);assert.equal(paid.forcedMoraleWindow?.rule,'Photon Grenades');
 const resolved=withRecordedMatchRandom([6,6,6],()=>applyAction(paid,[],f.active,{type:'resolveForcedMorale',dice:[4,4]})).state;
 const charge=resolved.charges![f.charger];assert.equal(charge.penalty,3);assert.deepEqual(charge.gravInhibitorTargets,[f.target]);assert.equal(chargePenaltyTotal(charge),3);assert.equal(chargeLimit(charge),9);assert.equal(resolved.gravInhibitorSelections,undefined);
});

test('raw Grav aliases and malformed explicit quantities are checked before lossy weapon union/array catch',async()=>{
 const replace=(entry:unknown)=>{const data=raw();const ws=data.armyData.unit.models.models.leader.weapons;ws[ws.length-1]=entry as typeof ws[number];return data;};
 for(const name of ['Grav-inhibitor Drone','Grav‑inhibitor Drone','Grav–inhibitor Drone','Grav—inhibitor Drone','Grav−inhibitor Drone']){
  for(const key of ['number','count'])for(const invalid of [0,1.5,'2','1',101,2,null,undefined,-1]){
   await assert.rejects(prepareRoster(replace({name,[key]:invalid})),/Grav-inhibitor Drone/);
  }
  for(const valid of [{name},{name,number:1},{name,count:1},{name,number:1,count:1}]){
   const got=await prepareRoster(replace(valid));assert.equal(got[0].models[0].gravInhibitorDrone,true);
   assert.ok(got[0].models[0].weapons?.some(w=>w.name==='Pulse carbine'));assert.ok(got[0].models[0].weapons?.some(w=>w.name.startsWith('Gun Drone')));assert.equal(got[0].models[0].shieldDrones,1);assert.ok(!got[0].models[0].unresolvedWeapons?.length);
  }
  for(const invalid of [{name,number:1,count:2},{name,number:2,count:1},{name,number:1,count:null},{name,count:1,range:24,attacks:1,hit:3,strength:4,ap:0,damage:1,keywords:[]},{name,number:1,attacks:1},name,{name:{en:name},number:1}])await assert.rejects(prepareRoster(replace(invalid)),/Grav-inhibitor Drone/);
 }
 const duplicate=raw();duplicate.armyData.unit.models.models.leader.weapons.push(gear('Grav‑inhibitor Drone'));
 await assert.rejects(prepareRoster(duplicate),/Grav-inhibitor Drone/);
 const invalidOther=raw();invalidOther.armyData.unit.models.models.leader.weapons.push(gear('Pulse pistol',0));
 await assert.rejects(prepareRoster(invalidOther),/Grav-inhibitor Drone/);
 const typed=structuredClone(reco);typed[0].models[0].wargear=['Grav‑inhibitor Drone'];await assert.rejects(prepareRoster(typed),/Grav-inhibitor Drone/);assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:typed}),/Grav-inhibitor Drone/);
 const untyped=structuredClone(plain);untyped[0].models[0].unresolvedWeapons=['Grav‑inhibitor Drone'];await assert.rejects(prepareRoster(untyped),/Grav-inhibitor Drone/);assert.throws(()=>applyAction(initial,[],2,{type:'setRoster',roster:untyped}),/Grav-inhibitor Drone/);
 const fake=structuredClone(plain);fake[0].models[0].weapons!.push({...fake[0].models[0].weapons![0],name:'Grav‑inhibitor Drone'});await assert.rejects(prepareRoster(fake),/Grav-inhibitor Drone/);assert.throws(()=>applyAction(initial,[],2,{type:'setRoster',roster:fake}),/Grav-inhibitor Drone/);
 assert.deepEqual(await prepareRoster(reco),reco);assert.deepEqual(await prepareRoster(plain),plain);
});
