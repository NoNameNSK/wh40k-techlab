import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {chargeFor} from '@techlab/protocol';
import {candidates,decisionHistory,playerView,effectiveControl} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';
const [file,specPath]=process.argv.slice(2);
const spec=JSON.parse(readFileSync(specPath)),actor=spec.actor,at=spec.version;
const all=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided&&e.version<=at);
const s=all.at(-1)?.after,chosen=spec.best.eight.decision.action;
if(s?.phase!==3||s.pending||s.active!==actor||chosen.type!=='rollCharge'||all.at(-1).version!==at)throw Error('Need exact open Charge snapshot');
const opening=all.find(e=>e.after.round===s.round&&e.after.active===actor&&e.after.phase===0)?.after??s;
const apply=(state,history,action,dice)=>withRecordedMatchRandom(dice,()=>applyAction(state,history,actor,action,[state.layout],state.missions.pack),true);
const chances=new Map();
for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)chances.set(a+b,(chances.get(a+b)??0)+1);
const out=[];
let evidenceWeight=0;
for(const [total,count] of [...chances].sort((a,b)=>a[0]-b[0])){
 const dice=[Math.floor(total/2),Math.ceil(total/2)];
 const roll=apply(s,all,chosen,dice),state=roll.state;
 const trail=[...all,{version:at+1,actor,after:state,label:roll.label,voided:false}];
 const stored=chargeFor(state,chosen.id),view=playerView(state,actor);
 const options=candidates({state:view,turnStart:playerView(opening,actor),actor,profile:'territory',movementSearch:'rollout',
  layouts:[s.layout],missions:s.missions.pack,automaticMissionScoring:true,autoFinish:true,
  tacticalPolicy:{...activeTacticalPolicy,exactPrimaryMovement:false,objectiveHoldReply:false},...decisionHistory(trail,view,actor)});
 const next=options[0]?.action;
 const ours=next&&(next.type==='reformUnit'||next.type==='moveUnit')&&next.id.split('-').slice(0,2).join('-')===chosen.id.split('-').slice(0,2).join('-');
 let witness,issue;
 if(ours)try{
  const played=apply(state,trail,next,[]);
  const reached=chargeFor(played.state,chosen.id)?.successful??false;
  witness={reached,controls:effectiveControl(played.state).map(row=>row.controller),label:played.label};
  if(reached)evidenceWeight+=count;
 }catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;issue=e.message;}
 out.push({total,dice,weight:count/36,ruleLabel:roll.label,rawFailed:stored?.failed??false,
  next:next?.type??null,nextId:next&&'id'in next?next.id:null,witness:witness??null,issue:issue??null});
}
console.log(JSON.stringify({at,actor,selected:chosen,evidenceWeight,probability:evidenceWeight/36,out,
 scope:'One representative pair per total. Match engine and current next movement choice only; no complete games or discretionary reroll completion.'},null,2));
