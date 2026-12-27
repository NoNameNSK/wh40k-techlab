import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const gsc='Genestealer Cults',ab='Aberrant',hy='Aberrant Hypermorph',gear='Aberrant weapons';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>prepareRoster({armyData:{unit:{name:'Aberrants',factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}});
test('Aberrants registration restores fixed weapons and is idempotent on legal 5/6/10',async()=>{
 for(const n of [4,5,9]){
  const input=await get(row(hy,1),row(ab,n,...(n===5?[gear]:[])));
  const [r]=await enrichRegisteredRoster(input);
  assert.equal(r.models.reduce((sum,m)=>sum+m.count,0),n+1);
  assert.equal(r.models[0].name,hy);
  for(const m of r.models){
   assert.deepEqual(m.weapons?.map(w=>[w.name,w.count,w.range,w.attacks,w.hit,w.strength,w.ap,w.damage,w.keywords]),[[gear,1,null,4,3,7,-2,2,['Lance']]]);
   assert.equal(m.unresolvedWeapons,undefined);
  }
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
});
test('Aberrants registration rejects wrong composition, duplicate and foreign fixed gear',async()=>{
 for(const rows of [[row(ab,5,gear)],[row(hy,2,gear),row(ab,4,gear)],[row(hy,1),row(ab,3)],[row(hy,1),row(ab,10)],[row(hy,1),row('Acolyte Hybrid',4)],[row(hy,1,gear,gear),row(ab,4,gear)],[row(hy,1,'Mining laser'),row(ab,4,gear)]]){
  const r=await get(...rows);await assert.rejects(enrichRegisteredRoster(r),/Aberrants/);
 }
});
