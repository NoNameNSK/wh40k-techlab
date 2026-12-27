import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Sanctus',dagger='Sanctus bio-dagger',rifle='Cult sniper rifle',melee='Close combat weapon';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Sanctus registers the default dagger or complete rifle replacement, idempotently',async()=>{
 for(const w of [[],[dagger],[rifle],[melee],[rifle,melee]]){
   const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),w.includes(rifle)||w.includes(melee)?[rifle,melee]:[dagger]);
   assert.ok(m.rules!.includes('Cloaked Assassin'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,dagger)],[row(name,1),row(name,1)],[row('Nexos',1)],[row(name,1,dagger,rifle)],[row(name,1,dagger,melee)],[row(name,1,dagger,dagger)],[row(name,1,'Mining laser')]])await assert.rejects(get(...rows),/Sanctus/);
});
