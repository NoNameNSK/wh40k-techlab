import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {decisionHistory,effectiveControl,movementHoldRisk,movementPrimaryForecast,playerView} from '../apps/server/ai-policy.ts';
import {distanceToObjective,movementCharacteristic} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,event,markerText,...recipes]=process.argv.slice(2);
const marker=Number(markerText);
const events=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided&&e.version<=Number(event));
const state=events.at(-1)?.after,actor=state?.active;
if(state?.phase!==1||state.pending||events.at(-1).version!==Number(event))throw Error('Need open Movement fixture');
const view=playerView(state,actor);
const frame={state:view,actor,turnStart:events.find(e=>e.after.round===state.round&&e.after.active===actor&&e.after.phase===0)?.after??state,
 layouts:[state.layout],missions:state.missions.pack,automaticMissionScoring:true,profile:'territory',...decisionHistory(events,view,actor)};
const groups=new Map();
for(const m of state.models.filter(m=>m.owner!==actor&&m.wounds>0&&m.position)){
 const unit=m.id.split('-').slice(0,2).join('-');
 const group=groups.get(unit)??[];group.push(m);groups.set(unit,group);
}
const threats=[...groups].map(([id,ms])=>({id,name:ms[0].unit,baseGap:Math.min(...ms.map(m=>distanceToObjective(m,state.layout.objectives[marker]))),
 budget:Math.min(...ms.map(m=>movementCharacteristic(state,m))),rawOC:ms.reduce((n,m)=>n+m.oc,0),
 effectiveOC:ms.reduce((n,m)=>n+(m.battleShocked?0:m.oc),0)})).sort((a,b)=>a.baseGap-b.baseGap);
const plans={};
for(const recipe of recipes){
 const {version,actor:seat,best,primaryReference}=JSON.parse(readFileSync(recipe));
 if(version!==Number(event)||actor!==seat)throw Error('Wrong recipe');
 for(const [tag,pick] of [['baseline',best.eight],['alternative',primaryReference.all]]){
  const choices=[pick.decision.action,...(pick.follow??[])];
  const settled=withRecordedMatchRandom([],()=>choices.reduce((s,action)=>applyAction(s,[],actor,action,frame.layouts,frame.missions).state,state),true);
  const control=effectiveControl(settled);
  const forecast=movementPrimaryForecast(frame,settled);
  plans[recipe.split('/').at(-1)+':'+tag]={control:control[marker],forecast,
    legalReplyRisk:movementHoldRisk(frame,settled,control,[marker],forecast.hold),
    polygonReplyRisk:movementHoldRisk(frame,settled,control,[marker],forecast.hold,true),
    anyPending:Boolean(settled.pending)};
 }
}
console.log(JSON.stringify({source:file.split('/').at(-1),event:Number(event),marker,threats,plans,
 scope:'Static movement and combat reply risk. Raw distance and movement budgets are not legality or charge proofs.'},null,2));
