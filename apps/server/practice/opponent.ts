import type {Seat,Snapshot} from '@techlab/protocol';
import type {Action} from './simulator.ts';
import type {PositionFeatures} from './strategy.ts';
import {choosePracticeAction} from './policy.ts';

export type LearnedModel={
  format:1; weights:number[]; deep: string[]; training:number[]; validation:number[];
};
export function valueInputs(s:Snapshot,seat:Seat,f:PositionFeatures){
  // Predict remaining net VP, not points already scored.
  const left=(11-2*s.round-Number(s.active!==s.firstPlayer))/9;
  const tempo=s.active===seat?1:-1;
  return [tempo,tempo*left,f.objectives/10,f.resources/2,f.cp/3,f.threat/10,
    f.mission,f.staging/3,left*f.objectives/10,left*f.resources/2,left*f.staging/3];
}
export function dot(a:number[],b:number[]){
  if(a.length!==b.length)throw Error('Value feature count mismatch');
  return a.reduce((v,x,i)=>v+x*b[i],0);
}
export function learnedValue(model:LearnedModel,s:Snapshot,seat:Seat,f:PositionFeatures){
  const residual=dot(valueInputs(s,seat,f),model.weights);
  return f.margin+Math.max(-30,Math.min(30,residual));
}

export function replyClass(s:Snapshot,a:Action){
  if(a.type==='reformUnit'||a.type==='proposeShot'||a.type==='rollCharge')
    return a.type+(s.round>=4?'-late':'-early');
}
export async function predictReply(s:Snapshot,seat:Seat,maxSimulations:number){
  return choosePracticeAction(s,seat,{layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,
    clock:()=>0,budgetMs:2000,maxSimulations,plannerSeed:0x50524143});
}
