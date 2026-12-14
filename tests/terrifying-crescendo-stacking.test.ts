import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activePostShotEffects, initial, layout, sporeMineProfile, sporeMineTokens, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const rule='Terrifying Crescendo';
const board=layout.parse({id:'crescendo-test',name:'Crescendo test',terrain:[],objectives:[]});
const profile={...sporeMineProfile,leadership:7,toughness:4,wounds:12,save:4,keywords:['INFANTRY'],
  weapons:[{name:'Test Sonic blaster',attacks:1,count:1,range:24,hit:3,strength:5,ap:-1,damage:1,keywords:[]}]};
const model=(owner:Seat,id:string,name:string,x:number,y:number)=>{
  const base=sporeMineTokens(initial,owner,[{x,y}])[0];
  return {...base,id,unit:name,name,keywords:['INFANTRY'],wounds:owner===1?2:4,maxWounds:owner===1?2:12};
};
const a=model(1,'1-0-0-0','Noise Marines',15,20), b=model(1,'1-1-0-0','Noise Marines',15,22);
const victim=model(2,'2-0-0-0','Test infantry',25,20);
const initialScene:Snapshot={...initial,layout:board,firstPlayer:1,active:1,round:1,phase:2,
  models:[a,b,victim],spawnedProfiles:{'1-0':{...profile,rules:[rule]},'1-1':{...profile,rules:[rule]},'2-0':profile}};
const play=(s:Snapshot,actor:Seat,action:Command['action'])=>applyAction(s,[],actor,action,[board]).state;
const mark=(s:Snapshot,source:string,hit=true)=>{
  const pending=play(s,1,{type:'proposeManualShooting',attacker:source,targets:[{unit:'2-0',hit}],remaining:[]});
  return play(pending,2,{type:'approve'});
};
const resolve=(s:Snapshot,id:string)=>play(s,1,{type:'resolvePostShotImpact',id,target:'2-0'});
const penalties=(s:Snapshot)=>activePostShotEffects(s,victim.id).filter(q=>q.rule===rule);
function battleShock(s:Snapshot){
  const command={...s,active:2 as const,phase:0 as const,round:2,phaseOpening:'2:2:0'};
  return play(command,2,{type:'rollBattleShock',id:victim.id,dice:[4,4]});
}
test('two different Noise Marine units may hit and stack Crescendo on one living target',()=>{
  const first=resolve(mark(initialScene,a.id),a.id);
  assert.equal(penalties(first).length,1);
  assert.notEqual(battleShock(first).models!.find(x=>x.id===victim.id)!.battleShocked,true,'raw 8 − 1 should meet Ld 7');
  const second=mark(first,b.id);
  assert.equal(second.postShotChoice?.[0]?.rule,rule,'second legal hit must offer the same target');
  const stacked=resolve(second,b.id);
  assert.deepEqual(penalties(stacked).map(q=>q.source),['1-0','1-1']);
  assert.equal(battleShock(stacked).models!.find(x=>x.id===victim.id)!.battleShocked,true,'raw 8 − 2 should fail Ld 7');
});
test('a miss or repeat from the same source does not add another Crescendo mark',()=>{
  const first=resolve(mark(initialScene,a.id),a.id);
  assert.equal(mark(first,b.id,false).postShotChoice?.some(q=>q.rule===rule)??false,false);
  const branch={...initialScene,postShotEffects:first.postShotEffects};
  assert.equal(mark(branch,a.id).postShotChoice?.some(q=>q.rule===rule)??false,false);
});
test('Crescendo survives source casualties and expires at the correct Shooting boundary',()=>{
  const stacked=resolve(mark(resolve(mark(initialScene,a.id),a.id),b.id),b.id);
  const withoutSource={...stacked,models:stacked.models!.map(m=>m.id===b.id?{...m,wounds:0}:m)};
  assert.equal(penalties(withoutSource).length,2);
  const boundary=(active:Seat)=>{
    const moved:Snapshot={...withoutSource,active,phase:1,round:2,pending:{type:'transition',approvals:[],reaction:null}};
    return play(play(moved,1,{type:'approve'}),2,{type:'approve'});
  };
  assert.equal(boundary(2).phase,2);
  assert.equal(penalties(boundary(2)).length,2);
  assert.equal(boundary(1).phase,2);
  assert.equal(penalties(boundary(1)).length,0);
});
