import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { candidates, effectiveControl, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan } from '../apps/server/ai-roster-plan.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withRecordedMatchRandom,UnrecordedMatchRoll } from '../apps/server/match-random.ts';

const [path, version, markerArg, prep] = process.argv.slice(2);
const marker = Number(markerArg);
const events = JSON.parse(zstdDecompressSync(readFileSync(path))).events.filter(e => !e.voided && e.version <= Number(version));
const initial = events.at(-1)?.after;
if (events.at(-1)?.version!==Number(version) || initial.phase!==1 || initial.pending || !initial.layout?.objectives[marker]) throw Error('Need an open Movement event and valid objective');
const actor=initial.active;
const reference = prep && JSON.parse(readFileSync(prep));
const apply = (before,action) => withRecordedMatchRandom([],()=>applyAction(before,[],actor,action,[before.layout],before.missions?.pack).state,true);
const board = reference ? apply(initial,reference.best.eight.decision.action) : initial;
if (board.pending || board.active!==actor) throw Error('Preparation produced a reaction; not a free second movement');
const opening=events.find(e=>e.after.round===board.round&&e.after.active===actor&&e.after.phase===0&&!e.after.preBattle)?.after??initial;
const frame={state:playerView(board,actor),actor,turnStart:opening,layouts:[board.layout],missions:board.missions?.pack,
  profile:'territory',automaticMissionScoring:true,...decisionHistory(events,board,actor)};
const baselineCtrl=effectiveControl(board);
const ownRoster=await understandRoster(board,actor);
const rivalRoster=await understandRoster(board,3-actor);
const plan=buildRosterTurnPlan(board,ownRoster,undefined,assessOpponent(board,actor,rivalRoster),false,true);
const preview=(action)=>{
  try{return apply(board,action);}
  catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;}
};
function run(flag) {
  const mark=performance.now();
  let audit;
  const options=candidates({...frame,auditMovement:data=>{audit=data;},
    tacticalPolicy:{...activeTacticalPolicy,exactPrimaryMovement:true,objectiveEdgeEntries:flag,
      objectiveEdgeTimingGate:flag && process.env.TECHLAB_EDGE_TIMING==='1'}});
  const ms=performance.now()-mark;
  const good=[];
  for(const [rank,opt] of options.entries()){
    const move=opt.action.type==='moveUnit'||opt.action.type==='reformUnit';
    if(!move)continue;
    try{
      const after=apply(board,opt.action);
      const state=effectiveControl(after);
      if(state[marker]?.controller===actor&&baselineCtrl[marker]?.controller!==actor)good.push({rank:rank+1,
        action:opt.action,reason:opt.reason,owner:state[marker].controller,oc:state[marker].oc,
        others:state.map(s=>s.controller), pending:after.pending?.type??null});
    }catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;}
  }
  const planned=prioritizeRosterPlan(board,plan,options,preview);
  const selected=planned.find(opt => ['moveUnit','reformUnit'].includes(opt.action.type) && preview(opt.action));
  const ranking=planned.flatMap((opt,i)=>opt.reason?.includes('короткий заход с края цели') ? [i+1] : []);
  return {ms,generated:audit?.generated,edgeDiagnostics:audit?.edges,planned: selected?.action, plannedEdgeRanks:ranking,rawEdge:audit?.rows.filter(row=>row.decision.reason?.includes('короткий заход с края цели')).length,
    options:options.length,good};
}
console.log(JSON.stringify({version:Number(version),actor,marker,name:board.layout.objectives[marker].name,
  initial:baselineCtrl.map(s=>s.controller), baseline:run(false), candidate:run(true)},null,2));
