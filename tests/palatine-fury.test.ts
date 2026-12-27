import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,boardModelProfile,automaticWeaponAbilities, type Roster} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
const sis='Adepta Sororitas';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(name:string,...ms:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{u:{name,factionKeywords:[sis],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}));
test('Real Palatine Fury of the Righteous grants melee and ranged Lethal Hits only in its originally joined unit',async()=>{
 const b=await get('Battle Sisters Squad',row('Sister Superior',1,'Bolt pistol','Boltgun','Close combat weapon'),row('Battle Sister',9,'Bolt pistol','Boltgun','Close combat weapon')),h=await get('Palatine',row('Palatine',1,'Bolt pistol','Palatine blade'));
 const joined:Roster=[b[0],{...h[0],attachedTo:0},b[0]];
 for(const seat of [1,2] as const){
  const st=applyAction(initial,[],seat,{type:'setRoster',roster:joined,armyFaction:sis,detachments:['Hallowed Martyrs']}).state;
  const group=st.models!.filter(m=>m.owner===seat&&m.id.startsWith(seat+'-0-'));const body=group.find(m=>m.name!=='Palatine')!,hero=group.find(m=>m.name==='Palatine')!;
  const other=st.models!.find(m=>m.owner===seat&&!m.id.startsWith(seat+'-0-'))!;
  const lethal=(m:typeof hero)=>boardModelProfile(st,m)!.weapons!.every(w=>automaticWeaponAbilities(w)?.lethalHits);
  assert.equal(lethal(body),true);assert.equal(lethal(hero),true);assert.equal(lethal(other),false);
  for(const m of group.filter(m=>m!==hero)){m.wounds=0;m.position=null;}assert.equal(lethal(hero),true);
  hero.wounds=0;body.wounds=1;assert.equal(lethal(body),false);
  const solo=applyAction(initial,[],seat,{type:'setRoster',roster:h,armyFaction:sis,detachments:['Hallowed Martyrs']}).state;
  assert.ok(boardModelProfile(solo,solo.models![0])!.weapons!.every(w=>!automaticWeaponAbilities(w)?.lethalHits));
 }
});
