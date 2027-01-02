import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Roster,Snapshot,Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {generateCandidates} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const gun=(name:string,indirect=false)=>({name,range:36,attacks:2,hit:3,strength:5,ap:0,damage:1,count:2,keywords:indirect?['Indirect Fire']:[]});
const unit=(name:string,weapons:ReturnType<typeof gun>[],count=1):Roster[number]=>({name,models:[{name,count,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords:['INFANTRY'],footprint:{shape:'round',diameter:32},weapons}]});
function fixture(seat:Seat,blocked:boolean,indirect:boolean,advanced=false):Snapshot{
 const ours=[unit('Shooter',[gun('Direct gun'),...(indirect?[gun('Indirect launcher',true)]:[])])],theirs=[unit('Target',[])];
 let s=applyAction(P.initial,[],1,{type:'setRoster',roster:seat===1?ours:theirs}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:seat===2?ours:theirs}).state;
 s={...s,phase:2,firstPlayer:seat,active:seat,pending:null,round:2,
  layout:{id:'visibility',name:'Visibility',objectives:[],terrain:blocked?[{name:'Opaque dense wall',category:'dense',height:8,polygon:[{x:24,y:14},{x:26,y:14},{x:26,y:26},{x:24,y:26}],platforms:[]}]:[]},
  models:s.models!.map(m=>({...m,position:{x:m.owner===seat?20:30,y:20}}))};
 if(advanced)s.advances={[seat+'-0']:{turn:P.cpTurn(s),roll:3}};
 return s;
}
const shots=(s:Snapshot,seat:Seat)=>generateCandidates(s,seat,{maxEngineProbes:32,maxCandidates:24,clock:()=>0,seed:0x50524143}).filter(x=>x.action.type==='proposeShot');
for(const seat of [1,2] as const)test('ordinary opaque target seat '+seat+': indirect only if equipped and legal; count and source retained',()=>{
 const s=fixture(seat,true,true),hash=contentHash(s),a=s.models!.find(x=>x.owner===seat)!,b=s.models!.find(x=>x.owner!==seat)!;
 assert.equal(P.visibleToShooter(s,a,b),false);
 const candidates=shots(s,seat);assert.ok(candidates.length);
 for(const c of candidates){
  assert.equal(c.action.type,'proposeShot');if(c.action.type!=='proposeShot')continue;
  assert.equal(c.action.attacker,a.id);assert.equal(c.action.target,b.id);assert.equal(c.action.weapon,1);
  assert.equal(c.action.weaponCount,2);assert.equal(c.action.indirect,true);
  assert.equal(withEvaluationSeed(7,()=>applyAction(s,[],seat,c.action)).state.pending?.type,'shot');
 }
 assert.equal(contentHash(s),hash);
 assert.equal(shots(fixture(seat,true,false),seat).length,0);
 assert.equal(shots(fixture(seat,true,true,true),seat).length,0);
});
test('visible ordinary guns retain direct legal proposal order; no needless indirect flag',()=>{
 const s=fixture(1,false,true),a=s.models![0],b=s.models![1];
 assert.equal(P.visibleToShooter(s,a,b),true);
 const found=shots(s,1).map(x=>x.action);
 assert.ok(found.length>=3);
 for(const c of found){
  assert.equal(c.type,'proposeShot');if(c.type!=='proposeShot')continue;
  assert.equal(c.indirect,undefined);
  assert.equal(withEvaluationSeed(7,()=>applyAction(s,[],1,c)).state.pending?.type,'shot');
 }
 assert.deepEqual(found,[{type:'proposeShot',attacker:a.id,target:b.id,weapon:0,weaponCount:2,additionalWeapons:[{attacker:a.id,weapon:1,weaponCount:2,target:b.id}]},
 {type:'proposeShot',attacker:a.id,target:b.id,weapon:0,weaponCount:2},{type:'proposeShot',attacker:a.id,target:b.id,weapon:1,weaponCount:2}]);
});
test('ordinary target group with one visible member retains direct shot even if chosen anchor is occluded',()=>{
 let s=fixture(1,true,false);
 s=applyAction(P.initial,[],1,{type:'setRoster',roster:[unit('Shooter',[gun('Direct gun')])]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[unit('Target',[],2)]}).state;
 const config=fixture(1,true,false);
 s={...s,phase:2,firstPlayer:1,active:1,round:2,pending:null,layout:{...config.layout!,terrain:[{name:'Opaque screen',category:'dense',height:8,polygon:[{x:24,y:18},{x:26,y:18},{x:26,y:22},{x:24,y:22}],platforms:[]}]},
  models:s.models!.map((m,i)=>({...m,position:i===0?{x:20,y:20}:i===1?{x:30,y:20}:{x:30,y:28}}))};
 const [a,b,c]=s.models!;
 assert.equal(P.visibleToShooter(s,a,b),false);assert.equal(P.visibleToShooter(s,a,c),true);
 assert.ok(shots(s,1).some(x=>x.action.type==='proposeShot'&&!x.action.indirect&&x.action.target===b.id));
});
test('nonordinary Overwatch never invents indirect fire for hidden target',()=>{
 const s=fixture(2,true,true);s.phase=1;s.active=1;s.pending={type:'transition',approvals:[],reaction:2};
 s.scores={1:{cp:2,primary:0,secondary:0},2:{cp:2,primary:0,secondary:0}};
 assert.ok(!shots(s,2).some(x=>x.action.type==='proposeShot'&&x.action.indirect));
});
