import { enemyWithin, footprintPieces, outline, type Layout, type Piece } from './geometry.ts';

type Point = { x: number; y: number };
type Rect = { left: number; right: number; top: number; bottom: number };
type Segment = { a: Point; b: Point };
type Circle = { center: Point; radius: number };
type Primitive = { polygon: Point[] } | Circle;
type Boundary = Segment | Circle;

const tolerance = 1e-9;
const measurementTolerance = 1e-6;

function convexHull(points: Point[]) {
  const sorted = points.sort((a, b) => a.x - b.x || a.y - b.y);
  function half(order: Point[]) {
    const path: Point[] = [];
    for (const point of order) {
      while (path.length > 1) {
        const [a, b] = path.slice(-2);
        const cross = (b.x - a.x) * (point.y - b.y) - (b.y - a.y) * (point.x - b.x);
        if (cross > tolerance) break;
        path.pop();
      }
      path.push(point);
    }
    return path.slice(0, -1);
  }
  return [...half(sorted), ...half([...sorted].reverse())];
}

function segments(polygon: Point[]): Segment[] {
  return polygon.map((a, index) => ({ a, b: polygon[(index + 1) % polygon.length] }));
}

function forbiddenRegions(marker: Piece, enemies: Piece[], limit: number, includeFriendly = false) {
  const markerOutline = outline(marker, { x: 0, y: 0 });
  return enemies.flatMap(enemy => {
    if (!enemy.position || enemy.wounds <= 0 || enemy.id === marker.id || !includeFriendly && enemy.owner === marker.owner) return [];
    const radius = (enemy.owner === marker.owner ? 0 : limit) + measurementTolerance;
    const pieces = footprintPieces(enemy).flatMap((part): Primitive[] => {
      if (marker.shape === 'round' && part.shape === 'round') {
        return [{ center: part.position!, radius: radius + (marker.width + part.width) / 50.8 }];
      }
      const polygon = convexHull(outline(part, part.position!).flatMap(point =>
        markerOutline.map(offset => ({ x: point.x - offset.x, y: point.y - offset.y }))));
      // The distance from the marker to a base is the distance from its centre to this polygon.
      // A polygon expanded by a radius is the polygon, the strips outside its edges, and the corner circles.
      return [{ polygon }, ...polygon.map(center => ({ center, radius })),
        ...segments(polygon).map(({ a, b }) => {
          const length = Math.hypot(b.x - a.x, b.y - a.y);
          const outward = { x: (b.y - a.y) * radius / length, y: (a.x - b.x) * radius / length };
          return { polygon: [a, b, { x: b.x + outward.x, y: b.y + outward.y }, { x: a.x + outward.x, y: a.y + outward.y }] };
        })];
    });
    return [{ pieces, bounds: { center: enemy.position, radius: radius +
      (Math.hypot(marker.width, marker.length) + Math.hypot(enemy.width, enemy.length)) / 50.8 } }];
  });
}

function segmentCircle(segment: Segment, circle: Circle): Point[] {
  const x = segment.b.x - segment.a.x;
  const y = segment.b.y - segment.a.y;
  const px = segment.a.x - circle.center.x;
  const py = segment.a.y - circle.center.y;
  const length = x * x + y * y;
  const dot = px * x + py * y;
  const discriminant = dot * dot - length * (px * px + py * py - circle.radius * circle.radius);
  if (!length || discriminant < 0) return [];
  const root = Math.sqrt(discriminant);
  return [(-dot - root) / length, (-dot + root) / length].filter(t => t >= -tolerance && t <= 1 + tolerance)
    .map(t => ({ x: segment.a.x + x * t, y: segment.a.y + y * t }));
}

