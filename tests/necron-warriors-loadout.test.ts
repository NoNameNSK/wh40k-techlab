import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Necron Warriors',model='Necron Warrior',faction='Necrons',flayer='Gauss flayer',reaper='Gauss reaper',claws='Close combat weapon';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('ordinary Necron Warriors canonical exclusive ranged choice and mandatory melee',async()=>{
 for(const rows of [[row(model,10)],[row(model,11,reaper)],[row(name,20,flayer,claws)],[row(model,6,flayer),row(model,4,reaper,claws)]]){
  const [r]=await get(...rows);
  assert.deepEqual(r.models.map(m=>m.weapons!.map(w=>[w.name,w.count])),rows.map(m=>[[m.weapons.some(w=>w.name===reaper)?reaper:flayer,1],[claws,1]]));
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(model,9)],[row(model,21)],[row('Immortal',10)],[row(model,9),row('Immortal',1)],[row(model,10,flayer,flayer)],[row(model,10,flayer,reaper)],[row(model,10,claws,claws)],[row(model,10,'Gauss cannon')]])await assert.rejects(get(...rows),/Necron Warriors/);
});
