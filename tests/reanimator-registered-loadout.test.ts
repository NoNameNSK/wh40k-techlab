import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Canoptek Reanimator',faction='Necrons',beam='Atomiser beam',claws='Reanimator’s claws';
const row=(name:string,number:number,...weapons:{name:string,number:number}[])=>({name,number,weapons});
const w=(name:string,number=1)=>({name,number});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Reanimator canonical mandatory arms, bounded total multiplicity and idempotent registration',async()=>{
 for(const gear of [[],[w(beam)],[w(beam,2),w(claws)],[w(beam),w(beam),w(claws)]]){
  const [r]=await get(row(name,1,...gear)),m=r.models[0];
  assert.deepEqual(m.weapons!.map(w=>[w.name,w.count]),[[beam,2],[claws,1]]);
  assert.ok(m.rules!.includes('Feel No Pain 4+'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2)],[row(name,1),row(name,1)],[row('Lokhust Destroyer',1)], [row(name,1,w(beam,3))],[row(name,1,w(beam,2),w(beam))],[row(name,1,w(claws),w(claws))],[row(name,1,w('Gauss cannon'))]])await assert.rejects(get(...rows),/Reanimator/);
});
