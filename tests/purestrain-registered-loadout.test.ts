import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Purestrain Genestealers',model='Purestrain Genestealer',claw='Cult claws and talons';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(points:number,...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Purestrain preserves actual valid sizes, supplied points and compulsory melee, rejects invalid compositions',async()=>{
 for(const n of [5,6,7,8,9,10]){
  const [r]=await get(n===5?80:150,row(model,n));assert.equal(r.models[0].count,n);assert.equal(r.points,n===5?80:150);assert.deepEqual(r.models[0].weapons!.map(w=>w.name),[claw]);assert.equal(r.models[0].weapons![0].damage,1);assert.equal(r.models[0].invulnerable,5);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 const [mixed]=await get(80,row(model,2),row(name,3,claw));assert.equal(mixed.models.reduce((n,m)=>n+m.count,0),5);assert.ok(mixed.models.every(m=>m.weapons?.length===1));
 for(const rows of [[row(model,4)],[row(model,11)],[row('Hybrid Metamorph',5)],[row(model,5,claw,claw)],[row(model,5,'Gauss cannon')]])await assert.rejects(get(80,...rows),/Purestrain/);
});
