import assert from 'node:assert/strict';
import test from 'node:test';
import { orderTyranidGuideArrivals as reorder } from '../apps/server/ai-pdf-arrival-playbook.ts';
const roster=Array.from({length:14},()=>({name:'spacer'}));
for(const [i,name] of [[0,'Hive Tyrant'],[1,'Trygon'],[2,'Trygon'],[3,'Mawloc'],[4,'The Red Terror'],
  [5,'Raveners'],[6,'Haruspex'],[9,'Biovores'],[13,'Maleceptor']])roster[i]={name};
roster[2].enhancements=['Vanguard Intellect'];
const board=(round,more={})=>({armyFactions:{1:'Tyranids'},firstPlayer:1,active:1,round,phase:1,
  rosterDetachments:{1:['Subterranean Assault']},armies:{1:roster},...more});
const arrive=(index,tunnelMarker)=>({action:{type:'arriveUnit',id:'1-'+index+'-0-0',tunnelMarker,placements:[]}});
const request={action:{type:'request'}};
test('prioritizes the enhanced Trygon in round 1 without deleting fallbacks',()=>{
  const choices=[request,arrive(1),arrive(2)];
  const next=reorder(board(1),1,choices);
  assert.deepEqual(next[0].action,choices[2].action);
  assert.deepEqual(next.slice(1),choices.slice(0,2));
});
test('considers Haruspex via a tunnel only after an observed same-turn Mawloc arrival',()=>{
  const mawloc=arrive(3), haru=arrive(6,'1-tunnel'), edge=arrive(6);
  const choices=[request,edge,haru,mawloc];
  assert.deepEqual(reorder(board(2),1,choices)[0].action,mawloc.action);
  const nextBoard=board(2,{arrivals:{'1-3':{round:2,active:1}}});
  assert.deepEqual(reorder(nextBoard,1,choices)[0].action,haru.action);
  const noTunnel=[request,edge];
  assert.equal(reorder(nextBoard,1,noTunnel),noTunnel);
});
test('does not intervene on another list or through an unrelated action window',()=>{
  const choices=[request,arrive(2)];
  assert.equal(reorder(board(1,{armies:{1:[]}}),1,choices),choices);
  assert.equal(reorder(board(1,{pending:{type:'request'}}),1,choices),choices);
  const actions=[{action:{type:'moveUnit',id:'1-0-0-0'}},...choices];
  assert.equal(reorder(board(1),1,actions),actions);
});
