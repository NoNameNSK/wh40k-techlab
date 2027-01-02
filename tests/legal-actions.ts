import { reanimationTargets, revivalPlacementIssue, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

type Action = Command['action'];

export function legalActions(state: Snapshot, actor: Seat, options: Action[]) {
  return options.filter(action => {
    try {
      withEvaluationSeed(1, () => applyAction(state, [], actor, action));
      return true;
    } catch (error) {
      if (error instanceof MatchError) return false;
      throw error;
    }
  });
}

export function reanimationActions(state: Snapshot, actor: Seat): Action[] {
  const recovery = state.reanimation?.queue[0];
  if (!recovery || state.reanimation?.owner !== actor) return [];
  const { unit } = recovery;
  if (recovery.reroll) return [false, true].map(reroll => ({type:'resolveReanimation', unit, reroll}));
  if (recovery.projectors?.length) return recovery.projectors.map(id => ({type:'useNanoscarabProjector', unit, id}));
  const actions: Action[] = [];
  for (const {model, revive} of reanimationTargets(state, unit).values()) {
    const action = {type:'resolveReanimation' as const, unit, target:model.id};
    if (!revive || recovery.offboard) {
      actions.push(action);
      continue;
    }
    for (const member of state.models ?? []) {
      if (!member.position || !member.wounds || !member.id.startsWith(unit + '-')) continue;
      for (const radius of [1.5, 2, 2.5, 3]) for (let i = 0; i < 16; i++) {
        const angle = i * Math.PI / 8;
        const position = {x: member.position.x + radius*Math.cos(angle), y: member.position.y + radius*Math.sin(angle)};
        if (!revivalPlacementIssue(state, model, position)) actions.push({...action, position});
      }
    }
  }
  return actions.length ? actions : [{type:'resolveReanimation', unit}];
}
