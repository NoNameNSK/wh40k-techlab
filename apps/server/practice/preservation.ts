import type {Snapshot,Seat} from '@techlab/protocol';
import {analyzeArmy,type UnitAnalysis} from './strategy.ts';
import {predict} from './specialists.ts';

export function resources(units:UnitAnalysis[],round:number){
  const live=units.filter(u=>u.board&&u.living>0);
  const sum=(f:(u:UnitAnalysis)=>number)=>live.reduce((v,u)=>v+f(u),0);
  const left=Math.max(0,Math.min(1,(6-round)/4));
  const mission=sum(u=>Number(u.oc>0)*Math.min(1,u.movement/10)/(1+(u.points??150)/150));
  // Diminishing returns make the last mobile scorer and the last gun
  // more important than another interchangeable copy.
  return [sum(u=>(u.points??150)/100*u.wounds/Math.max(1,u.maxWounds)),
    Math.sqrt(sum(u=>u.oc)),Math.sqrt(mission),Math.sqrt(sum(u=>u.rangedPower)),
    Math.sqrt(sum(u=>u.meleePower)),sum(u=>Number(u.support)),live.length].map(x=>x*left);
}

export function strengthGap(s:Snapshot,seat:Seat){
  const own=resources(analyzeArmy(s,seat),s.round),enemy=resources(analyzeArmy(s,seat===1?2:1),s.round);
  return own.map((v,i)=>v-enemy[i]);
}

export function preservationValue(units:UnitAnalysis[],id:string,round:number,weights:number[]){
  const all=resources(units,round),without=resources(units.filter(u=>u.unit!==id),round);
  return Math.max(0,predict(weights,all.map((v,i)=>v-without[i])));
}

type Grid=Extract<import('./simulator.ts').Action,{type:'deployGrid'}>;
export function deploymentContext(s:Snapshot,actor:Seat){
  const positions=(s.models??[]).flatMap(m=>m.position?[{id:m.id,x:m.position.x,y:m.position.y}]:[]);
  const roster=(s.models??[]).map(m=>[m.id,m.unit,m.width,m.length].join(':')).join('/');
  return {key:[s.layout?.id,s.setup?.defender,actor,s.setup?.deployment?.completed.length,roster].join('|'),positions};
}
export type Context=ReturnType<typeof deploymentContext>;
export type Reply=Context&{seed:number;action:Grid};
export type ValueRow={seed:number;round:number;x:number[];remaining:number};
export type ResponseModel={weights:number[];training:number[];validation:number[];replies:Reply[]};

export function responseVotes(context:Context,replies:Reply[]){
  const past=replies.filter(r=>r.key===context.key).map(r=>{
    let distance=0;
    for(const m of context.positions){
      const q=r.positions.find(p=>p.id===m.id);
      distance+=q?Math.hypot(q.x-m.x,q.y-m.y):30;
    }
    return {r,distance};
  }).sort((a,b)=>a.distance-b.distance);
  const used=new Set<number>(),votes=new Map<string,{action:Grid;weight:number}>();
  for(const {r,distance} of past){
    if(used.has(r.seed))continue;
    used.add(r.seed);
    const key=JSON.stringify(r.action);
    const item=votes.get(key)??{action:r.action,weight:0};
    item.weight+=1/(1+distance);
    votes.set(key,item);
    if(used.size===7)break;
  }
  return [...votes.values()].sort((a,b)=>b.weight-a.weight);
}
