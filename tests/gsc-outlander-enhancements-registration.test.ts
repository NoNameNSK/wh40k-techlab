import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,gscDetachmentBearer,gscUnitEnhancement} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import * as P from '@techlab/protocol';
import {withEvaluationSeed,withRecordedMatchRandom} from '../apps/server/match-random.ts';
const det='Outlander Claw',gsc='Genestealer Cults',rules=['Serpentine Tactics','Starfall Shells','Cartographic Data-leech','Assault Commando'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const entry=async(name:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}})))[0];
test('Outlander Claw ordinary enhancements validate original Character, Mounted, detachment and uniqueness',async()=>{
 const al=await entry('Jackal Alphus',row('Jackal Alphus',1,'Autopistol','Cult sniper rifle','Close combat weapon'));
 const bikes=await entry('Atalan Jackals',row('Atalan Jackal',4,'Atalan small arms','Close combat weapon'),row('Atalan Wolfquad',1,'Atalan small arms','Heavy stubber','Close combat weapon'));
 const mg=await entry('Magus',row('Magus',1,'Autopistol','Force stave'));
 const load=(roster:typeof al[],d=det)=>applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[d],roster}).state;
 for(const [i,rule] of rules.entries()){
  const k=i<2?['MOUNTED']:['GENESTEALER CULTS'];
  const s=load([bikes,{...al,attachedTo:0,enhancements:[rule]}]);
  const character=s.models!.find(m=>m.name==='Jackal Alphus')!,body=s.models!.find(m=>m.name==='Atalan Jackal')!;
  assert.equal(gscDetachmentBearer(s,character,det,rule,k),true);
  assert.equal(gscDetachmentBearer(s,body,det,rule,k),false);
  assert.equal(gscUnitEnhancement(s,body.id,det,rule,k),true);
  character.wounds=0;
  assert.equal(gscUnitEnhancement(s,body.id,det,rule,k),false);
  assert.throws(()=>load([{...bikes,enhancements:[rule]}]),/улучшение/);
  if(i<2)assert.throws(()=>load([{...mg,enhancements:[rule]}]),/MOUNTED/);
  else assert.equal(gscDetachmentBearer(load([{...mg,enhancements:[rule]}]),load([{...mg,enhancements:[rule]}]).models![0],det,rule,k),true);
 }
 assert.throws(()=>load([{...al,enhancements:[rules[0]]}],'Host of Ascension'),/Outlander/);
 assert.throws(()=>load([{...al,enhancements:[rules[2]]},{...mg,enhancements:[rules[2]]}]),/одно/);
 assert.throws(()=>load([{...al,enhancements:[rules[2],rules[3]]}]),/одно/);
});

test('Completed Fall Back persists routed distance for later Heavy eligibility',async()=>{
 const al=await entry('Jackal Alphus',row('Jackal Alphus',1,'Autopistol','Cult sniper rifle','Close combat weapon'));
 const arm=(await prepareRoster({armyData:{unit:{name:'Armiger Warglaive',factionKeywords:['Imperial Knights'],models:{models:{a:row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver')}}}}}))[0];
 for(const distance of [3,3.05,6]){
  const own=applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[det],roster:[{...al,enhancements:[rules[0]]}]}).state;
  const both=applyAction(own,[],2,{type:'setRoster',armyFaction:'Imperial Knights',roster:[arm]}).state;
  const [src,foe]=both.models!;src.position={x:20,y:20};src.angle=0;foe.angle=0;
  let lo=8,hi=20;for(let i=0;i<60;i++){const x=(lo+hi)/2;foe.position={x,y:20};if(P.baseDistance(src,foe)>.5)lo=x;else hi=x;}
  foe.position={x:(lo+hi)/2,y:20};
  const state={...both,active:1 as const,firstPlayer:1 as const,round:2,phase:1,phaseOpening:'2:1:1',layout:{id:'fallback-heavy',name:'Fall Back',objectives:[],terrain:[]}};
  const declared=applyAction(state,[],1,{type:'declareFallBack',id:src.id,mode:'ordered'}).state;
  const finished=applyAction(declared,[],1,{type:'finishFallBack',unit:'1-0',moves:[{id:src.id,position:{x:20+distance,y:20}}]}).state;
  const moved=finished.models!.find(m=>m.id===src.id)!;assert.ok(Math.abs(P.movementSpent(moved,'2:1:1')-distance)<1e-7);
  const shoot={...finished,phase:2,phaseOpening:'2:1:2'},idx=P.boardModelProfile(shoot,moved)!.weapons!.findIndex(w=>w.name==='Cult sniper rifle');
  const pending=applyAction(shoot,[],1,{type:'proposeShot',attacker:src.id,target:foe.id,weapon:idx}).state;
  const shot=withRecordedMatchRandom([2,1,1],()=>applyAction(pending,[],2,{type:'approve'})).state.lastShot!;
  assert.equal(shot.dicePools![0].hit.threshold,distance<=3?2:3);
 }
});
test('Human Assault Commando gets a selectable successful Hit die; automatic simulation remains automatic',async()=>{
 const mg=await entry('Magus',row('Magus',1,'Autopistol','Force stave'));
 const arm=(await prepareRoster({armyData:{unit:{name:'Armiger Warglaive',factionKeywords:['Imperial Knights'],models:{models:{a:row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver')}}}}}))[0];
 const own=applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[det],roster:[{...mg,enhancements:[rules[3]]}]}).state;
 const both=applyAction(own,[],2,{type:'setRoster',armyFaction:'Imperial Knights',roster:[arm]}).state;
 const [src,foe]=both.models!;src.position={x:20,y:20};foe.position={x:27,y:20};
 const state={...both,active:1 as const,firstPlayer:1 as const,round:2,phase:2,phaseOpening:'2:1:2',
   arrivals:{'1-0':{round:2,active:1 as const,method:'transport' as const}},scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}}};
 const idx=P.boardModelProfile(state,src)!.weapons!.findIndex(w=>w.name==='Autopistol');
 const pending=applyAction(state,[],1,{type:'proposeShot',attacker:src.id,target:foe.id,weapon:idx}).state;
 const applyHuman=(s:typeof state|P.Snapshot,seat:P.Seat,action:Parameters<typeof applyAction>[3])=>applyAction(s,[],seat,action,[],undefined,false,false,false,undefined,undefined,undefined,[1,2]).state;
 const choice=withEvaluationSeed(1573,()=>applyHuman(pending,2,{type:'approve'}));
 assert.equal(choice.attackRollWindow?.rule,rules[3]);
 assert.deepEqual(choice.attackRollWindow?.rerollDice,[{index:0,value:6,failed:false}]);
 assert.throws(()=>applyHuman(choice,2,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}}));
 const result=withEvaluationSeed(42,()=>applyHuman(choice,1,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}}));
 assert.equal(result.lastShot?.dicePools?.[0].hitRerolls[0]?.source,rules[3]);
 const automatic=withRecordedMatchRandom([1,6,1,1],()=>applyAction(pending,[],2,{type:'approve'})).state;
 assert.equal(automatic.attackRollWindow,undefined);assert.equal(automatic.lastShot?.dicePools?.[0].hitRerolls[0]?.source,rules[3]);
});
