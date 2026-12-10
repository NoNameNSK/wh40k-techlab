import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { polygonIssue, zonesOverlap } from '../apps/server/configuration.ts';

const [input, pdfjs, output, measurements] = process.argv.slice(2);
if (!input || !pdfjs || !output) throw Error('Укажите Event Companion PDF, путь к pdf.js 3.11.174 и выходной JSON');
const bytes = await readFile(input);
const sha256 = createHash('sha256').update(bytes).digest('hex');
if (sha256 !== '187253a9b6ea377f5e44d1148454bd042b165b03bb5c45c51a5880762bf56dc2') {
  throw Error('Этот экспорт поддерживает проверенный PDF Event Companion v1.3');
}
const { OPS, Util, getDocument } = createRequire(import.meta.url)(resolve(pdfjs));
const document = await getDocument({ data: new Uint8Array(bytes), verbosity: 0 }).promise;
const boards = [];
type Point = { x: number; y: number };
const measurementPages = measurements ? JSON.parse(await readFile(measurements, 'utf8')).pages as {
  page: number; features: { center: Point }[];
}[] : [];

function sampleArea(path: number[], coordinates: number[], matrix: number[]) {
  const points: Point[] = [];
  let offset = 0;
  for (const command of path) {
    if (command === OPS.closePath) continue;
    if (command === OPS.moveTo || command === OPS.lineTo) {
      points.push({ x: coordinates[offset], y: coordinates[offset + 1] });
      offset += 2;
    } else if (command === OPS.curveTo) {
      const start = points.at(-1)!;
      const [x1, y1, x2, y2, x3, y3] = coordinates.slice(offset, offset + 6);
      offset += 6;
      for (let step = 1; step <= 4; step++) {
        const t = step / 4, u = 1 - t;
        points.push({
          x: u ** 3 * start.x + 3 * u ** 2 * t * x1 + 3 * u * t ** 2 * x2 + t ** 3 * x3,
          y: u ** 3 * start.y + 3 * u ** 2 * t * y1 + 3 * u * t ** 2 * y2 + t ** 3 * y3,
        });
      }
    } else if (command === OPS.rectangle) {
      const [x, y, w, h] = coordinates.slice(offset, offset + 4);
      offset += 4;
      points.push({ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h });
    } else throw Error('Неизвестная команда подложки: ' + command);
  }
  return points.map(({ x, y }) => ({
    x: matrix[0] * x + matrix[2] * y + matrix[4], y: matrix[1] * x + matrix[3] * y + matrix[5],
  }));
}

function simplify(points: Point[], tolerance: number): Point[] {
  const start = points[0], end = points.at(-1)!;
  const dx = end.x - start.x, dy = end.y - start.y;
  const length = dx * dx + dy * dy;
  let farthest = 0, split = 0;
  for (let i = 1; i < points.length - 1; i++) {
    const px = points[i].x - start.x, py = points[i].y - start.y;
    const t = length ? Math.max(0, Math.min(1, (px * dx + py * dy) / length)) : 0;
    const distance = Math.hypot(px - dx * t, py - dy * t);
    if (distance > farthest) { farthest = distance; split = i; }
  }
  return farthest <= tolerance ? [start, end] :
    [...simplify(points.slice(0, split + 1), tolerance).slice(0, -1), ...simplify(points.slice(split), tolerance)];
}

