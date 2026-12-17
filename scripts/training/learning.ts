import { signals } from './signals.ts';
import { fitShots } from './shot-optimizer.ts';
import { neutralShot, shotIndex, shotMenu } from '../../apps/server/ai-shooting-policy.ts';
import type { FitRun } from './fit-cache.ts';
import { totalPoints, type MatchEvent, type Snapshot, type Seat } from '@techlab/protocol';
import { applyAction, MatchError } from '../../apps/server/match.ts';
import { withEvaluationSeed } from '../../apps/server/match-random.ts';
import { candidates, decisionHistory, effectiveControl, homeObjective, playerView, type Decision } from '../../apps/server/ai-policy.ts';
import { material } from '../../apps/server/ai-plan-simulation.ts';
import { awardMissionsAtTransition } from '../../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../../apps/server/mission-scoring-hook.ts';
import { fitMovementWeights, movementFeatures, type TacticalPolicy } from '../../apps/server/ai-tactical-policy.ts';
import { policyFingerprint } from '../../apps/server/ai-evaluation-version.ts';
import { policyVariant, eligible, type Validation } from '../../apps/server/ai-package.ts';
export { policyVariant, eligible, type Validation };
import { auditAiPlateau, type SelfPlayCycle } from '../ai-plateau.ts';
import type { Scenario } from './corpus.ts';
import { transferNovelty } from '../ai-transfer.ts';

export const groups = ['shootingWeights','deploymentPressure','attackPressure','movementWeights'] as const;
export type Group = typeof groups[number];
export type Outcome = { seed:number; vp:number; materialDelta:number; reward:number };
type Option = { decision:Decision; expanded:boolean; outcomes:Outcome[]; reward:number };
type Horizon = 'shot' | 'turn' | 'reply';
type Position = { replay:string; scenario:Scenario; event:number; actor:Seat; tags:string[]; horizon?:Horizon; baseline?:number;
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
    onStep?:(version:number)=>void, horizon:Horizon='reply') {
  return withEvaluationSeed(seed,()=>{
    const events=history.slice();
    const start=events.at(-1)!.after;
    if(horizon!=='reply' && (!start.firstPlayer || start.preBattle || start.active!==actor || start.pending)) return;
    if(horizon==='shot' && (start.phase!==2 || decision.action.type!=='proposeShot' ||
        decision.action.mode==='melee' || decision.action.overwatch)) return;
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
      const done=horizon==='shot' ? (state.lastShot?.sequence??0)>(start.lastShot?.sequence??0) :
        horizon==='turn' ? state.active!==actor || state.round!==start.round :
        responded && state.active===actor && state.phase>=1 && !!state.firstPlayer && !state.preBattle;
      if(state.finished || done){
        return outcome(seed,margin(state,actor)-margin(start,actor),cost(state,actor)-cost(start,actor));
      }
      if(horizon==='shot' && (state.phase!==2 || state.active!==actor || state.round!==start.round)) return;
      const a=state.active,b=other(a);
      const order=state.phase===4?[b,a]:[a,b];
      if(!order.some(owner=>candidates({...visibleFrame(state,events,owner),tacticalPolicy:policy})
        .some(d=>(horizon!=='shot'||d.action.type!=='proposeShot') && apply(owner,d)))) return;
    }
  });
}

export function seedsFor(event:number) { return [6421,8138,9855].map(n=>n+event); }

function score(history:MatchEvent[],actor:Seat,decision:Decision,expanded:boolean,policy:TacticalPolicy,
    progress:(event:number)=>void,replay:string,run?:FitRun,horizon:Horizon='reply'):Option|undefined {
  const outcomes:Outcome[]=[];
  for(const seed of seedsFor(history.at(-1)!.version)){
    const calculate=()=>simulate(history,actor,decision,seed,policy,progress,horizon);
    const sample=run?run.evaluate({replay,event:history.at(-1)!.version,actor,action:decision.action,seed,horizon},calculate):calculate();
    if(!sample) return;
    outcomes.push(sample);
  }
  return {decision,expanded,outcomes,reward:outcomes.reduce((s,r)=>s+r.reward,0)/outcomes.length};
}

function positions(trace:Trace,group:Group,training:boolean) {
  const rows=[];
  const {events,applied}=trace;
  const flagged=new Map<number,string[]>();
  if(training) for(const row of signals(events,applied)) {
    const tags=flagged.get(row.index)??[];
    tags.push(row.kind);
    flagged.set(row.index,tags);
  }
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
    rows.push({i,actor,tags:[...new Set([...tags,...flagged.get(i)??[]])],key:state.round+'-'+actor});
  }
  return rows.sort((a,b)=>b.tags.length-a.tags.length || a.i-b.i);
}

