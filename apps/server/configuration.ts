import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { layout, missionPack, objectiveAreas, type Layout, type MissionPack, type Snapshot } from '@techlab/protocol';

type Point = { x: number; y: number };
const epsilon = 1e-7;
const same = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) < epsilon;
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const opposing = (a: number, b: number) => a > epsilon && b < -epsilon || b > epsilon && a < -epsilon;

function along(p: Point, a: Point, b: Point) {
  return Math.abs(cross(a, b, p)) <= epsilon && p.x >= Math.min(a.x, b.x) - epsilon &&
    p.x <= Math.max(a.x, b.x) + epsilon && p.y >= Math.min(a.y, b.y) - epsilon && p.y <= Math.max(a.y, b.y) + epsilon;
}

function edges(polygon: Point[]) {
  return polygon.map((a, i) => [a, polygon[(i + 1) % polygon.length]] as const);
}

function crossing(a: Point, b: Point, c: Point, d: Point) {
  return opposing(cross(a,b,c), cross(a,b,d)) && opposing(cross(c,d,a), cross(c,d,b));
}

export function polygonIssue(polygon: Point[]) {
  const perimeter = edges(polygon);
  if (perimeter.some(([a, b]) => same(a, b))) return 'повторяющаяся вершина';
  const doubleArea = perimeter.reduce((area, [a, b]) => area + a.x * b.y - b.x * a.y, 0);
  for (let i = 0; i < perimeter.length; i++) {
    const [a, b] = perimeter[i];
    for (let j = i + 2; j < perimeter.length; j++) {
      if (i === 0 && j === perimeter.length - 1) continue;
      const [c, d] = perimeter[j];
      if (crossing(a,b,c,d) || along(a,c,d) || along(b,c,d) || along(c,a,b) || along(d,a,b)) {
        return 'самопересечение контура';
      }
    }
  }
  if (Math.abs(doubleArea) <= epsilon) return 'нулевая площадь';
  return undefined;
}

function location(p: Point, contour: Point[]) {
  let inside = false;
  for (const [a, b] of edges(contour)) {
    if (along(p, a, b)) return 'edge';
    if ((a.y > p.y) !== (b.y > p.y) && p.x < a.x + (b.x - a.x) * (p.y - a.y) / (b.y - a.y)) inside = !inside;
  }
  return inside ? 'inside' : 'outside';
}

export function zonesOverlap(a: Point[], b: Point[]) {
  if (edges(a).some(([p, q]) => edges(b).some(([r, s]) => crossing(p,q,r,s)))) return true;
  const enters = (first: Point[], second: Point[]) => edges(first).some(([p,q]) =>
    location(p, second) === 'inside' ||
    location({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }, second) === 'inside');
  return enters(a,b) || enters(b,a) ||
    a.every(point => location(point, b) === 'edge') && b.every(point => location(point, a) === 'edge');
}

const pairKey = (a: string, b: string) => JSON.stringify([a, b].sort());

const armageddonCompanion = 'https://assets.warhammer-community.com/eng_14-10_wh40k_event_companion-rdwnqprl4c-nj8oqogadv.pdf';
// Gameplay heights in inches for Armageddon footprints without a measured height.
const armageddonDefaultHeight = { light: 1.5, dense: 3 };
const armageddonSeamTolerance = 0.2; // Inches on the board.

function projectOnEdge(point: Point, start: Point, end: Point, clamp = true) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const fraction = ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy);
  const t = clamp ? Math.max(0, Math.min(1, fraction)) : fraction;
  return { point: { x: start.x + dx * t, y: start.y + dy * t }, fraction };
}

