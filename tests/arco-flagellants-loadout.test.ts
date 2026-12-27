import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const unit='Arco-flagellants',sis='Adepta Sororitas',f='Arco-flails';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{u:{name:unit,factionKeywords:[sis],models:{models:Object.fromEntries(rows.map((r,i)=>[i,r]))}}}}));
test('Arco-flagellants restore mandatory Arco-flails for all models including omitted entries',async()=>{
 for(const rows of [[row(unit,3)],[row(unit,10,f)],[row('Arco-flagellant',4,f)],[row(unit,2,f),row(unit,1)]]){
  const [u]=await get(...rows);
  assert.equal(u.models.reduce((n,m)=>n+m.count,0),rows.reduce((n,m)=>n+m.number,0));
  for(const m of u.models){assert.deepEqual(m.weapons?.map(w=>[w.name,w.count]),[[f,1]]);assert.equal(m.unresolvedWeapons,undefined);}
  assert.deepEqual(await enrichRegisteredRoster([u]),[u]);
 }
});
test('Arco-flagellants reject illegal counts, invented models, foreign weapons and duplicate physical flails',async()=>{
 for(const rows of [[row(unit,2,f)],[row(unit,11,f)],[row('Arco-flagellant Officer',3,f)],[row(unit,3,f,'Thermal spear')],[row(unit,3,f,f)]])await assert.rejects(get(...rows),/Arco-flagellants/);
});
