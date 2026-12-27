import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,feelNoPainThreshold,ritualeNullificatusApplies} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
const f='Adepta Sororitas';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,...rows:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[f],models:{models:Object.fromEntries(rows.map((r,i)=>[i,r]))}}}}))[0];
test('Rituale Nullificatus protects living actual Insidiants and attached Palatine only from psychic or mortal, not other units',async()=>{
 const cel=await card('Celestian Insidiants',row('Celestian Insidiant Superior',1,'Condemnor bolt pistol','Null mace'),row('Celestian Insidiant',9,'Condemnor bolt pistol','Null mace'));
 const pal=await card('Palatine',row('Palatine',1,'Bolt Pistol','Palatine blade'));
 const roster=await enrichRegisteredRoster([cel,{...pal,attachedTo:0},pal]);
 const s=applyAction(initial,[],1,{type:'setRoster',roster}).state;
 const elite=s.models!.filter(m=>m.id.startsWith('1-0-')),leader=elite.find(m=>m.name==='Palatine')!,outside=s.models!.find(m=>!m.id.startsWith('1-0-'))!;
 for(const m of elite){assert.ok(ritualeNullificatusApplies(s,m));assert.equal(feelNoPainThreshold(s,m,true),4);assert.equal(feelNoPainThreshold(s,m,false,true),4);assert.equal(feelNoPainThreshold(s,m,false,false),undefined);}
 assert.equal(feelNoPainThreshold(s,outside,true),undefined);
 elite.filter(m=>m!==leader).forEach(m=>m.wounds=0);
 assert.equal(ritualeNullificatusApplies(s,leader),false);assert.equal(feelNoPainThreshold(s,leader,true),undefined);
});