function nearbyTerrainSeams(first: Point[], second: Point[]) {
  const candidates = (moving: Point[], fixed: Point[], reversed: boolean) => moving.flatMap((vertex, index) =>
    edges(fixed).flatMap(([start, end]) => {
      const next = (index + 1) % moving.length;
      const a = projectOnEdge(vertex, start, end);
      const distance = Math.hypot(vertex.x - a.point.x, vertex.y - a.point.y);
      const tail = projectOnEdge(moving[next], start, end, false);
      const head = projectOnEdge(vertex, start, end, false);
      const overlap = (Math.min(1, Math.max(head.fraction, tail.fraction)) -
        Math.max(0, Math.min(head.fraction, tail.fraction))) * Math.hypot(end.x - start.x, end.y - start.y);
      const aligned = overlap > 0.4 && [head.point, tail.point].every((point, i) => {
        const original = i === 0 ? vertex : moving[next];
        return Math.hypot(original.x - point.x, original.y - point.y) < armageddonSeamTolerance &&
          point.x >= 0 && point.x <= 60 && point.y >= 0 && point.y <= 44;
      });
      const snaps = aligned ? [{ index, point: head.point }, { index: next, point: tail.point }] : [];
      return [
        ...(aligned ? [{ reversed, overlap, distance, snaps }] : []),
        ...(distance < armageddonSeamTolerance ? [{ reversed, overlap: 0, distance, snaps: [{ index, point: a.point }] }] : []),
      ];
    }));
  return [...candidates(first, second, false), ...candidates(second, first, true)]
    .sort((a, b) => b.overlap - a.overlap || a.distance - b.distance);
}

function repairArmageddonTerrainSeams(item: Layout): Layout {
  if (!item.terrainRevision || item.terrainRevision >= 4 || !item.terrainAreas) return item;
  const original = item.terrainAreas;
  const areas = [...original];
  for (let i = 0; i < areas.length; i++) {
    for (let j = i + 1; j < areas.length; j++) {
      if (!nearbyTerrainSeams(original[i], original[j]).length) continue;
      for (const seam of nearbyTerrainSeams(areas[i], areas[j])) {
        const index = seam.reversed ? j : i;
        const other = areas[seam.reversed ? i : j];
        const contour = [...areas[index]];
        for (const snap of seam.snaps) contour[snap.index] = snap.point;
        if (polygonIssue(contour)) continue;
        if (!zonesOverlap(areas[index], other) && zonesOverlap(contour, other)) continue;
        areas[index] = contour;
        break;
      }
    }
  }
  const replacements = new Map(original.map((area, index) => [JSON.stringify(area), areas[index]]));
  const replace = (area: Point[]) => replacements.get(JSON.stringify(area)) ?? area;
  return { ...item, terrainAreas: areas, terrainRevision: 4, objectives: item.objectives.map(objective => ({
    ...objective,
    ...(objective.area && { area: replace(objective.area) }),
    ...(objective.areas && { areas: objective.areas.map(replace) }),
  })) };
}

export function withCurrentTerrain(snapshot: Snapshot, configured?: Layout): Snapshot {
  const field = snapshot.layout;
  if (!field || !configured?.terrainRevision || configured.id !== field.id ||
      configured.terrainRevision <= (field.terrainRevision ?? 0) ||
      !field.source || configured.source?.url !== field.source.url ||
      configured.source.version !== field.source.version) return snapshot;
  const previous = new Map(field.terrain.map(feature => [feature.name, feature]));
  return { ...snapshot, layout: { ...field, terrainRevision: configured.terrainRevision,
    terrainAreas: configured.terrainAreas, objectives: configured.objectives,
    terrain: configured.terrain.map(feature => {
      const saved = previous.get(feature.name);
      return saved?.height === null || saved?.height === undefined || (feature.solids && !saved.solids)
        ? feature : { ...feature, height: saved.height };
    }),
  } };
}

function withArmageddonTerrainDefaults(item: Layout): Layout {
  if (item.source?.version !== '1.3' || item.source.url.split('#')[0] !== armageddonCompanion) return item;
  return {
    ...item,
    terrain: item.terrain.map(feature => {
      if (feature.category === 'exposed' || feature.height !== null || feature.solids) return feature;
      return { ...feature, height: armageddonDefaultHeight[feature.category] };
    }),
  };
}

