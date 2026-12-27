import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,command,advanceFor,actsOfFaithUsed,canRerollAdvance,type Snapshot,type Command,type Seat} from '@techlab/protocol';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
const faction='Adepta Sororitas';
const act=(s:Snapshot,a:Seat,c:Command['action'])=>applyAction(s,[],a,c).state;
async function fixture(owner:Seat=1){
 const roster=await prepareRoster({armyData:{palatine:{name:'Palatine',factionKeywords:[faction],models:{models:{0:{name:'Palatine',number:1,weapons:[{name:'Bolt Pistol',number:1},{name:'Palatine blade',number:1}]}}}}}});
 const s=act(initial,owner,{type:'setRoster',roster,armyFaction:faction});
 return {...s,round:2,firstPlayer:owner,active:owner,phase:1,scores:{1:{primary:0,secondary:0,cp:2},2:{primary:0,secondary:0,cp:2}},miracleSerial:2,miracleDice:{[owner]:[{id:1,value:1},{id:2,value:6}]},models:s.models?.map(m=>({...m,position:{x:20,y:20}}))} as Snapshot;
}
test('Acts of Faith: re-roll an Advance already substituted without refund or second Act',async()=>{
 const owner=1,s=await fixture(owner),id=s.models![0].id;
 const first=act(s,owner,{type:'rollAdvance',id,miracle:1});
 assert.equal(advanceFor(first,id),1);assert.ok(canRerollAdvance(first,owner,id));
 assert.throws(()=>act(first,owner,{type:'rerollAdvance',id,miracle:2}),/Miracle Die/);
 const second=withEvaluationSeed(1972,()=>act(first,owner,{type:'rerollAdvance',id}));
 assert.equal(second.diceStats?.[owner]?.d6?.count,1);assert.equal(second.scores?.[owner]?.cp,1);
 assert.deepEqual(second.miracleDice?.[owner],[{id:2,value:6}]);assert.equal(actsOfFaithUsed(second,'1-0'),1);
 assert.equal(canRerollAdvance(second,owner,id),false);
});
test('Acts of Faith: command schema preserves Miracle Die and consumes it on Advance re-roll',async()=>{
 const owner=2,s=await fixture(owner),id=s.models![0].id;
 const first=withEvaluationSeed(1972,()=>act(s,owner,{type:'rollAdvance',id}));
 const c=command.parse({id:'11111111-1111-4111-8111-111111111111',version:0,action:{type:'rerollAdvance',id,miracle:2}}).action;
 assert.deepEqual(c,{type:'rerollAdvance',id,miracle:2});
 const second=act(first,owner,c);assert.equal(advanceFor(second,id),6);
 assert.equal(second.diceStats?.[owner]?.d6?.count,1);assert.equal(second.scores?.[owner]?.cp,1);
 assert.deepEqual(second.miracleDice?.[owner],[{id:1,value:1}]);assert.equal(actsOfFaithUsed(second,id.split('-').slice(0,2).join('-')),1);
});
