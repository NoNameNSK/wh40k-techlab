import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Locus',gsc='Genestealer Cults',blade='Locus blades';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Locus registers only the single mandatory blade profile, with correct model and idempotency',async()=>{
 for(const w of [[],[blade]]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),[blade]);assert.equal(m.weapons![0].count,1);assert.ok(m.rules!.includes('Support'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,blade)],[row(name,1),row(name,1)],[row('Magus',1)],[row(name,1,blade,blade)],[row(name,1,blade,'Mining laser')]])await assert.rejects(get(...rows),/Locus/);
});
