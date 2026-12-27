import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const name='Sammael',faction='Dark Angels',weapons=['Bolt Pistol','Master-crafted Plasma Cannon','Twin Storm Bolter','The Raven Sword'];
const raw=async(n:number,model:string,gear:string[])=>prepareRoster({armyData:{u:{name,factionKeywords:[faction],models:{models:{m:{name:model,number:n,weapons:gear.map(name=>({name,number:1}))}}}}}});
test('Sammael restores the complete fixed card kit for omitted or partial import',async()=>{
 for(const gear of [[],['Twin Storm Bolter'],weapons]){
  const [u]=await enrichRegisteredRoster(await raw(1,name,gear));
  assert.deepEqual(u.models[0].weapons?.map(w=>w.name),weapons);
  const [again]=await enrichRegisteredRoster([u]);assert.deepEqual(again.models[0].weapons,u.models[0].weapons);
 }
});
test('Sammael rejects bad composition, wrong role, foreign and duplicate equipment',async()=>{
 for(const [n,m,g] of [[2,name,weapons],[1,'Sammael Bodyguard',weapons],[1,name,[...weapons,'Thermal spear']],[1,name,[...weapons,'Twin Storm Bolter']]] as const)
  await assert.rejects(async()=>enrichRegisteredRoster(await raw(n,m,[...g])),/Sammael/);
});
