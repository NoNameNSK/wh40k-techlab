import { routeLength } from '@techlab/protocol';
import type { FormationMove } from './formation-pose';
import type { MovementGuide } from './movement-guides';

// Apply one fraction to the final segment of each model in a formation.
export function limitMovement(moves: FormationMove[], entries: MovementGuide['entries']): FormationMove[] {
  const segments = moves.map(requested => {
    const entry = entries.find(({ model }) => model.id === requested.id);
    const origin = entry?.model.position;
    let move = requested;
    let start = origin;
    let remaining = entry?.remaining ?? Infinity;
    if (origin) {
      for (const [index, point] of (requested.waypoints ?? []).entries()) {
        const length = routeLength(start!, [point], entry?.ignoreVertical);
        if (length > remaining + 1e-7) {
          move = { ...requested, position: point, waypoints: requested.waypoints!.slice(0, index) };
          break;
        }
        remaining = Math.max(0, remaining - length);
        start = point;
      }
    }
    const vertical = start && !entry?.ignoreVertical ? Math.abs((move.position.z ?? 0) - (start.z ?? 0)) : 0;
    return { move, start, remaining, vertical };
  });
  const changeLevel = segments.every(({ remaining, vertical }) => remaining >= vertical);
  const fraction = segments.reduce((limit, { move, start, remaining, vertical }) => {
    if (!start) return limit;
    const horizontal = routeLength(start, [move.position], true);
    return horizontal ? Math.min(limit, (remaining - (changeLevel ? vertical : 0)) / horizontal) : limit;
  }, 1);
  return segments.map(({ move, start }) => !start || fraction === 1 && changeLevel ? move : {
    ...move,
    position: {
      x: start.x + (move.position.x - start.x) * fraction,
      y: start.y + (move.position.y - start.y) * fraction,
      z: changeLevel ? move.position.z : start.z,
    },
  });
}
