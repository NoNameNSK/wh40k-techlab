import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Monolith',arc='Gauss flux arc',ray='Death ray',whip='Particle whip',portal='Portal of exile';
const item=(name:string,number=1)=>({name,number});
const raw=(weapons:ReturnType<typeof item>[],model=name,number=1)=>({armyData:{unit:{name,points:420,factionKeywords:['Necrons'],models:{models:{0:{name:model,number,weapons,base:{shape:'hull',w:185,h:190}}}}}}});
test('Monolith restores the matching set of four corner guns and fixed whip/portal',async()=>{
 for(const weapons of [[],[item(arc)],[item(ray)],[item(arc,4),item(whip),item(portal)],[item(ray,4),item(whip),item(portal)],Array.from({length:4},()=>item(ray))]){
  const [p]=await prepareRoster(raw(weapons));
  const [r]=await enrichRegisteredRoster([p]),profile=r.models[0];
  const gun=weapons.some(w=>w.name===ray)?ray:arc;
  assert.deepEqual(profile.weapons?.map(w=>[w.name,w.count]),[[gun,4],[whip,1],[portal,1]]);
  assert.equal(profile.unresolvedWeapons,undefined);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
});
test('Monolith rejects overcount, mixed kit, duplicate fixed guns, foreign gear and model composition',async()=>{
 for(const input of [raw([item(arc,5)]),raw([item(ray,5)]),raw([item(arc,2),item(ray,2)]),raw([item(whip,2)]),raw([item(portal,2)]),raw([item('Doomsday cannon')]),raw([],name,2),raw([],'Necron Warrior')]){
  const p=await prepareRoster(input);await assert.rejects(enrichRegisteredRoster(p),/Monolith/);
 }
});
