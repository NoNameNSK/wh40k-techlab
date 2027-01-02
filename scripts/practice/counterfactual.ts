import {contrasts,estimateEffect,acceptEffect,type EffectMode,type EffectModel} from '../../apps/server/practice/paired-value.ts';
import {streamDecision,type StreamMode,type StreamModel} from '../../apps/server/practice/stream-value.ts';
import type {Seat,Snapshot} from '@techlab/protocol';
import {positionFeatures} from '../../apps/server/practice/strategy.ts';
import {evaluatePracticeCandidate,type PracticeDecision} from '../../apps/server/practice/policy.ts';
import {assessShot} from '../../apps/server/practice/probability-policy.ts';
import {chargeRouteProof} from '../../apps/server/practice/charge-target-ranking.ts';
import {testRoll} from '../../apps/server/practice/probability.ts';
import {contentHash,type Action} from '../../apps/server/practice/simulator.ts';
import {challenger} from './consequence-bot.ts';
import {refineDecision} from './probability-bot.ts';

export function proposal(s:Snapshot,seat:Seat,d:PracticeDecision){
  const {original}=refineDecision(s,seat,d,'control');
  if(s.preBattle||s.active!==seat||!s.layout)return;
  const move=original.type==='reformUnit';
  if(move?(![2,4].includes(s.round)||s.phase!==1):s.round<3)return;
  const alternative=contentHash(original)!==contentHash(d.action)?d.action:challenger(original,d.alternatives??[]);
  if(!alternative||alternative.type!==original.type)return;
  // Only features available at decision time. Never evaluate a random
  // combat preview as if it were an observed outcome.
  function describe(a:Action){
    if(a.type==='reformUnit'){
      const next=evaluatePracticeCandidate(s,seat,a,{plan:d.plan}).next;
      const f=positionFeatures(next,seat);
      return [f.objectives/5,f.staging,f.threat/4,f.mission,0,0];
    }
    if(a.type==='proposeShot'){
      const shot=assessShot(s,seat,a,d.plan,'probabilistic');
      if(shot)return [0,0,0,0,shot.score/3,shot.wipe];
    }
    if(a.type==='rollCharge'&&a.targets?.length===1){
      let n=0;
      const proof=chargeRouteProof(s,seat,a,{seed:0x50524143,layouts:[s.layout!],missionPack:s.missions?.pack,
        budget:{remaining:()=>12-n,stopped:()=>n>=12,onProbe:()=>n++,deadline:3000,clock:()=>0}});
      if(proof)return [0,0,0,0,0,testRoll('charge',proof.requiredRoll)];
    }
  }
  const a=describe(original),b=describe(alternative);
  if(!a||!b)return;
  const diff=b.map((x,i)=>Math.max(-2,Math.min(2,x-a[i])));
  return {original,alternative,kind:original.type,round:s.round,
    x:[Number(move),Number(original.type==='rollCharge'),Number(original.type==='proposeShot'),
      Number(s.round>=4),Math.tanh(d.plan.score.margin/10),...diff]};
}
export type Proposal=NonNullable<ReturnType<typeof proposal>>;
export type Example=Proposal&{seed:number;seat:Seat;version:number;before:string;baseline:number;result:number;delta:number};

export type EffectSession={used:Set<string>}&(
  {model:EffectModel;mode:EffectMode}|{model:StreamModel;mode:StreamMode});
export function pairedDecision(s:Snapshot,seat:Seat,d:PracticeDecision,session:EffectSession){
  const candidate=proposal(s,seat,d);
  if(!candidate)return {action:refineDecision(s,seat,d,'control').action};
  const key=candidate.kind==='reformUnit'?'move-'+s.round:'combat';
  if(session.used.has(key))return {action:candidate.original};
  if(session.mode!=='risk')session.used.add(key);
  if(session.mode==='streams'||session.mode==='risk'){
    const decision=streamDecision(session.model,session.mode,candidate.kind,candidate.x);
    if(!decision)return {action:candidate.original};
    if(decision.changed)session.used.add(key);
    return {action:decision.changed?candidate.alternative:candidate.original,trace:{...candidate,...decision}};
  }
  const stable=session.mode!=='paired';
  const x=stable?contrasts(candidate.x):candidate.x;
  if(!('weights' in session.model))throw Error('Expected single-stream model');
  const effect=estimateEffect(session.model,x);
  const changed=acceptEffect(session.mode,candidate.kind,x,effect.gain,effect.minimum);
  return {action:changed?candidate.alternative:candidate.original,trace:{...candidate,x,...effect,changed}};
}
