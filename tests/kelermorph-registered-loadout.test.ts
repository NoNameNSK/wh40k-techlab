import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Kelermorph',gsc='Genestealer Cults',gear=['Liberator autostubs','Close combat weapon'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Kelermorph receives exactly one of each fixed weapon at registration',async()=>{
 for(const w of [[],[gear[1]],gear]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];
  assert.deepEqual(m.weapons!.map(w=>w.name),gear);
  assert.ok(m.rules!.includes('Lone Operative'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,...gear)],[row(name,1),row(name,1)],[row('Nexos',1)],[row(name,1,gear[1],gear[1])],[row(name,1,'Mining laser')]])await assert.rejects(get(...rows),/Kelermorph/);
});