function intersections(a: Boundary, b: Boundary): Point[] {
  if ('center' in a && 'center' in b) {
    const x = b.center.x - a.center.x;
    const y = b.center.y - a.center.y;
    const distance = Math.hypot(x, y);
    if (!distance || distance > a.radius + b.radius || distance < Math.abs(a.radius - b.radius)) return [];
    const along = (distance * distance + a.radius * a.radius - b.radius * b.radius) / (2 * distance);
    const across = Math.sqrt(Math.max(0, a.radius * a.radius - along * along));
    return [-across, across].map(offset => ({
      x: a.center.x + (along * x - offset * y) / distance,
      y: a.center.y + (along * y + offset * x) / distance,
    }));
  }
  if ('center' in a) return 'a' in b ? segmentCircle(b, a) : [];
  if ('center' in b) return segmentCircle(a, b);
  const ax = a.b.x - a.a.x;
  const ay = a.b.y - a.a.y;
  const bx = b.b.x - b.a.x;
  const by = b.b.y - b.a.y;
  const determinant = ax * by - ay * bx;
  if (Math.abs(determinant) < tolerance) return [];
  const x = b.a.x - a.a.x;
  const y = b.a.y - a.a.y;
  const t = (x * by - y * bx) / determinant;
  const u = (x * ay - y * ax) / determinant;
  return t >= -tolerance && t <= 1 + tolerance && u >= -tolerance && u <= 1 + tolerance
    ? [{ x: a.a.x + t * ax, y: a.a.y + t * ay }] : [];
}

function verticalInterval(primitive: Primitive, x: number): [number, number] | undefined {
  if ('center' in primitive) {
    const squared = primitive.radius ** 2 - (primitive.center.x - x) ** 2;
    if (squared < 0) return;
    const half = Math.sqrt(squared);
    return [primitive.center.y - half, primitive.center.y + half];
  }
  const crossings = segments(primitive.polygon).flatMap(({ a, b }) => {
    if (x < Math.min(a.x, b.x) || x > Math.max(a.x, b.x)) return [];
    return a.x === b.x ? [a.y, b.y] : [a.y + (b.y - a.y) * (x - a.x) / (b.x - a.x)];
  });
  if (crossings.length) return [Math.min(...crossings), Math.max(...crossings)];
}

function touchesRect(boundary: Boundary, rect: Rect) {
  if ('center' in boundary) return Math.max(rect.left - boundary.center.x, 0, boundary.center.x - rect.right) ** 2 +
    Math.max(rect.top - boundary.center.y, 0, boundary.center.y - rect.bottom) ** 2 <= boundary.radius ** 2;
  return Math.max(boundary.a.x, boundary.b.x) >= rect.left && Math.min(boundary.a.x, boundary.b.x) <= rect.right &&
    Math.max(boundary.a.y, boundary.b.y) >= rect.top && Math.min(boundary.a.y, boundary.b.y) <= rect.bottom;
}

export function nearestCircularClearance(marker: Piece, origin: Point, blockers: Piece[], valid: (point: Point) => boolean,
  avoidEngagement = true, coherenceNeighbors: Piece[] = []) {
  const radius = marker.width / 50.8;
  const edges = segments([{ x: radius, y: radius }, { x: 60 - radius, y: radius },
    { x: 60 - radius, y: 44 - radius }, { x: radius, y: 44 - radius }]);
  const circles = blockers.flatMap((other): Circle[] => other.position && other.id !== marker.id ? [{
    center: other.position,
    radius: radius + other.width / 50.8 + (avoidEngagement && marker.owner !== other.owner ? 2 + 2 * measurementTolerance : 0),
  }] : []);
  const coherence = coherenceNeighbors.flatMap(model => model.position ? [2, 9].map(limit => ({
    center: model.position!, radius: radius + model.width / 50.8 + limit,
  })) : []);
  return nearestBoundaryClearance(origin, [...edges, ...circles, ...coherence], valid);
}

