import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { initial, missionPack, canReplaceTacticalSecondary, commandBattleShockTests, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates } from '../apps/server/ai-policy.ts';

const pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
const board={id:'tactical-mission-timing',name:'Test board',terrain:[],objectives:[]};
function setup(actor:Seat=1){
 const profile={name:'Infantry officer',count:1,movement:6,wounds:4,leadership:7,oc:1,keywords:['INFANTRY'],footprint:{shape:'round' as const,diameter:32}};
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Officer 1',models:[profile]}]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[{name:'Officer 2',models:[profile]}]}).state;
 const turn=4+actor,ps=(active:string[])=>({primary:'Battlefield Dominance',mode:'tactical' as const,active,spent:[],earned:{},drawn:[],replaced:false,lastDraw:turn});
 return {...s,phase:0,active:actor,firstPlayer:1,round:2,layout:board,scores:{1:{cp:3,primary:0,secondary:0},2:{cp:3,primary:0,secondary:0}},
 missions:{pack,queued:[],players:{1:ps(actor===1?['a-grievous-blow']:[]),2:ps(actor===2?['a-grievous-blow']:[])}},
 models:s.models!.map(m=>({...m,position:{x:m.owner===1?10:40,y:10},wounds:m.owner===actor?2:4}))} as Snapshot;
}
for(const actor of [1,2] as const)test('paid Tactical replacement waits for mandatory Battle-shock, seat '+actor,()=>{
 const s=setup(actor),card='a-grievous-blow',cmd={type:'replaceSecondary' as const,card},t=commandBattleShockTests(s,actor)[0];
 assert.ok(t);assert.equal(canReplaceTacticalSecondary(s,actor,card),false);
 assert.throws(()=>applyAction(s,[],actor,cmd),/Battle-shock/);
 const options=candidates({state:s,turnStart:s,actor,layouts:[board]});
 assert.equal(options.some(o=>o.action?.type==='replaceSecondary'),false);
 assert.equal(options.some(o=>o.action?.type==='rollBattleShock'),true);
 const ready=applyAction(s,[],actor,{type:'rollBattleShock',id:t.id,dice:[6,6]}).state;
 assert.equal(commandBattleShockTests(ready,actor).length,0);
 assert.equal(canReplaceTacticalSecondary(ready,actor,card),true);
 const next=candidates({state:ready,turnStart:s,actor,layouts:[board]});
 assert.equal(next.some(o=>o.action?.type==='replaceSecondary'),true);
 const replaced=applyAction(ready,[],actor,cmd).state;
 assert.equal(replaced.scores![actor]!.cp,2);
 assert.deepEqual(replaced.missions!.players![actor].spent,[card]);
 assert.equal(canReplaceTacticalSecondary(replaced,actor,replaced.missions!.players![actor].active[0]),false);
});

import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../apps/server/mission-scoring-hook.ts';
import { cpTurn, opponentSecondaryScoringDeferred } from '@techlab/protocol';

for(const actor of [1,2] as const)test('active Tactical scoring and CP discard precede opponent scoring, seat '+actor,()=>{
 const enemy:Seat=actor===1?2:1;
 let s=setup(actor);
 s.phase=4;s.pending={type:'transition',reaction:null,approvals:[],endTurn:true,missionsSettled:true,opponentSecondariesPending:true};
 s.setup={...s.setup,defender:1,sideWinner:1,ready:[]};
 s.layout={...board,zones:{defender:[{x:0,y:0},{x:10,y:0},{x:10,y:44},{x:0,y:44}],attacker:[{x:50,y:0},{x:60,y:0},{x:60,y:44},{x:50,y:44}]},objectives:[
  {name:'Домашняя цель защитника 1',marker:{x:5,y:20}},{name:'Домашняя цель атакующего 2',marker:{x:55,y:20}},{name:'Центральная цель 1',marker:{x:30,y:22}}]};
 s.models=s.models!.map(m=>({...m,wounds:4,position:m.owner===actor?{x:30,y:22}:{x:enemy===1?5:55,y:20}}));
 const m=s.missions!.players!,turn=cpTurn(s);m[actor].active=['cleanse','assassination'];m[actor].cleanse={turn,actions:[{unit:actor+'-0',objective:2}]};
 s.unitActions={[actor+'-0']:turn};m[enemy].active=['defend-stronghold'];
 const awards=awardMissionsAtTransition(s,'turn',[]);
 assert.deepEqual(awards.filter(x=>x.category==='secondary').map(x=>[x.player,x.source,x.delta]),[[actor,'Cleanse',2]]);
 assert.equal(s.scores![enemy]!.secondary,0);assert.equal(opponentSecondaryScoringDeferred(s,enemy),true);
 assert.deepEqual(candidates({state:s,turnStart:s,actor:enemy,layouts:[s.layout!]}).map(x=>x.action.type),['approve']);
 assert.throws(()=>applyAction(s,[],enemy,{type:'scoreSecondary',card:'defend-stronghold',points:5}),/активный игрок/);
 const next=(n:Seat,action:any)=>withMissionScoring((st,t)=>awardMissionsAtTransition(st,t,[]).map(a=>a.source),()=>applyAction(s,[],n,action).state);
 s=next(actor,{type:'discardSecondaries',cards:['assassination']});assert.equal(s.scores![actor]!.cp,4);assert.equal(s.scores![enemy]!.secondary,0);
 s=next(enemy,{type:'approve'});assert.equal(s.scores![enemy]!.secondary,0);
 s=next(actor,{type:'approve'});assert.equal(s.scores![enemy]!.secondary,5);assert.equal(s.scores![actor]!.secondary,2);
 assert.equal(opponentSecondaryScoringDeferred(s,enemy),false);assert.deepEqual(s.pending?.type==='transition'&&s.pending.approvals,[actor]);
});

test('opponent manual scoring in review does not reopen active CP discard after approval',()=>{
 let s=setup(2);s.phase=4;
 s.pending={type:'transition',reaction:null,approvals:[],endTurn:true,missionsSettled:true,opponentSecondariesPending:true,declinedSecondaries:{1:['defend-stronghold']}};
 s.setup={...s.setup,defender:1,sideWinner:1,ready:[]};
 s.layout={...board,zones:{defender:[{x:0,y:0},{x:10,y:0},{x:10,y:44},{x:0,y:44}],attacker:[{x:50,y:0},{x:60,y:0},{x:60,y:44},{x:50,y:44}]},objectives:[{name:'Домашняя цель защитника 1',marker:{x:5,y:20}}]};
 s.models=s.models!.map(m=>({...m,wounds:4,position:{x:m.owner===1?5:40,y:20}}));s.missions!.players![1].active=['defend-stronghold'];s.missions!.players![2].active=['assassination'];
 const next=(n:Seat,action:any)=>withMissionScoring((st,t)=>awardMissionsAtTransition(st,t,[]).map(a=>a.source),()=>applyAction(s,[],n,action).state);
 s=next(2,{type:'approve'});assert.equal(s.scores![1]!.secondary,0);
 s=next(1,{type:'scoreSecondary',card:'defend-stronghold',points:5});assert.equal(s.scores![1]!.secondary,5);
 assert.deepEqual(s.pending?.type==='transition'&&s.pending.approvals,[]);
 assert.throws(()=>next(2,{type:'discardSecondaries',cards:['assassination']}),/Сброс/);
 assert.equal(s.scores![2]!.cp,3);
});