function silhouette(image: { width: number; height: number; kind: number; data: Uint8Array }) {
  const { width, height, data } = image;
  if (image.kind !== 3) throw Error('Ожидалось изображение террейна с альфа-каналом');
  const solid = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height &&
    data[4 * (y * width + x) + 3] >= 128;
  const stride = width + 1;
  const edges = new Map<number, number[]>();
  const add = (x: number, y: number, endX: number, endY: number) => {
    const start = x + y * stride, end = endX + endY * stride;
    const next = edges.get(start);
    if (next) next.push(end);
    else edges.set(start, [end]);
  };
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!solid(x, y)) continue;
    if (!solid(x, y - 1)) add(x, y, x + 1, y);
    if (!solid(x + 1, y)) add(x + 1, y, x + 1, y + 1);
    if (!solid(x, y + 1)) add(x + 1, y + 1, x, y + 1);
    if (!solid(x - 1, y)) add(x, y + 1, x, y);
  }
  let largest: Point[] = [], largestArea = 0;
  const point = (id: number) => ({ x: id % stride, y: Math.floor(id / stride) });
  while (edges.size) {
    const start = edges.keys().next().value!;
    const loop = [point(start)];
    let current = start;
    do {
      const next = edges.get(current);
      if (!next?.length) throw Error('Разомкнутый контур изображения');
      const end = next.pop()!;
      if (!next.length) edges.delete(current);
      current = end;
      loop.push(point(end));
    } while (current !== start);
    const area = Math.abs(loop.slice(1).reduce((sum, p, i) => sum + loop[i].x * p.y - p.x * loop[i].y, 0));
    if (area > largestArea) { largest = loop; largestArea = area; }
  }
  return largest.map(p => ({ x: p.x / width, y: 1 - p.y / height }));
}

