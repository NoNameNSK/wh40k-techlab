import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Overlord with Translocation Shroud',blade='Overlord’s blade',orb='Resurrection Orb';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Shroud Overlord registers exactly the fixed blade and Orb, including apostrophe alias',async()=>{
 for(const w of [[],[orb],[blade],[blade,orb],["Overlord's blade",orb]]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];assert.equal(m.resurrectionOrb,true);assert.deepEqual(m.weapons!.map(w=>w.name),[blade]);
  assert.equal(m.weapons![0].range,null);assert.ok(m.rules!.includes('Translocation Shroud'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,blade)],[row(name,1),row(name,1)],[row('Lokhust Destroyer',1)],[row(name,1,blade,blade)],[row(name,1,orb,orb)],[row(name,1,'Voidscythe')]])await assert.rejects(get(...rows),/Overlord with Translocation Shroud/);
});
