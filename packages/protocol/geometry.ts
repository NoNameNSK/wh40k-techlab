import { z } from 'zod';
import { hasKeyword, normalizeKeyword } from './keywords.ts';

export const point = z.object({ x: z.number().min(0).max(60), y: z.number().min(0).max(44) });
export const position = point.extend({ z: z.number().min(0).max(24).optional() });
const contour = z.array(point).min(3).max(100);
const title = z.string().trim().min(1).max(80);
export const layout = z.object({
  id: title, name: title,
  source: z.object({ url: z.url({ protocol: /^https?$/ }), version: title }).optional(),
  missionPair: z.tuple([title, title]).optional(),
  variant: z.enum(['A', 'B', 'C']).optional(),
  terrainAreas: z.array(contour).max(100).optional(),
  terrainRevision: z.number().int().positive().optional(),
  terrain: z.array(z.object({
    name: title, category: z.enum(['light', 'dense', 'exposed']), polygon: contour,
    measurementGroup: title.optional(),
    height: z.number().positive().max(24).nullable(),
    estimatedHeight: z.literal(true).optional(),
    solids: z.array(z.object({
      polygon: contour,
      bottom: z.number().min(0).max(24).default(0),
      top: z.number().positive().max(24),
      estimated: z.literal(true).optional(),
    }).refine(section => section.top > section.bottom, 'Верх секции должен быть выше основания')).max(80).optional(),
    platforms: z.array(z.object({ polygon: contour, height: z.number().positive().max(24), estimated: z.boolean().optional() })).default([]),
  })).max(100),
  objectives: z.array(z.object({ name: title, area: contour.optional(),
    areas: z.array(contour).min(1).max(20).optional(), marker: point.optional() })
    .refine(entry => entry.areas ? !entry.area : Boolean(entry.area) !== Boolean(entry.marker))).max(20),
  zones: z.object({ defender: contour, attacker: contour }).optional(),
  territoryLine: z.tuple([point, point]).refine(([a, b]) => a.x !== b.x || a.y !== b.y).optional(),
});

export type Layout = z.infer<typeof layout>;

export function objectiveAreas(objective: Layout['objectives'][number]) {
  return objective.areas ?? (objective.area ? [objective.area] : []);
}
export function needsTerrainHeight(feature: Layout['terrain'][number]) {
  return feature.category === 'dense' && feature.solids === undefined && !feature.platforms.length &&
    (feature.height === null || feature.estimatedHeight === true);
}
type Point = z.infer<typeof point>;
type Position = z.infer<typeof position>;
export function translatePosition(point: Position, origin: Position, target: Position): Position {
  return { x: point.x + target.x - origin.x, y: point.y + target.y - origin.y,
    z: (point.z ?? 0) + (target.z ?? 0) - (origin.z ?? 0) };
}

export function gridPositions(models: { width: number; length: number }[], origin: Position, modelsPerRow?: number, angle = 0): Position[] {
  if (!models.length) return [];
  const columns = Math.min(models.length, modelsPerRow ?? Math.ceil(Math.sqrt(models.length)));
  const widths = Array.from({ length: columns }, () => 0);
  const heights = Array.from({ length: Math.ceil(models.length / columns) }, () => 0);
  for (const [index, model] of models.entries()) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    widths[column] = Math.max(widths[column], model.width / 25.4);
    heights[row] = Math.max(heights[row], model.length / 25.4);
  }
  function offsets(sizes: number[]) {
    let start = -sizes[0] / 2;
    return sizes.map(size => {
      const center = start + size / 2;
      start += size + 0.15;
      return center;
    });
  }
  const x = offsets(widths);
  const y = offsets(heights);
  const radians = angle * Math.PI / 180;
  const cos = Math.cos(radians), sin = Math.sin(radians);
  return models.map((_, index) => {
    const dx = x[index % columns], dy = y[Math.floor(index / columns)];
    return { ...origin, x: origin.x + dx * cos - dy * sin, y: origin.y + dx * sin + dy * cos };
  });
}

export function routeLength(start: Position, points: Position[], ignoreVertical = false) {
  let previous = start;
  let total = 0;
  for (const next of points) {
    total += Math.hypot(next.x - previous.x, next.y - previous.y) +
      (ignoreVertical ? 0 : Math.abs((next.z ?? 0) - (previous.z ?? 0)));
    previous = next;
  }
  return total;
}
export const footprintPart = z.object({ kind: z.enum(['platform', 'shield', 'brokenShield', 'end']),
  x: z.number(), y: z.number(), angle: z.number().min(0).max(360), width: z.number().positive().max(1000), length: z.number().positive().max(1000),
  height: z.number().positive().max(1000).optional() });
type Shape = { width: number; length: number; angle?: number; shape: string; parts?: z.infer<typeof footprintPart>[] };
export type Piece = Shape & {
  id: string; owner: 1 | 2; position: Position | null; wounds: number; oc: number;
  keywords?: string[]; name: string; battleShocked?: boolean;
  temporaryTerrainOrigin?: { position: Position };
  terrainEntries?: Record<string, Position>;
};

function footprintHalfExtents(model: Shape, angle: number) {
  const radians = angle * Math.PI / 180;
  const width = model.width / 50.8;
  const length = model.length / 50.8;
  const c = Math.abs(Math.cos(radians));
  const s = Math.abs(Math.sin(radians));
  return {
    x: model.shape === 'hull' ? width * c + length * s : Math.hypot(width * c, length * s),
    y: model.shape === 'hull' ? width * s + length * c : Math.hypot(width * s, length * c),
  };
}

export function fitsBattlefield(model: Shape, destination: Point, angle: number): boolean {
  if (model.parts?.length) return footprintPieces({ ...model, angle, position: destination }).every(piece =>
    fitsBattlefield(piece, piece.position!, piece.angle ?? 0));
  const half = footprintHalfExtents(model, angle);
  // Closed tabletop boundary. Rotation (e.g. cos(90°)) can introduce a
  // sub-nanometre residual when the model exactly touches an edge.
  const tolerance = 1e-7;
  return destination.x >= half.x - tolerance && destination.x <= 60 - half.x + tolerance &&
    destination.y >= half.y - tolerance && destination.y <= 44 - half.y + tolerance;
}

// Core rules 01.04.05: the 1 mm centre lines do not belong to a quarter.
const halfQuarterDivider = 0.5 / 25.4;
export const tableQuarterBounds = [
  [0, 0, 30 - halfQuarterDivider, 22 - halfQuarterDivider],
  [30 + halfQuarterDivider, 0, 60, 22 - halfQuarterDivider],
  [0, 22 + halfQuarterDivider, 30 - halfQuarterDivider, 44],
  [30 + halfQuarterDivider, 22 + halfQuarterDivider, 60, 44],
] as const;