export function auditConfiguration(layouts: Layout[], missions?: MissionPack) {
  const issues: string[] = [];
  const ids = new Set<string>();
  const variants = new Set<string>();
  const pairs = new Map<string, string[]>();
  if (missions) for (const a of missions.dispositions) for (const b of missions.dispositions) {
    const pair = [missions.primary[a][b], missions.primary[b][a]].sort();
    pairs.set(pairKey(pair[0], pair[1]), pair);
  }
  for (const item of layouts) {
    const report = (section: string, issue: string) => issues.push(item.id + ' · ' + section + ' · ' + issue);
    const check = (section: string, polygon: Point[]) => {
      const problem = polygonIssue(polygon);
      if (problem) report(section, problem);
    };
    if (ids.has(item.id)) report('id', 'повторяющийся идентификатор');
    ids.add(item.id);
    if (item.missionPair) {
      const id = pairKey(...item.missionPair);
      if (!pairs.has(id)) report('missionPair', 'такая пара основных миссий отсутствует в паке');
      if (item.variant) {
        const variant = id + item.variant;
        if (variants.has(variant)) report('variant', 'вариант уже задан для этой пары');
        variants.add(variant);
      }
    }
    for (const [index, area] of (item.terrainAreas ?? []).entries()) check('подложка террейна ' + (index + 1), area);
    for (const feature of item.terrain) {
      check(feature.name, feature.polygon);
      for (const [index, solid] of (feature.solids ?? []).entries()) check(feature.name + ' / стена ' + (index + 1), solid.polygon);
      for (const [index, platform] of feature.platforms.entries()) check(feature.name + ' / площадка ' + (index + 1), platform.polygon);
    }
    for (const objective of item.objectives) {
      for (const [index, area] of objectiveAreas(objective).entries()) check(objective.name + ' / область ' + (index + 1), area);
    }
    if (item.zones) {
      check('зона защитника', item.zones.defender);
      check('зона атакующего', item.zones.attacker);
      if (zonesOverlap(item.zones.defender, item.zones.attacker)) report('зоны', 'перекрываются');
    }
  }
  const missingVariants = [...pairs].flatMap(([key, pair]) => {
    const missing = ['A', 'B', 'C'].filter(variant => !variants.has(key + variant));
    return missing.length ? [{ pair, variants: missing }] : [];
  });
  const incompleteLayouts = layouts.filter(item => item.missionPair && item.variant).flatMap(item => {
    const missing = [!item.zones && 'zones', !item.objectives.length && 'objectives', !item.terrain.length && 'terrain']
      .filter(Boolean);
    return missing.length ? [{ id: item.id, missing }] : [];
  });
  const terrainMeasurements = layouts.flatMap(item => item.terrain.flatMap((feature, index) => {
    const missingHeight = feature.category === 'dense' && feature.height === null && feature.solids === undefined;
    const estimatedPlatforms = feature.platforms.flatMap((platform, index) => platform.estimated ? [index + 1] : []);
    const estimatedSections = (feature.solids ?? []).flatMap((section, index) => section.estimated ? [{
      index: index + 1, bottomInches: section.bottom, topInches: section.top, polygon: section.polygon,
    }] : []);
    if (!missingHeight && !feature.estimatedHeight && !estimatedPlatforms.length && !estimatedSections.length) return [];
    return [{
      id: item.id,
      terrain: feature.name,
      index: index + 1,
      missingHeight,
      estimatedHeight: !!feature.estimatedHeight,
      estimatedPlatforms,
      featureHeightInches: feature.height,
      estimatedSections,
      platformMeasurements: estimatedPlatforms.map(number => ({
        index: number,
        heightInches: feature.platforms[number - 1].height,
        polygon: feature.platforms[number - 1].polygon,
      })),
    }];
  }));
  return { issues, layouts: layouts.length, taggedVariants: variants.size, expectedVariants: pairs.size * 3, missingVariants,
    incompleteLayouts, terrainMeasurements,
    estimatedPlatforms: terrainMeasurements.reduce((total, entry) => total + entry.estimatedPlatforms.length, 0) };
}

export async function loadConfiguration(layoutsFile?: string, missionFile?: string) {
  const [layouts, missions] = await Promise.all([
    layoutsFile ? readFile(layoutsFile, 'utf8').then(value =>
      z.array(layout).max(150).parse(JSON.parse(value)).map(item => {
        const configured = withArmageddonTerrainDefaults(item);
        return item.source?.url.split('#')[0] === armageddonCompanion ? repairArmageddonTerrainSeams(configured) : configured;
      })) : [],
    missionFile ? readFile(missionFile, 'utf8').then(value => missionPack.parse(JSON.parse(value))) : undefined,
  ]);
  const report = auditConfiguration(layouts, missions);
  if (report.issues.length) throw Error('Ошибки конфигурации:\n' + report.issues.join('\n'));
  return { layouts, missions, report };
}
