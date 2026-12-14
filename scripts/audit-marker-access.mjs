import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {baseDistance, distanceToObjective, inMeleeRange, movementCharacteristic, movementPhaseKey, advanceFor, unitActionPermissions, modelInObjectiveRange} from '@techlab/protocol';
import {candidates, effectiveControl, movementHoldRisk, movementPrimaryForecast, playerView, decisionHistory} from '../apps/server/ai-policy.ts';
import {applyAction, MatchError} from '../apps/server/match.ts';
import {withRecordedMatchRandom, UnrecordedMatchRoll} from '../apps/server/match-random.ts';
const [file, event, indexStr, traceFile, archivedEvent] = process.argv.slice(2);
const index=Number(indexStr);
const history=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided && e.version<=Number(event));
const state=history.at(-1).after, actor=state.active, objective=state.layout.objectives[index];
const point=objective.marker, modelList=state.models.filter(m=>m.wounds>0&&m.position);
const frame={state:playerView(state,actor),actor,turnStart: history.find(e=>e.after.active===actor&&e.after.round===state.round&&e.after.phase===0)?.after??state,
 layouts:[state.layout],missions:state.missions.pack,profile:'territory',automaticMissionScoring:true,...decisionHistory(history,state,actor)};
const attempt=(action)=>{
 try {return {after:withRecordedMatchRandom([],()=>applyAction(state,[],actor,action,[state.layout],state.missions.pack).state,true)};}
 catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll)) throw e; return {reason:e.message};}
};
const options=candidates(frame).filter(({action})=>['moveUnit','reformUnit'].includes(action.type));
const units=new Map;
for(const m of modelList.filter(m=>m.owner===actor)) {
 const id=m.id.split('-').slice(0,2).join('-');if(!units.has(id)) units.set(id,[]);units.get(id).push(m);
}
const entries=[];
for(const [id,members] of units){
 if(process.env.TECHLAB_MARKER_UNIT && process.env.TECHLAB_MARKER_UNIT!==id) continue;
 const anchor=members[0]; const distance=Math.min(...members.map(m=>distanceToObjective(m,objective))); const max=Math.min(...members.map(m=>movementCharacteristic(state,m,true)+(advanceFor(state,m.id)??0)));
 const opponents=modelList.filter(m=>m.owner!==actor);
 const entry={id, name:anchor.unit,distance,max, engaged:members.some(m=>inMeleeRange(m,opponents)),
   spent:members.some(m=>m.movementUsed?.phase===movementPhaseKey(state)), model:anchor.id, position:anchor.position, tested:0, errors:{}, accepted:[]};
 const assess=(action, source)=>{
  entry.tested++;
  const {after,reason}=attempt(action);
  if(!after){entry.errors[reason]=(entry.errors[reason]??0)+1;return;}
  const control=effectiveControl(after);const status=control[index];
  if(status.controller===actor&&status.contributing.some(k=>k.startsWith(id+'-'))){
   entry.accepted.push({action,source,oc:status.oc,controllers:control.map(x=>x.controller),forecast:movementPrimaryForecast(frame,after),
      onReply:process.env.WITH_REPLY==='1'? movementHoldRisk(frame,after,control,[index]):undefined});
  }
 };
 for(const {action} of options.filter(({action})=>action.id.startsWith(id+'-'))) assess(action,'generated');
 if(!entry.spent&&distance<=max+3.05){
  for(let x=-3;x<=3;x+=.75) for(let y=-3;y<=3;y+=.75){
   const pos={x:point.x+x,y:point.y+y,z:anchor.position.z};
   if(Math.hypot(anchor.position.x-pos.x,anchor.position.y-pos.y)>max+.02) continue;
   assess({type:'moveUnit',id:anchor.id,position:pos},'grid');
  }
 }
 entries.push(entry);
}
let archival;
if(traceFile){
 const trace=readFileSync(traceFile,'utf8').trim().split('\n').map(JSON.parse).find(e=>e.acceptedEvent===Number(archivedEvent));
 const action=trace.candidates[trace.selected].action;const r=attempt(action);
 archival={action,accepted:!!r.after, reason:r.reason, controllers:r.after && effectiveControl(r.after).map(m=>m.controller),
  forecast:r.after && movementPrimaryForecast(frame,r.after), risk:r.after && movementHoldRisk(frame,r.after)};
}
console.log(JSON.stringify({file,event:Number(event),actor,objective:objective.name,index,positions:state.layout.objectives.map(m=>m.marker),before:effectiveControl(state).map(m=>m.controller),archival,entries},null,2));