export function footprintInTableQuarter(model: Shape & { position: Position | null }, quarter: number) {
  const bounds = tableQuarterBounds[quarter];
  if (!model.position || !bounds) return false;
  const [x1, y1, x2, y2] = bounds;
  return footprintPieces(model).every(piece => {
    const { x, y } = piece.position!;
    const half = footprintHalfExtents(piece, piece.angle ?? 0);
    return x - half.x >= x1 - epsilon && x + half.x <= x2 + epsilon &&
      y - half.y >= y1 - epsilon && y + half.y <= y2 + epsilon;
  });
}

const epsilon = 1e-6;
const inchesPerMillimeter = 1 / 25.4;
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function footprintPieces<T extends Shape & { position: Position | null }>(model: T): T[] {
  if (!model.parts?.length || !model.position) return [model];
  const center = model.position;
  const degrees = model.angle ?? 0;
  const radians = degrees * Math.PI / 180;
  const c = Math.cos(radians), s = Math.sin(radians);
  return model.parts.map(part => ({ ...model, parts: undefined, shape: 'hull', width: part.width, length: part.length, angle: degrees + part.angle,
    position: { ...center, x: center.x + part.x * c - part.y * s, y: center.y + part.x * s + part.y * c },
  }));
}

function nearestOnSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const squared = dx * dx + dy * dy;
  if (!squared) return a;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / squared));
  return { x: a.x + t * dx, y: a.y + t * dy };
}

function pointSegment(p: Point, a: Point, b: Point) {
  return distance(p, nearestOnSegment(p, a, b));
}

function squaredPointSegment(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  const x = p.x - (a.x + t * dx), y = p.y - (a.y + t * dy);
  return x * x + y * y;
}

function intersects(a: Point, b: Point, c: Point, d: Point) {
  if (Math.min(a.x, b.x) > Math.max(c.x, d.x) + epsilon || Math.min(c.x, d.x) > Math.max(a.x, b.x) + epsilon ||
      Math.min(a.y, b.y) > Math.max(c.y, d.y) + epsilon || Math.min(c.y, d.y) > Math.max(a.y, b.y) + epsilon) return false;
  const tolerance = epsilon * epsilon;
  if (squaredPointSegment(a,c,d) <= tolerance || squaredPointSegment(b,c,d) <= tolerance ||
      squaredPointSegment(c,a,b) <= tolerance || squaredPointSegment(d,a,b) <= tolerance) return true;
  return cross(a,b,c) * cross(a,b,d) < 0 && cross(c,d,a) * cross(c,d,b) < 0;
}

export function inside(p: Point, polygon: Point[]) {
  let result = false;
  for (let i = 0; i < polygon.length; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    if (squaredPointSegment(p, a, b) <= epsilon * epsilon) return true;
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) result = !result;
  }
  return result;
}

const circleOutline = Array.from({ length: 32 }, (_, i) => ({
  x: Math.cos(i * Math.PI / 16), y: Math.sin(i * Math.PI / 16),
}));

export function outline(model: Shape, center: Point): Point[] {
  const a = model.width * inchesPerMillimeter / 2;
  const b = model.length * inchesPerMillimeter / 2;
  const radians = (model.angle ?? 0) * Math.PI / 180;
  const c = Math.cos(radians);
  const s = Math.sin(radians);
  if (model.shape === 'hull') {
    return [[-a,-b],[a,-b],[a,b],[-a,b]].map(([x,y]) => ({
      x: center.x + x * c - y * s, y: center.y + x * s + y * c,
    }));
  }
  return circleOutline.map(unit => {
    const x = a * unit.x, y = b * unit.y;
    return { x: center.x + x * c - y * s, y: center.y + x * s + y * c };
  });
}

/** Exact minimum of an affine distance across the model's physical footprint.
 * Sampled rendering outlines under-approximate rotated round/oval bases. */
export function minimumFootprintProjection(model: Shape & { position: Position }, measure: (point: Point) => number): number {
  const origin = measure({ x: 0, y: 0 });
  const dx = measure({ x: 1, y: 0 }) - origin;
  const dy = measure({ x: 0, y: 1 }) - origin;
  return Math.min(...footprintPieces(model).map(piece => {
    const radians = (piece.angle ?? 0) * Math.PI / 180;
    const c = Math.cos(radians), s = Math.sin(radians);
    const x = (dx * c + dy * s) * piece.width / 50.8;
    const y = (-dx * s + dy * c) * piece.length / 50.8;
    const extent = piece.shape === 'hull' ? Math.abs(x) + Math.abs(y) : Math.hypot(x, y);
    return measure(piece.position) - extent;
  }));
}

/** Exact horizontal distance from a point to the closed physical footprint.
 * In particular, an oval is not the inscribed 32-vertex rendering polygon. */
export function exactFootprintPointDistance(model: Shape & { position: Position }, target: Point): number {
  return Math.min(...footprintPieces(model).map(piece => {
    const a = piece.width / 50.8, b = piece.length / 50.8;
    const theta = (piece.angle ?? 0) * Math.PI / 180;
    const c = Math.cos(theta), s = Math.sin(theta);
    const dx = target.x - piece.position.x, dy = target.y - piece.position.y;
    const x = Math.abs(dx * c + dy * s), y = Math.abs(-dx * s + dy * c);
    if (piece.shape === 'hull') return Math.hypot(Math.max(0, x - a), Math.max(0, y - b));
    if (piece.shape === 'round') return Math.max(0, Math.hypot(dx, dy) - a);
    if ((x / a) ** 2 + (y / b) ** 2 <= 1) return 0;
    // For an exterior point the closest ellipse point solves a strictly
    // decreasing Lagrange multiplier equation on [0, +infinity).
    const aa = a * a, bb = b * b;
    const equation = (t: number) => (a * x / (aa + t)) ** 2 + (b * y / (bb + t)) ** 2;
    let lo = 0, hi = Math.max(aa, bb, a * x, b * y);
    while (equation(hi) > 1) hi *= 2;
    for (let i = 0; i < 56; i++) {
      const mid = (lo + hi) / 2;
      if (equation(mid) > 1) lo = mid;
      else hi = mid;
    }
    const t = (lo + hi) / 2;
    return Math.hypot(x - aa * x / (aa + t), y - bb * y / (bb + t));
  }));
}

