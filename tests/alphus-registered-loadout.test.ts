import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const alph='Jackal Alphus',fixed=['Autopistol','Cult sniper rifle','Close combat weapon'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const resolve=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{card:{name:alph,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Jackal Alphus fixed loadout and own profile is restored and idempotent',async()=>{
 for(const weapons of [[],[fixed[1]],fixed]){
  const r=await resolve(row(alph,1,...weapons));const m=r[0].models[0];
  assert.deepEqual(m.weapons?.map(x=>x.name),fixed);assert.equal(m.weapons?.[1].damage,3);
  assert.deepEqual((await enrichRegisteredRoster(r))[0].models[0].weapons,m.weapons);
  assert.deepEqual(r[0].attachmentTargets,{datasheets:['atalan jackals'],allKeywords:[]});
 }
});
test('Jackal Alphus rejects illegal composition and gear',async()=>{
 for(const rows of [[row(alph,2,...fixed)],[row(alph,1,...fixed),row(alph,1,...fixed)],[row('Atalan Jackal',1,...fixed)],[row(alph,1,...fixed,fixed[1])],[row(alph,1,...fixed,'Mining laser')]]){
  await assert.rejects(()=>resolve(...rows),/Jackal Alphus/);
 }
});
