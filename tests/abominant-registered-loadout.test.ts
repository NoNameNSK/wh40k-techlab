import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const gsc='Genestealer Cults',name='Abominant',gear='Power sledgehammer';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}});
test('Abominant registration restores fixed weapon and is idempotent',async()=>{
 for(const weapons of [[],[gear]]){
  const [r]=await enrichRegisteredRoster(await get(row(name,1,...weapons)));
  const [m]=r.models;assert.equal(r.models.length,1);assert.equal(m.count,1);
  assert.equal(m.name,name);assert.equal(m.unresolvedWeapons,undefined);
  assert.deepEqual(m.weapons?.map(w=>[w.name,w.count,w.range,w.attacks,w.hit,w.strength,w.ap,w.damage]),[[gear,1,null,4,3,12,-2,'D3+3']]);
  assert.ok(m.weapons![0].keywords?.some(x=>/^lance$/i.test(x)));
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
});
test('Abominant registration rejects illegal model count, roles, duplicate and foreign gear',async()=>{
 for(const rows of [[row(name,2,gear)],[row(name,1,gear),row(name,1,gear)],[row('Aberrant',1,gear)],[row(name,1,gear,gear)],[row(name,1,'Mining laser')],[row(name,1,gear,'Mining laser')]]){
  await assert.rejects(enrichRegisteredRoster(await get(...rows)),/Abominant/);
 }
});