export function nearestFootprintPoint(model: Shape, center: Point, target: Point): Point {
  if (model.parts?.length) return footprintPieces({ ...model, position: center }).map(piece =>
    nearestFootprintPoint(piece, piece.position, target)).reduce((best, candidate) => distance(candidate, target) < distance(best, target) ? candidate : best);
  if (model.shape === 'round') {
    const radius = model.width * inchesPerMillimeter / 2;
    const gap = distance(center, target);
    if (gap <= radius) return target;
    return { x: center.x + (target.x - center.x) * radius / gap,
      y: center.y + (target.y - center.y) * radius / gap };
  }
  const points = outline(model, center);
  if (inside(target, points)) return target;
  let nearest = points[0];
  for (let index = 0; index < points.length; index++) {
    const candidate = nearestOnSegment(target, points[index], points[(index + 1) % points.length]);
    if (distance(target, candidate) < distance(target, nearest)) nearest = candidate;
  }
  return nearest;
}

export function nearestFootprintSegment(a: Shape, start: Point, b: Shape, end: Point): { start: Point; end: Point } {
  if (a.parts?.length || b.parts?.length) {
    return footprintPieces({ ...a, position: start }).flatMap(first => footprintPieces({ ...b, position: end }).map(second =>
      nearestFootprintSegment(first, first.position, second, second.position))).reduce((best, candidate) =>
      distance(candidate.start, candidate.end) < distance(best.start, best.end) ? candidate : best);
  }
  if (a.shape === 'round') {
    const target = nearestFootprintPoint(b, end, start);
    const origin = nearestFootprintPoint(a, start, target);
    return { start: origin, end: target };
  }
  if (b.shape === 'round') {
    const origin = nearestFootprintPoint(a, start, end);
    return { start: origin, end: nearestFootprintPoint(b, end, origin) };
  }

  const first = outline(a, start);
  const second = outline(b, end);
  if (inside(first[0], second)) return { start: first[0], end: first[0] };
  if (inside(second[0], first)) return { start: second[0], end: second[0] };
  let closest = { start: first[0], end: second[0] };
  let minimum = Infinity;
  function consider(origin: Point, target: Point) {
    const length = distance(origin, target);
    if (length < minimum) {
      minimum = length;
      closest = { start: origin, end: target };
    }
  }
  for (let i = 0; i < first.length; i++) {
    const p = first[i], q = first[(i + 1) % first.length];
    for (let j = 0; j < second.length; j++) {
      const r = second[j], s = second[(j + 1) % second.length];
      if (intersects(p, q, r, s)) return { start: p, end: p };
      consider(p, nearestOnSegment(p, r, s));
      consider(nearestOnSegment(r, p, q), r);
    }
  }
  return closest;
}

export function polygonsTouch(a: Point[], b: Point[]) { return gap(a,b,epsilon) <= epsilon; }

function gap(a: Point[], b: Point[], within?: number) {
  if (inside(a[0], b) || inside(b[0], a)) return 0;
  const threshold = within === undefined ? undefined : within * within;
  let nearest = Infinity;
  for (let i = 0; i < a.length; i++) {
    const p = a[i], q = a[(i + 1) % a.length];
    const left = Math.min(p.x, q.x), right = Math.max(p.x, q.x);
    const top = Math.min(p.y, q.y), bottom = Math.max(p.y, q.y);
    for (let j = 0; j < b.length; j++) {
      const r = b[j], s = b[(j + 1) % b.length];
      const axisGap = Math.max(left - Math.max(r.x, s.x), Math.min(r.x, s.x) - right,
        top - Math.max(r.y, s.y), Math.min(r.y, s.y) - bottom);
      // A separated edge pair cannot intersect or beat this lower bound on distance.
      if (axisGap > epsilon && axisGap * axisGap > nearest + epsilon * epsilon) continue;
      if (intersects(p,q,r,s)) return 0;
      nearest = Math.min(nearest, squaredPointSegment(p,r,s), squaredPointSegment(r,p,q));
      if (within !== undefined && threshold !== undefined && nearest <= threshold) {
        const measured = Math.sqrt(nearest);
        if (measured <= within) return measured;
      }
    }
  }
  return Math.sqrt(nearest);
}

function strictlyInside(point: Point, polygon: Point[]) {
  return inside(point, polygon) && polygon.every((a, i) =>
    squaredPointSegment(point, a, polygon[(i + 1) % polygon.length]) > epsilon * epsilon);
}

function intersectsInterior(shape: Point[], center: Point, obstacle: Point[]) {
  let left = center.x, right = center.x, top = center.y, bottom = center.y;
  for (const point of shape) {
    left = Math.min(left, point.x);
    right = Math.max(right, point.x);
    top = Math.min(top, point.y);
    bottom = Math.max(bottom, point.y);
  }
  let overlapAxes = 0;
  for (const point of obstacle) {
    if (point.x >= left) overlapAxes |= 1;
    if (point.x <= right) overlapAxes |= 2;
    if (point.y >= top) overlapAxes |= 4;
    if (point.y <= bottom) overlapAxes |= 8;
    if (overlapAxes === 15) break;
  }
  if (overlapAxes !== 15) return false;
  if (strictlyInside(center, obstacle) || shape.some(point => strictlyInside(point, obstacle)) ||
      obstacle.some(point => strictlyInside(point, shape))) return true;
  return shape.some((a, i) => {
    const b = shape[(i + 1) % shape.length];
    return obstacle.some((c, j) => {
      const d = obstacle[(j + 1) % obstacle.length];
      const opposite = (u: number, v: number) => (u > epsilon && v < -epsilon) || (v > epsilon && u < -epsilon);
      return opposite(cross(a,b,c), cross(a,b,d)) && opposite(cross(c,d,a), cross(c,d,b));
    });
  });
}

function footprintGap(a: Piece, b: Piece): number {
  if (a.parts?.length || b.parts?.length) return Math.min(...footprintPieces(a).flatMap(first => footprintPieces(b).map(second => footprintGap(first, second))));
  const pa = a.position!, pb = b.position!;
  if (a.shape === 'round' && b.shape === 'round') return Math.max(0, distance(pa,pb) - (a.width + b.width) * inchesPerMillimeter / 2);
  return gap(outline(a, pa), outline(b, pb));
}

export function baseDistance(a: Piece, b: Piece) {
  if (!a.position || !b.position) return Infinity;
  const horizontal = footprintGap(a, b);
  const vertical = (a.position.z ?? 0) - (b.position.z ?? 0);
  return vertical === 0 ? horizontal : Math.hypot(horizontal, vertical);
}

/** Exact threshold comparison when the polygon metric need not return its
 * full minimum. gap's early return is only a witnessed distance <= within;
 * otherwise it performs its original complete calculation. Preserve the
 * original metric for elevations, segmented footprints, round/round and
 * unusual thresholds. No additional epsilon or approximate distance. */
export function baseDistanceAtMost(a: Piece, b: Piece, threshold: number): boolean {
  if (!a.position || !b.position || !Number.isFinite(threshold) || threshold < 0 ||
      (a.position.z ?? 0) !== (b.position.z ?? 0) || a.parts?.length || b.parts?.length ||
      a.shape === 'round' && b.shape === 'round') return baseDistance(a,b) <= threshold;
  return gap(outline(a,a.position),outline(b,b.position),threshold) <= threshold;
}

