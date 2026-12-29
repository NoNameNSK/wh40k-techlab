import assert from 'node:assert/strict';
import test from 'node:test';
import {applyAction} from '../apps/server/match.ts';
import {command,cpTurn,initial,movementPhaseKey,type Roster,type Snapshot,type Command} from '@techlab/protocol';
const unit=(name:string,keywords=['MONSTER'],count=1):Roster[number]=>({name,models:[{name,count,movement:10,wounds:8,oc:2,save:3,toughness:7,leadership:7,keywords,footprint:{shape:'round',diameter:60}}]});
function seed(extra?:Roster[number]) {
 let state=applyAction(initial,[],1,{type:'setRoster',roster:[unit('Monster'),...(extra?[extra]:[])]}).state;
 state=applyAction(state,[],2,{type:'setRoster',roster:[unit('Enemy',['INFANTRY'])]}).state;
 return {...state,firstPlayer:1 as const,active:1 as const,phase:1,
  layout:{id:'manual-route',name:'Wall',terrain:[{name:'Solid wall',category:'dense' as const,height:3,polygon:[{x:8,y:9},{x:9,y:9},{x:9,y:13},{x:8,y:13}],platforms:[]}],objectives:[]},
  models:state.models!.map((m,i)=>({...m,position:m.owner===2?{x:40,y:30}:i===0?{x:6,y:10}:{x:15,y:12}}))} as Snapshot;
}
function step(s:Snapshot,x:number,y:number,id='1-0-0-0',angle?:number){
 const action=command.parse({id:'12345678-1234-4234-8234-123456789abc',version:1,
  action:{type:'placeModel',id,position:{x,y},angle,continueMove:true}}).action;
 return applyAction(s,[],1,action).state;
}
const finish=(s:Snapshot,action:Command['action']={type:'checkUnit',id:'1-0-0-0'})=>applyAction(s,[],1,action).state;
test('manual atomic compatibility and explicit segmented wall route',()=>{
 const s=seed();
 assert.throws(()=>step(s,11,10),/препятств/);
 const atomic=applyAction(s,[],1,{type:'placeModel',id:'1-0-0-0',position:{x:6,y:7}}).state;
 assert.equal(atomic.normalMoveCompleted?.['1-0'],movementPhaseKey(s));
 assert.equal(atomic.manualMovementDraft,undefined);
 assert.throws(()=>step(atomic,11,7),/уже завершил/);
 let route=step(s,6,7);
 assert.equal(route.manualMovementDraft,'1-0');assert.deepEqual(route.proximityMoveDraft,['1-0']);
 assert.equal(route.models![0].movementUsed?.distance,3);
 assert.equal(route.normalMoveCompleted,undefined);assert.equal(route.lastMovement,undefined);
 route=step(route,11,7);
 assert.equal(route.models![0].movementUsed?.distance,8);
 assert.throws(()=>step(route,14,7),/лимите/);
 assert.throws(()=>finish(route,{type:'checkUnit',id:'1-0-0-0',override:'test bypass'}),/без исключений/);
 assert.equal(route.manualMovementDraft,'1-0');
 const final=finish(route);
 assert.equal(final.normalMoveCompleted?.['1-0'],movementPhaseKey(s));
 assert.equal(final.manualMovementDraft,undefined);assert.deepEqual(final.proximityMoveDraft,[]);
 assert.deepEqual(final.lastMovement?.units,['1-0']);
 assert.throws(()=>step(final,11,8),/уже завершил/);
});
test('manual invalid endpoint retains draft, excludes overrides and movement-mode changes',()=>{
 let s=seed(unit('Friendly',['INFANTRY']));
 s.layout={id:'clear',name:'Clear',terrain:[],objectives:[]};
 s.models![1].position={x:6,y:13};
 s=step(s,6,13);
 assert.equal(s.manualMovementDraft,'1-0');
 assert.throws(()=>finish(s),/Исправьте конечную позицию/);
 assert.throws(()=>finish(s,{type:'request'}),/Исправьте позиции/);
 assert.throws(()=>step(s,15,13,'1-1-0-0'),/Сначала завершите/);
 assert.throws(()=>finish(s,{type:'rollAdvance',id:'1-0-0-0'}),/Сначала завершите/);
 assert.throws(()=>finish(s,{type:'moveUnit',id:'1-0-0-0',position:{x:10,y:10}}),/Сначала завершите/);
 assert.throws(()=>finish(s,{type:'placeModel',id:'1-0-0-0',position:{x:10,y:10}}),/Сначала завершите/);
 assert.equal(s.manualMovementDraft,'1-0');assert.equal(s.normalMoveCompleted,undefined);
 s=step(s,9,13);
 const final=finish(s,{type:'request'});
 assert.equal(final.manualMovementDraft,undefined);
 assert.equal(final.normalMoveCompleted?.['1-0'],movementPhaseKey(s));
 assert.ok(final.pending || final.phase!==s.phase);
});
test('manual Advance preserves budget, marks finished and forbids another manual segment',()=>{
 let s=seed();
 s.advances={'1-0':{turn:cpTurn(s),roll:2}};
 s.layout={id:'clear',name:'Clear',terrain:[],objectives:[]};
 s=step(s,6,17);s=step(s,9,17);
 assert.equal(s.models![0].movementUsed?.distance,10);
 assert.throws(()=>step(s,12,17),/лимите/);
 const final=finish(s);
 assert.equal(final.normalMoveCompleted?.['1-0'],movementPhaseKey(s));
 assert.throws(()=>step(final,10,17),/уже завершил/);
});
test('partial action cannot be used for multi-model or out-of-phase movement',()=>{
 const s=seed(unit('Squad',['INFANTRY'],2));
 assert.throws(()=>step(s,15,14,'1-1-0-0'),/Пошаговое движение/);
 assert.throws(()=>step({...s,phase:2},6,7),/Пошаговое движение|движение/);
 const legacy=applyAction(s,[],1,{type:'placeModel',id:'1-1-0-0',position:{x:15,y:13}}).state;
 assert.equal(legacy.manualMovementDraft,undefined);
 assert.ok(legacy.proximityMoveDraft?.includes('1-1'));
});
