import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,sporeMineProfile,fightOnDeathParticipants,fightOrder,movementPhaseKey,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
const death='Death Before Disgrace' as const;
const melee={name:'Blade',range:null,attacks:1,hit:4,strength:4,ap:0,damage:1,count:1,keywords:[]};
function state(two=false){
 const own=applyAction(initial,[],1,{type:'setRoster',detachments:['Penitent Host'],roster:[{name:'Penitent',models:[{...sporeMineProfile,name:'Penitent',count:3,wounds:2,keywords:['ADEPTA SORORITAS','PENITENT'],weapons:[melee]}]}]}).state;
 const both=applyAction(own,[],2,{type:'setRoster',roster:[{name:'Enemy',models:[{...sporeMineProfile,name:'Enemy',wounds:5,keywords:[],weapons:[melee]}]}]}).state;
 const [dead,other,alive,enemy]=both.models!;
 dead.wounds=0;dead.position={x:12,y:12};other.position={x:12,y:13};alive.position={x:12,y:14};enemy.position={x:13.5,y:13};if(two)other.wounds=0;
 const s:Snapshot={...both,firstPlayer:1,round:2,active:2,phase:4,atonement:{1:{round:2,vow:death,used:[death]}},
  fightOnDeath:two?[dead.id,other.id]:[dead.id],fightOnDeathRules:two?{[dead.id]:death,[other.id]:death}:{[dead.id]:death}};
 s.fightMovement={phase:movementPhaseKey(s),pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}};
 s.fighting={phase:movementPhaseKey(s),used:['2-0'],eligible:['1-0','2-0']};
 return {s,dead,other,alive,enemy};
}
const attack=(id:string,target:string)=>({type:'proposeShot',mode:'melee',attacker:id,target,weapon:0} as const);
const respond=(s:Snapshot,id:string,target:string)=>withRecordedMatchRandom([1],()=>applyAction(applyAction(s,[],1,attack(id,target)).state,[],2,{type:'approve'})).state;
test('Death Before Disgrace retaliation accepts only queued destroyed models, not living members',()=>{
 const {s,dead,alive,enemy}=state();
 assert.deepEqual(fightOnDeathParticipants(s,1),[dead.id]);
 assert.throws(()=>applyAction(s,[],1,attack(alive.id,enemy.id)),/ответной атаки/);
});
test('Death Before Disgrace model retaliation does not use its living unit’s normal Fight',()=>{
 const {s,dead,alive,enemy}=state();
 const result=respond(s,dead.id,enemy.id);
 assert.equal(result.models!.find(m=>m.id===dead.id)?.position,null);
 assert.equal(result.fighting?.used.includes('1-0'),false);
 assert.equal(fightOrder(result).next,1);
 assert.doesNotThrow(()=>applyAction(result,[],1,attack(alive.id,enemy.id)));
});
test('Death Before Disgrace each destroyed model retains its own optional attack',()=>{
 const {s,dead,other,alive,enemy}=state(true);
 const result=respond(s,dead.id,enemy.id);
 assert.deepEqual(result.fightOnDeath,[other.id]);assert.equal(result.models!.find(m=>m.id===dead.id)?.position,null);
 assert.notEqual(result.models!.find(m=>m.id===other.id)?.position,null);
 const ended=respond(result,other.id,enemy.id);
 assert.equal(ended.fightOnDeath,undefined);assert.equal(fightOrder(ended).next,1);
 assert.doesNotThrow(()=>applyAction(ended,[],1,attack(alive.id,enemy.id)));
});
