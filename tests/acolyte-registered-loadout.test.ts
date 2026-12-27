import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareRoster, enrichRegisteredRoster } from '../apps/server/roster.ts';
import type { Roster } from '@techlab/protocol';
const auto='Acolyte Hybrids with Autopistols', flam='Acolyte Hybrids with Hand Flamers', leader='Acolyte Leader', body='Acolyte Hybrid', claws='Cult claws and knife', icon='Cult Icon', tool='Heavy mining tool', demo='Demolition charges';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const imported=(name:string,...rows:ReturnType<typeof row>[])=>prepareRoster({armyData:{card:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}});
const kit=(r:Roster)=>r[0].models.map(m=>m.weapons?.map(w=>w.name));
test('Acolyte official defaults, complete legal replacements and idempotent registration',async()=>{
 const r=await enrichRegisteredRoster(await imported(auto,row(leader,1),row(body,3,tool),row(body,1,icon)));
 assert.deepEqual(kit(r),[['Autopistol',claws],[tool],[claws]]);
 assert.deepEqual(r[0].models.map(m=>m.rules?.includes(icon)),[false,false,true]);
 assert.deepEqual(kit(await enrichRegisteredRoster(r)),kit(r));
 const f=await enrichRegisteredRoster(await imported(flam,row(leader,1),row(body,2,demo),row(body,1,icon),row(body,1)));
 assert.deepEqual(kit(f),[['Hand flamer',claws],[demo,claws],[claws],['Hand flamer',claws]]);
 assert.equal(f[0].models[1].weapons![0].range,8);
 assert.deepEqual(kit(await enrichRegisteredRoster(f)),kit(f));
 const six=await enrichRegisteredRoster(await imported(auto,row(leader,1),row(body,3,tool),row(body,2)));
 assert.equal(six[0].models.reduce((n,m)=>n+m.count,0),6);
});
test('Acolyte replacement labels resolve on their own card, not the other card profile',async()=>{
 const a=await imported(auto,row(leader,1,"Leader's bio-weapons"),row(body,4));
 const f=await imported(flam,row(leader,1,"Leader's bio-weapons"),row(body,4));
 assert.equal(a[0].models[0].weapons?.[0].name,'Leader’s bio-weapons');
 assert.equal(f[0].models[0].weapons?.[0].name,'Leader’s cult weapons');
 const [ar]=await enrichRegisteredRoster(a),[fr]=await enrichRegisteredRoster(f);
 const wa=ar.models[0].weapons!.find(w=>w.name==='Leader’s bio-weapons')!;
 const wf=fr.models[0].weapons!.find(w=>w.name==='Leader’s cult weapons')!;
 assert.ok(wa.keywords.some(k=>/ANTI-MONSTER\/VEHICLE 4\+/i.test(k)));
 assert.ok(!wf.keywords.some(k=>/ANTI/i.test(k)));
 assert.equal(wa.attacks,5);assert.equal(wf.attacks,5);
 const old=structuredClone(f);old[0].models[0].weapons=[];old[0].models[0].unresolvedWeapons=["Leader's bio-weapons"];
 assert.deepEqual(kit(await enrichRegisteredRoster(old)),kit([fr]));
});
test('Acolyte registration rejects illegal composition, cap, conflicting slots, duplicates and model roles',async()=>{
 for(const [name,rows] of [
 [auto,[row(body,5)]],[auto,[row(leader,2),row(body,4)]],[auto,[row(leader,1),row(body,3)]],[flam,[row(leader,1),row(body,10)]],
 [auto,[row(leader,1),row(body,4,tool)]],[flam,[row(leader,1),row(body,3,demo),row(body,1)]],
 [auto,[row(leader,1),row(body,1,tool,'Autopistol'),row(body,3)]],[auto,[row(leader,1),row(body,1,tool,claws),row(body,3)]],
 [flam,[row(leader,1),row(body,1,demo,icon),row(body,3)]],[auto,[row(leader,1),row(body,2,icon),row(body,2)]],
 [flam,[row(leader,1,icon),row(body,4)]],[auto,[row(leader,1,tool),row(body,4)]],[flam,[row(leader,1,demo),row(body,4)]],
 [flam,[row(leader,1),row(body,1,"Leader's bio-weapons"),row(body,3)]],
 [auto,[row(leader,1),row(body,1,tool,tool),row(body,3)]],
 ] as [string,ReturnType<typeof row>[]][])await assert.rejects(async()=>enrichRegisteredRoster(await imported(name,...rows)),/Acolyte Hybrids/);
});
