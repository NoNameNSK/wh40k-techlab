import { readFile, writeFile } from 'node:fs/promises';
import { layout, point, type Layout } from '@techlab/protocol';
import { z } from 'zod';
import { auditConfiguration } from '../apps/server/configuration.ts';
import { readFootprints } from './armageddon-footprints.ts';

const [zonesFile, missionsFile, objectivesFile, terrainFile, output, footprintsFile, heightsFile] = process.argv.slice(2);
if (!zonesFile || !missionsFile || !objectivesFile || !terrainFile || !output) {
  throw Error('Укажите JSON зон, привязок миссий, целей, измерений террейна и выходной JSON');
}
const read = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as unknown;
const page = z.object({ page: z.number().int().min(9).max(53) });
const measured = z.object({ sourceSha256: z.string(), measurementSha256: z.string() });
const side = z.object({ mission: z.string() });
const [zones, missions, objectives, terrain] = await Promise.all([
  read(zonesFile).then(value => z.object({ sourceSha256: z.string(),
    pages: z.array(page.extend({ zones: layout.shape.zones.unwrap(), terrainAreas: layout.shape.terrainAreas,
      terrainShapes: z.array(z.array(point).min(3).max(100)).optional(),
      issues: z.array(z.string()).optional() })).length(45) }).parse(value)),
  read(missionsFile).then(value => z.object({ sourceSha256: z.string(),
    pages: z.array(page.extend({ variant: z.enum(['A', 'B', 'C']), attacker: side, defender: side })).length(45) }).parse(value)),
  read(objectivesFile).then(value => measured.extend({ pages: z.array(page.extend({ markers: z.array(point.extend({
    kind: z.enum(['HOME_ATTACKER', 'HOME_DEFENDER', 'CENTRAL', 'EXPANSION']),
  })).min(4).max(6) })).length(45) }).parse(value)),
  read(terrainFile).then(value => measured.extend({ pages: z.array(page.extend({
    areas: z.array(z.array(point).min(3)).length(16),
    features: z.array(z.object({ type: z.string(), category: z.enum(['dense', 'light']), center: point,
      width: z.number().positive(), length: z.number().positive(), angle: z.number(), flipX: z.boolean(), flipY: z.boolean(),
      areaIndex: z.number().int().min(0).max(15) })),
    objectiveAreaGroups: z.array(z.object({ objectiveIndex: z.number().int().nonnegative(),
      areaIndices: z.array(z.number().int().min(0).max(15)).min(1) })),
  })).length(45) }).parse(value)),
]);
if (new Set([zones.sourceSha256, missions.sourceSha256, objectives.sourceSha256, terrain.sourceSha256]).size !== 1 ||
  objectives.measurementSha256 !== terrain.measurementSha256 ||
  [zones, missions, objectives, terrain].some(set => new Set(set.pages.map(entry => entry.page)).size !== 45)) {
  throw Error('Несогласованные версии источников или повторные страницы');
}
type Point = z.infer<typeof point>;
function contains(area: Point[], marker: Point) {
  let included = false;
  for (const [index, a] of area.entries()) {
    const b = area[(index + 1) % area.length];
    if ((a.y > marker.y) !== (b.y > marker.y) && marker.x < a.x + (b.x - a.x) * (marker.y - a.y) / (b.y - a.y)) {
      included = !included;
    }
  }
  return included;
}

function boundsCenter(points: Point[]) {
  const midpoint = (axis: 'x' | 'y') => (Math.min(...points.map(p => p[axis])) + Math.max(...points.map(p => p[axis]))) / 2;
  return { x: midpoint('x'), y: midpoint('y') };
}

function orderedAreas(estimated: Point[][], official: Point[][]) {
  const pairs = estimated.flatMap((area, index) => {
    const center = boundsCenter(area);
    return official.map((contour, candidate) => {
      const other = boundsCenter(contour);
      return { index, candidate, distance: Math.hypot(center.x - other.x, center.y - other.y) };
    });
  }).sort((a, b) => a.distance - b.distance);
  const assigned = new Map<number, Point[]>();
  const used = new Set<number>();
  for (const { index, candidate } of pairs) {
    if (assigned.has(index) || used.has(candidate)) continue;
    assigned.set(index, official[candidate]);
    used.add(candidate);
  }
  return estimated.map((_, index) => assigned.get(index)!);
}

