import { readFileSync,writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { isDeepStrictEqual as equal } from 'node:util';
import { candidates, decisionHistory, effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan } from '../apps/server/ai-roster-plan.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [path,output,...list] = process.argv.slice(2);
const all = JSON.parse(zstdDecompressSync(readFileSync(path))).events.filter(e=>!e.voided);
const compare = { ...activeTacticalPolicy, exactPrimaryMovement:true, objectiveHoldReply:true };
const normalMove = a => a?.type==='moveUnit'||a?.type==='reformUnit';
const unit = id => id?.split('-').slice(0,2).join('-');
for(const at of list.map(Number)){
  const events=all.filter(e=>e.version<=at),state=events.at(-1).after,actor=state.active;
  if(events.at(-1).version!==at||state.phase!==1||state.pending||!state.firstPlayer||state.preBattle) throw Error('Invalid exact Movement fixture');
  const view=playerView(state,actor), turnStart=events.find(e=>e.after.round===state.round&&e.after.active===actor&&e.after.phase===0)?.after??state;
  const [known,enemy]=await Promise.all([understandRoster(state,actor),understandRoster(state,3-actor)]);
  const opponent=assessOpponent(view,actor,enemy);
  const choices=candidates({state:view,turnStart:playerView(turnStart,actor),actor,...decisionHistory(events,view,actor),
    layouts:[state.layout],missions:state.missions.pack,tacticalPolicy:compare,automaticMissionScoring:true,
    autoFinish:true,movementSearch:'rollout',profile:'territory'});
  const projected=new Map();
  const preview=action=>{
    const k=JSON.stringify(action);
    if(projected.has(k))return projected.get(k);
    let s;try{s=withRecordedMatchRandom([],()=>applyAction(state,events,actor,action,[state.layout],state.missions.pack).state,true);}
    catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;}
    projected.set(k,s);return s;
  };
  const before=effectiveControl(state).map(m=>m.controller);
  const summary={};
  for(const [k,execution] of [['legacy',false],['execution',true]]){
    const plan=buildRosterTurnPlan(view,known,undefined,opponent,false,execution,false);
    const choicesByPlan=prioritizeRosterPlan(view,plan,choices,preview);
    const first=choicesByPlan[0];
    const witness=first&&preview(first.action);
    const id=normalMove(first?.action)?unit(first.action.id):null;
    summary[k]={decision:first,legal:!!witness,controller:witness?effectiveControl(witness).map(m=>m.controller):null,
      assigned:plan.units.find(u=>u.unit===id), runners:plan.units.filter(u=>u.role==='mission').map(u=>[u.unit,u.name,u.now.objective]),
      ready:normalMove(first?.action)&&!!witness&&!witness.pending};
  }
  const changed=!equal(summary.legacy.decision?.action,summary.execution.decision?.action);
  console.log(JSON.stringify({at,actor,round:state.round,before,changed,summary,
    scope:'Same frozen board and identical action generation, alternate roster plan only. No turn completion.'}));
  if(output!=='-'&&changed&&summary.legacy.ready&&summary.execution.ready){
    const p={version:at,actor,best:{eight:{decision:summary.legacy.decision}},primaryReference:{all:{decision:summary.execution.decision}}};
    writeFileSync(`${output}-${at}.json`,JSON.stringify(p,null,2)+'\n');
  }
}
