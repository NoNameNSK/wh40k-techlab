import type {Seat,Snapshot} from '@techlab/protocol';
import {PracticeSimulator,contentHash,type Action} from './simulator.ts';
import {decisionOwners} from './candidates.ts';
import {learnedValue,predictReply,replyClass,type LearnedModel} from './opponent.ts';
import {positionFeatures,scoreFromFeatures} from './strategy.ts';

export type Horizon=1|2;
const turn=(s:Snapshot)=>2*s.round+Number(s.active!==s.firstPlayer);
const probes=[0x53a192d7,0x75b09c31];
export const gainThreshold=.15;
const adaptiveProbes=[...probes,0x83461937,0x29174abc,0xa3315ce2];

// A stopping heuristic for paired differences, not a confidence guarantee.
export function needsMorePairs(gains:number[],confirm=false){
  const n=gains.length;
  if(n<2)return true;
  if(n>=adaptiveProbes.length)return false;
  const mean=gains.reduce((a,b)=>a+b,0)/n;
  if(confirm&&n<4&&mean>gainThreshold)return true;
  const se=Math.sqrt(gains.reduce((a,b)=>a+(b-mean)**2,0)/(n*(n-1)));
  return Math.abs(mean-gainThreshold)<=1.5*se || (n<3&&Math.abs(mean-gainThreshold)<.35&&se>0);
}
// The non-terminal strategy score gives one VP a weight of seven.
// Terminal utility prioritises the result and only then the margin.
function outcome(s:Snapshot,seat:Seat,model?:LearnedModel){
  const features=positionFeatures(s,seat);
  const {margin,objectives,resources,cp,threat}=features;
  const heuristic=scoreFromFeatures(s,features)/7;
  const utility=s.finished?Math.sign(margin)*100+margin/100:
    model?learnedValue(model,s,seat,features):heuristic;
  return {margin,objectives,resources,cp,threat,utility,terminal:!!s.finished};
}

async function branch(view:Snapshot,seat:Seat,action:Action,depth:Horizon,seed:number,limit:number,model?:LearnedModel){
  // No room history, private opponent choices, or match dice enter a branch.
  // The bounded continuation deliberately cannot call this planner recursively.
  const config={rulesVersion:'public-rollout-v1',layouts:[view.layout!],missionPack:view.missions?.pack};
  const sim=new PracticeSimulator(config,view,seed);
  const start=turn(view);
  const checkpoints:ReturnType<typeof outcome>[]=[];
  let actor=seat,next=action,replies=0,commands=0,modeled=0,overrides=0;
  while(commands<limit){
    const event=await sim.dispatch(actor,next);
    commands++;
    if(actor!==seat&&event.before.active!==seat)replies++;
    const s=sim.observe(seat);
    if(sim.finished||turn(s)>start+checkpoints.length){
      checkpoints.push(outcome(s,seat,model));
      if(sim.finished||checkpoints.length===depth)return {commands,replies,checkpoints,...(model?{modeled,overrides}:{})};
    }
    const owners=decisionOwners(s,config);
    if(!owners.length)throw Error('no decision owner');
    actor=owners.includes(s.active)?s.active:owners[0];
    const visible=sim.observe(actor);
    const d=await predictReply(visible,actor,16);
    if(!d)throw Error('no continuation at phase '+s.phase);
    next=d.action;
    if(model&&actor!==seat&&actor===visible.active){
      const key=replyClass(visible,d.action);
      if(key&&model.deep.includes(key)){
        modeled++;
        const deep=await predictReply(visible,actor,48);
        if(deep&&contentHash(deep.action)!==contentHash(next)){
          next=deep.action;
          overrides++;
        }
      }
    }
  }
  throw Error('command limit');
}

type Arm=Pick<Awaited<ReturnType<typeof branch>>,'checkpoints'>;
type Sample={base:Arm;candidate:Arm;gain:number};
type Guard={protect:boolean;paid:boolean;robust?:boolean;confirm?:boolean;lateMove?:boolean};
export function selectBranch(samples:Sample[],alternative:Action,guard?:Guard){
  if(!samples.length)throw Error('No paired outcomes');
  const gain=samples.reduce((v,x)=>v+x.gain,0)/samples.length;
  if(gain<=gainThreshold)return {change:false,gain,reason:'retain'};
  if(!guard)return {change:true,gain,reason:'higher-mean'};
  const results=samples.map(x=>{
    const a=x.base.checkpoints.at(-1)!,b=x.candidate.checkpoints.at(-1)!;
    return {vp:b.margin-a.margin,material:b.resources-a.resources,utility:x.gain};
  });
  // Do not let one lucky continuation carry a contested decision.
  if(guard.robust&&results.length>=3){
    const gains=results.map(x=>x.utility);
    const withoutBest=(gains.reduce((a,b)=>a+b,0)-Math.max(...gains))/(gains.length-1);
    if(withoutBest<=gainThreshold)return {change:false,gain,reason:'single-outlier'};
  }
  if(guard.lateMove&&alternative.type==='reformUnit'&&!results.some(x=>x.vp>0||x.material>0))
    return {change:false,gain,reason:'no-late-impact'};
  if(guard.protect&&results.some(x=>x.vp<0||x.utility<0))
    return {change:false,gain,reason:'protect-lead'};
  if(guard.protect&&guard.paid&&!results.some(x=>x.vp>0))
    return {change:false,gain,reason:'save-cp'};
  // Allow a material sacrifice when all continuations improve the position
  // and at least one improves the score without a projected VP loss.
  const compensation=results.every(x=>x.utility>0&&x.vp>=0)&&results.some(x=>x.vp>0);
  if(alternative.type==='reformUnit'&&!compensation&&results.some(x=>x.vp<=0&&x.material<0))
    return {change:false,gain,reason:'exposed-move'};
  return {change:true,gain,reason:'higher-mean'};
}

export async function compareConsequences(view:Snapshot,seat:Seat,original:Action,alternative:Action,
  depth:Horizon=2,limit=120,guard?:Guard,adaptive=false,model?:LearnedModel){
  if((depth!==1&&depth!==2)||!Number.isInteger(limit)||limit<1||limit>120)throw Error('Invalid rollout bounds');
  if(!view.firstPlayer||!view.layout||view.preBattle||view.finished||view.active!==seat||
     contentHash(original)===contentHash(alternative))return;
  const samples=[];
  for(const seed of adaptive?adaptiveProbes:probes){
    try{
      const base=await branch(view,seat,original,depth,seed,limit,model);
      const candidate=await branch(view,seat,alternative,depth,seed,limit,model);
      const a=base.checkpoints.at(-1)!,b=candidate.checkpoints.at(-1)!;
      samples.push({seed,base,candidate,gain:b.utility-a.utility});
      if(adaptive&&!needsMorePairs(samples.map(x=>x.gain),guard?.confirm))break;
    }catch(error){
      return {action:original,depth,samples,reason:'incomplete',failure:String(error)};
    }
  }
  const {change,gain,reason}=selectBranch(samples,alternative,guard);
  return {action:change?alternative:original,depth,samples,gain,reason};
}
