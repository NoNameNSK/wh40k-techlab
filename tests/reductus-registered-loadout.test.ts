import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Reductus Saboteur',pistol='Autopistol',demo='Demolition charges',remote='Remote explosives',melee='Close combat weapon',fixed=[pistol,demo,remote,melee];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Reductus Saboteur registers four mandatory weapons, one bearer, and idempotence',async()=>{
 for(const w of [[],[pistol],[demo],[remote],[melee],fixed]){
   const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),fixed);
   assert.ok(m.rules!.includes('Planted Explosives'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,pistol)],[row(name,1),row(name,1)],[row('Sanctus',1)],[row(name,1,demo,demo)],[row(name,1,remote,remote)],[row(name,1,'Mining laser')]])await assert.rejects(get(...rows),/Reductus Saboteur/);
});
import {applyAction} from '../apps/server/match.ts';
import {explosivesOptions,initial,movementPhaseKey,type Snapshot} from '@techlab/protocol';
test('Explosives free and paid reject a real selected or externally declared Reductus',async()=>{
 const [src]=await get(row(name,1,...fixed));
 const [target]=await prepareRoster({armyData:{unit:{name:'Armiger Warglaive',factionKeywords:['Imperial Knights'],models:{models:{a:row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver')}}}}});
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[src],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[target],armyFaction:'Imperial Knights',detachments:[]}).state;
 const state:Snapshot={...s,firstPlayer:1,active:1,phase:2,round:2,models:s.models!.map((m,i)=>({...m,position:{x:15+i*6,y:20}}))};
 const source=state.models![0],foe=state.models![1],unit='1-0',phase=movementPhaseKey(state);
 assert.equal(explosivesOptions(state,1,source.id,'native')?.targets.has('2-0'),true);
 for(const v of [{...state,shootingSelection:{unit,phase}},{...state,manualAttack:{unit,owner:1 as const,phase,targets:['2-0']}}]){
   assert.equal(explosivesOptions(v,1,source.id,'native'),undefined);
   assert.equal(explosivesOptions(v,1,source.id),undefined);
 }
 assert.equal(explosivesOptions({...state,explosivesUsed:{1:phase}},1,source.id,'native'),undefined);
});