function alignAlongArea(polygon: Point[], center: Point, area: Point[]) {
  const clearance = 2 / 25.4;
  const edges = (points: Point[]) => points.map((a, index) => {
    const b = points[(index + 1) % points.length];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    return { a, length, angle: Math.atan2(b.y - a.y, b.x - a.x) };
  });
  const sides = edges(polygon).filter(edge => edge.length > 0.75);
  const areaCenter = boundsCenter(area);
  const candidates = edges(area).filter(edge => edge.length > 1.5).flatMap(edge => {
    const along = { x: Math.cos(edge.angle), y: Math.sin(edge.angle) };
    const perpendicular = { x: -along.y, y: along.x };
    const project = (p: Point, axis: Point) => (p.x - edge.a.x) * axis.x + (p.y - edge.a.y) * axis.y;
    const direction = Math.sign(project(areaCenter, perpendicular));
    const normal = { x: perpendicular.x * direction, y: perpendicular.y * direction };
    const near = Math.min(...polygon.map(p => project(p, normal)));
    if (!direction || near < -0.65 || near > 0.55 || project(center, normal) < 0 ||
        project(center, along) < 0 || project(center, along) > edge.length) return [];
    const alongArea = area.map(p => project(p, along));
    const alongMin = Math.min(...alongArea), alongMax = Math.max(...alongArea);
    const before = polygon.map(p => project(p, along));
    const priorOverhang = Math.max(0, alongMin - Math.min(...before), Math.max(...before) - alongMax);
    return sides.flatMap(side => {
      const delta = Math.atan2(Math.sin(2 * (edge.angle - side.angle)), Math.cos(2 * (edge.angle - side.angle))) / 2;
      if (Math.abs(delta) > Math.PI / 12) return [];
      const rotated = polygon.map(p => ({
        x: center.x + (p.x - center.x) * Math.cos(delta) - (p.y - center.y) * Math.sin(delta),
        y: center.y + (p.x - center.x) * Math.sin(delta) + (p.y - center.y) * Math.cos(delta),
      }));
      const move = clearance - Math.min(...rotated.map(p => project(p, normal)));
      return [0, -0.1, 0.1, -0.2, 0.2, -0.35, 0.35].flatMap(tangent => {
        const placed = rotated.map(p => ({ x: p.x + normal.x * move + along.x * tangent,
          y: p.y + normal.y * move + along.y * tangent }));
        if (placed.some(p => {
          if (contains(area, p)) return false;
          const axis = project(p, along);
          const overhang = Math.max(alongMin - axis, axis - alongMax);
          return overhang <= 0 || overhang > priorOverhang + 0.025;
        })) return [];
        return [{ score: Math.abs(move) + Math.abs(delta) + Math.abs(tangent), placed }];
      });
    });
  }).sort((a, b) => a.score - b.score);
  return candidates[0]?.placed.map(({ x, y }) => ({ x: Number(x.toFixed(4)), y: Number(y.toFixed(4)) })) ?? polygon;
}
const names = { HOME_ATTACKER: 'Домашняя цель атакующего', HOME_DEFENDER: 'Домашняя цель защитника',
  CENTRAL: 'Центральная цель', EXPANSION: 'Цель расширения' };
const footprints = footprintsFile && await readFootprints(footprintsFile);
if (heightsFile && !footprints) throw Error('Для применения замеров укажите шаблоны террейна');
const localPolygon = z.array(z.object({ x: z.number().min(-0.5).max(0.5),
  y: z.number().min(-0.5).max(0.5) })).min(3).max(100);
