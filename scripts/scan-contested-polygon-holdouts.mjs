import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {objectiveAreas} from '@techlab/protocol';
import {decisionHistory,effectiveControl,movementHoldRisk,movementPrimaryForecast} from '../apps/server/ai-policy.ts';
import {probePolygonContest} from '../apps/server/ai-polygon-contest.ts';

const unitOf=id=>id.split('-').slice(0,2).join('-');
for(const file of process.argv.slice(2)){
 const events=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(row=>!row.voided);
 const observed=[];
 for(let i=1;i<events.length;i++){
  const g=events[i-1],e=events[i],s=g.after,t=e.after,rival=s.active,actor=3-rival;
  if(s.preBattle||!s.firstPlayer||s.phase!==1||t.phase!==1||s.pending||t.pending||e.actor!==rival||t.active!==rival||
     !/^Перемещ[её]н отряд/.test(e.label))continue;
  const from=effectiveControl(s),to=effectiveControl(t);
  let changes=from.flatMap((control,idx)=>control.controller===actor&&to[idx].controller!==actor&&objectiveAreas(s.layout.objectives[idx]).length?[idx]:[]);
  if(!changes.length)continue;
  const old=new Map(s.models.map(m=>[m.id,m])), shifted=t.models.filter(m=>m.owner===rival&&m.wounds>0&&m.position&&
    JSON.stringify(old.get(m.id)?.position)!==JSON.stringify(m.position));
  if(shifted.length!==1)continue;
  const mover=shifted[0],unit=unitOf(mover.id);
  if(s.models.filter(m=>m.wounds>0&&m.position&&unitOf(m.id)===unit).length!==1)continue;
  for(const idx of changes){
   const guard=new Set(from[idx].contributing.filter(id=>id.startsWith(actor+'-')).map(unitOf));
   if(guard.size!==1)continue;
   const tested=probePolygonContest(s,idx,Math.max(1,from[idx].oc[actor]-from[idx].oc[rival]),after=>effectiveControl(after)[idx].controller!==actor);
   const ownerRound=s.round-Number(s.firstPlayer===rival);
   const staging={...s,active:actor,round:ownerRound,pending:null};
   const ownerHistory=events.slice(0,i),timeStart=ownerHistory.find(x=>x.after.active===actor&&x.after.round===ownerRound&&x.after.phase===0)?.after??staging;
   const frame={state:staging,actor,turnStart:timeStart,layouts:[s.layout],missions:s.missions.pack,automaticMissionScoring:true,
     ...decisionHistory(ownerHistory,staging,actor)};
   const intact=movementPrimaryForecast(frame,staging).hold;
   const oldRisk=movementHoldRisk(frame,staging,from,[idx],intact);
   const newRisk=movementHoldRisk(frame,staging,from,[idx],intact,true);
   observed.push({version:g.version,observed:e.version,round:s.round,actor,rival,marker:idx,
     observedAction:e.label,observedActor:mover.unit,originalOC:from[idx].oc,observedOC:to[idx].oc,
     intact,oldRisk,newRisk,previewRoutes:tested.routes,independentWitness:tested.winner?.action??null});
  }
 }
 console.log(JSON.stringify({file:file.split('/').slice(-2).join('/'),factions:events.at(-1).after.armyFactions,observed}));
}
