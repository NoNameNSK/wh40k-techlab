import { readFileSync, writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { baseDistance, hasSynapseKeyword, isHidden, unitInSynapseRange } from '@techlab/protocol';
import { effectiveControl, candidates, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [file, arg, source, receiver, output] = process.argv.slice(2);
const at=Number(arg);
const history=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided&&e.version<=at);
const end=history.at(-1),start=end?.after,actor=start?.active;
if(end?.version!==at||!start.firstPlayer||start.phase!==1||start.pending||start.preBattle)throw Error('Invalid Movement witness start');
const key=id=>id.split('-').slice(0,2).join('-');
const units=(s,id)=>s.models.filter(m=>m.owner===actor&&key(m.id)===id&&m.position&&m.wounds>0);
const sources=units(start,source);
const receivers=units(start,receiver);
if(sources.length!==1||!hasSynapseKeyword(start,sources[0])||!receivers.length||
    unitInSynapseRange(start,actor,receiver))throw Error('Expected single active Synapse source and uncovered receivers');
const from=sources[0],to=receivers.slice().sort((a,b)=>baseDistance(a,from)-baseDistance(b,from))[0];
const before=effectiveControl(start);
const guarded=before.flatMap((mark,i)=>mark.controller===actor&&mark.contributing.some(id=>key(id)===source)?[i]:[]);
const hidden=isHidden(start,from);
const origin=from.position;
const bearing=Math.atan2(to.position.y-origin.y,to.position.x-origin.x);
const attempts={count:0,legal:0,retained:0,covered:0,pending:0};
const witnesses=[],partial=[],errors={};
const preview=action=>{
 try{return withRecordedMatchRandom([],()=>applyAction(start,history,actor,action,[start.layout],start.missions?.pack).state,true);}
 catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;errors[e.message]=(errors[e.message]??0)+1;}
};
for (const radius of [.45,.7,.9,1,1.1,1.3,1.6,2,2.5,3]){
 for(const offset of [0,-.2,.2,-.4,.4,-.65,.65,-.95,.95]){
  const a=bearing+offset;
  const action={type:'moveUnit',id:from.id,position:{x:origin.x+radius*Math.cos(a),y:origin.y+radius*Math.sin(a),z:origin.z}};
  attempts.count++;
  const moved=preview(action);
  if(!moved)continue;
  attempts.legal++;
  if(!unitInSynapseRange(moved,actor,receiver))continue;
  attempts.covered++;
  const c=effectiveControl(moved);
  const controllers=c.map(o=>o.controller);
  const keeps=guarded.every(i=>c[i]?.controller===actor&&c[i].contributing.some(id=>key(id)===source));
  const same=controllers.every((o,i)=>o===before[i].controller);
  if(keeps&&same)attempts.retained++;
  const now=units(moved,source)[0];
  const hiddenAfter=isHidden(moved,now);
  const d={action,distance:Math.min(...units(moved,receiver).map(m=>baseDistance(m,now))),radius,
    controllers,keeps,hiddenAfter,newPending:moved.pending?.type??null};
  if(moved.pending)attempts.pending++;
  if(keeps&&same&&(!hidden||hiddenAfter)&&!moved.pending)witnesses.push(d);
  else if(partial.length<12)partial.push(d);
 }
 if(witnesses.length>=4)break;
}
const view=playerView(start,actor);
const turnStart=history.find(e=>e.after.round===start.round&&e.after.active===actor&&e.after.phase===0)?.after??start;
const reference=candidates({state:view,actor,turnStart:playerView(turnStart,actor),...decisionHistory(history,start,actor),
 layouts:[start.layout],missions:start.missions.pack,profile:'territory',automaticMissionScoring:true,autoFinish:true,
 movementSearch:'rollout',tacticalPolicy:{...activeTacticalPolicy,exactPrimaryMovement:false,objectiveHoldReply:false}}).find(d=>preview(d.action));
console.log(JSON.stringify({file:file.split('/').slice(-2).join('/'),version:at,actor,source:from.unit,receiver:to.unit,guarded,hidden,
 attempts,witnesses,partial,errors,reference,
 scope:'Actual normal-move reducer witnesses on this board. No guaranteed later Synapse, survival, or mission outcome.'},null,2));
const move=witnesses[0]?.action;
if(output&&reference&&move&&JSON.stringify(move)!==JSON.stringify(reference.action)){
 const panel={version:at,actor,best:{eight:{decision:reference}},
  primaryReference:{all:{decision:{action:move,reason:'Сохранить гарнизон и восстановить Synapse перед атакой Leapers'}}}};
 writeFileSync(output,JSON.stringify(panel,null,2)+'\n');
}
