import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Patriarch',claw='Patriarch’s claws';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Patriarch restores canonical compulsory claws and rejects invalid role and duplicates',async()=>{
 for(const w of [[],[claw],["Patriarch's claws"]]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),[claw]);assert.equal(m.weapons![0].damage,3);assert.equal(m.weapons![0].hit,2);assert.equal(m.invulnerable,4);
  assert.deepEqual(m.weapons![0].keywords,['Twin-linked','Devastating Wounds']);assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,claw)],[row(name,1),row(name,1)],[row('Magus',1)],[row(name,1,claw,claw)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Patriarch/);
});