export function distanceToUnit(model: Piece, members: Piece[]) {
  return members.reduce((nearest, target) => target.wounds > 0 && target.position
    ? Math.min(nearest, baseDistance(model, target)) : nearest, Infinity);
}

export const maximumCharge = 12;

export function chargeDistance(members: Piece[], targets: Piece[]) {
  return members.reduce((nearest, model) => model.wounds > 0 && model.position
    ? Math.min(nearest, distanceToUnit(model, targets)) : nearest, Infinity);
}

export function withinChargeDistance(distance: number) {
  return distance <= maximumCharge + 1e-7;
}

export function coherence(models: Piece[]) {
  return coherenceViolations(models).size === 0;
}

/** Minimum removals needed to leave a connected group satisfying the pairwise limits. */
export function minimumCoherenceLosses(models: Piece[]) {
  const live = models.filter(model => model.position && model.wounds > 0);
  if (live.length < 2) return 0;
  const linked = live.map(() => new Set<number>());
  const incompatible = live.map(() => new Set<number>());
  for (let a = 0; a < live.length; a++) {
    for (let b = a + 1; b < live.length; b++) {
      const gap = footprintGap(live[a], live[b]);
      const height = Math.abs((live[a].position?.z ?? 0) - (live[b].position?.z ?? 0));
      const relation = gap > 9 + epsilon || height > 5 + epsilon ? incompatible :
        gap <= 2 + epsilon ? linked : undefined;
      relation?.[a].add(b);
      relation?.[b].add(a);
    }
  }
  let best = 1;
  const visited = new Set<string>();
  const search = (indices: number[]) => {
    if (indices.length <= best) return;
    const key = indices.join(',');
    if (visited.has(key)) return;
    visited.add(key);
    const reachable = new Set([indices[0]]);
    for (const index of reachable) {
      for (const other of indices) if (linked[index].has(other)) reachable.add(other);
    }
    if (reachable.size !== indices.length) {
      search(indices.filter(index => reachable.has(index)));
      search(indices.filter(index => !reachable.has(index)));
      return;
    }
    const conflicts = indices.map(index => ({
      index, others: indices.filter(other => incompatible[index].has(other)),
    })).sort((a, b) => b.others.length - a.others.length);
    const worst = conflicts[0];
    if (!worst.others.length) {
      best = indices.length;
      return;
    }
    search(indices.filter(index => index !== worst.index));
    search(indices.filter(index => !incompatible[worst.index].has(index)));
  };
  search(live.map((_, index) => index));
  return live.length - best;
}

export function coherenceViolations(models: Piece[]) {
  const live = models.filter(model => model.position && model.wounds > 0);
  const violations = new Set<string>();
  if (live.length < 2) return violations;
  const neighbors = live.map(() => new Set<number>());
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      const separation = footprintGap(live[i], live[j]);
      if (separation > 9 + epsilon || Math.abs((live[i].position?.z ?? 0) - (live[j].position?.z ?? 0)) > 5 + epsilon) {
        violations.add(live[i].id);
        violations.add(live[j].id);
      } else if (separation <= 2 + epsilon) {
        neighbors[i].add(j);
        neighbors[j].add(i);
      }
    }
  }
  const visited = new Set<number>();
  const clusters: Set<number>[] = [];
  for (const root of neighbors.keys()) {
    if (visited.has(root)) continue;
    const cluster = new Set([root]);
    for (const index of cluster) {
      visited.add(index);
      for (const neighbor of neighbors[index]) cluster.add(neighbor);
    }
    clusters.push(cluster);
  }
  if (clusters.length > 1) {
    const largest = Math.max(...clusters.map(cluster => cluster.size));
    const tied = clusters.filter(cluster => cluster.size === largest).length > 1;
    for (const cluster of clusters) if (tied || cluster.size < largest) {
      for (const index of cluster) violations.add(live[index].id);
    }
  }
  return violations;
}

export function incoherentUnits<T extends Piece>(models: T[]): T[][] {
  const groups = new Map<string, T[]>();
  for (const model of models) {
    if (!model.position || model.wounds <= 0) continue;
    const unit = model.id.split('-').slice(0, 2).join('-');
    const group = groups.get(unit);
    if (group) group.push(model);
    else groups.set(unit, [model]);
  }
  return [...groups.values()].filter(group => !coherence(group));
}

export function distanceToObjective(model: Piece, objective: Layout['objectives'][number]): number {
  if (!model.position) return Infinity;
  if (model.parts?.length) return Math.min(...footprintPieces(model).map(part => distanceToObjective(part, objective)));
  const polygon = outline(model, model.position);
  const areas = objectiveAreas(objective);
  if (areas.length) return Math.min(...areas.map(area => gap(polygon, area)));
  const marker = objective.marker;
  if (!marker) return Infinity;
  const horizontal = inside(marker, polygon) ? 0 : Math.min(...polygon.map((vertex, index) =>
    pointSegment(marker, vertex, polygon[(index + 1) % polygon.length])));
  return Math.max(0, horizontal - 20 * inchesPerMillimeter);
}

export function objectiveControl(spec: Layout, models: Piece[], present: (model: Piece) => boolean = model => model.wounds > 0) {
  return spec.objectives.map(objective => {
    const oc = { 1: 0, 2: 0 };
    const contributing: string[] = [];
    const areas = objectiveAreas(objective);
    for (const model of models) {
      if (!model.position || !present(model) || model.oc <= 0 || model.battleShocked) continue;
      const marker = objective.marker;
      const inRange = footprintPieces(model).some(part => {
        const base = outline(part, part.position!);
        return areas.length ? areas.some(area => gap(base, area, epsilon) <= epsilon) :
          marker && (part.position!.z ?? 0) <= 5 + epsilon && (inside(marker, base) ||
            base.some((vertex, index) => pointSegment(marker, vertex, base[(index + 1) % base.length]) <= 3 + 20 * inchesPerMillimeter + epsilon));
      });
      if (!inRange) continue;
      oc[model.owner] += model.oc;
      contributing.push(model.id);
    }
    const controller: 1 | 2 | null = oc[1] === oc[2] ? null : oc[1] > oc[2] ? 1 : 2;
    return { name: objective.name, oc, contributing, controller };
  });
}

function hull(vertices: Point[]) {
  const sorted = [...vertices].sort((a,b) => a.x - b.x || a.y - b.y);
  function half(points: Point[]) {
    const result: Point[] = [];
    for (const p of points) {
      while (result.length > 1 && cross(result[result.length - 2], result[result.length - 1], p) <= 0) result.pop();
      result.push(p);
    }
    return result.slice(0,-1);
  }
  return [...half(sorted), ...half(sorted.reverse())];
}

