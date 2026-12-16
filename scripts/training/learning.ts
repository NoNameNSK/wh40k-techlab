import { totalPoints, type MatchEvent, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction, MatchError } from '../../apps/server/match.ts';
import { withEvaluationSeed } from '../../apps/server/match-random.ts';
import { candidates, decisionHistory, effectiveControl, homeObjective, playerView, type Decision } from '../../apps/server/ai-policy.ts';
import { material } from '../../apps/server/ai-plan-simulation.ts';
import { awardMissionsAtTransition } from '../../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../../apps/server/mission-scoring-hook.ts';
import { fitMovementWeights, type TacticalPolicy } from '../../apps/server/ai-tactical-policy.ts';
import { policyFingerprint } from '../../apps/server/ai-evaluation-version.ts';
import { policyVariant, eligible, type Validation } from '../../apps/server/ai-package.ts';
export { policyVariant, eligible, type Validation };
import { auditAiPlateau, type SelfPlayCycle } from '../ai-plateau.ts';
import type { Scenario } from './corpus.ts';
import { transferNovelty } from '../ai-transfer.ts';

export const groups = ['movementWeights','deploymentPressure','attackPressure'] as const;
export type Group = typeof groups[number];
export type Outcome = { seed:number; vp:number; materialDelta:number; reward:number };
type Option = { decision:Decision; expanded:boolean; outcomes:Outcome[]; reward:number };
type Position = { replay:string; scenario:Scenario; event:number; actor:Seat; tags:string[];
  options:Option[]; preferred:number; verdict:string; before:number; after:number };
export type Trace = { events:MatchEvent[]; applied:Decision[]; hash:string; scenario:Scenario };

export function classify(o:{round:number; lost:boolean; home:boolean; secondary:boolean; margin:number}) {
  return [o.lost && 'control',o.home && 'home',o.secondary && 'secondary',
    o.round===5 && o.margin<0 && 'endgame'].filter((x):x is string=>!!x);
}

export function diagnose(rows:{reward:number;expanded:boolean}[]) {
  const best=Math.max(...rows.map(r=>r.reward));
  if(best-Math.min(...rows.map(r=>r.reward))<=0.05) return 'tie';
  if(!rows.some(r=>r.expanded && best-r.reward<=0.05)) return 'generation';
  return best-rows[0].reward>0.05?'evaluation':'best';
}

export function cycleState(cycles:SelfPlayCycle[],base:string,released:boolean,newPositions=false) {
  const audit=auditAiPlateau(cycles,released,[],base);
  return {audit, next:audit.reached && !newPositions?'wait':groups[cycles.length%groups.length]};
}

export function trainingOpponents(current:TacticalPolicy, base:TacticalPolicy, previous?:TacticalPolicy) {
  return Array.from(new Map([current,base,previous].filter((p):p is TacticalPolicy=>!!p)
    .map(p=>[policyFingerprint(p),p])).values());
}

function startOf(events:MatchEvent[],actor:Seat,round:number) {
  return events.find(e=>!e.voided && e.after.firstPlayer && !e.after.preBattle &&
    e.after.active===actor && e.after.round===round && e.after.phase===0)?.after;
}
export function visibleFrame(state:Snapshot,history:MatchEvent[],actor:Seat) {
  return { state:playerView(state,actor),turnStart:playerView(startOf(history,state.active,state.round)??state,actor),
    actor,layouts:state.layout?[state.layout]:[],missions:state.missions?.pack,profile:'territory' as const,
    autoFinish:true,automaticMissionScoring:true,...decisionHistory(history,state,actor) };
}

const other=(actor:Seat):Seat=>actor===1?2:1;
const margin=(s:Snapshot,a:Seat)=>totalPoints(s.scores?.[a])-totalPoints(s.scores?.[other(a)]);
const cost=(s:Snapshot,a:Seat)=>material(s,a)-material(s,other(a));

export function outcome(seed:number,vp:number,materialDelta:number):Outcome {
  return { seed,vp,materialDelta,reward:vp+materialDelta/100 };
}

export function simulate(history:MatchEvent[], actor:Seat, decision:Decision, seed:number, policy:TacticalPolicy,
    onStep?:(version:number)=>void) {
  return withEvaluationSeed(seed,()=>{
    const events=history.slice();
    const start=events.at(-1)!.after;
    let state=start, responded=false;
    function apply(owner:Seat,d:Decision) {
      try {
        const result=withMissionScoring((board,timing)=>awardMissionsAtTransition(board,timing,events,
          startOf(events,state.active,state.round),
          startOf(events,other(state.active),state.round-Number(state.firstPlayer===state.active)))
          .map(x=>x.source),()=>applyAction(state,events,owner,d.action,state.layout?[state.layout]:[],state.missions?.pack));
        state=result.state;
        events.push({actor:owner,after:state,version:events.at(-1)!.version+1,voided:false,label:result.label});
        onStep?.(events.at(-1)!.version);
        return true;
      } catch(e) { if(e instanceof MatchError) return false; throw e; }
    }
    if(!apply(actor,decision)) return;
    for(let step=0;step<600;step++){
      if(state.firstPlayer && !state.preBattle && state.active!==actor) responded=true;
      if(state.finished || (responded && state.active===actor && state.phase>=1 && !!state.firstPlayer && !state.preBattle)){
        return outcome(seed,margin(state,actor)-margin(start,actor),cost(state,actor)-cost(start,actor));
      }
      const a=state.active,b=other(a);
      const order=state.phase===4?[b,a]:[a,b];
      if(!order.some(owner=>candidates({...visibleFrame(state,events,owner),tacticalPolicy:policy})
        .some(d=>apply(owner,d)))) return;
    }
  });
}

