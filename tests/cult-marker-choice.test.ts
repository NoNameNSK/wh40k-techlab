import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, baseDistance, cultAmbushMarkerToken, summonTheCultPlacementIssue, type Snapshot, type Roster } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

const board={id:'marker-choice',name:'Test board',terrain:[],objectives:[]};
const card=async(name:string,faction:string,...weapons:string[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{a:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
for(const strat of ['Along Shadowed Trails','In the Shadow of Iron'] as const)for(const mode of ['single','double','only-paid'] as const)test(strat+' offers paid response without suppressing Iconward – '+mode,async()=>{
 const gsc='Genestealer Cults',am='Astra Militarum',tyr='Tyranids',iron=strat==='In the Shadow of Iron',both=mode==='double';
 const icon=mode==='only-paid'?await card('Magus',gsc,'Autopistol','Force stave'):await card('Acolyte Iconward',gsc,'Autopistol','Cult claws');
 const tank=await card('Leman Russ Battle Tank',am,'Leman Russ battle cannon','Lascannon','Armoured tracks'),lictor=await card('Lictor',tyr,'Lictor claws and talons');
 const roster:Roster=iron?[icon,tank]:[icon];
 let s=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:gsc,detachments:[iron?'Brood Brothers Auxilia':'Outlander Claw']}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[lictor],armyFaction:tyr}).state;
 const marker={x:30,y:13},second={x:30,y:14.4},f={reserves:[],deepStrike:[],passengers:[]};
 s={...s,layout:board,active:2,firstPlayer:2,phase:1,round:3,phaseOpening:'3:2:1',armyFactions:{1:gsc,2:tyr},
 rosterDetachments:{1:[iron?'Brood Brothers Auxilia':'Outlander Claw'],2:[]},setup:{defender:2,sideWinner:2,ready:[1,2],formations:{1:f,2:f}},
 scores:{1:{cp:1,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},cultAmbush:{points:{1:0},units:{},offers:[],markers:{M1:{owner:1,position:marker,movementTurn:0},...(both?{M2:{owner:1,position:second,movementTurn:0}}:{})}}} as Snapshot;
 const A=s.models!.find(x=>x.owner===2)!,I=s.models!.find(x=>x.owner===1)!;I.position={x:8,y:35};if(iron)s.models!.find(x=>x.owner===1&&x!==I)!.position={x:48,y:35};
 const center=both?{x:30,y:13.7}:marker;
 let lo=10,hi=29;for(let k=0;k<60;k++){const x=(lo+hi)/2;if(baseDistance({...A,position:{x,y:center.y}},cultAmbushMarkerToken(1,center))>8)lo=x;else hi=x;}
 const end={x:hi+(both?.12:0),y:center.y};A.position={x:end.x-2,y:end.y};
 s=applyAction(s,[],2,{type:'reformUnit',id:A.id,moves:[{id:A.id,position:end}]}).state;
 assert.deepEqual(s.summonTheCult?.map(x=>[x.id,x.stratagem]),(both?['M1','M2']:['M1']).map(id=>[id,strat]));
 const decision=()=>{
   const {id,stratagem}=s.summonTheCult![0];
   return {type:'resolveSummonTheCult' as const, relocation: mode==='single' && stratagem ? undefined :
     {id,position:stratagem?(iron?{x:48,y:35}:{x:30,y:22}):{x:8,y:35}}};
 };
 let d=decision();assert.equal(d.type,'resolveSummonTheCult');
 if(mode==='single'){
  if(d.type==='resolveSummonTheCult')assert.equal(d.relocation,undefined);
  s=applyAction(s,[],1,d).state;assert.equal(s.scores![1]!.cp,1);
  assert.equal(s.summonTheCult?.[0].stratagem,undefined);
  d=decision();assert.equal(d.type,'resolveSummonTheCult');
  if(d.type==='resolveSummonTheCult')assert.ok(d.relocation);
  s=applyAction(s,[],1,d).state;assert.equal(s.scores![1]!.cp,1);assert.deepEqual(s.summonTheCultUsed,[1]);
 }else{
  if(d.type==='resolveSummonTheCult'){assert.ok(d.relocation);assert.equal(summonTheCultPlacementIssue(s,1,d.relocation.position,d.relocation.id),undefined);}
  s=applyAction(s,[],1,d).state;assert.equal(s.scores![1]!.cp,0);assert.equal(s.summonTheCultUsed,undefined);
  if(both){assert.deepEqual(s.summonTheCult?.map(x=>[x.id,x.stratagem]),[['M2',undefined]]);d=decision();assert.equal(d.type,'resolveSummonTheCult');s=applyAction(s,[],1,d).state;assert.deepEqual(s.summonTheCultUsed,[1]);}
 }
 assert.equal(s.summonTheCult,undefined);
});
