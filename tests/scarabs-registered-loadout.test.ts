import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Canoptek Scarab Swarms',model='Canoptek Scarab Swarm',weapon='Feeder mandibles';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(points:number,...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Scarab Swarms keep legal physical numbers and supplied points, require one feeder mandible profile',async()=>{
 for(const n of [3,4,5,6]){
  const [r]=await get(n===3?40:80,row(model,n));assert.equal(r.models[0].count,n);assert.equal(r.points,n===3?40:80);assert.deepEqual(r.models[0].weapons!.map(w=>w.name),[weapon]);assert.equal(r.models[0].oc,0);assert.equal(r.models[0].weapons![0].attacks,6);assert.equal(r.models[0].weapons![0].hit,5);assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 const [r]=await get(80,row(name,2),row(model,4,weapon));assert.equal(r.models.length,2);assert.ok(r.models.every(m=>m.weapons?.length===1));
 for(const rows of [[row(model,2)],[row(model,7)],[row('Canoptek Wraith',3)],[row(model,3,weapon,weapon)],[row(model,3,'Gauss cannon')]])await assert.rejects(get(40,...rows),/Scarab/);
});
