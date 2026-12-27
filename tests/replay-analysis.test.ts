import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, effectiveReplaySteps, type MatchEvent, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { analyzeReplay } from '../scripts/replay-analysis.ts';
import { replayPointSwings } from '../apps/web/battle-hud.ts';

function fixture() {
  const unit = {name:'Test',models:[{name:'Model',count:1,movement:6,wounds:3,oc:1,save:3,toughness:4,leadership:7,keywords:['INFANTRY'],footprint:{shape:'round' as const,diameter:25.4}}]};
  let base = applyAction(initial,[],1,{type:'setRoster',roster:[unit]}).state;
  base = applyAction(base,[],2,{type:'setRoster',roster:[unit]}).state;
  base = {...base,firstPlayer:1,phase:1,models:base.models!.map((m,i)=>({...m,position:{x:i?50:10,y:19}})),scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}}};
  const state = (x:number,primary=0,phase=1,active:1|2=1):Snapshot=>({...base,phase,active,models:base.models!.map((m,i)=>i?m:{...m,position:{x,y:19}}),scores:{...base.scores,1:{primary,secondary:0,cp:0}}});
  const event = (version:number,after:Snapshot,label:string,voided=false):MatchEvent=>({version,after,label,voided,actor:1});
  return {base,state,event};
}

test('Replay effective history keeps original indices, excludes rollback/redo deltas, and counts replacement movement only',()=>{
 const {base,state,event}=fixture();
 const timeline=[event(2,state(13,1),'Перемещён отряд',true),event(4,state(10),'Игрок 1 · откат к событию 2'),event(7,state(14,2),'Новый ход')];
 const steps=[...effectiveReplaySteps(base,timeline)];
 assert.deepEqual(steps.map(({event,index})=>[event.version,index]),[[7,2]]);
 assert.equal(steps[0].before.models![0].position?.x,10);
 assert.deepEqual(analyzeReplay(base,timeline,'').roles[0].movement,[7]);
 assert.deepEqual(replayPointSwings(base,timeline).map(({version,frame,deltas})=>[version,frame,deltas]),[[7,3,[2,0]]]);
 assert.equal(timeline.length,3);
});

test('Replay redo counts the restored original action rather than its marker, including turn boundary',()=>{
 const {state,event}=fixture();
 const base=state(10,0,4), moved=state(13,1,0,2);
 const timeline=[event(2,moved,'Переход подтверждён обоими'),event(3,base,'Игрок 1 · откат к событию 2',true),event(5,moved,'Игрок 2 · отменил откат №3')];
 const report=analyzeReplay(base,timeline,'');
 assert.deepEqual(report.roles[0].movement,[2]);assert.equal(report.events,3);
 assert.deepEqual(replayPointSwings(base,timeline).map(({version,frame})=>[version,frame]),[[2,1]]);
});

test('Replay marker is a baseline even if the cancelled prefix leaves no preceding effective state',()=>{
 const {base,state,event}=fixture();
 const timeline=[event(2,state(13,5),'old',true),event(4,state(10,1),'Согласованный откат к событию 2'),event(5,state(14,2),'new')];
 const steps=[...effectiveReplaySteps(base,timeline)];assert.equal(steps[0].before.scores?.[1]?.primary,1);
 assert.deepEqual(replayPointSwings(base,timeline).map(({version,deltas})=>[version,deltas]),[[5,[1,0]]]);
});
