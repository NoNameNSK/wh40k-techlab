import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { distanceToObjective, modelInObjectiveRange } from '@techlab/protocol';
import { candidates, decisionHistory, effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';
const [file, version, unit, assignedIndex, ...rest] = process.argv.slice(2);
const at=Number(version),assigned=Number(assignedIndex),alt=rest.map(Number);
const all=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided&&e.version<=at);
const state=all.at(-1).after,actor=state.active;
if(all.at(-1).version!==at||state.pending||state.phase!==1||!state.firstPlayer)throw Error('Invalid exact Movement board');
const key=id=>id.split('-').slice(0,2).join('-');
const opening=all.find(e=>e.after.round===state.round&&e.after.active===actor&&e.after.phase===0)?.after??state;
const view=playerView(state,actor);
const policy={...activeTacticalPolicy,exactPrimaryMovement:true,objectiveHoldReply:true};
const active=state.layout.objectives.map((m,index)=>({m,index})).filter(x=>[assigned,...alt].includes(x.index));
const occupants=s=>s.models.filter(m=>m.position&&m.wounds>0&&key(m.id)===unit);
const board=s=>effectiveControl(s).map(g=>g.controller);
const facts=(s,where)=>active.map(({m,index})=>({index,onMarker:occupants(s).filter(p=>modelInObjectiveRange(p,m)&&p.oc>0&&!p.battleShocked).length,
  distance:Math.min(Infinity,...occupants(s).map(p=>distanceToObjective(p,m))),controller:board(s)[index],source:where}));
const options=candidates({state:view,actor,turnStart:playerView(opening,actor),...decisionHistory(all,view,actor),layouts:[state.layout],missions:state.missions.pack,
  autoFinish:true,automaticMissionScoring:true,movementSearch:'expanded',profile:'territory',tacticalPolicy:policy});
const facts0=facts(state,'before');
const accepted=[];
let attempted=0;
for(const [rank,d] of options.entries()){
  if(!['moveUnit','reformUnit'].includes(d.action.type)||key(d.action.id)!==unit)continue;
  if(++attempted>40)break;
  try{
    const {state:after,label}=withRecordedMatchRandom([],()=>applyAction(state,all,actor,d.action,[state.layout],state.missions.pack),true);
    if(!after.pending)accepted.push({rank,decision:d,label,geometry:facts(after,'after')});
  }catch(error){if(!(error instanceof MatchError||error instanceof UnrecordedMatchRoll))throw error;}
}
const results=active.map(({index})=>({index,before:facts0.find(g=>g.index===index),
  validatedMoves:accepted.filter(d=>d.geometry.some(g=>g.index===index&&g.onMarker>0)).length,
  first:accepted.find(d=>d.geometry.some(g=>g.index===index&&g.onMarker>0))??null}));
console.log(JSON.stringify({at,actor,unit,assigned,optionsCount:options.length,attempted:Math.min(40,attempted),accepted:accepted.length,results,
  scope:'Current-position control plus verified ordinary moves in bounded pool. No roll or assumed reach; absence of a move is not proof of impossibility. Mission-action eligibility is separate.'},null,2));
