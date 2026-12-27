import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, rosterEnhancementBudget, standardBattleSizes, type Roster, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

const orks='Orks',mad='Madcap Meks',mek='Big Mek with Shokk Attack Gun',mega='Big Mek in Mega Armour';
const runt='Enhanced Runt-maw (Upgrade)',shokka='Temperamental Shokka (Upgrade)',master='Mekwaaagh! Mastermind';
const row=(name:string,...weapons:string[])=>({name,number:1,weapons:weapons.map(name=>({name,number:1}))});
async function card(name:string,enhancements:string[]):Promise<Roster[number]> {
  const model = name===mek?row(name,'Shokk Attack Gun','Big Mek’s Toolz'):row(name,'Kustom Mega-blasta','Power Klaw');
  return (await prepareRoster({armyData:{card:{name,factionKeywords:[orks],enhancements,models:{models:{0:model}}}}}))[0];
}
const form=(pointLimit?:number,override?:string)=>({type:'declareFormation' as const,formation:{reserves:[],passengers:[],pointLimit,override}});
const init=async(owner:Seat,units:Roster)=>{
 const rival:Seat=owner===1?2:1;
 let s=applyAction(initial,[],owner,{type:'setRoster',roster:units,armyFaction:orks,detachments:[mad]}).state;
 s=applyAction(s,[],rival,{type:'setRoster',roster:[await card(mek,[])],armyFaction:orks,detachments:[mad]}).state;
 return {...s,setup:{sideWinner:owner,defender:owner,ready:[]}} as Snapshot;
};

test('Core 25.03 counts second/third identical Upgrade as one slot without removing purchases',async()=>{
 const trio=await Promise.all([card(mek,[runt]),card(mek,[runt]),card(mega,[master])]);
 assert.equal(rosterEnhancementBudget(trio),2);
 assert.equal(trio.flatMap(u=>u.enhancements??[]).length,3);
 const twoDifferent=await Promise.all([card(mek,[runt]),card(mek,[shokka]),card(mega,[master])]);
 assert.equal(rosterEnhancementBudget(twoDifferent),3);
 assert.equal(standardBattleSizes.find(s=>s.points===1000)?.enhancementLimit,2);
 assert.equal(standardBattleSizes.find(s=>s.points===2000)?.enhancementLimit,4);
});

test('Core 25.03 rejects three distinct enhancements on Incursion, permits repeats and preserves explicit override',async()=>{
 const bad=await Promise.all([card(mek,[runt]),card(mek,[shokka]),card(mega,[master])]);
 const repeat=await Promise.all([card(mek,[runt]),card(mek,[runt]),card(mega,[master])]);
 for(const owner of [1,2] as const){
  const s=await init(owner,bad);
  assert.throws(()=>applyAction(s,[],owner,form(1000)),/Лимит улучшений.*3 из 2/);
  assert.equal(applyAction(s,[],owner,form(1000,'agreed custom exception')).state.setup?.privateFormations?.[owner]?.override,'agreed custom exception');
  const legal=await init(owner,repeat);
  assert.deepEqual(applyAction(legal,[],owner,form(1000)).state.setup?.declared,[owner]);
 }
});

test('Core 25.03 rechecks a sealed roster when its opponent sets format and inherits the first seat format',async()=>{
 const bad=await Promise.all([card(mek,[runt]),card(mek,[shokka]),card(mega,[master])]);
 for(const owner of [1,2] as const){
  const rival:Seat=owner===1?2:1,s=await init(owner,bad);
  const sealed=applyAction(s,[],owner,form()).state;
  assert.throws(()=>applyAction(sealed,[],rival,form(1000)),/Лимит улучшений.*3 из 2/);
  const fixed=applyAction(s,[],rival,form(1000)).state;
  assert.throws(()=>applyAction(fixed,[],owner,form()),/Лимит улучшений.*3 из 2/);
 }
});
