import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Goliath Truck',fixed=['Twin autocannon','Heavy stubber','Demolition charge cache','Armoured hull'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Goliath Truck restores four mandatory profiles and rejects duplicate or invalid components',async()=>{
 for(const w of [[],[fixed[0]],[fixed[1]],[fixed[2]],fixed]){const [r]=await get(row(name,1,...w));assert.deepEqual(r.models[0].weapons!.map(w=>w.name),fixed);assert.equal(r.models[0].transport?.capacity,12);assert.deepEqual(await enrichRegisteredRoster([r]),[r]);}
 for(const rows of [[row(name,2,fixed[0])],[row(name,1),row(name,1)],[row('Goliath Rockgrinder',1)],[row(name,1,fixed[0],fixed[0])],[row(name,1,fixed[2],fixed[2])],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Goliath Truck/);
});
