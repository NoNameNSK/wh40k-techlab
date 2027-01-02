import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,boardModelProfile,hasKeyword,factionWarlordCandidates,factionWarlordIssue,factionWarlordOptions,sporeMineProfile,type Snapshot,type Roster} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const da='Dark Angels',am='Astra Militarum';
const mk=(name:string,faction:string,models:unknown[])=>prepareRoster({armyData:{u:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((x,i)=>[i,x]))}}}});
const row=(name:string,number:number,...w:string[])=>({name,number,weapons:w.map(name=>({name,number:1}))});
const tech=async()=>(await enrichRegisteredRoster(await mk('Techmarine',da,[row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm')])))[0];
const flag=(s:Snapshot)=>s.models!.filter(m=>m.owner===1&&hasKeyword(m.keywords,'WARLORD'));
const start=(roster:Roster,faction:typeof da | typeof am=da,det='Wrath of the Rock')=>applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:faction,detachments:[det]}).state;
const choose=(s:Snapshot,id:string)=>applyAction(s,[],1,{type:'selectFactionWarlord',id}).state;

test('ordinary registered character can be chosen in matched setup, exactly one Warlord remains',async()=>{
 const t=await tech(),s=start([t,t]);s.setup={defender:1,sideWinner:1,ready:[],formations:{1:{pointLimit:1000,reserves:[],passengers:[]},2:{pointLimit:1000,reserves:[],passengers:[]}}};
 assert.equal(factionWarlordOptions(s,1).length,2);assert.match(factionWarlordIssue(s,1)!,/Warlord/);
 const chosen=choose(s,s.models![1].id);assert.deepEqual(flag(chosen).map(m=>m.id),[s.models![1].id]);assert.equal(factionWarlordIssue(chosen,1),undefined);
 assert.throws(()=>choose(chosen,s.models![0].id),/Warlord/);
 assert.ok(hasKeyword(chosen.armies![1]![1].models[0].keywords,'WARLORD'));
});
test('grouped identical CHARACTER profile records a single token designation, not every model',()=>{
 // Synthetic grouped profile is an isolated state test, not a claim that
 // the actual named datasheet can legally purchase two models.
 const p={...sporeMineProfile,name:'Practice Character',count:2,keywords:['CHARACTER','Dark Angels']};
 const s=start([{name:'Practice Character',models:[p]}]);const second=s.models![1].id;
 const chosen=choose(s,second);assert.deepEqual(flag(chosen).map(m=>m.id),[second]);
 assert.equal(chosen.armies![1]![0].models[0].warlordModel,1);
 assert.ok(hasKeyword(boardModelProfile(chosen,chosen.models![1])?.keywords,'WARLORD'));
 assert.equal(hasKeyword(boardModelProfile(chosen,chosen.models![0])?.keywords,'WARLORD'),false);
 const restored=start(chosen.armies![1]!);assert.deepEqual(flag(restored).map(m=>m.id),[second]);
});
test('Cadian Command Squad unit-level Warlord export maps to its real CHARACTER, not first Veteran',async()=>{
 const rows=[row('Cadian Veteran Guardsman',1,'Laspistol','Chainsword'),row('Cadian Commander',1,'Laspistol','Chainsword'),row('Cadian Veteran Guardsman',1,'Lasgun','Master vox','Close combat weapon'),row('Cadian Veteran Guardsman',1,'Lasgun','Medi-pack','Close combat weapon'),row('Cadian Veteran Guardsman',1,'Lasgun','Regimental standard','Close combat weapon')];
 const imported=await enrichRegisteredRoster(await prepareRoster({armyData:{u:{name:'Cadian Command Squad',factionKeywords:[am],warlord:true,models:{models:Object.fromEntries(rows.map((r,i)=>[i,r]))}}}}));
 const s=start(imported,am,'Combined Arms');assert.deepEqual(flag(s).map(m=>m.name),['Cadian Commander']);
 assert.deepEqual(factionWarlordCandidates(s,1).map(m=>m.name),['Cadian Commander']);
 assert.ok(s.models!.filter(m=>m.name==='Cadian Veteran Guardsman').every(m=>!hasKeyword(m.keywords,'CHARACTER','OFFICER')));
});
test('Supreme Commander, Warlord prohibitions and selected faction constrain candidates independently of CP bonuses',async()=>{
 const [l]=await enrichRegisteredRoster(await mk("Lion El'Jonson",da,[row("Lion El'Jonson",1,'Arma Luminis','Fealty')]));
 const [c]=await enrichRegisteredRoster(await mk('Cadian Castellan',am,[row('Cadian Castellan',1,'Laspistol','Chainsword')]));
 const [sly]=await enrichRegisteredRoster(await mk('Sly Marbo',am,[row('Sly Marbo',1,'Ripper pistol','Envenomed blade')]));
 const [i]=await enrichRegisteredRoster(await mk('Inquisitor','Agents of the Imperium',[row('Inquisitor',1,'Bolt pistol','Inquisitorial melee weapon')]));
 const lists=[{s:start([l,await tech()]),names:["Lion El'Jonson"]},{s:start([c,sly],am,'Combined Arms'),names:['Cadian Castellan']},{s:start([await tech(),i]),names:['Techmarine']}];
 for(const {s,names} of lists)assert.deepEqual(factionWarlordCandidates(s,1).map(m=>m.name),names);
});
