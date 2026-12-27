import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Biophagus',gsc='Genestealer Cults',gear=['Autopistol','Chemical vials','Injector goad'],familiar='Alchemicus Familiar';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Biophagus canonical mandatory weapons and Familiar survive registration and re-enrichment',async()=>{
 for(const w of [[],[gear[2]],[familiar],[...gear,familiar],[familiar,familiar]]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];
  assert.deepEqual(m.weapons!.map(w=>w.name),gear);assert.equal(m.rules!.filter(x=>x===familiar).length,1);
  assert.ok(m.rules!.includes('Support'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,...gear)],[row(name,1),row(name,1)],[row('Magus',1)],[row(name,1,gear[2],gear[2])],[row(name,1,'Mining laser')]])await assert.rejects(get(...rows),/Biophagus/);
});
