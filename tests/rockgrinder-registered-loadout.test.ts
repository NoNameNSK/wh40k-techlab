import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Goliath Rockgrinder',laser='Heavy mining laser',inc='Clearance incinerator',seismic='Heavy seismic cannon',fixed=['Heavy stubber','Drilldozer blade','Demolition charge cache'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Rockgrinder restores mandatory equipment and exactly one chosen/default primary',async()=>{
 for(const [w,selected] of [[[],laser],[[fixed[0]],laser],[[laser],laser],[[inc],inc],[[seismic],seismic],[[inc,...fixed],inc],[[seismic,...fixed],seismic]] as [string[],string][]){
  const [r]=await get(row(name,1,...w));assert.deepEqual(r.models[0].weapons!.map(w=>w.name),[selected,...fixed]);
  assert.equal(r.models[0].transport?.capacity,6);assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,laser)],[row(name,1),row(name,1)],[row('Goliath Truck',1)],[row(name,1,laser,laser)],[row(name,1,fixed[0],fixed[0])],[row(name,1,laser,inc)],[row(name,1,inc,seismic)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Goliath Rockgrinder/);
});
