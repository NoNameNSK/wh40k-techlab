import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const sisters='Adepta Sororitas',sim='Simulacrum Imperialis';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const names=['Dominion Squad','Sanctifiers','Celestian Insidiants'] as const;
type N=typeof names[number];
function rows(n:N,mode:string){
 const bad=mode==='wrong bearer',two=mode==='two models',dupe=mode==='duplicate',conflict=mode==='gun conflict',none=mode==='none';
 const add=[sim,...(dupe?[sim]:[])];
 if(n==='Dominion Squad')return [row('Dominion Superior',1,'Bolt pistol','Boltgun','Close combat weapon',...(bad?[sim]:[])),...(bad||none?[row('Dominion',9,'Bolt pistol','Boltgun','Close combat weapon')]:[row('Dominion',two?2:1,'Bolt pistol',conflict?'Meltagun':'Boltgun','Close combat weapon',...add),row('Dominion',two?7:8,'Bolt pistol','Boltgun','Close combat weapon')])];
 if(n==='Celestian Insidiants')return [row('Celestian Insidiant Superior',1,'Condemnor bolt pistol','Null mace',...(bad?[sim]:[])),...(bad||none?[row('Celestian Insidiant',9,'Condemnor bolt pistol','Null mace')]:[row('Celestian Insidiant',two?2:1,conflict?'Ministorum hand flamer':'Condemnor bolt pistol','Null mace',...add),row('Celestian Insidiant',two?7:8,'Condemnor bolt pistol','Null mace')])];
 return [row('Miraculist',1,'Holy fire','Burning hands'),row('Salvationist',1,'Close combat weapon','Salvationist medikit',...(bad?[sim]:[])),row('Death Cult Assassin',1,'Death Cult blades'),row('Missionary',1,'Plasma gun – standard','Plasma gun – supercharge','Sanctifier melee weapon'),row('Missionary',1,'Ministorum flamer','Sanctifier melee weapon'),...(none||bad?[row('Sanctifier',4,'Ministorum hand flamer','Sanctifier melee weapon')]:[row('Sanctifier',two?2:1,'Ministorum hand flamer',conflict?'Sanctifier melee weapon':'Close combat weapon',...add),row('Sanctifier',two?2:3,'Ministorum hand flamer','Sanctifier melee weapon')])];
}

const load=async(n:N,mode:string)=>enrichRegisteredRoster(await prepareRoster({armyData:{card:{name:n,factionKeywords:[sisters],models:{models:Object.fromEntries(rows(n,mode).map((m,i)=>[i,m]))}}}}));
for(const n of names)test(n+' Simulacrum valid composition, unique bearer and registered weapon',async()=>{
 for(const mode of ['legal','none']){
  const r=await load(n,mode);
  assert.equal(r[0].models.filter(m=>m.simulacrumImperialis).reduce((c,m)=>c+m.count,0),mode==='legal'?1:0);
  assert.deepEqual(await enrichRegisteredRoster(r),r);
 }
 for(const mode of ['wrong bearer','two models','duplicate','gun conflict'])await assert.rejects(load(n,mode),/Simulacrum Imperialis/);
});
test('Triumph Damaged halves the ranged and melee profile at W6 but restores base at W7',async()=>{
 const {initial,boardModelProfile}=await import('@techlab/protocol');
 const {applyAction}=await import('../apps/server/match.ts');
 const name='Triumph of Saint Katherine';
 const r=await enrichRegisteredRoster(await prepareRoster({armyData:{card:{name,factionKeywords:[sisters],models:{models:{0:row(name,1,'Bolt pistols','Relic weapons')}}}}}));
 const s=applyAction(initial,[],1,{type:'setRoster',roster:r,armyFaction:sisters}).state;
 const m=s.models![0],counts=(wounds:number)=>boardModelProfile(s,{...m,wounds})!.weapons!.map(w=>w.attacks);
 assert.deepEqual(counts(7),[6,18]);assert.deepEqual(counts(6),[3,9]);assert.deepEqual(counts(1),[3,9]);assert.deepEqual(counts(7),[6,18]);
 assert.deepEqual(r[0].models[0].weapons!.map(w=>w.attacks),[6,18]);
});
