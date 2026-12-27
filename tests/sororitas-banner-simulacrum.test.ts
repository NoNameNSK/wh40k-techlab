import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, layout, advanceFor, chargeFor, canRerollAdvance, freeChargeRerollRule, sacredBannerReroll, type Roster, type Snapshot} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
const faction='Adepta Sororitas',banner='Sacred Banner',sim='Simulacrum Imperialis';
const row=(name:string,number:number,...gear:string[])=>({name,number,weapons:gear.map(name=>({name,number:1}))});
const raw=(name:string,...models:ReturnType<typeof row>[])=>({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}});
const z=(gear:string[]=[])=>raw('Zephyrim Squad',row('Zephyrim Superior',1,'Bolt pistol','Power weapon',...gear),row('Zephyrim',4,'Bolt pistol','Power weapon'));
const nov=(gear:string[]=[])=>raw('Sisters Novitiate Squad',row('Novitiate Superior',1,'Bolt pistol','Boltgun','Close combat weapon'),row('Sister Novitiate',1,'Autopistol','Close combat weapon',...gear),row('Sister Novitiate',8,'Autopistol','Autogun','Close combat weapon'));
const sis=(gear:string[]=[])=>raw('Battle Sisters Squad',row('Sister Superior',1,'Bolt pistol','Boltgun','Close combat weapon'),row('Battle Sister',1,'Bolt pistol',...gear,'Close combat weapon'),row('Battle Sister',8,'Bolt pistol','Boltgun','Close combat weapon'));
const load=async(input:unknown)=>enrichRegisteredRoster(await prepareRoster(input));
test('living Sacred Banner is actual equipped wargear, legal bearer only and one physical copy',async()=>{
 for(const input of [z([banner]),nov([banner])]){
  const r=await load(input);
  assert.equal(r[0].models.filter(m=>m.rules?.includes(banner)).reduce((n,m)=>n+m.count,0),1);
  assert.deepEqual(await enrichRegisteredRoster(r),r);
 }
 for(const input of [z([banner,banner]),nov([banner,banner]),nov([banner,'Autogun']),nov([banner,sim]),raw('Zephyrim Squad',row('Zephyrim Superior',1,'Bolt pistol','Power weapon'),row('Zephyrim',4,'Bolt pistol','Power weapon',banner))]){
  await assert.rejects(load(input),/Sacred Banner/);
 }
});
test('Simulacrum equipment is unique and requires legal model and weapon',async()=>{
 const r=await load(sis(['Boltgun',sim]));assert.equal(r[0].models.filter(m=>m.simulacrumImperialis).length,1);
 assert.deepEqual(await enrichRegisteredRoster(r),r);
 for(const input of [sis(['Boltgun',sim,sim]),sis(['Meltagun',sim]),raw('Battle Sisters Squad',row('Sister Superior',1,'Bolt pistol','Boltgun','Close combat weapon',sim),row('Battle Sister',9,'Bolt pistol','Boltgun','Close combat weapon'))])await assert.rejects(load(input),/Simulacrum Imperialis/);
});
const foe: Roster=[{name:'Enemy',models:[{name:'Enemy',count:1,movement:6,wounds:10,oc:2,save:3,toughness:4,leadership:7,keywords:['INFANTRY'],footprint:{shape:'round',diameter:32}}]}];
async function state(phase:number){
 const r=await load(z([banner]));
 let s=applyAction(initial,[],1,{type:'setRoster',roster:r,armyFaction:faction}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:foe}).state;
 return {...s,firstPlayer:1,active:1,round:2,phase,phaseOpening:'2:1:'+phase,
 layout:layout.parse({id:'test',name:'Test',terrain:[],objectives:[]}),
 models:s.models!.map((m,i)=>({...m,position:{x:i===5?26:15+(i%2)*1.5,y:15+Math.floor(i/2)*1.5}})),
 scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
 miracleDice:{1:[{id:1,value:6}]},miracleSerial:1
 } as Snapshot;
}
test('Sacred Banner Advance free with Miracle and one re-roll only',async()=>{
 const s=await state(1),src=s.models![1];
 const first=withRecordedMatchRandom([1],()=>applyAction(s,[],1,{type:'rollAdvance',id:src.id}),true).state;
 assert.equal(canRerollAdvance(first,1,src.id),true);assert.equal(canRerollAdvance(first,2,src.id),false);
 assert.equal(sacredBannerReroll(first,1,src.id),true);
 const rerolled=withRecordedMatchRandom([],()=>applyAction(first,[],1,{type:'rerollAdvance',id:src.id,miracle:1}),true).state;
 assert.equal(advanceFor(rerolled,src.id),6);assert.equal(rerolled.scores?.[1]?.cp,0);assert.equal(rerolled.chargeRerollUsed?.[1],undefined);
 assert.equal(rerolled.miracleDice?.[1]?.length,0);
 assert.equal(canRerollAdvance(rerolled,1,src.id),false);
 const dead={...first,models:first.models!.map(m=>m.id===s.models![0].id?{...m,wounds:0,position:null}:m)};
 assert.equal(canRerollAdvance(dead,1,src.id),false);
});
test('Sacred Banner Charge free with one replacement die, no CP',async()=>{
 const s=await state(3),src=s.models![1];
 const first=withRecordedMatchRandom([1,1],()=>applyAction(s,[],1,{type:'rollCharge',id:src.id,targets:['2-0']}),true).state;
 assert.equal(freeChargeRerollRule(first,1,src.id),banner);
 const after=withRecordedMatchRandom([3],()=>applyAction(first,[],1,{type:'rerollCharge',id:src.id,miracle:1}),true).state;
 assert.deepEqual(chargeFor(after,src.id)?.dice,[6,3]);assert.equal(after.scores?.[1]?.cp,0);
 assert.equal(after.chargeRerollUsed?.[1],undefined);assert.equal(after.miracleDice?.[1]?.length,0);
 assert.throws(()=>applyAction(after,[],1,{type:'rerollCharge',id:src.id}),/Переброс/);
});
test('Novitiate Simulacrum replaces Autogun; banner and Simulacrum can coexist on separate models',async()=>{
 const s=await load(nov([sim]));
 assert.equal(s[0].models.filter(m=>m.simulacrumImperialis).length,1);
 await assert.rejects(load(nov([sim,'Autogun'])),/Simulacrum Imperialis/);
 const both=await load(raw('Sisters Novitiate Squad',
  row('Novitiate Superior',1,'Bolt pistol','Boltgun','Close combat weapon'),
  row('Sister Novitiate',1,'Autopistol','Close combat weapon',banner),
  row('Sister Novitiate',1,'Autopistol','Close combat weapon',sim),
  row('Sister Novitiate',7,'Autopistol','Autogun','Close combat weapon')));
 assert.equal(both[0].models.filter(m=>m.simulacrumImperialis).length,1);
 assert.equal(both[0].models.filter(m=>m.rules?.includes(banner)).length,1);
});
test('Stirring Rhetoric persists under Core 19.04 after the last bodyguard dies',async()=>{
 const b=(await load(sis(['Boltgun'])))[0],d=(await load(raw('Dialogus',row('Dialogus',1,'Bolt pistol','Dialogus staff'))))[0];
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[b,{...d,attachedTo:0}],armyFaction:faction}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:foe}).state;
 s={...s,firstPlayer:1,active:1,round:2,phase:1,phaseOpening:'2:1:1',
  layout:layout.parse({id:'test',name:'Test',terrain:[],objectives:[]}),
  models:s.models!.map((m,i)=>({...m,position:m.owner===2?{x:44,y:30}:{x:15+(i%2)*1.5,y:15+Math.floor(i/2)*1.5}})),
  miracleDice:{1:[{id:1,value:1}]},miracleSerial:1};
 const leader=s.models!.find(m=>m.name==='Dialogus')!;
 const live=withRecordedMatchRandom([4],()=>applyAction(s,[],1,{type:'rollAdvance',id:leader.id,miracle:1}),true).state;
 assert.equal(advanceFor(live,leader.id),6);
 const solo={...s,models:s.models!.map(m=>m.owner===1&&m.id!==leader.id?{...m,wounds:0,position:null}:m)};
 const result=withRecordedMatchRandom([],()=>applyAction(solo,[],1,{type:'rollAdvance',id:leader.id,miracle:1}),true).state;
 assert.equal(advanceFor(result,leader.id),6);
});
