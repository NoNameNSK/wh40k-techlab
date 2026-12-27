import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Catacomb Command Barge', gauss='Gauss cannon',tesla='Tesla cannon',staff='Staff of light',fire='Staff of light – Ranged',fight='Staff of light – Melee',blade='Overlord’s blade',orb='Resurrection Orb';
const row=(name:string,count:number,...weapons:(string|[string,number])[])=>({name,number:count,weapons:weapons.map(item=>typeof item==='string'?{name:item,number:1}:{name:item[0],number:item[1]})});
// Explicit test envelope, not physical model dimensions.
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points:120,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i, /^Annihilation Barge$|^Catacomb Command Barge$/i.test(name) ? {...m,base:{shape:'hull',w:110,h:145}} : m]))}}}}));
test('Catacomb Command Barge restores the two independent physical kits and optional Orb',async()=>{
 for(const items of [[],[staff],[gauss],[fire],[fight],[gauss,fire,fight],[gauss,staff],[tesla],[blade],[tesla,blade],[orb],[gauss,staff,orb],[tesla,blade,orb]]){
  const [u]=await get(row(name,1,...items)),p=u.models[0];assert.equal(u.points,120);
  assert.deepEqual([p.movement,p.toughness,p.save,p.wounds,p.leadership,p.oc,p.invulnerable],[10,8,3,9,6,3,4]);
  for(const rule of ['Carrier Wave','Advanced Quantum Shielding','Strategic Commander','Deadly Demise 1','Reanimation Protocols']) assert.ok(p.rules!.includes(rule));
  assert.deepEqual(p.weapons!.map(w=>w.name),[items.includes(tesla)?tesla:gauss,...(items.includes(blade)?[blade]:[fire,fight])]);
  assert.equal(!!p.resurrectionOrb,items.includes(orb));
  assert.equal(p.unresolvedWeapons,undefined);assert.deepEqual(await enrichRegisteredRoster([u]),[u]);
 }
});
test('Catacomb Command Barge rejects wrong composition, foreign, duplicated, or mutually exclusive kits',async()=>{
 for(const rows of [[row(name,2)],[row(name,1),row(name,1)],[row('Canoptek Wraith',1,gauss,staff)],
 [row(name,1,gauss,tesla)],[row(name,1,staff,blade)],[row(name,1,fire,blade)],[row(name,1,staff,fire)],
 [row(name,1,[gauss,2])],[row(name,1,tesla,tesla)],[row(name,1,[blade,2])],[row(name,1,staff,staff)],[row(name,1,[staff,2])],
 [row(name,1,fire,fire)],[row(name,1,[orb,2])],[row(name,1,orb,orb)],[row(name,1,'Heat ray')]])
 await assert.rejects(get(...rows),/Catacomb Command Barge/);
});
