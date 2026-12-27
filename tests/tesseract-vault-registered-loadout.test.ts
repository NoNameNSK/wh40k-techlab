import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Tesseract Vault',gun='Tesla spheres',singular='Tesla sphere',bulk='Armoured bulk';
const item=(name:string,number=1)=>({name,number});
const raw=(weapons:ReturnType<typeof item>[],model=name,number=1)=>({armyData:{unit:{name,points:465,factionKeywords:['Necrons'],models:{models:{0:{name:model,number,weapons,base:{shape:'hull',w:210,h:225}}}}}}});
test('Tesseract Vault resolves official singular alias and restores mandatory four plus one physical profiles',async()=>{
 for(const weapons of [[],[item(singular)],[item(singular,4),item(bulk)],[item(gun,4),item(bulk)],Array.from({length:4},()=>item(singular)),[item(singular,4),item('Time’s Arrow'),item('Cosmic Fire')]]){
  const [p]=await prepareRoster(raw(weapons));
  if(weapons.some(w=>w.name===singular))assert.ok(p.models[0].weapons?.some(w=>w.name===gun));
  const [r]=await enrichRegisteredRoster([p]),profile=r.models[0];
  assert.deepEqual(profile.weapons?.map(w=>[w.name,w.count]),[[gun,4],[bulk,1]]);
  assert.equal(profile.unresolvedWeapons,undefined);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
});
test('Tesseract Vault denies overcount, duplicate melee, foreign gear and model composition',async()=>{
 for(const input of [raw([item(singular,5)]),raw([item(bulk,2)]),raw([item('Doomsday cannon')]),raw([],name,2),raw([],'Necron Warrior')]){
  const p=await prepareRoster(input);await assert.rejects(enrichRegisteredRoster(p),/Tesseract Vault/);
 }
});
