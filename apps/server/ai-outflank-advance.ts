import { advanceFor, missionTerritory, movementCharacteristic, recentAdvanceStratagemOptions, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import type { Decision } from './ai-policy.ts';

type Advance = Extract<Command['action'], { type: 'rollAdvance' }>;

// A scoring unit must get the entire base of every model into the far
// half. The unit's best legal movement budget is an upper bound on how
// far a base centre can move perpendicular to that scoring boundary.
export function retainFeasibleOutflankAdvances(state: Snapshot, actor: Seat, decisions: Decision[],
    maxAdvance: (action: Advance) => Snapshot | undefined) {
  if (state.phase !== 1 || state.active !== actor || state.pending ||
      !decisions.some(d => d.tacticalAdvance === 'outflank' && d.action.type === 'rollAdvance')) return decisions;
  const far = missionTerritory(state, actor === 1 ? 2 : 1);
  if (!far) return decisions;
  return decisions.filter(d => {
    if (d.tacticalAdvance !== 'outflank' || d.action.type !== 'rollAdvance' || d.action.special ||
        d.action.focus || d.action.empower || d.action.veilOfTime || d.action.miracle) return true;
    const unit = d.action.id.split('-').slice(0, 2).join('-');
    const projected = maxAdvance(d.action);
    if (!projected || projected.pendingAdvanceRoll || projected.pending ||
        projected.advances?.[unit]?.special || recentAdvanceStratagemOptions(projected, actor).length) return true;
    const advance = advanceFor(projected, unit);
    if (advance === undefined) return true;
    const models = projected.models?.filter(m => m.owner === actor && m.wounds > 0 && m.position && m.id.startsWith(unit + '-'));
    return !models?.some(m => -far.signedDistance(m.position!) > movementCharacteristic(projected, m, true) + advance + 1e-5);
  });
}
