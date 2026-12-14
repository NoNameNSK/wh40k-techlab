import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {candidates,decisionHistory,playerView} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {objectiveMissionActions} from '@techlab/protocol';
import {applyAction, MatchError} from '../apps/server/match.ts';
import {withRecordedMatchRandom,UnrecordedMatchRoll} from '../apps/server/match-random.ts';
const [file,at]=process.argv.slice(2);
const es=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided&&e.version<=Number(at));
const s=es.at(-1)?.after;
if(!s||es.at(-1).version!==Number(at)||s.phase!==2||s.pending||s.preBattle)throw Error('Need a shooting window');
const actor=s.active;
const opening=es.find(e=>e.after.round===s.round&&e.after.active===actor&&e.after.phase===0&&!e.after.preBattle)?.after??s;
const frame={state:playerView(s,actor),actor,turnStart:opening,layouts:[s.layout],missions:s.missions.pack,
  automaticMissionScoring:true,profile:'territory',...decisionHistory(es,s,actor)};
const view={event:Number(at), actor, eligible:objectiveMissionActions(s,actor),results:{}};
for(const flag of [false,true]){
 const started=performance.now();
 const options=candidates({...frame,tacticalPolicy:{...activeTacticalPolicy,missionActorOpportunity:flag}});
 const first=options[0];
 const result={first,mission:options.find(d=>d.action.type==='beginObjectiveMissionAction'), ms:performance.now()-started};
 try{ if(result.mission) {withRecordedMatchRandom([],()=>applyAction(s,[],actor,result.mission.action,[s.layout],s.missions.pack),true);result.legal=true;} }catch(e){
   if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;
   result.legal=false;
   result.reason=e.message;
 }
 view.results[flag?'opportunity':'price']=result;
}
console.log(JSON.stringify(view,null,2));
