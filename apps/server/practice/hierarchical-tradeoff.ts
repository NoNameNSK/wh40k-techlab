/** A narrow opt-in objective exchange permit. It does not choose a plan, add
 * an engine probe, allow an illegal command or claim that current control
 * survives the enemy turn. Most sacrifices remain deliberately unsupported. */
import * as P from '@techlab/protocol';
import {observePlayer} from './observation.ts';
import {contentHash} from './simulator.ts';
import type {Candidate} from './candidates.ts';
import type {TaskQueue} from './task-execution.ts';
import type {PlanAlternative} from './hierarchical-strategy.ts';

type Preview={candidate:Candidate;next?:P.Snapshot};
export type TradeoffEvidence=Pick<PlanAlternative['evidence'],'homeObjectives'|'risksToCurrentControl'>;
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
function control(s:P.Snapshot){
 const raw=P.objectiveControlForState(s,false),rule=P.objectiveControlForState(s);
 return raw.map((r,i)=>({raw:r.controller,effective:s.objectiveState?.[i]?.override?s.objectiveState[i].override.controller:rule[i]?.controller??s.objectiveState?.[i]?.secured??null,
  units:[...new Set(r.contributing.map(unit))]}));
}
/** Permit only a declared exchange of ONE actual non-home objective for
 * another currently unowned objective, on an already legal complete Normal
 * Move preview by its committed task unit. No permission based merely on
 * proximity, expected VP, printed movement, secured ownership, or attack
 * range. The normal obligation and engine filters still apply everywhere
 * else. This is a reversible candidate preference, not actual execution. */
export function authorizedForwardObjectiveLoss(input:P.Snapshot,queue:TaskQueue,evidence:TradeoffEvidence,entry:Preview):number|undefined{
 const s=observePlayer(input,queue.seat),seat=queue.seat;
 if(contentHash(s)!==queue.maskSha||queue.replanReasons.length||s.active!==seat||s.phase!==1||s.pending||s.attackRollWindow||s.proximityMove||
  s.fallBackInterruption||s.manualMovementDraft||s.proximityMoveDraft?.length||
  entry.candidate.validation!=='engine'||!entry.next)return;
 const a=entry.candidate.action;
 if(a.type!=='reformUnit'||a.fightMove)return;
 const id=unit(a.id);
 if(P.unitStartedAction(s,id)||P.advanceFor(s,id)||P.fallBackFor(s,id)||queue.protectedUnits.includes(id))return;
 const targets=queue.tasks.filter(r=>r.task.unit===id&&['stage','capture','deny'].includes(r.task.kind)&&r.task.objective!==undefined&&
  (r.status==='ready'||r.status==='conditional'));
 if(targets.length!==1)return;
 const goal=targets[0].task.objective!;
 const n=observePlayer(entry.next,seat);
 if(n.round!==s.round||n.active!==seat||n.phase!==s.phase||n.normalMoveCompleted?.[id]!==P.movementPhaseKey(n))return;
 const before=control(s),after=control(n);
 if(before[goal]?.effective===seat||after[goal]?.raw!==seat||after[goal]?.effective!==seat||!after[goal]?.units.includes(id))return;
 const losses=before.flatMap((c,i)=>c.raw===seat&&c.effective===seat&&after[i]?.effective!==seat?[i]:[]);
 if(losses.length!==1)return;
 const old=losses[0],risk=evidence.risksToCurrentControl.find(r=>r.unit===id&&r.objective===old&&r.reason.trim().length>0);
 if(!risk||old===goal||evidence.homeObjectives.includes(old)||evidence.homeObjectives.includes(goal)||
    before[old].units.filter(u=>u.startsWith(seat+'-')).length!==1||!before[old].units.includes(id)||
    queue.tasks.some(r=>r.task.kind==='hold'&&r.task.objective===old&&r.status==='achieved'))return;
 return old;
}
