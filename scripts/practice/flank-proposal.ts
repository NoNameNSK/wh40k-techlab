import {distanceToObjective,objectiveControlForState,type Snapshot,type Seat} from '@techlab/protocol';
import {generateCandidates,legalActions} from '../../apps/server/practice/candidates.ts';
import {screenProposal} from './screen-proposal.ts';
import {evaluatePracticeCandidate,type PracticeDecision} from '../../apps/server/practice/policy.ts';
import type {Action} from '../../apps/server/practice/simulator.ts';

// Reuse ordinary terrain and movement generation. Only redirect the same actor.
export function flankProposal(s:Snapshot,seat:Seat,a:Action,captureOnly=true):{action:Action;objective:number;originalGap:number;gap:number}|undefined {
  if(a.type!=='reformUnit'||a.moves.length!==1||s.phase!==1||s.pending||s.active!==seat||
      s.preBattle||s.round>3||!s.layout)return;
  const own=s.models?.find(m=>m.id===a.id);
  if(!own?.position||!own.oc||own.battleShocked)return;
  const before=objectiveControlForState(s);
  const incumbent=evaluatePracticeCandidate(s,seat,a).next;
  const baseline=objectiveControlForState(incumbent);
  const moved=incumbent.models?.find(m=>m.id===a.id);
  if(!moved?.position||baseline.some((row,i)=>row.controller===seat&&before[i].controller!==seat))return;
  const friends=s.models!.filter(m=>m.owner===seat&&m.position&&m.wounds&&m.oc&&!m.battleShocked);
  const goal=s.layout.objectives.map((o,i)=>({o,i,gap:distanceToObjective(own,o)}))
    .filter(({o,i,gap})=>o.marker&&before[i].controller===null&&gap>3&&
      !friends.some(m=>distanceToObjective(m,o)<gap))
    .sort((a,b)=>a.gap-b.gap)[0];
  if(!goal)return;
  const unit=own.id.split('-').slice(0,2).join('-');
  let best=Math.min(goal.gap,distanceToObjective(moved,goal.o));
  const originalGap=best;
  let action:Action|undefined;
  generateCandidates(s,seat,{maxEngineProbes:24,maxCandidates:12,seed:0x50524143,
    layouts:[s.layout],missionPack:s.missions?.pack,hierarchyTasks:[{unit,target:goal.o.marker}],
    onLegalCandidate(c,next){
      if(!next||c.action.type!=='reformUnit'||c.action.id!==a.id)return;
      const endpoint=next.models?.find(m=>m.id===a.id);
      if(!endpoint?.position)return;
      const gap=distanceToObjective(endpoint,goal.o);
      if(gap>=best)return;
      const after=objectiveControlForState(next);
      if(after.some((row,i)=>(before[i].controller===seat||baseline[i].controller===seat)&&row.controller!==seat))return;
      if((captureOnly||originalGap-gap<3)&&after[goal.i].controller!==seat)return;
      best=gap;
      action=c.action;
    }});
  return action?{action,objective:goal.i,originalGap,gap:best}:undefined;
}

// A close approach is a staging move, not a claim of control. The ordinary
// screen fallback remains subject to legal preview and protected unit tasks.
export function routeDecision(s:Snapshot,seat:Seat,d:Pick<PracticeDecision,'action'|'plan'>){
  const a=d.action;
  if(a.type!=='reformUnit')return;
  const unit=a.id.split('-').slice(0,2).join('-');
  const task=d.plan.assignments.find(t=>t.unit===unit)?.task;
  if(task==='hold'||task==='mission'||task==='deliver')return;
  const route=flankProposal(s,seat,a,task!=='capture');
  const flank=route&&route.gap<=3?route:undefined;
  const proposal=flank?.action??screenProposal(s,seat,a);
  if(!proposal)return;
  const legal=legalActions(s,seat,[proposal]).length===1;
  return {task,flank,proposal,legal,action:legal?proposal:a};
}
