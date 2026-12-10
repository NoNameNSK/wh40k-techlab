import { distanceToObjective, fitsZone, gridPositions, hasInfiltrators, inside, overlapsAt, sightGeometry, solidTerrainAt, visibleToShooter,
  type Command, type Layout, type MissionPack, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction, MatchError } from './match.ts';
import { withEvaluationSeed } from './match-random.ts';

type Deploy = Extract<Command['action'], { type: 'deployGrid' }>;
type Model = NonNullable<Snapshot['models']>[number];
type Candidate = { command: Deploy; placed: Model[]; visibleToEnemyUnits: number;
  nearestObjective?: { name: string; distance: number } };

function* finePoints(zone: NonNullable<Layout['zones']>['attacker']) {
  const minX = Math.ceil(Math.min(...zone.map(point => point.x)) * 2) / 2;
  const minY = Math.ceil(Math.min(...zone.map(point => point.y)) * 2) / 2;
  const maxX = Math.max(...zone.map(point => point.x));
  const maxY = Math.max(...zone.map(point => point.y));
  for (let y = minY; y <= maxY; y += .5) for (let x = minX; x <= maxX; x += .5) {
    const point = { x, y };
    if (inside(point, zone)) yield point;
  }
}

export function checkedDeployments(state: Snapshot, actor: Seat, units: string[], zone: NonNullable<Layout['zones']>['attacker'],
  layouts: Layout[], missions?: MissionPack) {
  const models = state.models ?? [];
  const occupied = models.filter(model => model.position && model.wounds > 0);
  const enemies = models.filter(model => model.owner !== actor && model.position && model.wounds > 0);
  const points = Array.from({ length: 30 * 22 }, (_, i) => ({ x: i % 30 * 2 + 1, y: Math.floor(i / 30) * 2 + 1 }));
  const inZone = points.filter(point => inside(point, zone));
  const objectives = state.layout?.objectives ?? [];
  const observers = enemies.map(model => ({ model, sight: sightGeometry(state.layout, models, model, model.id) }));
  const samples = units.map(unit => {
    const members = models.filter(model => model.owner === actor && model.id.startsWith(unit + '-') && model.wounds > 0);
    const anchor = members[0];
    const candidates: Candidate[] = [];
    if (!anchor) return candidates;
    const anchorId = anchor.id;
    const infiltration = hasInfiltrators(state, members);
    const columns = Math.ceil(Math.sqrt(members.length));
    const formats = members.length === 1 ? [1] : [...new Set([columns, Math.min(members.length, columns + 2)])];
    const angles = anchor.shape === 'round' && members.length === 1 ? [0] : [0, 90, 45, 135];
    function check(position: Deploy['position'], angle: number, modelsPerRow: number) {
      const command: Deploy = { type: 'deployGrid', id: anchorId, position, angle, modelsPerRow, finish: true };
      try {
        const preview = withEvaluationSeed(0, () => applyAction(state, [], actor, command, layouts, missions).state);
        const placed = preview.models?.filter(model => model.id.startsWith(unit + '-') && model.position) ?? [];
        const visible = new Set(observers.filter(({ model, sight }) => placed.some(target =>
          visibleToShooter(preview, model, target, sight))).map(({ model }) => model.id.split('-').slice(0, 2).join('-')));
        const nearest = objectives.map(objective => ({ name: objective.name,
          distance: Math.min(...placed.map(model => distanceToObjective(model, objective))) }))
          .filter(objective => Number.isFinite(objective.distance)).sort((a, b) => a.distance - b.distance)[0];
        candidates.push({ command, placed, visibleToEnemyUnits: visible.size,
          nearestObjective: nearest && { ...nearest, distance: Math.round(nearest.distance * 10) / 10 } });
        return true;
      } catch (error) {
        if (!(error instanceof MatchError)) throw error;
        return false;
      }
    }
    // Sample separate parts of the zone so the provider can decide which position serves its plan.
    const quadrants = [inZone, ...(infiltration ? [points.filter(point => !inside(point, zone))] : [])].flatMap(group =>
      [0, 1, 2, 3].map(i => group.filter(point => Number(point.x >= 30) + 2 * Number(point.y >= 22) === i)));
    for (const quadrant of quadrants) {
      const remaining = [...quadrant].sort((a, b) => Math.hypot(a.x - 30, a.y - 22) - Math.hypot(b.x - 30, b.y - 22));
      let checked = 0;
      let found = 0;
      for (const position of remaining) {
        if (checked >= 36 || found >= 3 || candidates.length >= 6) break;
        if (candidates.some(({ command }) => Math.hypot(command.position.x - position.x, command.position.y - position.y) < 6)) continue;
        let accepted = false;
        for (const angle of angles) {
          for (const modelsPerRow of formats) {
            const placements = gridPositions(members, position, modelsPerRow, angle);
            if (!infiltration && !members.every((model, index) => fitsZone(model, placements[index], angle, zone))) continue;
            if (checked++ >= 36) break;
            if (check(position, angle, modelsPerRow)) {
              accepted = true;
              found++;
              break;
            }
          }
          if (accepted || checked >= 36) break;
        }
      }
    }
    if (!candidates.length && state.layout) {
      const denseAngles = angles.length === 1 ? angles : Array.from({ length: members.length === 1 ? 12 : 24 }, (_, i) => i * 15);
      const rivals = occupied.filter(model => !model.id.startsWith(unit + '-'));
      let checked = 0;
      dense: for (const point of finePoints(zone)) for (const angle of denseAngles) for (const rows of formats) {
        const positions = members.length === 1 ? [point] : gridPositions(members, point, rows, angle);
        if (members.some((model, index) => !fitsZone(model, positions[index], angle, zone) ||
          overlapsAt(model, positions[index], angle, rivals) || solidTerrainAt(state.layout!, model, positions[index], angle).length)) continue;
        check(point, angle, rows);
        if (candidates.length >= 4 || ++checked >= 64) break dense;
      }
    }
    return candidates;
  });
  const large = units.map(unit => models.some(model => model.id.startsWith(unit + '-') && model.wounds > 0 &&
    Math.max(model.width, model.length) >= 100));
  return samples.map((candidates, group) => candidates.map(({ placed, ...candidate }, index) => ({
    ...candidate, id: `${units[group]}:${index + 1}`,
    remainingLargeUnitOptions: units.flatMap((unit, other) => other === group || !large[other] ? [] : [{ unit,
      before: samples[other].length,
      after: samples[other].filter(option => option.placed.every(model => !overlapsAt(model, model.position!, model.angle ?? 0, placed))).length,
    }]),
  })));
}