export function nearestFootprintClearance(marker: Piece, origin: Point, blockers: Piece[], valid: (point: Point) => boolean,
  terrain?: { layout: Layout; elevation: number }, coherenceNeighbors: Piece[] = [], avoidEngagement = true) {
  if (valid(origin)) return origin;
  const shape = outline(marker, { x: 0, y: 0 });
  const left = -Math.min(...shape.map(point => point.x));
  const right = 60 - Math.max(...shape.map(point => point.x));
  const top = -Math.min(...shape.map(point => point.y));
  const bottom = 44 - Math.max(...shape.map(point => point.y));
  const board = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
  const edges = segments(board);
  const elevation = terrain?.elevation ?? 0;
  const regions = forbiddenRegions(marker, terrain ? blockers.filter(model => model.position &&
    (Math.abs((model.position.z ?? 0) - elevation) <= measurementTolerance ||
      model.owner !== marker.owner && Math.abs((model.position.z ?? 0) - elevation) <= 5 + measurementTolerance)) : blockers,
    avoidEngagement ? 2 + measurementTolerance : 0, true);
  const coherenceTargets = coherenceNeighbors.map(model => ({ ...model, owner: marker.owner === 1 ? 2 as const : 1 as const }));
  for (const limit of [2, 9]) regions.push(...forbiddenRegions(marker, coherenceTargets, limit));
  const boundaries = regions.flatMap(region => region.pieces.flatMap((piece): Boundary[] =>
    'center' in piece ? [piece] : segments(piece.polygon)));
  const terrainEdges = terrain ? terrainBoundaries(terrain.layout, elevation, shape, board) : [];
  return nearestBoundaryClearance(origin, [...edges, ...boundaries, ...terrainEdges], valid);
}

function terrainBoundaries(layout: Layout, elevation: number, shape: Point[], board: Point[]) {
  const boundaries: Segment[] = [];
  const dilated = (polygon: Point[]) => convexHull(polygon.flatMap(point => shape.map(offset => ({ x: point.x - offset.x, y: point.y - offset.y }))));
  const concaveBoundaries = (polygon: Point[]) => segments(polygon).flatMap(({ a, b }) => segments(dilated([a, b])));
  for (const feature of layout.terrain) {
    const solids = feature.solids ?? (feature.category !== 'exposed' && !feature.platforms.length ?
      [{ polygon: feature.polygon, bottom: 0, top: feature.height ?? (feature.category === 'dense' ? 3 : 0) }] : []);
    for (const solid of solids) {
      if (elevation < solid.bottom - measurementTolerance || elevation >= solid.top - measurementTolerance) continue;
      const perimeter = convexHull([...solid.polygon]);
      boundaries.push(...(perimeter.length === solid.polygon.length ? segments(dilated(perimeter)) : concaveBoundaries(solid.polygon)));
    }
    if (!elevation) continue;
    for (const platform of feature.platforms) {
      if (Math.abs(elevation - platform.height) > measurementTolerance) continue;
      const perimeter = convexHull([...platform.polygon]);
      if (perimeter.length !== platform.polygon.length) {
        boundaries.push(...concaveBoundaries(platform.polygon));
        continue;
      }
      let support = board;
      for (const { a, b } of segments(perimeter)) {
        const dx = b.x - a.x, dy = b.y - a.y;
        const distance = (point: Point) => dx * (point.y - a.y) - dy * (point.x - a.x);
        // Clip the footprint center to the half-plane that keeps every point of the base on the platform.
        const inset = Math.max(...shape.map(offset => dy * offset.x - dx * offset.y));
        support = segments(support).flatMap(({ a: from, b: to }) => {
          const start = distance(from) - inset;
          const end = distance(to) - inset;
          const result = start >= -tolerance ? [from] : [];
          if ((start >= -tolerance) !== (end >= -tolerance)) {
            const t = start / (start - end);
            result.push({ x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) });
          }
          return result;
        });
      }
      if (support.length > 2) boundaries.push(...segments(support));
    }
  }
  return boundaries;
}

