import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,boardModelProfile,baseDistance,resurrectionOrbTargets,type Snapshot,type Roster} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const ccb='Catacomb Command Barge',necrons='Necrons',knights='Imperial Knights';
const row=(name:string,count:number,...weapons:string[])=>({name,number:count,weapons:weapons.map(name=>({name,number:1}))});
// Explicit test envelope, not physical model dimensions.
const entry=async(name:string,faction:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i, /^Annihilation Barge$|^Catacomb Command Barge$/i.test(name) ? {...m,base:{shape:'hull',w:110,h:145}} : m]))}}}})))[0];
const barge=()=>entry(ccb,necrons,row(ccb,1,'Gauss cannon','Overlord’s blade','Resurrection Orb'));
const anni=()=>entry('Annihilation Barge',necrons,row('Annihilation Barge',1));
const arm=()=>entry('Armiger Warglaive',knights,row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver'));
const lok=()=>entry('Lokhust Destroyers',necrons,row('Lokhust Destroyer',1,'Gauss cannon','Close combat weapon'));
const seed=(one:Roster,two:Roster,phase:number,active:1|2):Snapshot=>{
 let s=applyAction(initial,[],1,{type:'setRoster',roster:one,armyFaction:necrons,detachments:[]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:two,detachments:[]}).state;
 return {...s,layout:{id:'test',name:'QA',terrain:[],objectives:[]},firstPlayer:1,round:2,phase,active,setup:{defender:1,sideWinner:1,ready:[1,2],formations:{1:{reserves:[],deepStrike:[],passengers:[]},2:{reserves:[],deepStrike:[],passengers:[]}}},scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}}};
};
test('Advanced Quantum Shielding applies in Shooting only when S exceeds T, not to another barge',async()=>{
 const attacker=await arm();
 for(const [defender,threshold] of [[await barge(),4],[await anni(),3]] as const){
  const s=seed([defender],[attacker],2,2),[target,src]=s.models!;src.position={x:10,y:20};target.position={x:23,y:20};
  const weapon=boardModelProfile(s,src)!.weapons!.findIndex(w=>w.name==='Thermal spear');
  const p=applyAction(s,[],2,{type:'proposeShot',attacker:src.id,target:target.id,weapon,weaponCount:1}).state;
  const done=withRecordedMatchRandom([4,1,3,1,3],()=>applyAction(p,[],1,{type:'approve'})).state;
  assert.equal(done.lastShot?.dicePools?.[0]?.wound.threshold,threshold);
  assert.equal(done.lastShot?.dicePools?.[0]?.wounds,threshold===4?0:1);
 }
});
test('Catacomb Orb accepts exact six, rejects more than six, and restricts available targets',async()=>{
 const s=seed([await barge(),await lok(),await anni()],[await lok()],2,2),[src,ally,veh,enemy]=s.models!;
 src.position={x:25,y:20};veh.position={x:24,y:14};enemy.position={x:25,y:26};
 ally.wounds=1;veh.wounds=1;enemy.wounds=1;s.pending={type:'transition',approvals:[],reaction:null};
 let lo=0,hi=40;
 for(let i=0;i<70;i++){const d=(lo+hi)/2;ally.position={x:25+d,y:20};if(baseDistance(src,ally)<6)lo=d;else hi=d;}
 ally.position={x:25+(lo+hi)/2,y:20};
 assert.ok(Math.abs(baseDistance(src,ally)-6)<1e-7);
 const u=(m:typeof src)=>m.id.split('-').slice(0,2).join('-');
 assert.ok(resurrectionOrbTargets(s,1,src.id).has(u(ally)));
 assert.ok(!resurrectionOrbTargets(s,1,src.id).has(u(veh)));
 assert.ok(!resurrectionOrbTargets(s,1,src.id).has(u(enemy)));
 ally.position.x+=.05;
 assert.ok(!resurrectionOrbTargets(s,1,src.id).has(u(ally)));
});
