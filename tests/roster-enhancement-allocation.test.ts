import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, rosterEnhancementAllocationIssue, rosterAttachmentIssue, type Roster } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';
import { attachImportedLeaders } from '../apps/web/imported-leaders.ts';

const ork='Orks', mek='Big Mek with Shokk Attack Gun', master='Mekwaaagh! Mastermind', runt='Enhanced Runt-maw (Upgrade)', shokka='Temperamental Shokka (Upgrade)', madcap='Madcap Meks';
const gsc='Genestealer Cults', xeno='Xenocult Masses', mag='Magus', neo='Neophyte Hybrids', inspired='Inspired to Greatness', disguise='Devious Disguises (Upgrade)';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
async function card(name:string,faction:string,ms:ReturnType<typeof row>[],enhancements:string[]=[]):Promise<Roster[number]> {
  return (await prepareRoster({armyData:{card:{name,factionKeywords:[faction],enhancements,models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
}
const meks=(e:string[])=>card(mek,ork,[row(mek,1,'Shokk Attack Gun','Big Mek’s Toolz')],e);
const neos=(e:string[])=>card(neo,gsc,[row('Neophyte Leader',1,'Autopistol','Hybrid firearm','Close combat weapon'),row('Neophyte Hybrid',9,'Autopistol','Hybrid firearm','Close combat weapon')],e);
const magi=(e:string[])=>card(mag,gsc,[row(mag,1,'Autopistol','Force stave')],e);
const register=(roster:Roster,faction:string,detachment:string)=>
 applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:faction,detachments:[detachment]}).state;

test('Core 25.04 rejects multiple original enhancements regardless of type, order or repetition',async()=>{
 for(const e of [[master,runt],[runt,master],[runt,shokka],[runt,runt]]) {
   const u=await meks(e);
   assert.match(rosterEnhancementAllocationIssue([u])!,/только одно/);
   assert.throws(()=>register([u],ork,madcap),/только одно/);
 }
 for(const e of [[master],[runt],[shokka],[]]) assert.equal(register([await meks(e)],ork,madcap).armies?.[1]?.[0].enhancements?.length??0,e.length);
});

test('Core 25.04 rejects duplicate ordinary powers, permits three identical Upgrade purchases and rejects four',async()=>{
 const ordinary=await meks([master]),upgrade=await meks([runt]);
 const variant={...ordinary,enhancements:[master.toLowerCase()]};
 assert.throws(()=>register([ordinary,variant],ork,madcap),/только одно такое/);
 assert.equal(register([ordinary,upgrade],ork,madcap).armies?.[1]?.length,2);
 assert.equal(register([upgrade,upgrade,upgrade],ork,madcap).armies?.[1]?.length,3);
 assert.throws(()=>register([upgrade,upgrade,upgrade,upgrade],ork,madcap),/максимум три/);
 assert.match(rosterEnhancementAllocationIssue([upgrade,{...upgrade,enhancements:['Enhanced Runt-maw']}])!,/только одно такое/);
});

test('Core 25.04 counts all attached components and UI will not auto-attach a second enhanced unit',async()=>{
 const body=await neos([disguise]),leader=await magi([inspired]);
 assert.match(rosterAttachmentIssue(leader,body)!,/только одно/);
 assert.equal(attachImportedLeaders([body,leader])[1].attachedTo,undefined);
 assert.throws(()=>register([body,{...leader,attachedTo:0}],gsc,xeno),/присоединённый отряд/);
 const a=register([body,{...leader,enhancements:[],attachedTo:0}],gsc,xeno);
 const b=register([{...body,enhancements:[]},{...leader,attachedTo:0}],gsc,xeno);
 assert.deepEqual(a.armies?.[1]?.[0].enhancements,[disguise]);
 assert.deepEqual(b.armies?.[1]?.[0].enhancements,[inspired]);
 const c=register([body,leader],gsc,xeno);assert.equal(c.armies?.[1]?.length,2);
});

test('Core 25.04 Epic Hero may join a bodyguard which alone receives an Upgrade',async()=>{
 const necrons='Necrons',war='Necron Warriors',im='Imotekh the Stormlord',sent='Enlivened Sentinels (Upgrade)';
 const host=await card(war,necrons,[row('Necron Warrior',10,'Gauss flayer','Close combat weapon')],[sent]);
 const hero=await card(im,necrons,[row(im,1,'Staff of the Destroyer – Ranged','Gauntlet of Fire','Staff of the Destroyer – Melee')]);
 const s=register([host,{...hero,attachedTo:0}],necrons,'Hand of the Dynasty');
 assert.deepEqual(s.armies?.[1]?.[0].enhancements,[sent]);
 assert.equal(s.armies?.[1]?.[0].models.some(m=>m.sourceUnit===im),true);
 assert.throws(()=>register([host,{...hero,attachedTo:0,enhancements:[sent]}],necrons,'Hand of the Dynasty'),/EPIC HERO|улучшение/);
});