const key=(d:Decision)=>JSON.stringify(d.action);

// A recorded action can come from the turn planner. It cannot, on its own,
// distinguish pressure values. Movement has a continuous box of allowed weights.
export function informative(group:Group, reference:Decision, choices:(Decision|undefined)[]) {
  return choices.some(d=>{
    if(!d || key(d)===key(reference)) return false;
    if(group!=='movementWeights') return true;
    const a=reference.movement,b=d.movement;
    if(!a||!b) return false;
    let min=b.fixed-a.fixed,max=min;
    for(const k of movementFeatures){
      const diff=b.features[k]-a.features[k];
      min+=diff*(diff<0?2:.5);
      max+=diff*(diff>0?2:.5);
    }
    return min<=0 && max>=0 && max>min;
  });
}

function learnShooting(base:TacticalPolicy,train:Trace[],validation:Trace[],
    progress:(event:number)=>void,run?:FitRun) {
  const samples:Position[]=[], independent:Position[]=[];
  const raw = {...base, shootingWeights:undefined};
  const used = new Set<string>();
  function collect(trace:Trace,index:number,candidate?:TacticalPolicy) {
    const phase=candidate?'validation':'train';
    const horizon=candidate?'turn':'shot';
    const total=candidate?validation.length:train.length;
    const rows=candidate?independent:samples;
    run?.position(phase,index,total,0);
    if(used.has(trace.hash) || candidate && !transferNovelty(trace.scenario,train.map(t=>t.scenario)).independent)
      return false;
    used.add(trace.hash);
    const perTurn=new Map<string,number>();
    let count=0;
    for(let i=1;i<trace.events.length && count<(candidate?2:8);i++){
      const {actor,voided}=trace.events[i], {after:state,version:event}=trace.events[i-1];
      const a=trace.applied[i]?.action;
      if(!actor || voided || a?.type!=='proposeShot' || a.mode==='melee' || a.overwatch ||
          !state.layout || !state.firstPlayer || state.preBattle || state.pending ||
          state.phase!==2 || state.active!==actor || state.finished) continue;
      const turn=state.round+'-'+actor;
      if((perTurn.get(turn)??0)>=(candidate?1:2)) continue;
      const history=trace.events.slice(0,i);
      run?.position(phase,index+i/trace.events.length,total,event);
      progress(event);
      const menu=shotMenu(candidates({...visibleFrame(state,history,actor),tacticalPolicy:raw}));
      const aims=menu.map(d=>d.aim);
      if(new Set(aims.map(o=>JSON.stringify(o))).size<2) {run?.skip();continue;}
      const baseline=shotIndex(aims,base.shootingWeights??neutralShot);
      const chosen=candidate?shotIndex(aims,candidate.shootingWeights!):baseline;
      // Validation evaluates the two frozen choices, even when they coincide.
      // Always continue under the same policy and the same three seeds.
      const indices=candidate?[...new Set([baseline,chosen])]:menu.map((_,j)=>j);
      const options:Option[]=[];
      for(const j of indices){
        const option=score(history,actor,menu[j],true,base,progress,trace.hash,run,horizon);
        if(!option) return false;
        options.push(option);
      }
      const before=options[indices.indexOf(baseline)].reward;
      const after=options[indices.indexOf(chosen)].reward;
      const preferred=options.reduce((best,o,j)=>o.reward>options[best].reward?j:best,indices.indexOf(baseline));
      const verdict=diagnose([options[indices.indexOf(baseline)],...options.filter((_,j)=>indices[j]!==baseline)]);
      rows.push({actor,replay:trace.hash,scenario:trace.scenario,event,tags:['shooting'],horizon,baseline:indices.indexOf(baseline),
        options,preferred,before,after,verdict});
      count++;
      perTurn.set(turn,(perTurn.get(turn)??0)+1);
    }
    run?.position(phase,index+1,total,0);
    return true;
  }
  let complete=train.every((t,i)=>collect(t,i));
  const informative=samples.filter(p=>p.verdict!=='tie');
  const weights=complete && informative.length>=4 ? fitShots(informative.map(p=>
    p.options.map(o=>({aim:o.decision.aim!,reward:o.reward}))),base.shootingWeights) : undefined;
  const candidate=weights?policyVariant(base,'shootingWeights',weights):base;
  if(complete && candidate!==base) complete=validation.every((t,i)=>collect(t,i,candidate));
  const evidence:Validation={seeds:3,complete,train:samples.length,changed:candidate!==base,
    independent:independent.map(({replay,before,after})=>({replay,before,after}))};
  return {group:'shootingWeights' as const,base:base.version,candidate,samples,independent,evidence,accepted:eligible(evidence)};
}