// Explicit wall sections with a grounded, connected frame close their low
// underpasses for sight and final placement, not for movement along a route.
const enclosedOpeningCache = new WeakMap<Layout['terrain'][number], { polygon: Point[]; bottom: number; top: number }[]>();
export function solidOpeningSections(feature: Layout['terrain'][number]) {
  if (feature.category !== 'dense' || !feature.solids?.length) return [];
  const cached = enclosedOpeningCache.get(feature);
  if (cached) return cached;
  const solids = feature.solids;
  const groundConnected = new Set(solids.filter(section => section.bottom <= epsilon));
  // Wall pieces may be split into sill, jamb and lintel at different heights.
  // An isolated overhead platform is not itself an enclosed window or door.
  for (const base of groundConnected) {
    for (const other of solids) {
      if (!groundConnected.has(other) && base.top + epsilon >= other.bottom && other.top + epsilon >= base.bottom &&
          gap(base.polygon, other.polygon, epsilon) <= epsilon) groundConnected.add(other);
    }
  }
  const openings = solids.flatMap(section => {
    if (section.bottom <= epsilon || section.bottom > 3 + epsilon) return [];
    const jambs = [...groundConnected].filter(base => base.bottom < section.bottom - epsilon &&
      base.top + epsilon >= section.bottom && gap(section.polygon, base.polygon, epsilon) <= epsilon);
    // Two separate supports distinguish a framed opening from a cantilever.
    const framed = jambs.some((base, index) => jambs.slice(index + 1)
      .some(other => gap(base.polygon, other.polygon, epsilon) > epsilon));
    return framed ? [{ polygon: section.polygon, bottom: 0, top: section.bottom }] : [];
  });
  enclosedOpeningCache.set(feature, openings);
  return openings;
}

function solidTerrainAtOutline(spec: Layout, destination: Position, footprint: Point[]) {
  const height = destination.z ?? 0;
  return spec.terrain.filter(feature => {
    const solids = feature.solids ? [...feature.solids, ...solidOpeningSections(feature)] : (feature.category !== 'exposed' && !feature.platforms.length
      ? [{ polygon: feature.polygon, bottom: 0, top: feature.height ?? (feature.category === 'dense' ? 3 : 0) }] : []);
    return solids.some(section => section.bottom <= height + epsilon && height < section.top - epsilon &&
      intersectsInterior(footprint, destination, section.polygon));
  });
}

export function solidTerrainAt(spec: Layout, model: Piece, destination: Position, angle: number) {
  return solidTerrainAtOutline(spec, destination, outline({ ...model, angle }, destination));
}

export function validateTerrain(spec: Layout, model: Piece, destination: Position, angle: number, path: Position[],
  throughTerrain: boolean | 'horizontal' | 'low' | 'flight' = false, temporaryEndpoint = false, terrainEntries?: Record<string, Position>) {
  const shape = { ...model, angle };
  const height = destination.z ?? 0;
  const keywords = new Set(model.keywords?.map(normalizeKeyword));
  // Some roster exports use BEAST for the BEASTS keyword.
  const infantry = ['infantry', 'beast', 'beasts', 'swarm'].some(word => keywords.has(word));
  const canStandAboveGround = infantry || keywords.has('fly') || keywords.has('monster');
  const issues: string[] = [];
  if (!temporaryEndpoint) {
    const end = outline(shape, destination);
    if (height && (!canStandAboveGround || !spec.terrain.some(feature => feature.platforms.some(platform =>
      Math.abs(platform.height - height) <= epsilon && containsOutline(platform.polygon, end))))) {
      issues.push('На указанной высоте нет подходящей площадки для этой модели');
    }
    for (const feature of solidTerrainAtOutline(spec, destination, end)) {
      issues.push('Конечная позиция пересекает твёрдую секцию · ' + feature.name);
    }
  }

  if (!model.position) return issues;
  let previous = model.position;
  const startingAngle = model.angle ?? 0;
  const turn = ((angle - startingAngle + 540) % 360) - 180;
  const rotates = Math.abs(turn) > epsilon && (model.shape !== 'round' || model.width !== model.length);
  const rotationRadius = Math.hypot(model.width, model.length) * inchesPerMillimeter / 2;
  let rotationSamples: Point[][];
  function rotatesInto(obstacle: Point[]) {
    if (!rotates) return false;
    const start = model.position!;
    const near = inside(start, obstacle) || obstacle.some((point, index) =>
      pointSegment(start, point, obstacle[(index + 1) % obstacle.length]) <= rotationRadius + epsilon);
    if (!near) return false;
    const steps = Math.ceil(Math.abs(turn) / 3);
    rotationSamples ??= Array.from({ length: steps + 1 }, (_, step) =>
      outline({ ...model, angle: startingAngle + turn * step / steps }, start));
    let clear = false;
    for (const sample of rotationSamples) {
      if (!intersectsInterior(sample, start, obstacle)) clear = true;
      else if (clear) return true;
    }
    return false;
  }
  const segments = [...path, destination];
  for (const [index, next] of segments.entries()) {
    const fromZ = previous.z ?? 0;
    const toZ = next.z ?? 0;
    if (throughTerrain !== 'flight' && fromZ !== toZ && distance(previous,next) > epsilon) {
      issues.push('Участок ' + (index + 1) + ': подъём или спуск должен быть отдельным вертикальным участком');
    }
    if (throughTerrain === true || throughTerrain === 'flight' ||
        fromZ === toZ && (throughTerrain === 'horizontal' || infantry || keywords.has('mobile'))) {
      previous = next;
      continue;
    }
    const fromShape = temporaryEndpoint ? model : shape;
    const toShape = temporaryEndpoint && index < segments.length - 1 ? model : shape;
    const fromOutline = outline(fromShape, previous);
    const toOutline = outline(toShape, next);
    const swept = hull([...fromOutline, ...toOutline]);
    const turnAlongSegment = temporaryEndpoint && rotates && index === segments.length - 1;
    let sweptSteps: { polygon: Point[]; center: Point }[] | undefined;
    function sweepsInto(obstacle: Point[]) {
      if (!turnAlongSegment) return intersectsInterior(swept, midpoint, obstacle);
      if (!sweptSteps) {
        const steps = Math.ceil(Math.abs(turn) / 3);
        let last = fromOutline;
        let start = previous;
        sweptSteps = Array.from({ length: steps }, (_, n) => {
          const fraction = (n + 1) / steps;
          const end = { x: previous.x + (next.x - previous.x) * fraction, y: previous.y + (next.y - previous.y) * fraction };
          const footprint = outline({ ...model, angle: startingAngle + turn * fraction }, end);
          const section = { polygon: hull([...last, ...footprint]), center: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 } };
          last = footprint;
          start = { ...next, ...end };
          return section;
        });
      }
      return sweptSteps.some(step => intersectsInterior(step.polygon, step.center, obstacle));
    }
    const midpoint = { x: (previous.x + next.x) / 2, y: (previous.y + next.y) / 2 };
    if (fromZ !== toZ && !spec.terrain.some(feature => {
      if (feature.category === 'exposed') return false;
      const surfaces = [...feature.platforms, ...(feature.solids ?? []).map(section =>
        ({ polygon: section.polygon, height: section.top }))];
      if (!surfaces.length && feature.height !== null) surfaces.push({ polygon: feature.polygon, height: feature.height });
      return surfaces.some(surface => surface.height >= Math.max(fromZ, toZ) - epsilon &&
        gap(swept, surface.polygon) <= 0.5 + epsilon);
    })) {
      issues.push('Участок ' + (index + 1) + ': подъём или спуск должен проходить рядом с подходящим террейном');
    }
    for (const [featureIndex, feature] of spec.terrain.entries()) {
      if (feature.category !== 'dense') continue;
      if (fromZ !== toZ) {
        if (!infantry && feature.platforms.some(platform => platform.height > Math.min(fromZ,toZ) + epsilon &&
            platform.height < Math.max(fromZ,toZ) - epsilon && gap(swept, platform.polygon) <= epsilon)) {
          issues.push('Участок ' + (index + 1) + ': нельзя пересечь этаж ' + feature.name);
        }
        continue;
      }
      if (infantry || keywords.has('mobile')) continue;
      if (!feature.solids && !feature.platforms.length && feature.height === null) {
        if (gap(swept, feature.polygon) <= epsilon || (index === 0 && rotatesInto(feature.polygon))) {
          issues.push('Участок ' + (index + 1) + ': нужна высота элемента ' + feature.name);
        }
        continue;
      }
      const sections = feature.solids ?? (feature.platforms.length ? [] :
        [{ polygon: feature.polygon, bottom: 0, top: feature.height ?? 0 }]);
      const blocked = sections.map((section, sectionIndex) => {
        if (section.bottom > fromZ + epsilon || section.top - fromZ <= 2 + epsilon) return false;
        if (throughTerrain === 'low' && section.top - section.bottom <= 4 + epsilon) return false;
        const obstacle = section.polygon;
        if (temporaryEndpoint) {
          const key = featureIndex + ':' + sectionIndex;
          // Keep an anchor only while the center is inside this wall section.
          const legacyOrigin = index === 0 && strictlyInside(previous, obstacle) ? model.temporaryTerrainOrigin?.position : undefined;
          const entry = terrainEntries?.[key] ?? legacyOrigin ?? previous;
          if (strictlyInside(next, obstacle)) {
            if (terrainEntries) terrainEntries[key] = entry;
          } else {
            if (terrainEntries) delete terrainEntries[key];
            const center = { x: (entry.x + next.x) / 2, y: (entry.y + next.y) / 2 };
            if (intersectsInterior([entry, next], center, obstacle)) return true;
          }
          if (intersectsInterior(fromOutline, previous, obstacle) || intersectsInterior(toOutline, next, obstacle)) return false;
        }
        return sweepsInto(obstacle) || (!temporaryEndpoint && index === 0 && rotatesInto(obstacle));
      }).some(Boolean);
      if (blocked) {
        issues.push('Участок ' + (index + 1) + ': маршрут пересекает твёрдое препятствие · ' + feature.name);
      }
    }
    previous = next;
  }
  return [...new Set(issues)];
}

