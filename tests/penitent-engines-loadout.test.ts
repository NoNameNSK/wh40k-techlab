import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const unit='Penitent Engines',sis='Adepta Sororitas',f='Penitent flamers',b='Penitent buzz-blade',s='Penitent Flail',t='Twin penitent buzz-blades',l='Twin penitent flail';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{u:{name:unit,factionKeywords:[sis],models:{models:Object.fromEntries(rows.map((r,i)=>[i,r]))}}}}));
test('Penitent Engines restore mandatory physical equipment and canonical twin flail profile',async()=>{
 for(const [input,expected] of [[[],[f,t]],[[f],[f,t]],[[b],[f,b,s]],[[s],[f,b,s]],[[f,'Twin penitent flails'],[f,l]],[[f,t],[f,t]],[[f,b,s],[f,b,s]]] as const){
  const [u]=await get(row(unit,1,...input));
  assert.deepEqual(u.models[0].weapons?.map(w=>w.name),expected);
  assert.equal(u.models[0].unresolvedWeapons,undefined);
  assert.deepEqual(await enrichRegisteredRoster([u]),[u]);
 }
 const [grouped]=await get(row('Penitent Engine',2,f,t));assert.equal(grouped.models[0].count,2);assert.deepEqual(grouped.models[0].weapons?.map(w=>w.name),[f,t]);
});
test('Penitent Engines reject disallowed compositions, foreign, duplicate, and mixed exclusive options',async()=>{
 for(const rows of [[row(unit,3,f,t)],[row('Penitent Engine Officer',1,f,t)],[row(unit,1,f,t,'Thermal spear')],[row(unit,1,f,f,t)],[row(unit,1,f,t,b,s)],[row(unit,1,f,t,'Twin penitent flails')]])await assert.rejects(get(...rows),/Penitent Engines/);
});
