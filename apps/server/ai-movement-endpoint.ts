import { invalidMovementPositions, type Command, type Seat, type Snapshot } from '@techlab/protocol';

type Preview = (action: Command['action'], from?: Snapshot) => Snapshot | undefined;

// Human movement may use temporary positions during the phase. A bot does not
// use a temporary overlap as its final committed move for a unit.
export function acceptsPracticeMovementEndpoint(state: Snapshot, actor: Seat, action: Command['action'], preview: Preview) {
  if (state.phase !== 1 || !state.firstPlayer || state.preBattle || state.active !== actor || state.pending ||
      action.type !== 'moveUnit' && action.type !== 'reformUnit') return true;
  const after = preview(action, state);
  if (!after) return false;
  const unit = action.id.split('-').slice(0, 2).join('-') + '-';
  const ids = new Set((after.models ?? []).filter(model => model.id.startsWith(unit)).map(model => model.id));
  const invalid = invalidMovementPositions(after, ids);
  if (!invalid.length) return true;
  const before = invalidMovementPositions(state, ids);
  const was = new Map(before.map(entry => [entry.model.id, new Set(entry.issues)]));
  const weight = (entries: typeof invalid) => entries.reduce((n,entry) => n + entry.issues.length, 0);
  return weight(invalid) < weight(before) && invalid.every(({model,issues}) => issues.every(issue => was.get(model.id)?.has(issue)));
}