for (let page = 9; page <= 53; page++) {
  const sheet = await document.getPage(page);
  const { fnArray: ops, argsArray: args } = await sheet.getOperatorList();
  const zones: Partial<Record<'attacker' | 'defender', { x: number; y: number }[]>> = {};
  const stack: { color: string; matrix: number[] }[] = [];
  const areas: Point[][] = [];
  const images: { id: string; matrix: number[] }[] = [];
  let color = '';
  let matrix = [1, 0, 0, 1, 0, 0];
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    if (op === OPS.save) stack.push({ color, matrix });
    if (op === OPS.restore) {
      const saved = stack.pop();
      if (saved) ({ color, matrix } = saved);
    }
    if (op === OPS.transform) matrix = Util.transform(matrix, args[i]);
    if (op === OPS.paintImageXObject) images.push({ id: args[i][0], matrix });
    if (op === OPS.setFillRGBColor) color = Array.from(args[i]).join(',');
    if (op !== OPS.constructPath || ops[i + 1] !== OPS.fill) continue;
    if (color === '216,217,218') {
      areas.push(sampleArea(args[i][0], args[i][1], matrix));
      continue;
    }
    const role = color === '166,24,14' ? 'attacker' : color === '0,60,98' ? 'defender' : undefined;
    if (!role) continue;
    const [path, coordinates, [left, right, bottom, top]] = args[i] as [number[], number[], number[]];
    if ((right - left) * (top - bottom) <= 10000) continue;
    if (zones[role]) throw Error('Повторный контур зоны на странице ' + page);
    const [x, y, width, height] = coordinates;
    const vertices = path[0] === OPS.rectangle
      ? [x, y, x + width, y, x + width, y + height, x, y + height] : [];
    let offset = 0;
    for (const command of path) {
      if (command === OPS.rectangle || command === OPS.closePath) continue;
      if (command === OPS.moveTo || command === OPS.lineTo) {
        vertices.push(...coordinates.slice(offset, offset + 2));
        offset += 2;
        continue;
      }
      if (command !== OPS.curveTo) throw Error('Неожиданная команда контура ' + command + ' на странице ' + page);
      const start = vertices.slice(-2);
      const curve = coordinates.slice(offset, offset + 6);
      offset += 6;
      for (let step = 1; step <= 8; step++) {
        const t = step / 8, u = 1 - t;
        for (let axis = 0; axis < 2; axis++) {
          vertices.push(u ** 3 * start[axis] + 3 * u ** 2 * t * curve[axis] +
            3 * u * t ** 2 * curve[axis + 2] + t ** 3 * curve[axis + 4]);
        }
      }
    }
    const [a, b, c, d, tx, ty] = ops[i - 1] === OPS.transform ? args[i - 1] as number[] : [1, 0, 0, 1, 0, 0];
    zones[role] = Array.from({ length: vertices.length / 2 }, (_, index) => {
      const [x, y] = vertices.slice(index * 2, index * 2 + 2);
      return { x: a * x + c * y + tx, y: b * x + d * y + ty };
    });
  }
  if (!zones.attacker || !zones.defender) throw Error('Нет двух зон на странице ' + page);
  const points = [...zones.attacker, ...zones.defender];
  const left = Math.min(...points.map(p => p.x));
  const top = Math.max(...points.map(p => p.y));
  const width = Math.max(...points.map(p => p.x)) - left;
  const height = top - Math.min(...points.map(p => p.y));
  const edgeCoordinate = (value: number, limit: number) => {
    if (value <= 0.025) return 0;
    if (limit - value <= 0.025) return limit;
    return Number(value.toFixed(4));
  };
  const normalize = (polygon: typeof points) => {
    const vertices = polygon.map(p => ({
      x: edgeCoordinate((top - p.y) * 60 / height, 60),
      y: edgeCoordinate((p.x - left) * 44 / width, 44),
    }));
    return vertices.filter((p, index) => {
      const previous = vertices[(index + vertices.length - 1) % vertices.length];
      return p.x !== previous.x || p.y !== previous.y;
    });
  };
  const attacker = normalize(zones.attacker);
  const defender = normalize(zones.defender);
  const terrainAreas = areas.map(area => {
    const points = normalize(area);
    return simplify([...points, points[0]], 0.035).slice(0, -1);
  });
  const known = measurementPages.find(entry => entry.page === page);
  const terrainShapes = page === 52 && known ? await Promise.all(known.features.map(async ({ center }) => {
    const nearby = images.map(image => {
      const [a, b, c, d, tx, ty] = image.matrix;
      const p = { x: (top - ty - (b + d) / 2) * 60 / height, y: (tx + (a + c) / 2 - left) * 44 / width };
      return { ...image, distance: Math.hypot(p.x - center.x, p.y - center.y) };
    }).filter(image => image.distance < 0.15).sort((a, b) => a.distance - b.distance);
    const match = nearby[0];
    if (!match) throw Error('Нет изображения детали рядом с ' + JSON.stringify(center));
    const objects = match.id.startsWith('g_') ? sheet.commonObjs : sheet.objs;
    const bitmap = await new Promise<Parameters<typeof silhouette>[0]>(resolve => objects.get(match.id, resolve));
    const [a, b, c, d, tx, ty] = match.matrix;
    const raster = normalize(silhouette(bitmap).map(p => ({ x: a * p.x + c * p.y + tx, y: b * p.x + d * p.y + ty })));
    const contour = [0.045, 0.06, 0.075, 0.09, 0.11, 0.14, 0.17, 0.23].map(tolerance =>
      simplify([...raster, raster[0]], tolerance).slice(0, -1)).find(points =>
      points.length >= 3 && points.length <= 100 && !polygonIssue(points));
    if (!contour) throw Error('Некорректный контур изображения ' + match.id);
    return contour;
  })) : undefined;
  if (terrainAreas.length !== 16 || terrainAreas.some(area => area.length < 3 || polygonIssue(area))) {
    throw Error('Не удалось извлечь 16 подложек на странице ' + page);
  }
  const issues = [polygonIssue(attacker), polygonIssue(defender),
    zonesOverlap(attacker, defender) ? 'перекрытие зон' : undefined].filter(Boolean);
  boards.push({ page, zones: { attacker, defender }, terrainAreas, terrainShapes, ...(issues.length ? { issues } : {}) });
}
await writeFile(output, '{\n  "sourceSha256": "' + sha256 + '",\n  "pages": [\n' +
  boards.map(board => '    ' + JSON.stringify(board)).join(',\n') + '\n  ]\n}\n');