const height = z.number().positive().max(24);
const measurements = heightsFile ? z.record(z.string(), z.object({
  source: z.string().trim().min(1),
  height: height.optional(),
  solids: z.array(z.object({ polygon: localPolygon, bottom: z.number().min(0).default(0), top: height })).min(1).optional(),
  platforms: z.array(z.object({ polygon: localPolygon, height })).optional(),
}).refine(entry => entry.height !== undefined || entry.solids !== undefined)).parse(await read(heightsFile)) : {};
const featureTypes = new Set(terrain.pages.flatMap(page => page.features.map(feature => feature.type)));
for (const key of Object.keys(measurements)) {
  if (!featureTypes.has(key)) throw Error('Замер относится к неизвестному типу: ' + key);
}
const layouts: Layout[] = missions.pages.map(({ page, variant, attacker, defender }) => {
  const zone = zones.pages.find(entry => entry.page === page);
  const target = objectives.pages.find(entry => entry.page === page);
  const ground = terrain.pages.find(entry => entry.page === page);
  if (!zone || zone.issues?.length || !target || !ground) throw Error('Неполные данные страницы ' + page);
  const areas = zone.terrainAreas ? orderedAreas(ground.areas, zone.terrainAreas) : ground.areas;
  if (ground.objectiveAreaGroups.some(group => group.objectiveIndex >= target.markers.length)) {
    throw Error('Некорректная привязка цели на странице ' + page);
  }
  const boardObjectives = target.markers.map(({ kind, ...marker }, index) => {
    const group = ground.objectiveAreaGroups.find(group => group.objectiveIndex === index);
    const objectiveAreas = group ? group.areaIndices.map(area => areas[area]) :
      areas.filter(area => contains(area, marker));
    if (!group && objectiveAreas.length > 1) throw Error('Маркер находится в нескольких областях на странице ' + page);
    return { name: names[kind] + ' ' + (index + 1), marker, areas: objectiveAreas.length ? objectiveAreas : undefined };
  });
  if (zone.terrainShapes && zone.terrainShapes.length !== ground.features.length) throw Error('Неполные контуры деталей на странице ' + page);
  const features = footprints ? ground.features.map((feature, index) => {
    const template = footprints.get(feature.type);
    if (!template) throw Error('Неизвестный шаблон ' + feature.type + ' на странице ' + page);
    const radians = feature.angle * Math.PI / 180;
    const place = (vertices: Point[]) => vertices.map(p => {
      const x = p.x * feature.width * (feature.flipX ? -1 : 1);
      const y = p.y * feature.length * (feature.flipY ? -1 : 1);
      return {
        x: Number((feature.center.x + x * Math.cos(radians) - y * Math.sin(radians)).toFixed(4)),
        y: Number((feature.center.y + x * Math.sin(radians) + y * Math.cos(radians)).toFixed(4)),
      };
    });
    const measured = measurements[feature.type];
    const outline = zone.terrainShapes?.[index] ?? place(template);
    return {
      name: feature.type + ' · ' + (index + 1),
      polygon: measured?.solids || measured?.platforms ? place(template) : alignAlongArea(outline, feature.center, areas[feature.areaIndex]),
      category: feature.category,
      measurementGroup: feature.type,
      height: measured?.height ?? null,
      solids: measured?.solids?.map(section => ({ ...section, polygon: place(section.polygon) })),
      platforms: measured?.platforms?.map(platform => ({ ...platform, polygon: place(platform.polygon) })),
    };
  }) : [];
  return layout.parse({
    id: 'armageddon-v1.3-p' + page,
    name: 'Armageddon · стр. ' + page + ' · ' + variant,
    variant, missionPair: [attacker.mission, defender.mission],
    source: { url: 'https://assets.warhammer-community.com/eng_14-10_wh40k_event_companion-rdwnqprl4c-nj8oqogadv.pdf#page=' + page, version: '1.3' },
    zones: zone.zones, objectives: boardObjectives, terrain: features, terrainAreas: areas,
    terrainRevision: zone.terrainAreas ? 2 : undefined,
  });
});
const { issues } = auditConfiguration(layouts.map(entry => ({ ...entry, missionPair: undefined, variant: undefined })));
if (issues.length) throw Error(issues.join('\n'));
await writeFile(output, JSON.stringify(layouts, null, 2) + '\n');
