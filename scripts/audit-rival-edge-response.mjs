import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {decisionHistory,effectiveControl,movementHoldRisk,movementPrimaryForecast,playerView} from '../apps/server/ai-policy.ts';
import {baseDistance,modelInObjectiveRange,movementCharacteristic} from '@techlab/protocol';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,markerText,id,...recipes]=process.argv.slice(2);
const marker=Number(markerText), base=JSON.parse(zstdDecompressSync(readFileSync(file)));
const fork=JSON.parse(readFileSync(recipes[0])).version;
const events=base.events.filter(e=>!e.voided&&e.version<=fork);
const board=events.at(-1).after,actor=board.active,rival=3-actor;
const layout=board.layout,objective=layout.objectives[marker],point=objective.marker;
const opening=events.find(e=>e.after.round===board.round&&e.after.active===actor&&e.after.phase===0)?.after??board;
const view=playerView(board,actor),frame={actor,state:view,turnStart:opening,layouts:[layout],missions:board.missions.pack,
 automaticMissionScoring:true,profile:'territory',...decisionHistory(events,view,actor)};
const step=(state,seat,action)=>withRecordedMatchRandom([],()=>applyAction(state,[],seat,action,[layout],board.missions.pack).state,true);
const report={case:board.round+':'+actor,marker,id,plans:{}};
for(const file of recipes){
 const fixture=JSON.parse(readFileSync(file));
 if(fixture.version!==events.at(-1).version||fixture.actor!==actor)throw Error('Mismatched fixture');
 const pick=fixture.primaryReference.all;
 const settled=[pick.decision.action,...(pick.follow??[])].reduce((s,a)=>step(s,actor,a),board);
 const reply={...settled,phase:1,active:rival,round:board.round+Number(board.firstPlayer===rival),pending:null};
 const source=reply.models.find(m=>m.owner===rival&&m.wounds>0&&m.id===id&&m.position);
 if(!source||settled.pending)throw Error('No legal static response context');
 const budget=movementCharacteristic(reply,source,true);
 const ctrl=effectiveControl(settled),forecast=movementPrimaryForecast(frame,settled);
 let screened=0,tested=0;
 const seen=new Set(),landings=[],rejections={};
 for(let ix=-10;ix<=10;ix++)for(let iy=-10;iy<=10;iy++){
  const position={x:point.x+.55*ix,y:point.y+.55*iy,z:source.position.z};
  if(Math.hypot(source.position.x-position.x,source.position.y-position.y)>budget||!modelInObjectiveRange({...source,position},objective))continue;
  screened++;
  const action={type:'moveUnit',id,position};tested++;
  try{
   const after=step(reply,rival,action),now=effectiveControl(after);
   if(after.pending)continue;
   const outcome=movementPrimaryForecast(frame,settled,after);
   const witness={action,objectiveOwner:now[marker].controller,oc:now[marker].oc,hold:outcome.hold,loss:forecast.hold-outcome.hold,
     minRange:Math.min(...settled.models.filter(m=>m.owner===actor&&m.position&&m.wounds>0).map(m=>baseDistance({...source,position},m)))};
   const key=JSON.stringify([witness.objectiveOwner,witness.oc,witness.loss]);
   if(!seen.has(key)){seen.add(key);landings.push(witness);}
  } catch(e){
   if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;
   rejections[e.message]=(rejections[e.message]??0)+1;
  }
 }
 report.plans[file.split('/').at(-1)]={defender:ctrl[marker],hold:forecast.hold,standardRisk:movementHoldRisk(frame,settled,ctrl,[marker],forecast.hold),
  budget,screened,tested,outcomes:landings,rejections};
}
console.log(JSON.stringify(report,null,2));
