import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Chronomancer',stave='Chronomancer’s stave',gun=stave+' – Ranged',melee=stave+' – Melee',fixed=[gun,melee];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Chronomancer restores both stave profiles, canonical base and ASCII aliases, idempotently',async()=>{
 for(const w of [[],[gun],[melee],[stave],["Chronomancer's stave"],["Chronomancer's stave - Ranged"],fixed]){
   const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),fixed);
   assert.ok(m.rules!.includes('Chronometron'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,gun)],[row(name,1),row(name,1)],[row('Plasmancer',1)],[row(name,1,gun,gun)],[row(name,1,stave,stave)],[row(name,1,stave,melee)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Chronomancer/);
});
import {applyAction} from '../apps/server/match.ts';
import {boardModelProfile,hasModelRule,initial,timesplinterMantleApplies,type Snapshot} from '@techlab/protocol';
test('Timesplinter Mantle grants Stealth to living Chronomancer unit, not another unit, loses with bearer',async()=>{
 const [src]=await get(row(name,1,gun,melee));
 const [body]=await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name:'Immortals',factionKeywords:['Necrons'],models:{models:{a:row('Immortal',5,'Gauss blaster','Close combat weapon')}}}}}));
 const s=applyAction(initial,[],1,{type:'setRoster',roster:[body,{...src,attachedTo:0},body],armyFaction:'Necrons',detachments:[]}).state;
 const st:Snapshot={...s,firstPlayer:1,active:1,round:2,phase:2,models:s.models!.map((m,i)=>({...m,position:{x:10+i*1.5,y:20}}))};
 const group=st.models!.filter(m=>m.id.startsWith('1-0-')),chron=group.find(m=>m.name===name)!,other=st.models!.find(m=>m.id.startsWith('1-1-'))!;
 for(const m of group){assert.ok(timesplinterMantleApplies(st,m));assert.ok(hasModelRule(boardModelProfile(st,m)!,'Stealth'));}
 assert.equal(timesplinterMantleApplies(st,other),false);assert.equal(hasModelRule(boardModelProfile(st,other)!,'Stealth'),false);
 const dead={...st,models:st.models!.map(m=>m.id===chron.id?{...m,wounds:0,position:null}:m)};
 assert.equal(timesplinterMantleApplies(dead,group[0]),false);assert.equal(hasModelRule(boardModelProfile(dead,group[0])!,'Stealth'),false);
});
