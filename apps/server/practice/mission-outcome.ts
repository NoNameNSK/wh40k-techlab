import {evaluatePracticeCandidate} from './policy.ts';
import {preservationValue} from './preservation.ts';
import {invalidMovementPositions} from '@techlab/protocol';
import type {Action} from './simulator.ts';
import {modelInObjectiveRange,type Snapshot,type Seat} from '@techlab/protocol';
import {effectiveControl,primaryScoringOption,secondaryScoringOptions} from '../mission-options.ts';
import {buildTurnPlan} from './strategy.ts';
import {lossRisk} from './foresight.ts';

export const heads=['card','survive','hold','retake'] as const;
export type Head=typeof heads[number];
export type OutcomeModel={weights:Record<Head,number[]>;seeds:number[]};
export type Signal={head:Head;x:number[];horizon:number;objective?:number;card?:string;points?:number};
export const probability=(weights:number[],x:number[])=>{
  if(weights.length!==x.length)throw Error('Outcome feature mismatch');
  const z=weights.reduce((v,w,i)=>v+w*x[i],0);
  return 1/(1+Math.exp(-z));
};
export const unitKey=(id:string)=>id.split('-').slice(0,2).join('-');
const live=(s:Snapshot,id:string)=>s.models?.filter(m=>m.position&&m.wounds>0&&unitKey(m.id)===unitKey(id))??[];
export const opportunities=(s:Snapshot,seat:Seat,start:Snapshot)=>secondaryScoringOptions({...s,phase:4},seat,start);
export function signals(s:Snapshot,seat:Seat,id:string,start:Snapshot){
  const members=live(s,id);
  if(!members.length||s.active!==seat||!s.layout)return [];
  const plan=buildTurnPlan(s,seat);
  const danger=lossRisk(s,members,false);
  const health=members.reduce((v,m)=>v+m.wounds,0)/Math.max(1,members.reduce((v,m)=>v+m.maxWounds,0));
  const control=effectiveControl(s);
  const ours=control.filter(c=>c.controller===seat).length;
  const enemy=control.filter(c=>c.controller&&c.controller!==seat).length;
  const cards=opportunities(s,seat,start);
  const out:Signal[]=[];
  for(const key of s.missions?.players?.[seat]?.active??[]){
    const c=cards.find(c=>c.card===key)??{card:key,points:0};
    const card=s.missions?.pack.secondary.find(a=>a.id===c.card)?.name;
    if(card)out.push({head:'card',horizon:0,card,points:c.points,
      x:[1,s.round/5,danger,health,ours/5,enemy/5,c.points/5,cards.length/2,Number(seat===s.firstPlayer),Number(c.points>0),Number(['display-of-might','secure-no-mans-land','a-tempting-target'].includes(key))]});
  }
  for(let h=1;h<=Math.min(2,5-s.round);h++){
    const common=[1,h-1,s.round/5,danger,health,Number(seat===s.firstPlayer)];
    out.push({head:'survive',horizon:h,x:[...common,members.reduce((n,m)=>n+m.wounds,0)/15,enemy/5]});
    for(const o of plan.objectives){
      const i=o.objective;
      if(control[i]?.controller!==seat)continue;
      const on=members.some(m=>modelInObjectiveRange(m,s.layout!.objectives[i]));
      const x=[...common,o.ours/5,o.theirs/5,Math.min(1,o.danger/5),Number(on),Number(o.territory==='home')];
      for(const head of ['hold','retake'] as const)out.push({head,horizon:h,objective:i,x});
    }
  }
  return out;
}

type Move=Extract<Action,{type:'reformUnit'}>;
export function controlOdds(hold:number,retake:number){
  const scale=Math.max(1,hold+retake);
  return {hold:hold/scale,retake:retake/scale};
}
// Do not erase an attack opportunity for a projected flag alone.
export function acceptOutcome(gain:number,secondaryGain:number,protectedAttack:boolean){
  return gain>1&&(!protectedAttack||secondaryGain>1);
}
export function selectOutcome(s:Snapshot,seat:Seat,start:Snapshot,original:Move,choices:Action[],
  model:OutcomeModel,valueWeights:number[],protectedAttack=false,closing=false){
  if(s.active!==seat||s.phase!==1||s.preBattle||!s.layout)return;
  const plan=buildTurnPlan(s,seat);
  const unit=unitKey(original.id);
  const price=(id:string)=>plan.own.find(u=>u.unit===unitKey(id))?.points??Infinity;
  const moves=choices.filter((a):a is Move=>a.type==='reformUnit');
  const project=(a:Move)=>{
    const state=evaluatePracticeCandidate(s,seat,a,{plan}).next;
    if(!invalidMovementPositions(state,new Set(a.moves.map(m=>m.id))).length)return state;
  };
  const candidates=moves.filter(a=>a.id===original.id&&JSON.stringify(a)!==JSON.stringify(original)).slice(0,6);
  if(!candidates.length)return;
  const cheaper=new Map<string,number>();
  // Only credit cheaper assignments with an actual legal move in the candidate set.
  for(const a of moves.filter(a=>price(a.id)<price(unit)).slice(0,6)){
    const state=project(a);
    if(!state)continue;
    for(const c of opportunities(state,seat,start)){
      const name=s.missions?.pack.secondary.find(m=>m.id===c.card)?.name;
      if(name)cheaper.set(name,Math.max(c.points,cheaper.get(name)??0));
    }
  }
  const values=[1,2].map(h=>s.round+h<=5?preservationValue(plan.own,unit,s.round+h,valueWeights):0);
  function evaluate(a:Move){
    const state=project(a);
    if(!state)return;
    const fs=signals(state,seat,a.id,start);
    const p=(f:Signal)=>probability(model.weights[f.head],f.x);
    const cards=fs.filter(f=>f.head==='card'&&f.points).map(f=>({name:f.card!,vp:f.points!,p:p(f),
      cheaper:(cheaper.get(f.card!)??0)>=f.points!}));
    const secondary=cards.reduce((sum,c)=>sum+c.vp*c.p*(c.cheaper?.5:1),0);
    let control=0,future=0;
    const survival:number[]=[];
    for(const f of fs){
      const discount=f.horizon===1?1:.4;
      if(f.head==='survive'){
        survival.push(p(f));
        future+=discount*values[f.horizon-1]*(p(f)-1);
      }
      if(f.head==='hold'){
        const rival=fs.find(t=>t.head==='retake'&&t.horizon===f.horizon&&t.objective===f.objective)!;
        const odds=controlOdds(p(f),p(rival));
        control+=discount*(odds.hold-odds.retake);
      }
    }
    return {secondary,control,future,survival,cards,score:secondary+2*control+future};
  }
  const base=evaluate(original);
  if(!base)return;
  let best=base,action=original;
  for(const a of candidates){
    const alt=evaluate(a);
    if(alt&&alt.score>best.score){best=alt;action=a;}
  }
  const gain=best.score-base.score;
  let changed=acceptOutcome(gain,best.secondary-base.secondary,protectedAttack);
  let primaryDelta:number|undefined;
  if(closing&&changed&&s.round===5){
    // A final primary award is still pending even with no next command phase.
    const primary=(move:Move)=>{
      const state=project(move)!;
      const option=primaryScoringOption({...state,phase:4},seat,start);
      return option?option.value-(state.scores?.[seat]?.primary??0):0;
    };
    primaryDelta=primary(action)-primary(original);
    if(gain+Math.min(0,primaryDelta)<=1)changed=false;
  }
  return {action:changed?action:original,trace:{base,best,gain,protectedAttack,primaryDelta,changed,round:s.round,unit}};
}
