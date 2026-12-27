import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Canoptek Macrocytes',gun='Gauss scalpel',tesla='Tesla caster',atom='Atomiser beam',claw='Claws',mand='Accelerator Mandible',projector='Nanoscarab Projector';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Macrocytes legal five and exact physical loadout, including paired projector and mandible',async()=>{
 for(const w of [[],[gun],[claw],[tesla,claw]]){
  const [r]=await get(row(name,5,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),[w.includes(tesla)?tesla:gun,claw]);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const together of [[atom,projector,claw],[projector],[atom]]){
  const [r]=await get(row(name,3,gun,claw),row(name,1,...together),row(name,1,mand));
  assert.deepEqual(r.models[1].weapons!.map(w=>w.name),[atom,claw]);assert.deepEqual(r.models[2].weapons!.map(w=>w.name),[claw]);assert.ok(r.models[2].rules!.includes(mand));
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,4)],[row(name,6)],[row('Canoptek Wraith',5)],[row(name,5,gun,tesla)],[row(name,5,gun,gun)],[row(name,5,claw,claw)],[row(name,3),row(name,2,atom)],[row(name,3),row(name,2,mand)],[row(name,4),row(name,1,mand,gun)],[row(name,4),row(name,1,mand,atom)],[row(name,4),row(name,1,atom,projector,projector)],[row(name,4),row(name,1,mand,mand)],[row(name,5,'Gauss cannon')]])await assert.rejects(get(...rows),/Macrocytes/);
});
