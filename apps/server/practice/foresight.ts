import * as P from '@techlab/protocol';
import type {Snapshot,Seat} from '@techlab/protocol';
import {applyAction} from '../match.ts';
import {withEvaluationSeed} from '../match-random.ts';
import {secondaryScoringOptions} from '../mission-options.ts';
import {observePlayer} from './observation.ts';
import {evaluatePracticeCandidate} from './policy.ts';
import {analyzeArmy} from './strategy.ts';
import {profile} from './probability-policy.ts';
import {testRoll} from './probability.ts';
import type {Action} from './simulator.ts';
import {deploymentContext,preservationValue,responseVotes,type ResponseModel} from './preservation.ts';

const unit=(id:string)=>id.split('-').slice(0,2).join('-');
type Model=NonNullable<Snapshot['models']>[number];

// One enemy activation. Direct fire uses a visible supported weapon pool.
// Melee approach is a distance bound, not a claim of a legal charge route.
export function lossRisk(s:Snapshot,targets:Model[],opening:boolean,attacker?:string){
  if(!targets.length)return 0;
  const hp=targets.reduce((n,m)=>n+m.wounds,0);
  let safe=1;
  for(const e of s.models??[]){
    if(attacker&&unit(e.id)!==attacker)continue;
    if(!e.position||e.wounds<=0||e.owner===targets[0].owner)continue;
    const gap=Math.min(...targets.map(t=>P.baseDistance(e,t)));
    const weapons=P.boardModelProfile(s,e)?.weapons??[];
    let strongest=0;
    for(const [index,w] of weapons.entries()){
      let chance=1;
      if(w.range===null){
        const needed=Math.ceil(gap-1-e.movement*(opening?2:1));
        if(needed>12)continue;
        chance=testRoll('charge',needed)*(opening?.25:.6);
      }else{
        if(gap>w.range+e.movement||!targets.some(t=>P.visibleToShooter(s,e,t)))continue;
        if(gap>w.range)chance=.5;
      }
      const pool=profile(s,e,targets,index,w.range===null?1:w.count);
      if(pool)strongest=Math.max(strongest,chance*(pool.wipe*.65+.35*pool.expectedDamage/hp));
    }
    safe*=1-Math.min(1,strongest);
  }
  return 1-safe;
}

export function predictDeployment(s:Snapshot,seat:Seat,model:ResponseModel){
  const other=seat===1?2:1;
  if(s.firstPlayer||s.setup?.deployment?.next!==other)return [];
  const visible=observePlayer(s,other);
  const votes=responseVotes(deploymentContext(visible,other),model.replies);
  const outcomes=[];
  for(const {action,weight} of votes){
    try{
      const next=withEvaluationSeed(0x50524143,()=>applyAction(structuredClone(visible),[],other,action,
        visible.layout?[visible.layout]:[],visible.missions?.pack).state);
      outcomes.push({action,weight,next:observePlayer(next,seat)});
    }catch{
      // An earlier game can have a different empty footprint. Never
      // project a historical placement rejected by the current referee.
      continue;
    }
    if(outcomes.length===3)break;
  }
  const total=outcomes.reduce((n,o)=>n+o.weight,0);
  return outcomes.map(o=>({...o,weight:o.weight/total}));
}

export function openingRisk(s:Snapshot,seat:Seat,model:ResponseModel){
  const replies=predictDeployment(s,seat,model);
  // Living undeployed units remain possible substitutes during deployment.
  const army=analyzeArmy(s,seat).map(u=>({...u,board:u.living>0}));
  const outcomes=replies.length?replies:[{next:s,weight:1}];
  let expected=0;
  for(const u of army){
    const targets=s.models?.filter(m=>m.position&&m.wounds>0&&unit(m.id)===u.unit)??[];
    if(!targets.length)continue;
    const value=preservationValue(army,u.unit,2,model.weights);
    for(const o of outcomes)expected+=o.weight*lossRisk(o.next,targets,true)*value;
  }
  return {expected,replies:replies.map(({action,weight})=>({unit:action.id,position:action.position,weight}))};
}

export function protectMover(s:Snapshot,seat:Seat,original:Action,choices:Action[],model:ResponseModel,balanced=false,trade=false){
  if(!s.firstPlayer||s.phase!==1||s.preBattle||s.active!==seat||s.round>=5||original.type!=='reformUnit')return;
  const id=unit(original.id);
  const value=preservationValue(analyzeArmy(s,seat),id,s.round+1,model.weights);
  if(value<1)return;
  const enemies=trade?analyzeArmy(s,seat===1?2:1).filter(u=>u.board):[];
  function project(action:Action){
    const next=evaluatePracticeCandidate(s,seat,action).next;
    const targets=next.models!.filter(m=>m.position&&m.wounds>0&&unit(m.id)===id)
      .sort((a,b)=>Number(b.wounds<b.maxWounds)-Number(a.wounds<a.maxWounds));
    const risk=lossRisk(next,targets,false);
    const held=P.objectiveControlForState(next).flatMap((o,i)=>o.controller===seat?[i]:[]);
    const points=secondaryScoringOptions({...next,phase:4},seat,s).reduce((n,o)=>n+o.points,0);
    const reach=Math.min(...(next.layout?.objectives??[]).filter(o=>!o.name.startsWith('Домашняя цель'))
      .map(o=>Math.min(...targets.map(m=>P.distanceToObjective(m,o)))));
    // Forgone offensive pressure on the most valuable threatened enemy.
    // Use a single friendly source unit to avoid credit for unrelated guns.
    let pressure=0;
    for(const enemy of enemies){
      const group=next.models!.filter(m=>m.position&&m.wounds>0&&unit(m.id)===enemy.unit);
      const impact=lossRisk(next,group,false,id)*preservationValue(enemies,enemy.unit,s.round+1,model.weights);
      pressure=Math.max(pressure,impact);
    }
    return {action,risk,held,points,reach,targets,pressure};
  }
  const base=project(original);
  if(base.risk*value<1)return;
  let best=base,cost=0;
  for(const action of choices){
    if(action.type!=='reformUnit'||action.id!==original.id)continue;
    const option=project(action);
    if(option.points<base.points||!base.held.every(i=>option.held.includes(i)))continue;
    const travel=balanced?returnCost(base.targets,option.targets,base.reach,option.reach):0;
    const penalty=travel+Math.max(0,base.pressure-option.pressure);
    if(option.risk*value+penalty<best.risk*value+cost){best=option;cost=penalty;}
  }
  const gain=value*(base.risk-best.risk),changed=gain-cost>1;
  return {action:changed?best.action:original,trace:{id,round:s.round,value,risk:base.risk,alternative:best.risk,gain,cost,pressure:base.pressure,retained:best.pressure,changed}};
}

export function returnCost(from:Model[],to:Model[],before:number,after:number){
  let excess=0;
  for(const m of from){
    const p=m.position,q=to.find(t=>t.id===m.id)?.position;
    if(!p||!q)return Infinity;
    excess=Math.max(excess,Math.hypot(p.x-q.x,p.y-q.y)-m.movement);
  }
  const lostGround=Number.isFinite(before)&&Number.isFinite(after)?Math.max(0,after-before):0;
  return .2*excess+.1*lostGround;
}
