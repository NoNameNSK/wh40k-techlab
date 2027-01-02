import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,weaponProfileGroup} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster,enrichGdcRoster} from '../apps/server/roster.ts';
import {PracticeSimulator} from '../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';
const name='C’tan Shard of the Void Dragon',faction='Necrons',spear='Spear of the Void Dragon',ranged=spear+' – Ranged',sweep=spear+' – Sweep',strike=spear+' – Strike',tail='Canoptek tail blades',storm='Voltaic storm';
const fixed=[tail,ranged,sweep,strike,storm],row=(name:string,number:number,weapons:string[]=[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const payload=(models:ReturnType<typeof row>[])=>({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}});
const prepare=(...models:ReturnType<typeof row>[])=>prepareRoster(payload(models));
const registered=async(...models:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepare(...models));
test('actual published Void Dragon physical Spear expands all three modes, one ranged and two melee',async()=>{
 const [u]=await prepare(row(name,1,[tail,spear,storm]));
 assert.deepEqual(u.models[0].weapons?.map(w=>w.name).sort(),fixed.slice().sort());
 const weapons=u.models[0].weapons!;assert.equal(weapons.find(w=>w.name===ranged)?.range,12);assert.equal(weapons.find(w=>w.name===storm)?.range,18);
 assert.equal(weaponProfileGroup(weapons.find(w=>w.name===sweep)!),weaponProfileGroup(weapons.find(w=>w.name===strike)!));
 assert.notEqual(weaponProfileGroup(weapons.find(w=>w.name===ranged)!),weaponProfileGroup(weapons.find(w=>w.name===sweep)!));
 assert.ok(weapons.every(w=>w.count===1));
});
test('Void Dragon registration restores exactly mandatory profiles from actual omitted ranged mode, default and explicit full source in both seats',async()=>{
 const base=await loadPracticeScenario(),[u]=await prepare(row(name,1,fixed));
 const omitted=structuredClone(u);omitted.models[0].weapons=omitted.models[0].weapons!.filter(w=>w.name!==ranged);
 const [full]=await enrichRegisteredRoster([u]),[restored]=await enrichRegisteredRoster([omitted]),[defaults]=await registered(row(name,1));
 for(const x of [full,restored,defaults])assert.deepEqual(x.models[0].weapons?.map(w=>w.name),fixed);
 assert.deepEqual(restored.models[0].weapons,full.models[0].weapons);
 for(const seat of [1,2] as const){
  const sim=new PracticeSimulator(base.config,initial,1976401);
  const e=await sim.dispatch(seat,{type:'setRoster',roster:[omitted],armyFaction:faction},{human:true});
  assert.deepEqual(e.after.armies?.[seat]?.[0].models[0].weapons?.map(w=>w.name),fixed);
  assert.deepEqual(e.after.armies?.[seat]?.[0].models[0].weapons,full.models[0].weapons);
 }
});
test('Void Dragon malformed physical duplicates, wrong composition and foreign profile reject without changing other cards',async()=>{
 for(const models of [[row(name,2)],[row(name,1),row(name,1)],[row('Canoptek Wraith',1)],[row(name,1,[spear,spear])],[row(name,1,[ranged,ranged])],[row(name,1,[spear,ranged])],[row(name,1,['Heat ray'])]]){
  await assert.rejects(()=>registered(...models),/Void Dragon/);
 }
 const other=await prepareRoster({armyData:{unit:{name:'Canoptek Doomstalker',factionKeywords:[faction],models:{models:{m:{name:'Canoptek Doomstalker',number:1,weapons:[]}}}}}});const [control]=await enrichRegisteredRoster(other);
 assert.deepEqual(control.models[0].weapons?.map(w=>w.name),['Doomsday blaster','Twin gauss flayer','Doomstalker limbs']);
});

test('Void Dragon ranged profile remains separate through active formation re-enrichment and reveal in both seats',async()=>{
 const [u]=await prepare(row(name,1,[tail,spear,storm]));
 const separate=(weapons:NonNullable<typeof u.models[0]['weapons']>)=>{
  const r=weapons.find(w=>w.name===ranged)!,s=weapons.find(w=>w.name===sweep)!,t=weapons.find(w=>w.name===strike)!;
  assert.equal(weaponProfileGroup(s),weaponProfileGroup(t));assert.notEqual(weaponProfileGroup(r),weaponProfileGroup(s));
 };
 separate(u.models[0].weapons!);
 const stale=structuredClone(u);stale.models[0].weapons!.find(w=>w.name===ranged)!.modeGroup=stale.models[0].weapons!.find(w=>w.name===sweep)!.modeGroup;
 for(const preferGdc of [false,true]){const [restored]=await enrichGdcRoster([stale],preferGdc);separate(restored.models[0].weapons!);}
 const base=await loadPracticeScenario(),sim=new PracticeSimulator({...base.config,missionPack:undefined,layouts:[]},initial,1976401);
 for(const seat of [1,2] as const){const e=await sim.dispatch(seat,{type:'setRoster',roster:[u],armyFaction:faction},{human:true});separate(e.after.armies![seat]![0].models[0].weapons!);}
 await sim.dispatch(1,{type:'rollSides'},{human:true});await sim.dispatch(sim.snapshot().setup!.sideWinner,{type:'chooseRole',role:'defender'},{human:true});
 for(const seat of [1,2] as const){const e=await sim.dispatch(seat,{type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit:1000}},{human:true});separate(e.after.armies![seat]![0].models[0].weapons!);}
 const final=sim.snapshot();assert.ok(final.setup?.formations);for(const seat of [1,2] as const)separate(final.armies![seat]![0].models[0].weapons!);
});
