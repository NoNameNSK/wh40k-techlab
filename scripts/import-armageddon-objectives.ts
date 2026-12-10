import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';
import { z } from 'zod';
import { layout, point } from '@techlab/protocol';
import { polygonIssue } from '../apps/server/configuration.ts';

const [assetFile, zonesFile, missionsFile, outputFile, terrainFile] = process.argv.slice(2);
if (!assetFile || !zonesFile || !missionsFile || !outputFile || !terrainFile) {
  throw Error('Укажите файл раскладок, зоны, миссии и выходные JSON целей и террейна');
}
const asset = await readFile(assetFile, 'utf8');
const tree = ts.createSourceFile('layouts.js', asset, ts.ScriptTarget.ESNext, true, ts.ScriptKind.JS);
function property(node: ts.ObjectLiteralExpression, key: string) {
  return node.properties.find((field): field is ts.PropertyAssignment =>
    ts.isPropertyAssignment(field) && field.name.getText(tree) === key)?.initializer;
}
function literal(node: ts.Expression | undefined): unknown {
  if (!node) throw Error('Отсутствует поле раскладки');
  if (ts.isStringLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(node.operand)) {
    return -Number(node.operand.text);
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken && ts.isNumericLiteral(node.operand)) {
    return Number(node.operand.text) === 0;
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  if (ts.isObjectLiteralExpression(node)) return Object.fromEntries(node.properties.map(field => {
    if (!ts.isPropertyAssignment(field) || !ts.isIdentifier(field.name)) throw Error('Ожидалось свойство данных');
    return [field.name.text, literal(field.initializer)];
  }));
  throw Error('Ожидалось статическое значение: ' + node.getText(tree));
}
const table = tree.statements.filter(ts.isVariableStatement).flatMap(statement => [...statement.declarationList.declarations])
  .map(declaration => declaration.initializer).find(node => node && ts.isArrayLiteralExpression(node) &&
    node.elements.length === 45 && node.elements.every(row => ts.isObjectLiteralExpression(row) && property(row, 'objectives')));
if (!table || !ts.isArrayLiteralExpression(table)) throw Error('Не найдена статическая таблица из 45 раскладок');
const entry = z.object({ pairing: z.tuple([z.string(), z.string()]), letter: z.string(),
  objectives: z.array(point.extend({ kind: z.enum(['CENTRAL', 'EXPANSION', 'HOME_ATTACKER', 'HOME_DEFENDER']) })).min(4).max(6),
  zones: z.array(z.object({ side: z.enum(['ATTACKER', 'DEFENDER']), points: z.array(z.tuple([z.number(), z.number()])) })).length(2),
  terrain: z.array(z.object({
    x: z.number(), y: z.number(), w: z.number().positive(), h: z.number().positive(),
    rot: z.number().default(0), kind: z.enum(['area', 'dense', 'light']),
    flipH: z.boolean().default(false), flipV: z.boolean().default(false),
    triangleHalf: z.enum(['tl', 'tr', 'bl', 'br']).optional(), featureKey: z.string().optional(),
    terrainAreaIndex: z.number().int().min(0).max(15).optional(),
  })),
  objectiveAreaGroups: z.array(z.object({ objectiveIndex: z.number().int().nonnegative(),
    areaIndices: z.array(z.number().int().min(0).max(15)).min(1) })).optional(),
});
const key = (a: string, b: string, variant: string) => [a, b]
  .map(name => name.toUpperCase().replace(/[^A-Z]/g, '')).sort().join('|') + ':' + variant;
const indexed = new Map(table.elements.map(row => {
  if (!ts.isObjectLiteralExpression(row)) throw Error('Ожидалась запись раскладки');
  const fields = ['pairing', 'letter', 'objectives', 'zones', 'terrain', 'objectiveAreaGroups'];
  const parsed = entry.parse(Object.fromEntries(fields.flatMap(field => {
    const value = property(row, field);
    return value ? [[field, literal(value)]] : [];
  })));
  return [key(...parsed.pairing, parsed.letter), parsed] as const;
}));
const read = async (path: string) => JSON.parse(await readFile(path, 'utf8')) as unknown;
const zones = z.object({ sourceSha256: z.string(), pages: z.array(z.object({ page: z.number(), zones: layout.shape.zones.unwrap() })).length(45) }).parse(await read(zonesFile));
const side = z.object({ disposition: z.string() });
const missions = z.object({ sourceSha256: z.string(), pages: z.array(z.object({
  page: z.number(), attacker: side, defender: side, variant: z.string(),
})).length(45) }).parse(await read(missionsFile));
if (missions.sourceSha256 !== zones.sourceSha256 || indexed.size !== 45) throw Error('Неполный комплект или разные версии PDF');
type Point = z.infer<typeof point>;
function gap(p: Point, a: Point, b: Point) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
const distance = (a: Point[], b: Point[]) => Math.max(...a.map(p =>
  Math.min(...b.map((start, i) => gap(p, start, b[(i + 1) % b.length])))));
const reflect = ({ x, y }: Point) => ({ x, y: 44 - y });
const rounded = (value: number) => Number(value.toFixed(4));
function areaPolygon(area: z.infer<typeof entry>['terrain'][number]) {
  const corners = [
    { x: -area.w / 2, y: -area.h / 2 }, { x: area.w / 2, y: -area.h / 2 },
    { x: area.w / 2, y: area.h / 2 }, { x: -area.w / 2, y: area.h / 2 },
  ];
  const opposite = { tl: 2, tr: 3, bl: 1, br: 0 };
  const rotation = area.rot * Math.PI / 180;
  return corners.filter((_, index) => !area.triangleHalf || index !== opposite[area.triangleHalf]).map(corner => {
    const p = reflect({
      x: area.x + area.w / 2 + corner.x * Math.cos(rotation) - corner.y * Math.sin(rotation),
      y: area.y + area.h / 2 + corner.x * Math.sin(rotation) + corner.y * Math.cos(rotation),
    });
    return { x: rounded(p.x), y: rounded(p.y) };
  });
}
const pages = missions.pages.map(mission => {
  const board = indexed.get(key(mission.attacker.disposition, mission.defender.disposition, mission.variant));
  const official = zones.pages.find(entry => entry.page === mission.page);
  if (!board || !official) throw Error('Не найдена раскладка страницы ' + mission.page);
  const error = Math.max(...board.zones.map(zone => {
    const original = official.zones[zone.side === 'ATTACKER' ? 'attacker' : 'defender'];
    const measured = zone.points.map(([x, y]) => reflect({ x, y }));
    return Math.max(distance(original, measured), distance(measured, original));
  }));
  if (error > 0.4 || ['HOME_ATTACKER', 'HOME_DEFENDER'].some(home =>
    board.objectives.filter(marker => marker.kind === home).length !== 1)) {
    throw Error('Не совпадает геометрия или состав домашних целей на странице ' + mission.page);
  }
  const areas = board.terrain.filter(entry => entry.kind === 'area');
  const features = board.terrain.filter(entry => entry.kind !== 'area');
  const objectiveAreaGroups = board.objectiveAreaGroups ?? [];
  const polygons = areas.map(areaPolygon);
  if (areas.length !== 16 || !features.length || features.some(feature => !feature.featureKey || feature.terrainAreaIndex === undefined) ||
    objectiveAreaGroups.some(group => group.objectiveIndex >= board.objectives.length) ||
    polygons.some(polygon => polygonIssue(polygon) || polygon.some(vertex => !point.safeParse(vertex).success))) {
    throw Error('Неполная геометрия на странице ' + mission.page);
  }
  const terrain = { page: mission.page, areas: polygons, objectiveAreaGroups,
    features: features.map(feature => ({
      type: feature.featureKey, category: feature.kind, areaIndex: feature.terrainAreaIndex,
      center: reflect({ x: rounded(feature.x + feature.w / 2), y: rounded(feature.y + feature.h / 2) }),
      width: feature.w, length: feature.h, angle: -feature.rot,
      flipX: feature.flipH, flipY: !feature.flipV,
    })),
  };
  const objectives = { page: mission.page, zoneDeviationInches: Number(error.toFixed(4)),
    markers: board.objectives.map(({ kind, ...position }) => ({ kind, ...reflect(position) })) };
  return { terrain, objectives };
});
const source = { sourceSha256: zones.sourceSha256, measurementSha256: createHash('sha256').update(asset).digest('hex') };
await writeFile(outputFile, JSON.stringify({ ...source, pages: pages.map(page => page.objectives) }, null, 2) + '\n');
await writeFile(terrainFile, JSON.stringify({ ...source, pages: pages.map(page => page.terrain) }, null, 2) + '\n');
