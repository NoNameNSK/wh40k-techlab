import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {candidates,decisionHistory,playerView} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [path,...steps]=process.argv.slice(2);
const pairs=JSON.parse(zstdDecompressSync(readFileSync(path))).events.filter(row=>!row.voided);
for(const event of steps.map(Number)){
 const es=pairs.filter(row=>row.version<=event),s=es.at(-1).after,actor=s.active;
 if(es.at(-1).version!==event||s.phase!==1||s.pending||s.preBattle){console.log(JSON.stringify({event,unavailable:true}));continue;}
 const t=es.find(row=>row.after.active===actor&&row.after.round===s.round&&row.after.phase===0&&!row.after.preBattle)?.after??s;
 const view=playerView(s,actor),frame={state:view,actor,turnStart:playerView(t,actor),layouts:[s.layout],missions:s.missions.pack,profile:'territory',
   automaticMissionScoring:true,autoFinish:true,...decisionHistory(es,view,actor)};
 const output={file:path.split('/').at(-1),event,actor,policies:{}};
 for(const flag of [false,true]){
   let audit;const time=performance.now();
   const sorted=candidates({...frame,tacticalPolicy:{...activeTacticalPolicy,exactPrimaryMovement:true,objectiveHoldReply:true,polygonReplyProbe:flag},
     auditMovement:body=>{audit=body;}});
   const legal=sorted.find(({action})=>{
     try{withRecordedMatchRandom([],()=>applyAction(s,es,actor,action,[s.layout],s.missions.pack),true);return true;}
     catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;return false;}
   });
   output.policies[flag?'polygon':'base']={first:sorted[0],firstDeterministicallyLegal:legal,
     polygonReply:audit?.polygonReply??null,totalMs:performance.now()-time,timings:audit?.timings,generated:audit?.generated,
     choices:sorted.slice(0,4).map(d=>({action:d.action,value:d.movement?.score}))};
 }
 output.changedFirst=JSON.stringify(output.policies.base.first?.action)!==JSON.stringify(output.policies.polygon.first?.action);
 console.log(JSON.stringify(output));
}
