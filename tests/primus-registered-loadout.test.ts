import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Primus',gun='Scoped needle pistol',sword='Cult bonesword',claw='Toxin injector claw',fixed=[gun,sword,claw];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Primus restores three mandatory weapons and rejects invalid composition and duplicates',async()=>{
 for(const w of [[],[gun],[sword],[claw],fixed]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),fixed);
  assert.deepEqual(m.weapons!.map(w=>w.damage),['D3',1,'D3']);assert.equal(m.invulnerable,5);
  assert.ok(m.rules!.includes('Cult Demagogue'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,gun)],[row(name,1),row(name,1)],[row('Magus',1)],[row(name,1,gun,gun)],[row(name,1,claw,claw)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Primus/);
});