export function traceTemporaryMovement(spec: Layout, model: Piece, destination: Position, angle: number,
  path: Position[], throughTerrain: boolean | 'horizontal' | 'low' | 'flight') {
  const terrainEntries = { ...model.terrainEntries };
  const issues = validateTerrain(spec, model, destination, angle, path, throughTerrain, true, terrainEntries);
  return { issues, terrainEntries: Object.keys(terrainEntries).length ? terrainEntries : undefined };
}

export function scuttlingMoveIssue(model: Piece, destination: Position, angle: number, path: Position[], others: Piece[], temporaryEndpoint = false) {
  if (!temporaryEndpoint && enemyWithin(model, destination, angle, others, 2, 5)) {
    return 'Scuttling Walker: нельзя закончить движение в зоне боя противника';
  }
  const titans = others.filter(other => hasKeyword(other.keywords, 'TITANIC'));
  if (crossesModels(model, destination, angle, path, titans)) return 'Scuttling Walker: маршрут не может проходить сквозь модели TITANIC';
}

export function crossesModels(model: Piece, destination: Position, angle: number, path: Position[], obstacles: Piece[]) {
  const occupied = obstacles.filter(other => other.id !== model.id && other.position && other.wounds > 0).flatMap(footprintPieces);
  if (!model.position || !occupied.length) return false;
  const route = [model.position, ...path, destination];
  const shape = { ...model, angle };
  for (const [index, next] of route.slice(1).entries()) {
    const start = route[index];
    const swept = hull([...outline(shape, start), ...outline(shape, next)]);
    const midpoint = { x: (start.x + next.x) / 2, y: (start.y + next.y) / 2 };
    if (occupied.some(other => {
      const altitude = other.position!.z ?? 0;
      return altitude >= Math.min(start.z ?? 0, next.z ?? 0) - epsilon &&
        altitude <= Math.max(start.z ?? 0, next.z ?? 0) + epsilon &&
        intersectsInterior(swept, midpoint, outline(other, other.position!));
    })) return true;
  }
  return false;
}

export function foundationCorridor(start: Point, end: Point) {
  const marker: Shape = { shape: 'round', width: 40, length: 40 };
  return hull([...outline(marker, start), ...outline(marker, end)]);
}

export function crossesTallTerrain(spec: Layout, model: Piece, destination: Position, angle: number, path: Position[]) {
  if (!model.position) return false;
  const tall = spec.terrain.flatMap(feature => feature.category === 'exposed' ? [] : feature.solids ??
    (feature.height && !feature.platforms.length ? [{ polygon: feature.polygon, bottom: 0, top: feature.height }] : []));
  const route = [model.position, ...path, destination];
  const shape = { ...model, angle };
  return route.slice(1).some((next, index) => {
    const previous = route[index];
    const altitude = Math.min(previous.z ?? 0, next.z ?? 0);
    const swept = hull([...outline(shape, previous), ...outline(shape, next)]);
    const midpoint = { x: (previous.x + next.x) / 2, y: (previous.y + next.y) / 2 };
    return tall.some(section => section.top - section.bottom > 4 + epsilon &&
      section.bottom <= Math.max(previous.z ?? 0, next.z ?? 0) + epsilon && section.top > altitude + epsilon &&
      intersectsInterior(swept, midpoint, section.polygon));
  });
}