export function learn(group:Group,base:TacticalPolicy,train:Trace[],validation:Trace[],
    progress:(event:number)=>void=()=>{},run?:FitRun) {
  if(group==='shootingWeights') return learnShooting(base,train,validation,progress,run);
  const samples:Position[]=[], independent:Position[]=[];
  const variants=group==='movementWeights'?[]:[0,0.5,1,1.5,2].map(v=>policyVariant(base,group,v));
  const ratings=variants.map(()=>0);
  let complete=true;
  function collect(trace:Trace,index:number,policy?:TacticalPolicy) {
    const phase=policy?'validation':'train';
    const total=(policy?validation:train).length;
    const rows=positions(trace,group,!policy);
    let examined=0;
    run?.position(phase,index,total,0);
    const seen=new Set<string>();
    for(const {i,actor,tags,key:turn} of rows) {
      if(seen.size>=4) break;
      const completed=index+examined++/rows.length;
      if(seen.has(turn)) continue;
      const history=trace.events.slice(0,i), event=history.at(-1)!.version;
      run?.position(phase,completed,total,event);
      progress(event);
      const frame=visibleFrame(history.at(-1)!.after,history,actor);
      const ranked=candidates({...frame,tacticalPolicy:base});
      const first=trace.applied[i];
      if(!ranked.length) continue;
      const alternatives=group==='movementWeights'
        ? [...ranked.slice(0,3),...candidates({...frame,tacticalPolicy:base,movementSearch:'probe'})
          .filter(d=>d.movement && !ranked.some(r=>key(r)===key(d))).slice(0,1)]
        : variants.map(v=>v===base?ranked[0]:candidates({...frame,tacticalPolicy:v})[0]);
      // Keep the validation cohort independent of which candidate won.
      if((!policy || group!=='movementWeights') &&
          !informative(group,ranked[0],alternatives)) {run?.skip();continue;}
      const selected=policy?(group==='movementWeights'?candidates({...frame,tacticalPolicy:policy})[0]:
        alternatives[variants.findIndex(v=>v.version===policy.version)]):undefined;
      const choices=[first,ranked[0],...alternatives,selected].filter((d):d is Decision=>!!d && (group!=='movementWeights'||!!d.movement));
      const unique=new Map(choices.map(d=>[key(d),d]));
      if(!unique.has(key(first)) || unique.size<2) continue;
      const options:Option[]=[];
      for(const d of unique.values()) {
        progress(event);
        const horizon=!policy && group!=='deploymentPressure'?'turn':'reply';
        const row=score(history,actor,d,ranked.some(x=>key(x)===key(d)),base,progress,trace.hash,run,horizon);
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
        horizon:!policy && group!=='deploymentPressure'?'turn':'reply',
        preferred,verdict:diagnose(options),before,after});
      seen.add(turn);
    }
    run?.position(phase,index+1,total,0);
  }
  for(const [index,t] of train.entries()) { collect(t,index); if(!complete) break; }
  const usable=samples.filter(p=>p.verdict!=='generation' && p.verdict!=='tie' && p.options.some(o=>o.expanded));
  const candidate=group==='movementWeights' ? policyVariant(base,group,fitMovementWeights(
    usable.map(p=>p.options.filter(r=>r.expanded).map(r=>({reward:r.reward,movement:r.decision.movement!}))),
    base.movementWeights??{})) : Math.max(...ratings)>0 ? variants[ratings.indexOf(Math.max(...ratings))] : base;
  if(complete && candidate!==base) for(const [index,v] of validation.entries()){
    if(!transferNovelty(v.scenario,train.map(t=>t.scenario)).independent) {complete=false;break;}
    collect(v,index,candidate);
    if(!complete) break;
  }
  const evidence:Validation={seeds:3,complete,train:samples.length,changed:candidate!==base,
    independent:independent.map(({replay,before,after})=>({replay,before,after}))};
  return {group,base:base.version,candidate,samples,independent,evidence,accepted:eligible(evidence)};
}
