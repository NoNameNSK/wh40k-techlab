import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {candidates,decisionHistory,effectiveControl,movementPrimaryForecast,playerView,reachesLastVitalLinkCap} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,at,compare]=process.argv.slice(2);
const events=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(row=>!row.voided&&row.version<=Number(at));
const state=events.at(-1)?.after,actor=state?.active;
if(state?.phase!==1||state.pending||events.at(-1).version!==Number(at))throw Error('Need the open Movement fixture');
const view=playerView(state,actor);
const start=events.find(row=>row.after.active===actor&&row.after.round===state.round&&row.after.phase===0&&!row.after.preBattle)?.after??state;
const frame={state:view,actor,turnStart:playerView(start,actor),layouts:[state.layout],missions:state.missions.pack,
  ...decisionHistory(events,view,actor),automaticMissionScoring:true,profile:'territory'};
function legal(action){
 try{
  const after=withRecordedMatchRandom([],()=>applyAction(state,events,actor,action,[state.layout],state.missions.pack).state,true);
  return {legal:true,markers:effectiveControl(after).map(row=>row.controller),payout:movementPrimaryForecast(frame,after),
    caps:reachesLastVitalLinkCap({...frame,state:after})};
 } catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;return {legal:false,reason:e.message};}
}
const plans=compare?JSON.parse(readFileSync(compare)):undefined;
const openings=plans?[plans.best.eight.decision.action,plans.primaryReference.all.decision.action]:[];
const record=action=>({action,...legal(action)});
const result={event:Number(at),actor,capBefore:reachesLastVitalLinkCap(frame),openingPayout:movementPrimaryForecast(frame,state),
 originalPlans:openings.map(record), policies:{}};
for(const flag of [false,true]){
 let audit;
 const options=candidates({...frame,tacticalPolicy:{...activeTacticalPolicy,lastVitalLinkCapGuard:flag},auditMovement:out=>{audit=out;}});
 const top=options[0]?.action;
 result.policies[flag?'guard':'base']={top:top?record(top):null,topReason:options[0]?.reason,
   measuredMs:audit?.timings,generated:audit?.generated,
   matchingRecipes:openings.map(action=>audit?.rows.filter(option=>option.decision.action.type===action.type&&
     option.decision.action.id===action.id&&option.decision.action.position&&action.position&&
     Math.hypot(option.decision.action.position.x-action.position.x,option.decision.action.position.y-action.position.y)<.02)
     .map(row=>[row.rawRank,row.retainedRank,row.decision.reason,row.decision.movement?.features.mission]))};
}
console.log(JSON.stringify(result,null,2));
