import type {Seat,Snapshot,Layout,MissionPack} from '@techlab/protocol';
import {freeChargeRerollRule,sacredBannerReroll} from '@techlab/protocol';
import {choosePracticeAction,type PracticeDecision} from '../../apps/server/practice/policy.ts';
import {compareConsequences,type Horizon} from '../../apps/server/practice/consequences.ts';
import {contentHash,type Action} from '../../apps/server/practice/simulator.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';

import type {LearnedModel} from '../../apps/server/practice/opponent.ts';

export type SearchSession={used:Set<string>}&(
  {mode:'adaptive'|'tuned'|'confirmed'}|{mode:'modeled'|'calibrated';model:LearnedModel});
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
export function challenger(a:Action,choices:Action[]){
  return choices.find(b=>{
    if(a.type==='proposeShot'&&b.type==='proposeShot')
      return a.attacker===b.attacker&&unit(a.target)!==unit(b.target);
    if(a.type==='rollCharge'&&b.type==='rollCharge')
      return a.id===b.id&&a.targets?.length===1&&b.targets?.length===1&&a.targets[0]!==b.targets[0];
    if(a.type==='reformUnit'&&b.type==='reformUnit')
      return a.id===b.id&&b.moves.some(m=>{
        const p=a.moves.find(x=>x.id===m.id)?.position;
        return p&&Math.hypot(m.position.x-p.x,m.position.y-p.y)>=2;
      });
    return false;
  });
}

export async function planConsequences(s:Snapshot,seat:Seat,d:PracticeDecision,depth:Horizon=2,revised=true,session?:SearchSession){
  const {original,action,prediction}=refineDecision(s,seat,d,'probabilistic');
  // Also challenge a V5 route override with the planner's initial movement.
  if(s.active!==seat||s.preBattle)return {action:original};
  let alternative=contentHash(original)!==contentHash(action)?action:d.action;
  let source=prediction&&alternative===action?'probability':'route';
  if(contentHash(original)===contentHash(alternative)){
    const move=original.type==='reformUnit';
    const key=s.round+'-'+(move?'move':'combat');
    if(!session||session.used.has(key)||(move?![2,4].includes(s.round):s.round<3))return {action:original};
    const other=challenger(original,d.alternatives??[]);
    if(!other)return {action:original};
    alternative=other;
    source='ranked';
    session.used.add(key);
  }
  const paid=alternative.type==='rerollCharge'&&!freeChargeRerollRule(s,seat,alternative.id)||
    alternative.type==='rerollAdvance'&&!sacredBannerReroll(s,seat,alternative.id);
  const model=session&&'model' in session?session.model:undefined;
  const guard=revised?{protect:d.plan.score.margin>0,paid,robust:!!session&&session.mode!=='adaptive',
    lateMove:session?.mode==='calibrated'&&s.round>=4,confirm:session?.mode==='confirmed'||!!model}:undefined;
  const result=await compareConsequences(s,seat,original,alternative,depth,120,guard,!!session,model);
  if(!result)return {action:original};
  return {action:result.action,trace:{round:s.round,phase:s.phase,original,alternative,
    source,kind:source==='ranked'?original.type:prediction?.kind??'movement',forecast:prediction?.details,...result}};
}

export async function chooseConsequenceAction(s:Snapshot,seat:Seat,depth:Horizon=2,config?:{layouts:Layout[];missionPack?:MissionPack;session?:SearchSession}){
  const d=await choosePracticeAction(s,seat,{...labPolicy(),collectAlternatives:!!config?.session,layouts:config?.layouts??(s.layout?[s.layout]:[]),
    missionPack:config?.missionPack??s.missions?.pack});
  if(d)return planConsequences(s,seat,d,depth,true,config?.session);
}
