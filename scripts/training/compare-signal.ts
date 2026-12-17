import { candidates, type Decision } from '../../apps/server/ai-policy.ts';
import type { TacticalPolicy } from '../../apps/server/ai-tactical-policy.ts';
import { simulate, seedsFor, visibleFrame, type Outcome, type Trace } from './learning.ts';
import type { FitRun } from './fit-cache.ts';
import type { Signal } from './signals.ts';

// Diagnostic only. Retain the recorded command as the baseline. The planner
// may have played a different action than today's top local recommendation.
export function compareSignal(trace:Trace,signal:Signal,policy:TacticalPolicy,run:FitRun,
    engine={simulate,visibleFrame,candidates}) {
  const {actor,index,event}=signal;
  const history=trace.events.slice(0,index);
  const state=history.at(-1);
  if(!state || state.version!==event || trace.events[index]?.actor!==actor ||
     trace.applied[index]?.action.type!==signal.action) throw Error('Событие не соответствует записи');
  const original=trace.applied[index];
  const choices=engine.candidates({...engine.visibleFrame(state.after,history,actor),tacticalPolicy:policy});
  const unique=new Map<string,Decision>();
  for(const d of [original,...choices]){
    const id=JSON.stringify(d.action);
    if(!unique.has(id)) unique.set(id,d);
    if(unique.size===3) break;
  }
  if(unique.size<2) return {status:'no-alternative' as const,signal};
  const options=[];
  for(const decision of unique.values()){
    const outcomes:Outcome[]=[];
    for(const seed of seedsFor(event)){
      const result=run.evaluate({actor,action:decision.action,event,seed,replay:trace.hash},
        ()=>engine.simulate(history,actor,decision,seed,policy));
      if(!result) return {status:'incomplete' as const,signal};
      outcomes.push(result);
    }
    const mean=(k:'vp'|'materialDelta'|'reward')=>outcomes.reduce((s,r)=>s+r[k],0)/outcomes.length;
    options.push({action:decision.action,outcomes,vp:mean('vp'),material:mean('materialDelta'),reward:mean('reward')});
  }
  const best=options.reduce((a,r)=>a.reward>=r.reward?a:r);
  const base=options[0];
  return {status:best.reward>base.reward+.05?'better-alternative' as const:'unconfirmed' as const,
    signal,options,deltaVP:best.vp-base.vp,deltaMaterial:best.material-base.material};
}
