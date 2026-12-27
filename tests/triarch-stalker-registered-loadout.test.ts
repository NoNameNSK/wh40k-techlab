import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Triarch Stalker',melee='Stalker’s forelimbs',heat='Heat ray',dis='Heat ray – Dispersed',foc='Heat ray – Focused',part='Particle shredder',gauss='Heavy gauss cannon array';
const row=(name:string,count:number,...weapons:(string|[string,number])[])=>({name,number:count,weapons:weapons.map(item=>typeof item==='string'?{name:item,number:1}:{name:item[0],number:item[1]})});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points:110,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Triarch Stalker has one compulsory forelimbs and one physical ranged kit; normal Heat ray modes remain alternative',async()=>{
 for(const [wanted,items] of [[heat,[]],[heat,[melee]],[heat,[heat,melee]],[heat,[dis]],[heat,[foc]],[heat,[dis,foc,melee]],[part,[part]],[gauss,[gauss,melee]],[heat,["Stalker's forelimbs",'Heat ray - Focused']]] as [string,string[]][]){
  const [u]=await get(row(name,1,...items)),p=u.models[0];assert.equal(u.points,110);assert.equal(p.name,name);assert.equal(p.count,1);
  assert.deepEqual([p.movement,p.toughness,p.save,p.wounds,p.leadership,p.oc,p.invulnerable],[8,8,3,12,7,4,4]);
  assert.deepEqual(p.footprint,{shape:'hull',width:94,length:118});assert.ok(p.keywords.includes('FRAME'));
  assert.equal(p.weapons!.find(w=>w.name===melee)!.attacks,4);assert.equal(p.weapons!.find(w=>w.name===melee)!.damage,3);
  assert.deepEqual(p.weapons!.map(w=>w.name),wanted===heat?[dis,foc,melee]:[wanted,melee]);
  if(wanted===heat){assert.ok(p.weapons![0].modeGroup);assert.equal(p.weapons![0].modeGroup,p.weapons![1].modeGroup);assert.equal(p.weapons![0].count,1);assert.equal(p.weapons![1].count,1);}
  assert.equal(p.unresolvedWeapons,undefined);assert.deepEqual(await enrichRegisteredRoster([u]),[u]);
 }
});
test('Triarch Stalker rejects impossible composition, duplicated physical kits, replaced kit and foreign weapon',async()=>{
 for(const rows of [[row(name,2)],[row(name,1),row(name,1)],[row('Canoptek Wraith',1,melee)],
  [row(name,1,melee,melee)],[row(name,1,[melee,2])],[row(name,1,'Gauss cannon')],
  [row(name,1,heat,part)],[row(name,1,gauss,part)],[row(name,1,[gauss,2])],[row(name,1,foc,foc)],
  [row(name,1,heat,heat)],[row(name,1,heat,dis)],[row(name,1,[part,2])]])await assert.rejects(get(...rows),/Triarch Stalker/);
});
