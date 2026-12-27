import assert from 'node:assert/strict';
import {test} from 'node:test';
import {boardModelProfile,initial,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const hell=()=>card('Hellblaster Squad','Space Marines',row('Hellblaster Sergeant',1,'Plasma Pistol','Ceramite Fists','Plasma Incinerator'),row('Hellblaster',4,'Bolt Pistol','Ceramite Fists','Plasma Incinerator'));
for(const face of [1,2,3])test('Rites modifies real Hellblaster hazard by +1: '+face,async()=>{
 const foe=await card('Armiger Warglaive','Imperial Knights',row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver'));
 let state=applyAction(initial,[],1,{type:'setRoster',roster:[await hell()]}).state;
 state=applyAction(state,[],2,{type:'setRoster',roster:[foe]}).state;
 state={...state,firstPlayer:1,active:1,phase:2,round:2,layout:{id:'audit',name:'Audit',terrain:[],objectives:[]},scores:{1:{cp:0,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}}} as Snapshot;
 const models=state.models!.filter(m=>m.owner===1),t=state.models!.find(m=>m.owner===2)!;
 models.forEach((m,i)=>m.position={x:21,y:19+i*1.45});t.position={x:31,y:21};models[4].wounds=1;
 const attacker=models[1],weapon=boardModelProfile(state,attacker)!.weapons!.findIndex(w=>w.name==='Plasma Incinerator – Supercharge');
 const pending=applyAction(state,[],1,{type:'proposeShot',attacker:attacker.id,target:t.id,weapon,weaponCount:1}).state;
 const result=withRecordedMatchRandom([1,1,1,face],()=>applyAction(pending,[],2,{type:'approve'}));
 assert.equal(result.state.lastShot?.hazardRolls?.[0]?.penalty,-1);
 assert.equal(result.state.lastShot?.hazardRolls?.[0]?.roll,face);
 assert.equal(result.state.models!.find(m=>m.id===models[4].id)!.wounds,face===1?0:1);
 assert.equal(result.state.models!.find(m=>m.id===attacker.id)!.wounds,2);
 assert.match(result.label,/Rites of Thermal Appeasement/);
});
