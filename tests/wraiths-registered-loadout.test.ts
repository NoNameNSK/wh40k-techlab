import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Canoptek Wraiths',model='Canoptek Wraith',claw='Vicious claws',whip='Whip coils',gun='Particle caster',beam='Transdimensional beamer';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(points:number,...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Wraiths preserve all legal sizes and points, enforce exclusive physical weapon slots and default claws',async()=>{
 for(const n of [3,4,5,6]){
  const [r]=await get(n===3?95:220,row(model,n,gun));assert.equal(r.models[0].count,n);assert.equal(r.points,n===3?95:220);assert.deepEqual(r.models[0].weapons!.map(w=>w.name),[gun,claw]);assert.equal(r.models[0].weapons![1].damage,2);assert.equal(r.models[0].invulnerable,4);assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 const [mixed]=await get(220,row(model,2),row(name,2,whip,beam));assert.deepEqual(mixed.models.map(m=>m.weapons!.map(w=>w.name)),[[claw],[beam,whip]]);assert.equal(mixed.models[1].weapons![0].damage,3);
 for(const rows of [[row(model,2)],[row(model,7)],[row('Canoptek Macrocyte',3)],[row(model,3,claw,claw)],[row(model,3,claw,whip)],[row(model,3,gun,beam)],[row(model,3,gun,gun)],[row(model,3,'Gauss cannon')]])await assert.rejects(get(95,...rows),/Wraiths/);
});
