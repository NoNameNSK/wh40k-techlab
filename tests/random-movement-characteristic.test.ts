import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,roster,randomMovementExpression,randomMovementMinimum,randomMovementRollOption,randomMovementForUnit,randomMovementRecord,movementCharacteristic,pendingRandomMovementUnit,type Snapshot} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
const raw=(movement:unknown,count=2)=>({name:'Synthetic random M',models:[{name:'Synthetic random M',count,movement,wounds:1,oc:1,toughness:3,save:6,leadership:7,keywords:['INFANTRY'],footprint:{shape:'round',diameter:25}}]});
test('Core 02.02.03 random M parses explicit notation, retains minimum and marker; invalid rejects',async()=>{
 for(const expression of ['D6+3','2D6','D3+3']){
  const r=await enrichRegisteredRoster(await prepareRoster([raw(expression)]));
  assert.equal(r[0].models[0].randomMovement,expression);assert.equal(r[0].models[0].movement,randomMovementMinimum(expression));
  assert.deepEqual(roster.parse(r),r);
 }
 for(const expression of ['D0+3','13D6','foo'])assert.equal(roster.safeParse([raw(expression)]).success,false);
 assert.equal(roster.safeParse([{...raw('D6'),models:[raw('D6').models[0],raw('2D6').models[0]]}]).success,false);
 const existing=await prepareRoster([{...raw('D6'),name:'Termagants',models:[{...raw('D6').models[0],name:'Termagant',count:10,keywords:['TYRANIDS','TERMAGANTS']}]}]);
 assert.equal(existing[0].models[0].randomMovement,undefined);assert.equal(existing[0].models[0].movement,6);
});
test('Core 03.01.03 one shared roll committed to a move mode; repeat/wrong seat/no roll denied',async()=>{
 const prepared=await enrichRegisteredRoster(await prepareRoster([raw('2D6')]));
 const seeded=applyAction(initial,[],1,{type:'setRoster',roster:prepared}).state;
 let s:Snapshot={...seeded,round:2,active:1,firstPlayer:1,phase:1,layout:{id:'test',name:'Test',terrain:[],objectives:[]},
  models:seeded.models!.map((m,i)=>({...m,position:{x:20,y:20+i*1.5}}))};
 const id=s.models![0].id;
 assert.equal(randomMovementForUnit(s,id),'2D6');assert.ok(randomMovementRollOption(s,1,id)?.modes.includes('normal'));
 const move=(n:number)=>({type:'reformUnit' as const,id,moves:s.models!.map(m=>({id:m.id,position:{x:20+n,y:m.position!.y}}))});
 assert.throws(()=>applyAction(s,[],1,move(1)),/случайн.*M/i);
 const act={type:'rollRandomMovement' as const,id,mode:'normal' as const};
 assert.throws(()=>applyAction(s,[],2,act),/Случайное M/);
 s=withRecordedMatchRandom([4,5],()=>applyAction(s,[],1,act).state,true);
 assert.deepEqual(randomMovementRecord(s,id)?.rolls,[4,5]);assert.equal(randomMovementRecord(s,id)?.distance,9);
 assert.equal(pendingRandomMovementUnit(s,1),'1-0');assert.equal(s.diceStats?.[1]?.d6?.count,2);
 assert.ok(s.models!.every(m=>movementCharacteristic(s,m,true)===9));
 assert.throws(()=>applyAction(s,[],1,act),/Случайное M/);
 assert.throws(()=>applyAction(s,[],1,{type:'rollAdvance',id}),/тип движен/i);
 assert.throws(()=>applyAction(s,[],1,move(9.1)),/движен|лимит|превыш/i);
 s=applyAction(s,[],1,move(9)).state;assert.ok(s.models!.every(m=>m.position!.x===29));
 assert.equal(randomMovementRecord(s,id)?.completed,true);assert.equal(pendingRandomMovementUnit(s,1),undefined);
});
test('Bot selects the random Move roll before planning and can finish the selected unit',async()=>{
 const {candidates}=await import('../apps/server/ai-policy.ts');
 const prepared=await enrichRegisteredRoster(await prepareRoster([raw('D6+3')]));
 let s=applyAction(initial,[],1,{type:'setRoster',roster:prepared}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[{...prepared[0],name:'Custom fixed enemy',models:[{...prepared[0].models[0],name:'Custom fixed enemy',movement:6,randomMovement:undefined}]}]}).state;
 s={...s,round:2,active:1,firstPlayer:1,phase:1,layout:{id:'test',name:'Test',terrain:[],objectives:[{name:'Centre',marker:{x:30,y:20}}]},
  models:s.models!.map((m,i)=>({...m,position:{x:m.owner===1?20:45,y:20+(i%2)*1.5}}))};
 const frame={state:s,actor:1 as const,turnStart:s,layouts:[s.layout!],autoFinish:true};
 const action=candidates(frame)[0]?.action;
 assert.equal(action?.type,'rollRandomMovement');
 if(action?.type!=='rollRandomMovement')throw Error('expected random movement');
 const result=withRecordedMatchRandom([4],()=>applyAction(s,[],1,action).state,true);
 assert.equal(randomMovementRecord(result,action.id)?.distance,7);
 const legal=candidates({...frame,state:result}).filter(d=>['moveUnit','reformUnit','abandonRandomMovement'].includes(d.action.type));
 assert.ok(legal.length>0);
 assert.doesNotThrow(()=>applyAction(result,[],1,legal[0].action));
});
