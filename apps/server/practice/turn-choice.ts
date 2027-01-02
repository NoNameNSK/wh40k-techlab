import type {Seat,Snapshot} from '@techlab/protocol';
import {formation,utility} from './team-position.ts';
import {FullTurn,styles,type Style,type TurnModel} from './full-turn.ts';
import type {Action} from './simulator.ts';

import {forecast,replyFeatures,type ReplyModel} from './reply-model.ts';

export const arms=['v5',...styles] as const;
export type Arm=typeof arms[number];
export const inputs=['bias','late','first','margin','flags','army','exposure','pressure','cards'] as const;
export function context(s:Snapshot,seat:Seat){
  const x=formation(s,seat,s).x;
  const vp=(i:Seat)=>(s.scores?.[i]?.primary??0)+(s.scores?.[i]?.secondary??0);
  return [1,(s.round-3),Number(seat===s.firstPlayer)*2-1,
    Math.max(-1,Math.min(1,(vp(seat)-vp(seat===1?2:1))/15)),(x[13]-x[5])/2,x[6]/3,x[7]/2,x[12]/2,x[3]/5];
}
export function armedPlanner(model:TurnModel,arm:Arm){
  if(arm==='v5')return;
  const plan=new FullTurn(model,true);
  plan.forced=arm;
  return plan;
}
export type StrategyWeights=Record<Style,number[]>;
export function rankPlans(x:number[],weights:StrategyWeights,streams:StrategyWeights[]=[]){
  // Require the advantage to survive fitting each dice stream independently.
  return styles.map(style=>({style,gain:Math.min(utility(weights[style],x),...streams.map(w=>utility(w[style],x)))})).sort((a,b)=>b.gain-a.gain);
}

export function selectArm(rank:ReturnType<typeof rankPlans>,robust:boolean):Arm{
  return rank[0].gain>(robust ? .25:0)?rank[0].style:'v5';
}
export type CounterModel={reply?:ReplyModel;streams?:StrategyWeights[];weights?:StrategyWeights;inputs:string[];seeds:number[];model:string;values:string};
export type TurnChoice={round:number;version:number;arm:Arm;x:number[];baseline?:number;rank:ReturnType<typeof rankPlans>};
export class CounterSession{
  choices:TurnChoice[]=[];
  changes:FullTurn['changes']=[];
  start?:Snapshot;
  plan?:FullTurn;
  begin(s:Snapshot,seat:Seat,version:number,model:CounterModel,turn:TurnModel,scenario?:{page:number;lineup:number}){
    if(!s.firstPlayer||s.preBattle||s.active!==seat||s.phase!==0||s.round<2||s.round>4||s.round===this.start?.round)return;
    const x=context(s,seat);
    if(model.reply&&!scenario)throw Error('missing deployment and roster for reply forecast');
    const prediction=model.reply?forecast(replyFeatures(x,seat,scenario!.lineup,scenario!.page),model.reply):undefined;
    const rank=prediction?.rank??rankPlans(x,model.weights!,model.streams);
    const arm=selectArm(rank,!!model.streams);
    this.start=s;
    this.plan=armedPlanner(turn,arm);
    this.choices.push({round:s.round,version,arm,x,rank,...(prediction?{baseline:prediction.baseline}:{})});
  }
  decide(s:Snapshot,actor:Seat,version:number,base:Action,choices:Action[],values:number[]){
    if(!this.plan||!this.start||this.start.round!==s.round||s.active!==actor)return base;
    const before=this.plan.changes.length;
    const selected=this.plan.decide(s,actor,this.start,version,base,choices,values,false);
    if(this.plan.changes.length>before)this.changes.push(this.plan.changes[before]);
    return selected;
  }
}
