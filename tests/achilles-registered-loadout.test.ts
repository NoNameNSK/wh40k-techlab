import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareRoster, enrichRegisteredRoster } from '../apps/server/roster.ts';
import type { Roster } from '@techlab/protocol';
const payload=(entries:{number:number;weapons:string[]}[])=>({armyData:{card:{name:'Achilles Ridgerunners',factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(entries.map((m,i)=>[i,{name:'Achilles Ridgerunner',number:m.number,weapons:m.weapons.map(name=>({name,number:1}))}]))}}}});
const imported=(...entries:{number:number;weapons:string[]}[])=>prepareRoster(payload(entries));
const guns=(r:Roster)=>r[0].models.map(m=>m.weapons?.map(w=>[w.name,w.count,w.hit]));
test('Achilles registry accepts official plural alias and completes explicit default kit',async()=>{
 const r=await imported({number:1,weapons:['Heavy mortar','Twin heavy stubbers','Spotter']});
 assert.ok(r[0].models[0].weapons?.some(w=>w.name==='Twin heavy stubber'));
 assert.ok(!r[0].models[0].unresolvedWeapons?.includes('Twin heavy stubbers'));
 const result=await enrichRegisteredRoster(r);
 assert.deepEqual(guns(result),[[['Heavy mortar',1,3],['Twin heavy stubber',1,3],['Armoured hull',1,4]]]);
 const defaults=await enrichRegisteredRoster(await imported({number:1,weapons:[]}));
 assert.deepEqual(guns(defaults),[[['Heavy mining laser',1,4],['Twin heavy stubber',1,4],['Armoured hull',1,4]]]);
 assert.ok(defaults[0].models[0].keywords.includes('SMOKE'));assert.ok(defaults[0].models[0].rules?.includes('Flare launcher'));
 // Legacy unresolved plural references are recovered as a canonical profile, once.
 const old=structuredClone(r);old[0].models[0].weapons=old[0].models[0].weapons!.filter(w=>w.name!=='Twin heavy stubber');
 old[0].models[0].unresolvedWeapons=['Twin heavy stubbers'];
 assert.deepEqual(guns(await enrichRegisteredRoster(old)),guns(result));
});
test('Achilles registry refuses illegal counts, conflicting slots and duplicate fixed weapons',async()=>{
 for(const entry of [
  {number:3,weapons:['Spotter']},{number:1,weapons:['Spotter','Survey Augur']},
  {number:1,weapons:['Flare launcher','Spotter']},{number:1,weapons:['Heavy mining laser','Heavy mortar']},
  {number:1,weapons:['Twin heavy stubber','Twin heavy stubbers']},
  {number:1,weapons:['Armoured hull','Armoured hull']},
 ]) await assert.rejects(async()=>enrichRegisteredRoster(await imported(entry)),/Achilles Ridgerunners/);
 await assert.rejects(async()=>enrichRegisteredRoster(await imported({number:2,weapons:['Spotter']},{number:1,weapons:['Survey Augur']})),/Achilles Ridgerunners/);
});
test('Achilles mixed launchers grant unit-wide Smoke and individual BS; re-registering is idempotent',async()=>{
 const r=await enrichRegisteredRoster(await imported({number:1,weapons:['Heavy mortar','Spotter']},{number:1,weapons:['Achilles missile launcher','Flare launcher']}));
 assert.deepEqual(guns(r),[[['Heavy mortar',1,3],['Twin heavy stubber',1,3],['Armoured hull',1,4]],[['Achilles missile launcher',1,4],['Twin heavy stubber',1,4],['Armoured hull',1,4]]]);
 assert.deepEqual(r[0].models.map(m=>m.keywords.includes('SMOKE')),[false,true]);assert.ok(!r[0].models[0].rules?.includes('Flare launcher'));
 const reread=await enrichRegisteredRoster(r);
 assert.deepEqual(guns(reread),guns(r));assert.deepEqual(reread[0].models.map(m=>m.keywords.includes('SMOKE')),[false,true]);
});