export function seedsFor(event:number) { return [6421,8138,9855].map(n=>n+event); }

function score(history:MatchEvent[],actor:Seat,decision:Decision,expanded:boolean,policy:TacticalPolicy,
    progress:(event:number)=>void):Option|undefined {
  const outcomes:Outcome[]=[];
  for(const seed of seedsFor(history.at(-1)!.version)){
    const sample=simulate(history,actor,decision,seed,policy,progress);
    if(!sample) return;
    outcomes.push(sample);
  }
  return {decision,expanded,outcomes,reward:outcomes.reduce((s,r)=>s+r.reward,0)/outcomes.length};
}

function positions(trace:Trace,group:Group) {
  const rows=[];
  const {events,applied}=trace;
  for(let i=1;i<events.length;i++) {
    const {actor,voided}=events[i],state=events[i-1].after;
    if(!actor || voided || !state.layout || state.pending || !applied[i]) continue;
    const action=applied[i].action;
    if(group==='deploymentPressure' ? state.firstPlayer || action.type!=='deployGrid' :
      !state.firstPlayer || state.preBattle || actor!==state.active || state.phase!==1 || !applied[i].movement) continue;
    const end=events.slice(i).find(e=>e.after.finished ||
      e.after.active===actor && e.after.phase===1 && e.after.round>state.round)?.after ?? events.at(-1)?.after;
    if(!end) continue;
    const control=effectiveControl(state), later=effectiveControl(end);
    const lost=control.map((obj,index)=>obj.controller===actor && later[index]?.controller!==actor);
    const tags=classify({round:state.round,lost:lost.some(Boolean),home:!!lost[homeObjective(state,actor)],
      secondary:!!state.missions && (end.scores?.[actor]?.secondary??0)===(state.scores?.[actor]?.secondary??0),
      margin:margin(end,actor)});
    rows.push({i,actor,tags,key:state.round+'-'+actor});
  }
  return rows.sort((a,b)=>b.tags.length-a.tags.length || a.i-b.i);
}

const key=(d:Decision)=>JSON.stringify(d.action);

export function learn(group:Group,base:TacticalPolicy,train:Trace[],validation:Trace[],
    progress:(event:number)=>void=()=>{}) {
  const samples:Position[]=[], independent:Position[]=[];
  const variants=group==='movementWeights'?[]:[0,0.5,1,1.5,2].map(v=>policyVariant(base,group,v));
  const ratings=variants.map(()=>0);
  let complete=true;
  function collect(trace:Trace,policy?:TacticalPolicy) {
    const seen=new Set<string>();
    for(const {i,actor,tags,key:turn} of positions(trace,group)) {
      if(seen.size>=4) break;
      if(seen.has(turn)) continue;
      const history=trace.events.slice(0,i), event=history.at(-1)!.version;
      progress(event);
      const frame=visibleFrame(history.at(-1)!.after,history,actor);
      const ranked=candidates({...frame,tacticalPolicy:base});
      const first=trace.applied[i];
      if(!ranked.length) continue;
      const alternatives=group==='movementWeights'
        ? [...ranked.slice(0,3),...candidates({...frame,tacticalPolicy:base,movementSearch:'probe'})
          .filter(d=>d.movement && !ranked.some(r=>key(r)===key(d))).slice(0,1)]
        : variants.map(v=>candidates({...frame,tacticalPolicy:v})[0]);
      const selected=policy?candidates({...frame,tacticalPolicy:policy})[0]:undefined;
      const choices=[first,ranked[0],...alternatives,selected].filter((d):d is Decision=>!!d && (group!=='movementWeights'||!!d.movement));
      const unique=new Map(choices.map(d=>[key(d),d]));
      if(!unique.has(key(first)) || unique.size<2) continue;
      const options:Option[]=[];
      for(const d of unique.values()) {
        progress(event);
        const row=score(history,actor,d,ranked.some(x=>key(x)===key(d)),base,progress);
        if(!row) { complete=false; break; }
        options.push(row);
      }
      if(!complete) return;
      const result=(d:Decision|undefined)=>d && options.find(r=>key(r.decision)===key(d));
      const reference=result(ranked[0]);
      if (!reference) continue;
      const before=reference.reward, after=policy?result(selected)?.reward:before;
      if(after===undefined) { complete=false;return; }
      if(!policy) variants.forEach((_,index)=>{ratings[index]+=(result(alternatives[index])?.reward??before)-before;});
      const preferred=options.reduce((a,r,j)=>r.reward>options[a].reward?j:a,0);
      (policy?independent:samples).push({event,actor,replay:trace.hash,scenario:trace.scenario,tags,options,
        preferred,verdict:diagnose(options),before,after});
      seen.add(turn);
    }
  }
  for(const t of train) { collect(t); if(!complete) break; }
  const usable=samples.filter(p=>p.verdict!=='generation' && p.verdict!=='tie' && p.options.some(o=>o.expanded));
  const candidate=group==='movementWeights' ? policyVariant(base,group,fitMovementWeights(
    usable.map(p=>p.options.filter(r=>r.expanded).map(r=>({reward:r.reward,movement:r.decision.movement!}))),
    base.movementWeights??{})) : Math.max(...ratings)>0 ? variants[ratings.indexOf(Math.max(...ratings))] : base;
  if(complete && candidate!==base) for(const v of validation){
    if(!transferNovelty(v.scenario,train.map(t=>t.scenario)).independent) {complete=false;break;}
    collect(v,candidate);
    if(!complete) break;
  }
  const evidence:Validation={seeds:3,complete,train:samples.length,changed:candidate!==base,
    independent:independent.map(({replay,before,after})=>({replay,before,after}))};
  return {group,base:base.version,candidate,samples,independent,evidence,accepted:eligible(evidence)};
}
