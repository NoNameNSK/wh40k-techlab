import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, chargeFor, chargeDeclarationStratagemOptions, type ModelProfile, type Snapshot, type Command } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';
const profile:ModelProfile = {name:'Model',count:1,movement:8,wounds:3,toughness:4,save:4,leadership:7,oc:1,
 keywords:['INFANTRY'],footprint:{shape:'round',diameter:25.4},weapons:[]};
const rule='A Deadly Snare';
const buy={ type:'useRosterStratagem', rule, units:['2-0'] } satisfies Command['action'];
const fixture=(far=false,alternative=false):Snapshot=>{
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Charge',models:[{...profile,count:2,keywords:['TYRANIDS','INFANTRY']}]}]}).state;
 s=applyAction(s,[],2,{type:'setRoster',armyFaction:'Genestealer Cults',detachments:['Host of Ascension'],roster:[
  {name:'Cult',models:[{...profile,keywords:['GENESTEALER CULTS','INFANTRY']}]},
  ...(alternative?[{name:'Other Cult',models:[{...profile,keywords:['GENESTEALER CULTS','INFANTRY']}]}]:[])
 ]}).state;
 const positions=[{x:18,y:19},{x:15.9,y:19},{x:far?30.95:25,y:19},{x:16,y:28}];
 s.models!.forEach((m,i)=>m.position=positions[i]);s.models![0].wounds=1;
 return {...s,firstPlayer:1,active:1,round:2,phase:3,phaseOpening:'2:1:3',layout:{id:'test',name:'Test',objectives:[],terrain:[]},
  rosterDetachments:{1:[],2:['Host of Ascension']}, scores:{1:{cp:0,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}},
  setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}}};
};
const apply=(s:Snapshot,seat:1|2,action:Command['action'],faces:number[]=[])=>withRecordedMatchRandom(faces,()=>applyAction(s,[],seat,action)).state;
const declare=(s:Snapshot,post:boolean)=>apply(s,1,{type:'rollCharge',id:'1-0-0-0',targets:post?[]:['2-0']},post?[6,6]:[]);
const select=(s:Snapshot,unit='2-0')=>apply(s,1,{type:'chooseChargeTargets',id:'1-0-0-1',targets:[unit]});
test('Deadly Snare at selected targets retains the original charge dice',()=>{
 const rolled=declare(fixture(),true);
 assert.deepEqual(chargeFor(rolled,'1-0')?.dice,[6,6]);
 const pending=select(rolled);
 assert.deepEqual(chargeDeclarationStratagemOptions(pending,2).map(x=>x.rule),[rule]);
 const resolved=apply(pending,2,buy,[2,1]);
 assert.equal(resolved.scores?.[2]?.cp,2);assert.equal(resolved.models![0].wounds,0);
 assert.deepEqual(chargeFor(resolved,'1-0')?.dice,[6,6]);
 assert.deepEqual(chargeFor(resolved,'1-0')?.targets,['2-0']);
 assert.equal(resolved.pendingChargeDeclaration,undefined);
 assert.equal(resolved.diceStats?.[1]?.d6?.count,2);
});
test('Deadly Snare does not refund on preselected out-of-range charge',()=>{
 const pending=declare(fixture(true),false);
 const resolved=apply(pending,2,buy,[2,1]);
 assert.equal(resolved.scores?.[2]?.cp,2);assert.equal(resolved.models![0].wounds,0);
 assert.equal(resolved.chargeCancelled?.['1-0'],'2:1:3');
 assert.equal(resolved.pendingChargeDeclaration,undefined);assert.equal(chargeFor(resolved,'1-0'),undefined);
});
test('Deadly Snare permits new eligible target without a second roll',()=>{
 const pending=select(declare(fixture(true,true),true));
 const resolved=apply(pending,2,buy,[2,1]);
 assert.equal(resolved.scores?.[2]?.cp,2);assert.equal(resolved.models![0].wounds,0);
 assert.deepEqual(chargeFor(resolved,'1-0')?.dice,[6,6]);assert.equal(chargeFor(resolved,'1-0')?.targets,undefined);
 const selected=select(resolved,'2-1');
 assert.deepEqual(chargeFor(selected,'1-0')?.targets,['2-1']);
 assert.equal(selected.pendingChargeDeclaration,undefined);
 assert.equal(selected.diceStats?.[1]?.d6?.count,2);
});
test('Declining the selected-target reaction keeps rolled charge and CP',()=>{
 const pending=select(declare(fixture(),true));
 const resolved=apply(pending,2,{type:'declineChargeDeclarationStratagem'});
 assert.equal(resolved.scores?.[2]?.cp,3);
 assert.deepEqual(chargeFor(resolved,'1-0')?.dice,[6,6]);
 assert.deepEqual(chargeFor(resolved,'1-0')?.targets,['2-0']);
 assert.equal(resolved.pendingChargeDeclaration,undefined);
});