export function fitsZone(model: Piece, destination: Position, angle: number, zone: Point[]) {
  return footprintPieces({ ...model, position: destination, angle }).every(piece => {
    const a = piece.width / 50.8, b = piece.length / 50.8;
    if (piece.shape === 'hull' || a <= 0 || b <= 0) {
      return containsOutline(zone, outline(piece, piece.position));
    }
    // The footprint outline is an inscribed rendering polygon, not the
    // physical round/oval base. For any simple (including concave) zone,
    // a connected ellipse is wholly contained iff its centre is inside
    // and no boundary segment passes through the ellipse's open interior.
    // Work in normalized ellipse coordinates to test the finite segments,
    // not their infinite supporting lines. Tangency remains legal.
    if (!inside(piece.position, zone)) return false;
    const radians = (piece.angle ?? 0) * Math.PI / 180;
    const c = Math.cos(radians), s = Math.sin(radians);
    const local = zone.map(point => {
      const x = point.x - piece.position.x, y = point.y - piece.position.y;
      return { x: (x * c + y * s) / a, y: (-x * s + y * c) / b };
    });
    const origin = { x: 0, y: 0 };
    const tolerance = Math.max(0, 1 - epsilon / Math.max(a, b)) ** 2;
    return local.every((p, i) => squaredPointSegment(origin, p, local[(i + 1) % local.length]) >= tolerance);
  });
}

function containsOutline(zone: Point[], modelOutline: Point[]) {
  return modelOutline.every((vertex, index) => {
    const next = modelOutline[(index + 1) % modelOutline.length];
    if (!inside(vertex, zone)) return false;
    const cuts = [vertex, next];
    for (const [zoneIndex, a] of zone.entries()) {
      const b = zone[(zoneIndex + 1) % zone.length];
      if (cross(vertex,next,a) * cross(vertex,next,b) < -epsilon &&
          cross(a,b,vertex) * cross(a,b,next) < -epsilon) return false;
      if (pointSegment(a, vertex, next) <= epsilon) cuts.push(a);
    }
    cuts.sort((a, b) => distance(vertex, a) - distance(vertex, b));
    for (let cut = 1; cut < cuts.length; cut++) {
      const a = cuts[cut - 1], b = cuts[cut];
      if (!inside({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, zone)) return false;
    }
    return true;
  });
}

export function overlapsAt(model: Piece, destination: Position, angle: number, others: Piece[]): Piece | undefined {
  if (model.parts?.length) {
    for (const part of footprintPieces({ ...model, position: destination, angle })) {
      const overlap = overlapsAt(part, part.position, part.angle, others);
      if (overlap) return overlap;
    }
    return;
  }
  let first: Point[] | undefined;
  const radius = Math.hypot(model.width, model.length);
  return others.find(other => {
    if (other.id === model.id || !other.position || other.wounds <= 0) return false;
    if (other.parts?.length) return !!overlapsAt(model, destination, angle, footprintPieces(other));
    if (
        Math.abs((other.position.z ?? 0) - (destination.z ?? 0)) > epsilon ||
        distance(other.position, destination) > (radius +
          Math.hypot(other.width, other.length)) * inchesPerMillimeter / 2) return false;
    if (model.shape === 'round' && other.shape === 'round') {
      return distance(destination, other.position) < (model.width + other.width) * inchesPerMillimeter / 2 - epsilon;
    }
    const own = first ??= outline({ ...model, angle }, destination);
    const second = outline(other, other.position);
    return [own, second].every(polygon => polygon.every((a, index) => {
      const b = polygon[(index + 1) % polygon.length];
      const projection = (p: Point) => (b.y - a.y) * p.x - (b.x - a.x) * p.y;
      const u = own.map(projection), v = second.map(projection);
      return Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v)) > epsilon;
    }));
  });
}

export function withinTableEdge(model: Piece, position: Position, angle: number, limit: number) {
  const points = footprintPieces({ ...model, position, angle }).flatMap(part => outline(part, part.position!));
  return [
    (p: Point) => p.x, (p: Point) => 60 - p.x,
    (p: Point) => p.y, (p: Point) => 44 - p.y,
  ].some(edge => points.every(point => edge(point) <= limit + epsilon));
}

// Rules expressly permitting "one or more" edges refer to the union of
// their strips. A base can satisfy that distance at a corner without fitting
// inside any one strip. Test the entire physical footprint against the open
// interior rectangle, with the same numerical tolerance as other distances.
export function withinTableEdgeUnion(model: Piece, position: Position, angle: number, limit: number) {
  if (limit >= 22) return true;
  const inner = limit + 4 * epsilon;
  if (inner >= 22) return true;
  const interior = [
    { x: inner, y: inner }, { x: 60 - inner, y: inner },
    { x: 60 - inner, y: 44 - inner }, { x: inner, y: 44 - inner },
  ];
  return !touchesZone(model, position, angle, interior);
}

// For an unsegmented hull or base, its shorter axis is the smallest possible
// span across any straight edge strip, regardless of its facing.
export function strategicReserveEdgePlacement(model: Piece, position: Position, angle: number, limit = 6) {
  // Core 20.04 permits one or more edges. The separate Imposing Arrival
  // 8-inch rule still requires one edge (and is checked by its own card).
  if ((limit === 6 ? withinTableEdgeUnion : withinTableEdge)(model, position, angle, limit)) return 'normal' as const;
  if (model.parts?.length || Math.min(model.width, model.length) * inchesPerMillimeter <= limit + epsilon ||
      !fitsBattlefield(model, position, angle)) return;
  const half = footprintHalfExtents(model, angle);
  if (Math.min(position.x - half.x, 60 - position.x - half.x, position.y - half.y, 44 - position.y - half.y) <= epsilon) {
    return 'oversized' as const;
  }
}

