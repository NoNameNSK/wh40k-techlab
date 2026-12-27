import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Annihilation Barge', twin='Twin tesla destructor', gauss='Gauss cannon', tesla='Tesla cannon', melee='Armoured bulk';
const row=(name:string,count:number,...weapons:(string|[string,number])[])=>({name,number:count,weapons:weapons.map(item=>typeof item==='string'?{name:item,number:1}:{name:item[0],number:item[1]})});
// Explicit test envelope, not physical model dimensions.
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points:100,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i, /^Annihilation Barge$|^Catacomb Command Barge$/i.test(name) ? {...m,base:{shape:'hull',w:110,h:145}} : m]))}}}}));
test('Annihilation Barge restores its mandatory primary and melee kits, default or sole replacement secondary',async()=>{
 for(const items of [[],[melee],[twin],[gauss],[twin,gauss,melee],[tesla],[twin,tesla,melee]]){
  const [u]=await get(row(name,1,...items)),p=u.models[0];assert.equal(u.points,100);
  assert.deepEqual([p.movement,p.toughness,p.save,p.wounds,p.leadership,p.oc,p.invulnerable],[10,8,3,9,7,3,4]);
  assert.ok(p.keywords.includes('FRAME'));assert.ok(p.keywords.includes('FLY'));assert.ok(p.rules!.includes('Malevolent Arcing'));
  assert.deepEqual(p.weapons!.map(w=>w.name),[twin,items.includes(tesla)?tesla:gauss,melee]);
  assert.deepEqual(p.weapons!.map(w=>[w.count,w.range,w.attacks,w.hit,w.strength,w.ap,w.damage]),[[1,36,6,3,8,0,2],items.includes(tesla)?[1,24,4,3,6,0,1]:[1,24,3,3,5,-2,2],[1,null,3,4,6,0,1]]);
  assert.equal(p.unresolvedWeapons,undefined); assert.deepEqual(await enrichRegisteredRoster([u]),[u]);
 }
});
test('Annihilation Barge rejects wrong composition and foreign, duplicated or mutually exclusive physical kits',async()=>{
 for(const rows of [[row(name,2)],[row(name,1),row(name,1)],[row('Canoptek Wraith',1,melee)],
 [row(name,1,melee,melee)],[row(name,1,[melee,2])],[row(name,1,'Heat ray')],[row(name,1,gauss,tesla)],
 [row(name,1,[gauss,2])],[row(name,1,[tesla,2])],[row(name,1,[twin,2])],[row(name,1,twin,twin)]])
 await assert.rejects(get(...rows),/Annihilation Barge/);
});
