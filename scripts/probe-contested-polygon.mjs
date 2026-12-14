import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {enemyWithin,fitsBattlefield,modelInObjectiveRange,movementCharacteristic,objectiveAreas,overlapsAt,routeLength,validateTerrain} from '@techlab/protocol';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,markerText,recipe,challenger]=process.argv.slice(2), marker=Number(markerText);
const spec=JSON.parse(readFileSync(recipe));
const game=JSON.parse(zstdDecompressSync(readFileSync(file)));
const state=game.events.find(row=>row.version===spec.version&&!row.voided).after;
const actor=spec.actor,rival=3-actor,objective=state.layout.objectives[marker];
const run=(snapshot,seat,action)=>withRecordedMatchRandom([],()=>applyAction(snapshot,[],seat,action,[state.layout],state.missions.pack).state,true);
const pick=spec.primaryReference.all;
const settled=[pick.decision.action,...(pick.follow??[])].reduce((s,action)=>run(s,actor,action),state);
const reply={...settled,active:rival,phase:1,round:settled.round+Number(settled.firstPlayer===rival),pending:null};
const model=reply.models.find(m=>m.id===challenger&&m.owner===rival&&m.position&&m.wounds>0);
if(!model||settled.pending||!objectiveAreas(objective).length)throw Error('Need a live singleton Normal Move and polygon marker');
const origin=model.position,budget=movementCharacteristic(reply,model,true),angle=model.angle??0;
const others=reply.models.filter(m=>m.id!==model.id);
const points=[];
for(const area of objectiveAreas(objective)) for(const [i,a] of area.entries()){
 const b=area[(i+1)%area.length], dx=b.x-a.x,dy=b.y-a.y,span=dx*dx+dy*dy;
 if(span<1e-8)continue;
 const nearest=Math.max(0,Math.min(1,((origin.x-a.x)*dx+(origin.y-a.y)*dy)/span));
 for(const t of [nearest,.25,.5,.75])points.push({x:a.x+t*dx,y:a.y+t*dy});
}
const d=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const queue=[],seen=new Set();
for(const p of points.sort((a,b)=>d(a,origin)-d(b,origin)).slice(0,70)){
 const dx=origin.x-p.x,dy=origin.y-p.y,l=Math.hypot(dx,dy);
 for(const pull of [0,.55,1.1,1.65,2.2]) for(const cross of [0,.55,-.55]){
  const x=p.x+(dx*pull+dy*cross)/Math.max(.01,l),y=p.y+(dy*pull-dx*cross)/Math.max(.01,l);
  const position={x,y,z:origin.z}, tag=x.toFixed(2)+':'+y.toFixed(2);
  if(seen.has(tag)||d(position,origin)>budget)continue;
  seen.add(tag);
  // Keep a few lanes from all sides, not just the straight vector to the marker centre.
  for(const offset of [0,-30,30,-60,60,-90,90]){
   const heading=(angle+offset+360)%360;
   if(!modelInObjectiveRange({...model,position,angle:heading},objective)||!fitsBattlefield(model,position,heading)||
      overlapsAt(model,position,heading,others)||enemyWithin(model,position,heading,others,1)||
      validateTerrain(state.layout,model,position,heading,[]).length)continue;
   queue.push({position,heading,length:d(position,origin)});
  }
 }
}
const started=performance.now(), outcomes=[],rejections={};
let probes=0;
for(const {position,heading,length} of queue.sort((a,b)=>a.length-b.length).slice(0,24)){
 const dx=position.x-origin.x,dy=position.y-origin.y;
 for(const detour of [0,-1.5,1.5,-2.25,2.25]){
  const waypoints=detour?[{...origin,x:origin.x+dx/2-dy/length*detour,y:origin.y+dy/2+dx/length*detour}]:undefined;
  if(waypoints&&routeLength(origin,[...waypoints,position])>budget)continue;
  if(probes>=72)break;
  const action={type:'reformUnit',id:model.id,moves:[{id:model.id,position,angle:heading,waypoints}]};
  probes++;
  try{
    const outcome=run(reply,rival,action);
    if(outcome.pending)continue;
    const control=effectiveControl(outcome)[marker];
    outcomes.push({action,control});
    break;
  }catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;
    rejections[e.message]=(rejections[e.message]??0)+1;}
 }
 if(outcomes.length>=3||probes>=72)break;
}
console.log(JSON.stringify({event:spec.version,marker,challenger,recipe:recipe.split('/').at(-1),budget,
 qualifiedEndpoints:queue.length,probes,maxProbes:72,laneMs:performance.now()-started,
 initial:effectiveControl(settled)[marker],outcomes,rejections,scope:'Fresh bounded Normal Move geometry only; no fixed observed endpoint or guaranteed enemy response.'},null,2));
