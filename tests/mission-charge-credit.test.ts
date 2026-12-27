import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battleTurnIndex, initial, layout, missionPack, mortalWoundTargets, snapshot, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { prepareRoster } from '../apps/server/roster.ts';

for(const primary of ['Consecrate','Purge and Secure','Punishment'])test(primary+' credits a charge impact through the defender’s mortal wound allocation',async()=>{
 const card=async(name:string,faction:string,model:string,count:number,...weapons:string[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{0:{name:model,number:count,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
  const [champ,cad]=await Promise.all([card('Einhyr Champion','Leagues of Votann','Einhyr Champion',1,'Autoch-pattern combi-bolter','Mass hammer'),
    card('Cadian Shock Troops','Astra Militarum','Shock Trooper',10,'Lasgun','Close combat weapon')]);
  let s=applyAction(initial,[],1,{type:'setRoster',roster:[champ],armyFaction:'Leagues of Votann'}).state;
  s=applyAction(s,[],2,{type:'setRoster',roster:[cad],armyFaction:'Astra Militarum'}).state;
  const [source,target,buddy]=s.models!;
  for(const m of s.models!){m.position=null;if(![source,target,buddy].includes(m))m.wounds=0;}
  source.position={x:18,y:18};target.position={x:24,y:18};buddy.position={x:25.35,y:18};
  const board=layout.parse({id:'charge-mission',name:'Charge mission',terrain:[],objectives:[{name:'Central',marker:{x:24,y:18}}]});
  const p1=primary==='Punishment'?'Delaying Action':primary,p2=primary==='Punishment'?'Punishment':'Triangulation';
  const pack=missionPack.parse({name:'Test',dispositions:['A','B'],primary:{A:{A:p1,B:p1},B:{A:p2,B:p2}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'beacon',name:'Beacon'}]});
  const selection={mode:'fixed' as const,active:[],spent:[],earned:{},replaced:false};
  s={...s,layout:board,firstPlayer:1,active:1,phase:3,round:1,missions:{pack,queued:[],players:{1:{...selection,primary:p1},2:{...selection,primary:p2}}}} as Snapshot;
  s=withRecordedMatchRandom([6,6],()=>applyAction(s,[],1,{type:'rollCharge',id:source.id,targets:['2-0']}).state);
  const sep=(source.width+target.width)/50.8;
  s=applyAction(s,[],1,{type:'reformUnit',id:source.id,moves:[{id:source.id,position:{x:24-sep-.00001,y:18}}]}).state;
  assert.ok(s.chargeImpacts?.some(e=>e.rule==='Mass Driver Accelerators'));
  s=withRecordedMatchRandom([6,6],()=>applyAction(s,[],1,{type:'resolveChargeImpact',target:'2-0'}).state);
  assert.equal(s.floatingDeathDamage?.missionKillSource,'1-0');
  assert.equal(snapshot.safeParse(s).success,true);
  assert.equal(s.consecrationUnits?.length??0,0);
  assert.equal(s.primaryObjectiveKillTurn,undefined);
  assert.equal(s.punishmentKillSources?.['1-0'],undefined);
  const next=mortalWoundTargets(s,'2-0')[0];
  s=applyAction(s,[],2,{type:'allocateFloatingDeath',id:next.id}).state;
  assert.ok(s.models!.filter(m=>m.owner===2).every(m=>m.wounds===0));
  if(primary==='Consecrate')assert.deepEqual(s.consecrationUnits,['1-0']);else if(primary==='Purge and Secure')assert.equal(s.primaryObjectiveKillTurn,3);else assert.equal(s.punishmentKillSources?.['1-0'],battleTurnIndex(s));
});