// Deployment (03.02.02) has a separate exception from Strategic Reserves.
// Only allow it when the zone is provably too shallow at its own board edge.
// Neither a different facing nor a different position within that zone could fit.
export function oversizedDeploymentAtOwnEdge(model: Piece, destination: Position, angle: number, zone: Point[]) {
  if (model.parts?.length || (destination.z ?? 0) > epsilon ||
      !fitsBattlefield(model, destination, angle)) return false;
  const minSpan = Math.min(model.width, model.length) * inchesPerMillimeter;
  const half = footprintHalfExtents(model, angle);
  const edges = [
    { depth: (p: Point) => p.x, onEdge: destination.x - half.x, axis: 'x', sign: -1 },
    { depth: (p: Point) => 60 - p.x, onEdge: 60 - destination.x - half.x, axis: 'x', sign: 1 },
    { depth: (p: Point) => p.y, onEdge: destination.y - half.y, axis: 'y', sign: -1 },
    { depth: (p: Point) => 44 - p.y, onEdge: 44 - destination.y - half.y, axis: 'y', sign: 1 },
  ] as const;
  const footprint = outline({ ...model, angle }, destination);
  return edges.some(({ depth, onEdge, axis, sign }) => {
    if (onEdge > epsilon || zone.some(vertex => depth(vertex) >= minSpan - epsilon)) return false;
    if (model.shape !== 'hull') {
      // The rendered polygon only approximates the base. The exact support
      // point of the ellipse also works when its tangent falls between vertices.
      const radians = angle * Math.PI / 180;
      const xy = ((model.width / 50.8) ** 2 - (model.length / 50.8) ** 2) *
        Math.cos(radians) * Math.sin(radians);
      return inside(axis === 'x' ? { x: sign < 0 ? 0 : 60, y: destination.y + sign * xy / half.x } :
        { x: destination.x + sign * xy / half.y, y: sign < 0 ? 0 : 44 }, zone);
    }
    const along = footprint.filter(vertex => depth(vertex) <= epsilon);
    // Require contact with the part of the battlefield edge belonging to the
    // deployment zone, not just with the same edge somewhere else on the board.
    if (along.some(vertex => inside(vertex, zone))) return true;
    return along.length > 1 && zone.some(vertex => depth(vertex) <= epsilon &&
      pointSegment(vertex, along[0], along[along.length - 1]) <= epsilon);
  });
}

export function enemyWithin(model: Piece, destination: Position, angle: number, pieces: Piece[], limit: number, vertical = Infinity) {
  const placed = { ...model, position: destination, angle };
  const radius = Math.hypot(model.width, model.length) * inchesPerMillimeter / 2;
  return pieces.some(other => other.owner !== model.owner && other.position && other.wounds > 0 &&
    Math.abs((other.position.z ?? 0) - (destination.z ?? 0)) <= vertical + epsilon &&
    (model.parts?.length || other.parts?.length ||
      distance(destination, other.position) <= limit + radius + Math.hypot(other.width, other.length) * inchesPerMillimeter / 2 + epsilon) &&
    footprintGap(placed, other) <= limit + epsilon);
}

export function inMeleeRange(model: Piece, targets: Piece[]) {
  return !!model.position && enemyWithin(model, model.position, model.angle ?? 0, targets, 2, 5);
}

export function whollyNear(model: Piece, destination: Position, angle: number, transport: Piece, limit: number) {
  return whollyNearAny(model, destination, angle, [transport], limit);
}

export function whollyNearAny(model: Piece, destination: Position, angle: number, sources: Piece[], limit: number) {
  const anchors = sources.flatMap(source => source.position ? [{
    hull: outline(source, source.position), elevation: (source.position.z ?? 0) - (destination.z ?? 0),
  }] : []);
  return outline({ ...model, angle }, destination).every(vertex => anchors.some(({ hull, elevation }) => {
    const horizontal = inside(vertex, hull) ? 0 :
      Math.min(...hull.map((point, index) => pointSegment(vertex, point, hull[(index + 1) % hull.length])));
    return Math.hypot(horizontal, elevation) <= limit + epsilon;
  }));
}

export function disembarkDistance(mode: 'rapid' | 'tactical' | 'combat' | 'aggressive') {
  return mode === 'combat' || mode === 'aggressive' ? 6 : 3;
}

export function disembarkIssues(model: Piece, position: Position, angle: number, carrier: Piece,
  mode: 'rapid' | 'tactical' | 'combat' | 'aggressive', models: Piece[], distance = disembarkDistance(mode), withinOnly = false) {
  const issues: string[] = [];
  // Two separate convex footprints have a separating line. If the passenger
  // is wider than 3" in every direction, some of it necessarily lies beyond
  // the 3" band, even when the bases touch. §03.02.02 uses a 1" base gap.
  const largePassenger = !withinOnly && distance === 3 && (mode === 'tactical' || mode === 'rapid') &&
    !model.parts?.length && !carrier.parts?.length &&
    Math.min(model.width, model.length) * inchesPerMillimeter > 3 + epsilon;
  const gap = withinOnly || largePassenger;
  const limit = largePassenger ? 1 : distance;
  if (gap ? baseDistance({ ...model, position, angle }, carrier) > limit + 1e-7 : !whollyNear(model, position, angle, carrier, distance)) {
    issues.push('Модель выходит за дистанцию высадки');
  }
  if (mode !== 'combat' && mode !== 'aggressive' && enemyWithin(model, position, angle, models, 2, 5)) {
    issues.push('При этой высадке нельзя выставляться в зоне боя противника');
  }
  if (mode === 'combat' && carrier.position) {
    const unit = (piece: Piece) => piece.id.split('-').slice(0, 2).join('-');
    const engaged = new Set(models.filter(enemy => enemyWithin(carrier, carrier.position!, carrier.angle ?? 0, [enemy], 2, 5)).map(unit));
    const otherEnemies = models.filter(enemy => !engaged.has(unit(enemy)));
    if (enemyWithin(model, position, angle, otherEnemies, 2, 5)) {
      issues.push('При боевой высадке сближаться можно только с противниками, уже связанными боем с транспортом');
    }
  }
  return issues;
}

export function touchesZone(model: Piece, destination: Position, angle: number, zone: Point[], distance = 0): boolean {
  if (model.parts?.length) return footprintPieces({ ...model, position: destination, angle }).some(part =>
    touchesZone(part, part.position!, part.angle ?? 0, zone, distance));
  if (distance === 0 && model.shape !== 'hull' && model.width > 0 && model.length > 0) {
    // A rendered polygon lies inside the physical round/oval base. For zero
    // clearance, test the finite polygon edges against the exact ellipse:
    // containment of the centre or any edge touching the unit circle.
    if (inside(destination, zone)) return true;
    const a = model.width / 50.8, b = model.length / 50.8;
    const radians = angle * Math.PI / 180;
    const c = Math.cos(radians), s = Math.sin(radians);
    const local = zone.map(point => {
      const x = point.x - destination.x, y = point.y - destination.y;
      return { x: (x * c + y * s) / a, y: (-x * s + y * c) / b };
    });
    const tolerance = (1 + epsilon / Math.min(a, b)) ** 2;
    return local.some((p, i) => squaredPointSegment({ x: 0, y: 0 }, p, local[(i + 1) % local.length]) <= tolerance);
  }
  const shape = outline({ ...model, angle }, destination);
  const reach = distance + epsilon;
  let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
  for (const { x, y } of shape) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  left -= reach;
  right += reach;
  top -= reach;
  bottom += reach;
  if (zone.every(point => point.x < left) || zone.every(point => point.x > right) ||
      zone.every(point => point.y < top) || zone.every(point => point.y > bottom)) return false;
  return gap(shape, zone, reach) <= reach;
}
