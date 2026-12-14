import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { candidates, decisionHistory, effectiveControl, movementHoldRisk, movementPrimaryForecast, playerView } from '../apps/server/ai-policy.ts';
import { distanceToObjective, movementCharacteristic, movementPhaseKey, modelInObjectiveRange } from '@techlab/protocol';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withRecordedMatchRandom, UnrecordedMatchRoll } from '../apps/server/match-random.ts';

const [path, version, options, targetArg, flankArg] = process.argv.slice(2);
const history = JSON.parse(zstdDecompressSync(readFileSync(path))).events.filter(e => !e.voided && e.version <= Number(version));
const original = history.at(-1)?.after;
if (!original?.layout || original.phase !== 1 || original.pending || history.at(-1).version !== Number(version)) throw Error('Need an open movement snapshot');
const actor = original.active;
const target = Number(targetArg), flank = Number(flankArg);
if (![target, flank].every(index => Number.isInteger(index) && original.layout.objectives[index])) throw Error('Bad marker');
const scenario = JSON.parse(readFileSync(options, 'utf8'));
if (scenario.actor !== actor || scenario.version !== Number(version)) throw Error('The options are from a different board');
const turnStart = history.find(e => e.after.active === actor && e.after.round === original.round && e.after.phase === 0)?.after ?? original;
const common = { actor, turnStart, layouts: [original.layout], missions: original.missions?.pack, profile: 'territory',
  automaticMissionScoring: true, ...decisionHistory(history, original, actor) };
const unit = id => id.split('-').slice(0, 2).join('-');
const markers = state => effectiveControl(state).map((e,index) => ({ index, name:state.layout.objectives[index].name,
  controller:e.controller, oc:e.oc, units:[...new Set(e.contributing.map(unit))] }));
const forecast = state => ({ raw:movementPrimaryForecast({...common,state:original},state),
  movementReplyRisk:movementHoldRisk({...common,state:original},state) });
const play = (state, action) => withRecordedMatchRandom([],() =>
  applyAction(state, [], actor, action, [original.layout], original.missions?.pack).state, true);
function diagnose(decision) {
  let first;
  try { first=play(original,decision.action); }
  catch(e) { if (!(e instanceof MatchError || e instanceof UnrecordedMatchRoll)) throw e; return {status:'first-move-not-witnessed',reason:e.message}; }
  const base=markers(first), firstId=unit(decision.action.id);
  if (first.pending || first.active !== actor || first.phase !== 1) return {status:'separate-reaction-window',first:{action:decision.action, markers:base}};
  const marker=base[target], field=candidates({...common,state:playerView(first,actor),movementSearch:'probe'});
  const legal=[], errors={}; let examined=0, matching=0, edgeAttempted=0;
  const seen=new Set();
  const inspect = (choice, source) => {
    const action=choice.action;
    if (!['moveUnit','reformUnit'].includes(action.type) || unit(action.id)===firstId) return;
    const key=JSON.stringify(action);
    if(seen.has(key)) return;
    seen.add(key);
    examined++;
    if(source==='edge') edgeAttempted++;
    try {
      const after=play(first,action);
      if(after.pending || after.active!==actor || after.phase!==1) return;
      const result=markers(after);
      const next=result[target], moved=unit(action.id);
      if (next.controller!==actor || !next.units.includes(moved) || marker.units.includes(moved)) return;
      matching++;
      const gains=result.filter((m,i)=>m.controller===actor&&base[i].controller!==actor).map(m=>m.index);
      const losses=base.filter((m,i)=>m.controller===actor&&result[i].controller!==actor).map(m=>m.index);
      const witness={action, source, resulting:result, gains, losses, score:choice.movement?.score??0};
      legal.push({after,witness});
    } catch(e) {
      if (!(e instanceof MatchError || e instanceof UnrecordedMatchRoll)) throw e;
      errors[e.message]=(errors[e.message]??0)+1;
    }
  };
  for(const choice of field) inspect(choice,'bot');
  if (process.env.TECHLAB_AUDIT_EDGE === '1' && !legal.length) {
    const phase=movementPhaseKey(first), objective=first.layout.objectives[target], fieldUnits=new Map();
    for(const model of first.models??[]) if(model.owner===actor && model.position && model.wounds>0 && !model.battleShocked) {
      const id=unit(model.id);
      if(!fieldUnits.has(id)) fieldUnits.set(id,[]);
      fieldUnits.get(id).push(model);
    }
    const routes=[];
    for(const [id,members] of fieldUnits){
      if(id===firstId||members.some(model=>model.movementUsed?.phase===phase)) continue;
      const lead=members[0];
      const speed=Math.min(...members.map(model=>movementCharacteristic(first,model,true)));
      const distance=Math.min(...members.map(model=>distanceToObjective(model,objective)));
      if(distance>speed) continue;
      for(const amount of [.12,.25,.5,.8,1.2,1.8,2.5,3.25,4.25,5.5,7,8.5,10]){
        if(amount>speed) continue;
        for(let dir=0;dir<32;dir++){
          const a=dir*Math.PI/16, dx=amount*Math.cos(a),dy=amount*Math.sin(a);
          const ends=members.map(model=>({...model,position:{...model.position,x:model.position.x+dx,y:model.position.y+dy}}));
          if(!ends.some(model=>modelInObjectiveRange(model,objective))) continue;
          routes.push({action:{type:'moveUnit',id:lead.id,position:ends[0].position},amount});
        }
      }
    }
    for(const route of routes.sort((a,b)=>a.amount-b.amount).slice(0,96)){
      inspect(route,'edge');
      if(legal.length>=5) break;
    }
  }
  const desired=legal.sort((a,b)=>a.witness.losses.length-b.witness.losses.length ||
    Number(b.witness.resulting[flank].controller===actor)-Number(a.witness.resulting[flank].controller===actor) ||
    b.witness.score-a.witness.score).slice(0,4).map(({after,witness})=>({...witness, forecast:forecast(after)}));
  return {status:desired.length?'legal-handoff':'none-in-generated-pool',examined,matching,errors,edgeAttempted,first:{action:decision.action, markers:base,forecast:forecast(first)},witnesses:desired};
}
console.log(JSON.stringify({version:Number(version),actor,target,flank,opening:markers(original),
  baseline:diagnose(scenario.best.eight.decision), alternative:diagnose(scenario.primaryReference.all.decision)},null,2));
