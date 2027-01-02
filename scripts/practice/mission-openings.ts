import {openingRisk} from '../../apps/server/practice/foresight.ts';
import type {ResponseModel} from '../../apps/server/practice/preservation.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {assignActive,missionPlan} from '../../apps/server/practice/mission-planning.ts';
import {predict} from '../../apps/server/practice/specialists.ts';
import {secondaryScoringOptions} from '../../apps/server/mission-options.ts';
import {objectiveControlForState} from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {generateCandidates} from '../../apps/server/practice/candidates.ts';
import type {Action} from '../../apps/server/practice/simulator.ts';

export type Grid=Extract<Action,{type:'deployGrid'}>;
export function openingChoices(s:Snapshot,seat:Seat,a:Grid){
  const choices=[a];
  for(const {action:b} of generateCandidates(s,seat,{layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,
    maxEngineProbes:128,maxCandidates:48,clock:()=>0,seed:0x50524143,expanded:true,deploymentReview:'v3'})){
    if(b.type==='deployGrid'&&b.id===a.id&&choices.every(c=>Math.hypot(c.position.x-b.position.x,c.position.y-b.position.y)>=1))
      choices.push(b);
  }
  return choices;
}

// Training only. Rotate unit and distance rank across paired games.
export function exploreOpening(s:Snapshot,seat:Seat,a:Grid,index:number,ordinal:number){
  if(index<ordinal%3)return a;
  const [, ...others]=openingChoices(s,seat,a);
  const dist=(b:Grid)=>Math.hypot(a.position.x-b.position.x,a.position.y-b.position.y);
  others.sort((l,r)=>dist(r)-dist(l));
  return others.length?others[Math.floor(ordinal/3)%Math.min(others.length,4)]:a;
}

export function rankOpening(s:Snapshot,seat:Seat,a:Grid,weights:number[],prepared=false,response?:ResponseModel,balanced=false,trade=false){
  const options=openingChoices(s,seat,a).flatMap(action=>{
    const next=evaluatePracticeCandidate(s,seat,action).next;
    const plan=missionPlan(next,seat);
    if(!plan)return [];
    const {features,pairs,first,second}=plan;
    const centre=[first['centre-ground']?.[0],second['centre-ground']?.[0]];
    const held=objectiveControlForState(next).flatMap((o,i)=>o.controller===seat?[i]:[]);
    const estimate=response?openingRisk(next,seat,response):undefined;
    // No opposing placement left: mission features already include visible fire.
    const forecast=trade&&!estimate?.replies.length?undefined:estimate;
    return [{action,features,pairs,centre,held,forecast,score:predict(weights,features)-.25*(forecast?.expected??0)}];
  });
  const base=options[0];
  if(!base||base.action!==a)return;
  const nominal=options.reduce((l,r)=>predict(weights,r.features)>predict(weights,l.features)?r:l);
  // Do not trade away control relative to the mission policy merely to
  // avoid a speculative threat. Keep its placement as a fallback.
  const allowed=options.filter(o=>(!prepared||base.held.every(i=>o.held.includes(i)))&&
    (!balanced||nominal.held.every(i=>o.held.includes(i)))&&
    (!trade||o===nominal||!!o.forecast===!!nominal.forecast));
  const best=allowed.reduce((l,r)=>r.score>l.score?r:l);
  const gain=best.score-base.score;
  const changed=gain>.25;
  return {action:changed?best.action:a,trace:{unit:a.id,count:options.length,allowed:allowed.length,pairs:base.pairs,
    original:a.position,selected:best.action.position,base:base.features,features:best.features,
    centre:best.centre,baselineRisk:base.forecast,forecast:best.forecast,gain,changed}};
}

// After the draw use only visible cards. Compare stationary end-of-turn
// scoring witnesses for the assigned mover. Never award VP in a preview.
export function executeOpening(s:Snapshot,seat:Seat,original:Action,choices:Action[]){
  const cards=s.missions?.players?.[seat]?.active;
  if(!s.firstPlayer||s.preBattle||s.phase!==1||s.active!==seat||!cards?.length||original.type!=='reformUnit')return;
  const plan=missionPlan(s,seat);
  if(!plan)return;
  const {units}=assignActive(cards,plan.first);
  const id=original.id.split('-').slice(0,2).join('-');
  const tasks=cards.filter((_,i)=>units[i].includes(id));
  const project=(action:Action)=>{
    const next=evaluatePracticeCandidate(s,seat,action).next;
    const awards=secondaryScoringOptions({...next,phase:4},seat,s);
    const total=(only:string[])=>awards.filter(o=>only.includes(o.card)).reduce((v,o)=>v+o.points,0);
    return {action,task:total(tasks),score:total(cards),held:objectiveControlForState(next)
      .flatMap((o,i)=>o.controller===seat?[i]:[])};
  };
  const base=project(original);
  let best=base;
  if(tasks.length)for(const action of choices){
    if(action.type!=='reformUnit'||action.id!==original.id)continue;
    const candidate=project(action);
    if(candidate.task>base.task&&candidate.score>best.score&&base.held.every(i=>candidate.held.includes(i)))best=candidate;
  }
  return {action:best.action,trace:{round:s.round,cards,assignments:units,unit:id,
    tasks,score:base.score,projected:best.score,changed:best!==base}};
}
