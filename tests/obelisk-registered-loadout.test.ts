import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Obelisk',tesla='Tesla sphere',bulk='Armoured bulk';
const item=(name:string,number=1)=>({name,number});
const raw=(weapons:ReturnType<typeof item>[],model=name,number=1)=>({armyData:{unit:{name,points:280,factionKeywords:['Necrons'],models:{models:{0:{name:model,number,weapons,base:{shape:'hull',w:155,h:160}}}}}}});
test('Obelisk restores the four compulsory Tesla spheres and Armoured bulk',async()=>{
 for(const weapons of [[],[item(tesla)],[item(tesla,4),item(bulk)],Array.from({length:4},()=>item(tesla))]){
  const input=await prepareRoster(raw(weapons));
  const [r]=await enrichRegisteredRoster(input),profile=r.models[0];
  assert.deepEqual(profile.weapons?.map(w=>[w.name,w.count]),[[tesla,4],[bulk,1]]);
  assert.equal(profile.unresolvedWeapons,undefined);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
});
test('Obelisk rejects overcount, duplicate bulk, foreign gear and model composition',async()=>{
 for(const input of [raw([item(tesla,5)]),raw([item(bulk,2)]),raw([item('Doomsday cannon')]),raw([],name,2),raw([],'Necron Warrior')]){
  const p=await prepareRoster(input);await assert.rejects(enrichRegisteredRoster(p),/Obelisk/);
 }
});
