import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Seraptek Heavy Construct',sing='Singularity generator',syn='Synaptic obliterator',trans='Transdimensional projector',
 limb='Titanic forelimbs',sweep=limb+' – Sweep',strike=limb+' – Strike';
const item=(name:string,number=1)=>({name,number});
const raw=(weapons:ReturnType<typeof item>[],model=name,number=1)=>({armyData:{unit:{name,points:540,factionKeywords:['Necrons'],models:{models:{0:{name:model,number,weapons,base:{shape:'hull',w:227,h:296}}}}}}});
test('Seraptek restores complete matching physical weapon package and both exclusive melee modes',async()=>{
 for(const weapons of [[],[item(sing)], [item(sing,2),item(limb)],[item(sing,2),item(sweep),item(strike)],
  [item(syn)],[item(trans)],[item(syn,2),item(trans,2),item(limb)]]){
  const input=await prepareRoster(raw(weapons)),[r]=await enrichRegisteredRoster(input),profile=r.models[0];
  const alternate=weapons.some(x=>[syn,trans].includes(x.name));
  assert.deepEqual(profile.weapons?.map(w=>[w.name,w.count]),alternate?[[syn,2],[trans,2],[sweep,1],[strike,1]]:[[sing,2],[sweep,1],[strike,1]]);
  assert.equal(profile.unresolvedWeapons,undefined);
  const modes=profile.weapons!.slice(-2);assert.ok(modes[0].modeGroup);assert.equal(modes[0].modeGroup,modes[1].modeGroup);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
});
test('Seraptek rejects mixed ranged set, overcount, duplicate physical limb, other gear or model',async()=>{
 for(const input of [raw([item(sing),item(syn)]),raw([item(sing),item(trans)]),raw([item(sing,3)]),
  raw([item(syn,3)]),raw([item(trans,3)]),raw([item(limb,2)]),raw([item(sweep,2),item(strike)]),
  raw([item('Doomsday cannon')]),raw([],name,2),raw([],'Necron Warrior')]){
  const p=await prepareRoster(input);await assert.rejects(enrichRegisteredRoster(p),/Seraptek/);
 }
});
