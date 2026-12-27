import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, gscUnitEnhancement, boardModelProfile} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const gsc='Genestealer Cults',sm='Adeptus Astartes',hoa='Xenocreed Congregation';
const names=['Gene-sire’s Reliquant','Denunciator of Tyrants','Deeds that Speak to the Masses','Incendiary Inspiration'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await enrichRegisteredRoster(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}})))[0];
test('Xenocreed Congregation standard enhancements must belong to one eligible Character in selected detachment, not a bodyguard or duplicate',async()=>{
 const p=await card('Primus',gsc,row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw'));
 const a=await card('Acolyte Hybrids with Autopistols',gsc,row('Acolyte Leader',1,'Autopistol','Cult claws and knife'),row('Acolyte Hybrid',4,'Autopistol','Cult claws and knife'));
 const sanctus=await card('Sanctus',gsc,row('Sanctus',1,'Sanctus bio-dagger'));
 const t=await card('Techmarine',sm,row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'));
 for(const rule of names){
  const attached=applyAction(initial,[],1,{type:'setRoster',roster:[a,{...p,attachedTo:0,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}).state;
  assert.equal(attached.models?.length,6);
  assert.equal(gscUnitEnhancement(attached,'1-0',hoa,rule,['MAGUS','PRIMUS','ACOLYTE ICONWARD']),true);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...sanctus,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...a,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...p,enhancements:[rule]}],armyFaction:gsc,detachments:['Host of Ascension']}),/Xenocreed Congregation/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...t,enhancements:[rule]}],armyFaction:sm,detachments:[hoa]}),/улучшение/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...p,enhancements:[rule]},{...p,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
 }
 assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...p,enhancements:names.slice(0,2)}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
});
