import { modelInObjectiveRange, type Seat, type Snapshot } from '@techlab/protocol';
import { effectiveControl, homeObjective, type Decision } from './ai-policy.ts';
import { rosterRoles } from './ai-roles.ts';

type Point = { x: number; y: number; z?: number };
const key = (id: string) => id.split('-').slice(0, 2).join('-');
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function movement(decision: Decision) {
  const action = decision.action;
  if (!decision.movement) return;
  if (action.type === 'moveUnit') return { unit: key(action.id), point: action.position };
  if (action.type === 'reformUnit' && !action.fightMove) {
    const point = action.moves.find(move => move.id === action.id)?.position;
    if (point) return { unit: key(action.id), point };
  }
}

export function forwardTeamOpening(state: Snapshot, actor: Seat, options: Decision[],
    preview: (action: Decision['action'], from: Snapshot) => Snapshot | undefined) {
  if (state.active !== actor || state.phase !== 1 || state.pending || state.preBattle || state.finished || !state.layout) return;
  const first = options[0] && movement(options[0]);
  const target = options[0]?.movement?.targetUnit;
  // attackSetup denotes a plan for a *later* turn; never sell it as synchronized pressure.
  if (!first || !target || options[0].movement?.attackSetup || options[0].movement?.intent !== 'attack') return;
  const roles = rosterRoles(state);
  if (!roles.get(first.unit)?.melee && !roles.get(first.unit)?.trade) return;
  const models = state.models ?? [];
  const rival = models.find(model => model.owner !== actor && key(model.id) === target && model.position && model.wounds > 0);
  if (!rival?.position || distance(first.point, rival.position) > 11 || distance(first.point, rival.position) < 2) return;
  const targetPoint = rival.position;
  const before = effectiveControl(state);
  const home = homeObjective(state, actor);
  const holder = before.flatMap((entry, index) => {
    if (index === home || entry.controller !== actor) return [];
    return entry.contributing.flatMap(id => {
      const model = models.find(entry => entry.id === id);
      return model?.position && model.owner === actor && key(id) !== first.unit && distance(model.position, first.point) <= 13
        ? [{ unit: key(id), index }] : [];
    });
  })[0];
  if (!holder) return;
  const dx = targetPoint.x - first.point.x, dy = targetPoint.y - first.point.y;
  const lane = Math.hypot(dx, dy);
  const screens = options.flatMap(option => {
    const pose = movement(option);
    if (!pose || pose.unit === first.unit || pose.unit === holder.unit || pose.unit === target ||
        (option.movement?.features.mission ?? 0) < 0 || !['screen', 'support', 'cover', 'position'].includes(option.movement?.intent ?? '')) return [];
    const role = roles.get(pose.unit);
    if (!role?.trade && !role?.action || role.support) return [];
    const x = pose.point.x - first.point.x, y = pose.point.y - first.point.y;
    const progress = (x * dx + y * dy) / lane, side = Math.abs(x * dy - y * dx) / lane;
    return progress >= 1 && progress <= Math.min(6, lane - 1) && side >= 1.5 && side <= 4.5
      ? [{ option, unit: pose.unit, value: option.movement!.score - side }] : [];
  }).sort((a, b) => b.value - a.value).slice(0, 3);
  for (const screen of screens) {
    const staged = preview(screen.option.action, state);
    if (!staged || staged.pending || staged.phase !== state.phase) continue;
    const together = preview(options[0].action, staged);
    if (!together || together.pending || together.phase !== state.phase) continue;
    const holding = together.models?.some(model => key(model.id) === holder.unit && model.wounds > 0 &&
      modelInObjectiveRange(model, state.layout!.objectives[holder.index]));
    const after = effectiveControl(together);
    if (!holding || after[holder.index]?.controller !== actor ||
        before.some((objective, index) => objective.controller === actor && after[index]?.controller !== actor)) continue;
    return { screen: screen.unit, strike: first.unit, holder: holder.unit, target, followUp: options[0],
      opening: { ...screen.option, reason: 'Передовая группа · экран ' + screen.unit + ' · удар ' + first.unit +
        ' · удержание ' + holder.unit + ' · оба маршрута проверены' } };
  }
}
