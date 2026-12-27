import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Nekrosor Ammentar',faction='Necrons',gear=['Enmitic disintegrators','Blade tail','Unmaker Gauntlet'],field='Nullstone Field Generator (Aura)',printed='Blade tail and whip coils';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Nekrosor canonical mandatory weapons and Nullstone rule, printed and catalogue aliases',async()=>{
 for(const w of [[],[gear[0]],[...gear,field],[gear[0],printed,gear[2],'Nullstone field generator']]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];
  assert.deepEqual(m.weapons!.map(w=>w.name),gear);assert.equal(m.rules!.filter(x=>x===field).length,1);
  assert.ok(m.weapons![1].keywords.includes('Extra Attacks'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,...gear)],[row(name,1),row(name,1)],[row('Lokhust Destroyer',1)],[row(name,1,gear[1],gear[1])],[row(name,1,gear[1],printed)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Nekrosor/);
});
