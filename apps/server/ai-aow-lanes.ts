import { canScuttle, crossesModels, crossesTallTerrain, enemyWithin, fitsBattlefield, fliesForMove,
  footprintPieces, hasKeyword, ignoresVerticalInMove, normalMoveCrossesEnemy, overlapsAt, routeLength,
  scuttlingMoveIssue, terrainBypassMode, translatePosition, translocationShroud, unrestrictedModelMovement,
  validateTerrain, type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;

export type AowLaneIssue = {
  kind: 'invalid-route' | 'distance' | 'board-edge' | 'terrain' | 'model-crossing' | 'occupied-end' | 'engaged-end';
  detail: string;
};

export type AowLaneWitness = {
  route: 'direct' | 'alternative-1' | 'alternative-2';
  destination: Point;
  waypoints: Point[];
  distance: number;
  /** Geometry and current traversal permissions only, not whole-unit command legality. */
  open: boolean;
  issues: AowLaneIssue[];
  /** Physical crossings, including models the current rule permits passing through. */
  crossedModelIds: string[];
  hazards: string[];
};

export type AowLaneEvaluation = {
  status: 'open-witness' | 'no-open-witness' | 'unavailable';
  /** A failed bounded probe is not proof that every route is screened. */
  exhaustive: false;
  routes: AowLaneWitness[];
  witness?: AowLaneWitness;
  reason?: string;
};

export type AowLaneInput = {
  state: Snapshot;
  model: Model;
  destination: Point;
  /** Remaining allowance, after movement already spent and any active movement penalty. */
  movementLimit: number;
  /** At most the first two paths are tested, each with at most two waypoints. [] tests only direct. */
  alternatives?: readonly (readonly Point[])[];
  /** Side offset in inches for the two default doglegs. No global pathfinding is performed. */
  sideStep?: number;
};

const epsilon = 1e-6;
const validPoint = (p: Point) => Number.isFinite(p.x) && Number.isFinite(p.y) &&
  Number.isFinite(p.z ?? 0) && (p.z ?? 0) >= 0 && (p.z ?? 0) <= 24;

/**
 * A bounded counterexample to a claimed screen: try the real base/hull at its current orientation,
 * directly and through two nearby lanes. A side route or a currently active pass-through rule
 * invalidates the direct-screen claim. No faction name or video implies a live rule entitlement.
 *
 * Applies existing protocol movement/terrain rules, including multipart footprints. A witness is
 * still subject to the normal action preview (unit coherency, phase eligibility, reactions, etc.).
 * It is not a charge forecast, and does not activate a stance, flight, stratagem or reaction.
 */
export function evaluateAowLanes(input: AowLaneInput): AowLaneEvaluation {
  const { state, model, destination, movementLimit } = input;
  const unavailable = (reason: string): AowLaneEvaluation => ({ status: 'unavailable', exhaustive: false, routes: [], reason });
  if (!state.layout) return unavailable('Terrain layout is unavailable');
  if (!model.position || model.wounds <= 0) return unavailable('A living, positioned model is required');
  if (!validPoint(model.position) || !validPoint(destination) || !Number.isFinite(movementLimit) || movementLimit < 0) {
    return unavailable('Invalid position or remaining movement allowance');
  }
  const angle = model.angle ?? 0;
  if (!Number.isFinite(angle) || !Number.isFinite(model.width) || !Number.isFinite(model.length) || model.width <= 0 || model.length <= 0) {
    return unavailable('A measured footprint and finite orientation are required');
  }
  const origin = model.position;
  const dx = destination.x - origin.x, dy = destination.y - origin.y;
  const span = Math.hypot(dx, dy);
  const offset = input.sideStep ?? Math.max(model.width, model.length) / 25.4 + 2;
  if (input.alternatives === undefined && (!Number.isFinite(offset) || offset <= 0)) return unavailable('Invalid side-lane offset');
  const defaultPaths = span > epsilon && (origin.z ?? 0) === (destination.z ?? 0)
    ? [-1, 1].map(side => [.25, .75].map(t => ({ ...origin,
      x: origin.x + dx * t - dy / span * offset * side,
      y: origin.y + dy * t + dx / span * offset * side }))) : [];
  const paths = [[], ...(input.alternatives ?? defaultPaths).slice(0, 2)];
  const field = state.models ?? [];
  const traversal = unrestrictedModelMovement(state, model, 'move');
  const flight = fliesForMove(state, model);
  const scuttling = canScuttle(state, model);
  const bypass = flight ? 'flight' : scuttling ||
    (translocationShroud(state, model.id) ? 'horizontal' : terrainBypassMode(traversal));
  const ignoreVertical = ignoresVerticalInMove(state, model);
  const pieces = footprintPieces(model);
  const routes = paths.map((path, index): AowLaneWitness => {
    const route = (['direct', 'alternative-1', 'alternative-2'] as const)[index];
    const waypoints = path.map(point => ({ ...point }));
    const result: AowLaneWitness = { route, destination: { ...destination }, waypoints, distance: 0,
      open: false, issues: [], crossedModelIds: [], hazards: [] };
    const issue = (kind: AowLaneIssue['kind'], detail: string) => {
      if (!result.issues.some(entry => entry.kind === kind && entry.detail === detail)) result.issues.push({ kind, detail });
    };
    if (waypoints.length > 2 || waypoints.some(point => !validPoint(point))) {
      issue('invalid-route', 'A sampled route requires at most two finite waypoints');
      return result;
    }
    result.distance = routeLength(origin, [...waypoints, destination], ignoreVertical);
    if (result.distance > movementLimit + epsilon) issue('distance', 'Route exceeds remaining movement');
    if ([origin, ...waypoints, destination].some(point => !fitsBattlefield(model, point, angle))) {
      issue('board-edge', 'The footprint leaves the battlefield');
    }
    const occupied = overlapsAt(model, destination, angle, field);
    if (occupied) issue('occupied-end', occupied.id);
    if (enemyWithin(model, destination, angle, field, 2, 5)) issue('engaged-end', 'The endpoint is in enemy engagement range');
    const crossed = new Set<string>();
    for (const part of pieces) {
      // The protocol expands obstacle parts, but its swept-path helpers take a single moving shape.
      // Translate every segment for each moving part rather than using the enclosing rectangle.
      const target = translatePosition(destination, origin, part.position!);
      const path = waypoints.map(point => translatePosition(point, origin, part.position!));
      const bearing = part.angle ?? angle;
      for (const detail of validateTerrain(state.layout!, part, target, bearing, path, bypass)) issue('terrain', detail);
      if (normalMoveCrossesEnemy(state, part, target, bearing, path, traversal)) {
        issue('model-crossing', 'Current movement rules do not permit crossing this enemy screen');
      }
      const titans = field.filter(other => hasKeyword(other.keywords, 'TITANIC') &&
        (traversal?.rule !== 'Super-heavy Walker' || other.owner !== model.owner));
      if (traversal?.titanicBlocks && crossesModels(part, target, bearing, path, titans)) {
        issue('model-crossing', traversal.rule + ': TITANIC models block this route');
      }
      if (scuttling) {
        const detail = scuttlingMoveIssue(part, target, bearing, path, field);
        if (detail) issue('model-crossing', detail);
      }
      if (traversal?.tallHazard && !flight && crossesTallTerrain(state.layout!, part, target, bearing, path)) {
        if (!result.hazards.includes(traversal.rule)) result.hazards.push(traversal.rule);
      }
      for (const other of field) if (crossesModels(part, target, bearing, path, [other])) crossed.add(other.id);
    }
    result.crossedModelIds = [...crossed];
    result.open = result.issues.length === 0;
    return result;
  });
  const witness = routes.filter(route => route.open).sort((a, b) => a.distance - b.distance)[0];
  return { status: witness ? 'open-witness' : 'no-open-witness', exhaustive: false, routes, ...(witness ? { witness } : {}) };
}