function nearestBoundaryClearance(origin: Point, boundaries: Boundary[], valid: (point: Point) => boolean) {
  let nearest: Point | undefined;
  let distance = Infinity;
  const consider = (point: Point) => {
    const length = Math.hypot(point.x - origin.x, point.y - origin.y);
    if (length < distance && valid(point)) {
      nearest = point;
      distance = length;
    }
  };
  for (const [index, boundary] of boundaries.entries()) {
    if ('center' in boundary) {
      const dx = origin.x - boundary.center.x;
      const dy = origin.y - boundary.center.y;
      const length = Math.hypot(dx, dy);
      consider({ x: boundary.center.x + boundary.radius * (length ? dx / length : 1),
        y: boundary.center.y + boundary.radius * (length ? dy / length : 0) });
    } else {
      const dx = boundary.b.x - boundary.a.x;
      const dy = boundary.b.y - boundary.a.y;
      const scale = Math.max(0, Math.min(1, ((origin.x - boundary.a.x) * dx + (origin.y - boundary.a.y) * dy) / (dx * dx + dy * dy)));
      consider({ x: boundary.a.x + dx * scale, y: boundary.a.y + dy * scale });
    }
    for (const other of boundaries.slice(index + 1)) intersections(boundary, other).forEach(consider);
  }
  return nearest;
}

/** Finds a point in the cells outside the forbidden footprint regions, including gaps narrower than a sampling grid. */
export function findFootprintClearance(marker: Piece, enemies: Piece[], limit: number, cells: Rect[]): Point | null {
  const regions = forbiddenRegions(marker, enemies, limit);
  for (const rect of cells) {
    const relevant = regions.filter(region => touchesRect(region.bounds, rect));
    const edges = [rect.top, rect.bottom].map(y => ({ a: { x: rect.left, y }, b: { x: rect.right, y } }));
    const boundaries: Boundary[] = [...edges, ...relevant.flatMap(region => [region.bounds,
      ...region.pieces.flatMap((piece): Boundary[] => 'center' in piece ? [piece] : segments(piece.polygon))])]
      .filter(boundary => touchesRect(boundary, rect));
    const xs = [rect.left, rect.right];
    for (const [index, boundary] of boundaries.entries()) {
      xs.push(...('center' in boundary ? [boundary.center.x - boundary.radius, boundary.center.x + boundary.radius] :
        [boundary.a.x, boundary.b.x]));
      for (let other = index + 1; other < boundaries.length; other++) {
        for (const point of intersections(boundary, boundaries[other])) {
          if (point.y >= rect.top && point.y <= rect.bottom) xs.push(point.x);
        }
      }
    }
    const events = [...new Set(xs.filter(x => x >= rect.left && x <= rect.right))].sort((a, b) => a - b);
    // Changes in the order of vertical boundary crossings occur only at an event.
    for (let i = 1; i < events.length; i++) {
      if (events[i] - events[i - 1] <= tolerance) continue;
      const x = (events[i - 1] + events[i]) / 2;
      const intervals = relevant.flatMap(region => {
        const bounds = verticalInterval(region.bounds, x);
        if (!bounds) return [];
        return region.pieces.flatMap(piece => {
          const span = verticalInterval(piece, x);
          if (!span) return [];
          const start = Math.max(span[0], bounds[0], rect.top);
          const end = Math.min(span[1], bounds[1], rect.bottom);
          return start <= end ? [{ start, end }] : [];
        });
      }).sort((a, b) => a.start - b.start);
      let lower = rect.top;
      for (const interval of [...intervals, { start: rect.bottom, end: rect.bottom }]) {
        if (interval.start > lower + tolerance) {
          const point = { x, y: (interval.start + lower) / 2 };
          if (!enemyWithin(marker, point, 0, enemies, limit)) return point;
        }
        lower = Math.max(lower, interval.end);
      }
    }
  }
  return null;
}
