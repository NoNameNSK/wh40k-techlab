// Paired movement decisions on frozen replay snapshots, no match-score claims.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { candidates, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan } from '../apps/server/ai-roster-plan.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

const quantile = (a, q) => [...a].sort((x,y)=>x-y)[Math.ceil(q*a.length)-1];
const positions=[];
for(const path of process.argv.slice(2)) {
  const replay=JSON.parse(gunzipSync(readFileSync(path)));
  const seen=new Set();
  for(const {after:state,version} of replay.events) {
    const id=state.round+':'+state.active;
    if (state.phase!==1||!state.firstPlayer||state.pending||state.preBattle||state.finished||seen.has(id)) continue;
    seen.add(id);
    if (![1,3,5].includes(state.round)) continue;
    const turnStart=replay.events.find(e=>e.after.phase===0&&e.after.round===state.round&&e.after.active===state.active&&!e.after.preBattle)?.after??state;
    const history=replay.events.slice(0,version);
    positions.push({...state, state,turnStart,history,path,version});
  }
}
const rows=[];
for (const {state,turnStart,history,path,version} of positions) {
  const actor=state.active;
  const view=playerView(state,actor);
  const [roster,enemy]=await Promise.all([understandRoster(view,actor),understandRoster(view,3-actor)]);
  const opponent=assessOpponent(view,actor,enemy);
  const frame={state:view,actor,turnStart:playerView(turnStart,actor),layouts:[state.layout],missions:state.missions?.pack,
    autoFinish:true,profile:'territory',...decisionHistory(history,view,actor)};
  const check = action => {
    try{return withEvaluationSeed(0,()=>applyAction(state,history,actor,action,[state.layout],state.missions?.pack).state);}
    catch(error){if(!(error instanceof MatchError))throw error;}
  };
  const durations=[[],[]], top=[[],[]], explanations=[[],[]];
  for(let pass=0;pass<3;pass++) for(const id of (pass%2?[1,0]:[0,1])) {
    const start=performance.now();
    const plan=buildRosterTurnPlan(view,roster,undefined,opponent,!!id);
    const choices=candidates({...frame,tacticalPolicy:id?{...activeTacticalPolicy,strategicLanes:true}:activeTacticalPolicy});
    const ranked=prioritizeRosterPlan(view,plan,choices,check);
    const ms=performance.now()-start;
    if(pass) {
      durations[id].push(ms);
      const approved=ranked.find(d=>check(d.action));
      top[id].push(approved?.action);
      explanations[id].push(approved?.reason);
    }
  }
  rows.push({path,version,round:state.round,actor,durations,top,explanations});
}
const samples=id=>rows.flatMap(row=>row.durations[id]);
console.log(JSON.stringify({kind:'matched snapshots: roster build + candidates + roster rerank, warmup discarded',positions:rows.length,
  p50:[0,1].map(i=>quantile(samples(i),.5)), p95:[0,1].map(i=>quantile(samples(i),.95)),
  someChoiceChanges:rows.filter(r=>JSON.stringify(r.top[0])!==JSON.stringify(r.top[1])).length,rows},null,2));
