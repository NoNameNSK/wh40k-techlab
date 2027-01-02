import type {Seat,Snapshot,Layout,MissionPack} from '@techlab/protocol';
import {freeChargeRerollRule,sacredBannerReroll} from '@techlab/protocol';
import {choosePracticeAction,type PracticeDecision} from '../../apps/server/practice/policy.ts';
import {compareConsequences,type Horizon} from '../../apps/server/practice/consequences.ts';
import {contentHash} from '../../apps/server/practice/simulator.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';

export async function planConsequences(s:Snapshot,seat:Seat,d:PracticeDecision,depth:Horizon=2,revised=true){
  const {original,action,prediction}=refineDecision(s,seat,d,'probabilistic');
  // Also challenge a V5 route override with the planner's initial movement.
  const alternative=contentHash(original)!==contentHash(action)?action:d.action;
  if(contentHash(original)===contentHash(alternative)||s.active!==seat)return {action:original};
  const paid=alternative.type==='rerollCharge'&&!freeChargeRerollRule(s,seat,alternative.id)||
    alternative.type==='rerollAdvance'&&!sacredBannerReroll(s,seat,alternative.id);
  const guard=revised?{protect:d.plan.score.margin>0,paid}:undefined;
  const result=await compareConsequences(s,seat,original,alternative,depth,120,guard);
  if(!result)return {action:original};
  return {action:result.action,trace:{round:s.round,phase:s.phase,original,alternative,
    kind:prediction?.kind??'movement',forecast:prediction?.details,...result}};
}

export async function chooseConsequenceAction(s:Snapshot,seat:Seat,depth:Horizon=2,config?:{layouts:Layout[];missionPack?:MissionPack}){
  const d=await choosePracticeAction(s,seat,{...labPolicy(),layouts:config?.layouts??(s.layout?[s.layout]:[]),
    missionPack:config?.missionPack??s.missions?.pack});
  if(d)return planConsequences(s,seat,d,depth);
}
