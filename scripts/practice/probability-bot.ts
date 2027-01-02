import type {Seat,Snapshot,Layout,MissionPack} from '@techlab/protocol';
import {choosePracticeAction,type PracticeDecision} from '../../apps/server/practice/policy.ts';
import {probabilityDecision,type Mode} from '../../apps/server/practice/probability-policy.ts';
import {routeDecision} from './flank-proposal.ts';

export const labPolicy=()=>({clock:()=>0,maxSimulations:256,budgetMs:2000});

// Both the paired runner and a standalone analysis use the same V5 decision.
export function refineDecision(s:Snapshot,seat:Seat,d:PracticeDecision,mode:Mode|'control'){
  const original=routeDecision(s,seat,d)?.action??d.action;
  const prediction=mode==='control'?undefined:probabilityDecision(s,seat,original,d.plan,mode);
  return {original,prediction,action:prediction?.action??original};
}

/** Offline bot. Expects a masked player observation, never a simulator. */
export async function chooseProbabilityAction(s:Snapshot,seat:Seat,mode:Mode='probabilistic',config?:{layouts:Layout[];missionPack?:MissionPack}){
  const d=await choosePracticeAction(s,seat,{...labPolicy(),layouts:config?.layouts??(s.layout?[s.layout]:[]),missionPack:config?.missionPack??s.missions?.pack});
  if(!d)return;
  return refineDecision(s,seat,d,mode);
}
