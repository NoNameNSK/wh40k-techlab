import { readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { layout, missionPack, inside, type Layout } from '@techlab/protocol';
import { auditConfiguration, polygonIssue } from '../apps/server/configuration.ts';

type Point = { x: number; y: number };
type Footprint = { origin: Point; rotationDeg: number };
type Wall = { points: Point[]; thicknessIn: number };
type Part = Footprint & { name: string; material: 'light' | 'dense'; hasRoof: boolean;
  mirroredX: boolean; mirroredY: boolean; boundsWidthIn: number; boundsHeightIn: number;
  outline: { points: Point[] } | null; walls: Wall[] };
type Area = { name: string; footprint: Footprint; outline: { points: Point[] }; parts: Part[] };
type Section = { role: 'attacker' | 'defender'; points: Point[] };
type Export = { layout: { slug: string; layoutKey: string; chapterApprovedSlot: {
  archetypeA: string; archetypeB: string; slotIndex: number } }; units: { linear: string; origin: string; yAxis: string };
  deployment: { zones: Section[]; territories: Section[] }; terrain: Area[] };
type Marker = Point & { kind: 'attacker' | 'defender' | 'central' | 'expansion' };

const [directory, markerFile, output] = process.argv.slice(2);
if (!directory || !markerFile || !output) throw Error('Usage: import-armageddon-v14 <Battlemaster exports> <PDF marker JSON> <output>');
const read = async (path: string) => JSON.parse(await readFile(path, 'utf8'));
const companion = 'https://assets.warhammer-community.com/eng_09-12_warhammer40k_event_companion-nhuujbdwr1-bkjc4crzf4.pdf';
const old = layout.array().parse(await read('data/armageddon-layout-provisional-v1.3.json'));
const missions = missionPack.parse(await read('data/armageddon-mission-pack-2026-27.json'));
const pairs = (await read('data/armageddon-missions-v1.3.json')).pages as {
  page: number; variant: string; attacker: { disposition: string }; defender: { disposition: string };
}[];
const pages = [10, 11, 12, 14, 15, 16, 17, 19, 20, 23, 26, 27, 31, 32, 33, 35, 39, 40, 41, 42, 43, 44, 45, 47, 51, 53];
const markers: Record<number, Marker[]> = await read(markerFile);
const names = { attacker: 'Домашняя цель атакующего', defender: 'Домашняя цель защитника',
  central: 'Центральная цель', expansion: 'Цель расширения' };
const disposition: Record<string, string> = { 'Take and Hold': 'take-and-hold', 'Purge the Foe': 'purge-the-foe',
  Disruption: 'disruption', Reconnaissance: 'reconnaissance', 'Priority Assets': 'priority-assets' };
const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const cross = (a: Point, b: Point, c: Point) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
const rounded = (n: number) => Number(n.toFixed(4));
const fit = (p: Point) => ({ x: rounded(Math.max(0, Math.min(60, p.x))), y: rounded(Math.max(0, Math.min(44, p.y))) });
const rect = (w: number, h: number) => [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];

function transform({ x, y }: Point, placement: Footprint): Point {
  const angle = placement.rotationDeg * Math.PI / 180;
  return { x: placement.origin.x + x * Math.cos(angle) - y * Math.sin(angle),
    y: placement.origin.y + x * Math.sin(angle) + y * Math.cos(angle) };
}

function simplify(points: Point[], tolerance: number): Point[] {
  const first = points[0], last = points.at(-1)!;
  let best = tolerance, split = 0;
  const dx = last.x-first.x, dy = last.y-first.y, length = dx*dx+dy*dy;
  for (let i=1; i<points.length-1; i++) {
    const p = points[i];
    const position = length ? Math.max(0, Math.min(1, ((p.x-first.x)*dx+(p.y-first.y)*dy)/length)) : 0;
    const error = dist(p, { x: first.x+position*dx, y: first.y+position*dy });
    if (error > best) { best = error; split = i; }
  }
  return split ? [...simplify(points.slice(0,split+1),tolerance).slice(0,-1), ...simplify(points.slice(split),tolerance)] : [first,last];
}

function contour(points: Point[], tolerance = .035): Point[] {
  const distinct = points.map(fit).filter((p,i,a) => dist(p,a[(i+a.length-1)%a.length]) > .00001);
  if (distinct.length < 3) throw Error('Degenerate contour');
  const reduced = simplify([...distinct,distinct[0]],tolerance).slice(0,-1);
  if (reduced.length > 100 || polygonIssue(reduced)) throw Error('Invalid contour: '+JSON.stringify(reduced));
  return reduced;
}

function hull(points: Point[]): Point[] {
  const ordered = [...points].sort((a,b)=>a.x-b.x || a.y-b.y);
  const side = (vertices: Point[]) => {
    const result: Point[] = [];
    for (const p of vertices) {
      while(result.length >= 2 && cross(result.at(-2)!,result.at(-1)!,p) <= 1e-7) result.pop();
      result.push(p);
    }
    return result.slice(0,-1);
  };
  return [...side(ordered),...side(ordered.reverse())];
}

function wallPolygons(walls: Wall[]): Point[][] {
  return walls.flatMap(({ points, thicknessIn }) => points.slice(1).flatMap((b, i) => {
    const a = points[i], length = dist(a,b);
    if (!length || !thicknessIn) return [];
    const x = (b.y-a.y)*thicknessIn/(2*length), y = (a.x-b.x)*thicknessIn/(2*length);
    return [[{ x:a.x+x,y:a.y+y },{ x:b.x+x,y:b.y+y },{ x:b.x-x,y:b.y-y },{ x:a.x-x,y:a.y-y }]];
  }));
}

function wallOutline(wall: Wall): Point[] {
  const { points, thicknessIn } = wall;
  const normals = points.slice(1).map((end, index) => {
    const start = points[index];
    const length = dist(start, end);
    return { x: (end.y - start.y) / length, y: (start.x - end.x) / length };
  });
  const side = (sign: number) => points.map((p, index) => {
    const before = normals[Math.max(0, index - 1)];
    const after = normals[Math.min(index, normals.length - 1)];
    const scale = sign * thicknessIn / (2 * (1 + before.x * after.x + before.y * after.y));
    return { x: p.x + (before.x + after.x) * scale, y: p.y + (before.y + after.y) * scale };
  });
  return [...side(1), ...side(-1).reverse()];
}

function distanceToContour(point: Point, area: Point[]) {
  return Math.min(...area.map((a, i) => {
    const b = area[(i + 1) % area.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((point.x - a.x) * dx + (point.y - a.y) * dy) / (dx * dx + dy * dy)));
    return dist(point, { x: a.x + dx * t, y: a.y + dy * t });
  }));
}

const catalog = new Map<string, Export>();
for (const name of await readdir(directory)) {
  if (!/^[a-z]+-vs-[a-z]+-0[1-3]\.json$/.test(name)) continue;
  const entry: Export = await read(join(directory,name));
  const { archetypeA, archetypeB, slotIndex } = entry.layout.chapterApprovedSlot;
  catalog.set([archetypeA,archetypeB].sort().join('/')+'/'+slotIndex, entry);
}

const result: Layout[] = [];
for (const original of old) {
  const page = Number(original.id.split('-p').at(-1));
  if (!pages.includes(page)) { result.push(original); continue; }
  const pair = pairs.find(item => item.page === page)!;
  const [a, b] = [disposition[pair.attacker.disposition], disposition[pair.defender.disposition]];
  const key = [a,b].sort().join('/')+'/'+('ABC'.indexOf(pair.variant)+1);
  const entry = catalog.get(key);
  if (!entry || entry.units.origin !== 'board-center' || entry.units.linear !== 'inches' ||
      entry.units.yAxis !== 'up' || entry.terrain.length !== 16) throw Error('Missing geometry for page '+page+' ('+key+')');
  const icons=markers[page];
  if (!icons || icons.length<5 || icons.length>6 || !icons.some(m=>m.kind==='attacker') || !icons.some(m=>m.kind==='defender')) throw Error('Missing PDF markers '+page);
  const board = (p: Point) => ({ x:30+p.x, y:22+p.y });
  const zones = Object.fromEntries(entry.deployment.zones.map(zone=>[zone.role,contour(zone.points.map(board))])) as Layout['zones'];
  const areas = entry.terrain.map(piece => contour(piece.outline.points.map(p => board(transform(p, piece.footprint)))));
  const home = icons.filter(m=>m.kind==='attacker'||m.kind==='defender');
  if (!zones || home.some(m=>!inside(m,zones[m.kind as 'attacker'|'defender']))) throw Error('PDF home marker and deployment disagree on '+page);
  const areaIndexes = icons.map(icon => {
    const containing = areas.flatMap((area, index) => inside(icon, area) ? [index] : []);
    if (containing.length === 1) return containing;
    // A PDF icon can straddle the edge of the measured outline.
    const adjacent = areas.flatMap((area, index) => distanceToContour(icon, area) < .12 ? [index] : []);
    if (containing.length > 1 || adjacent.length !== 1) throw Error('Ambiguous objective area on ' + page);
    return adjacent;
  });
  const pairedCentres = icons.filter(icon=>icon.kind==='central').length===1;
  if (pairedCentres) {
    const central = icons.findIndex(icon=>icon.kind==='central');
    const triangularAreas = entry.terrain.flatMap((area,index)=>/triangle/i.test(area.name)?[index]:[]);
    if (triangularAreas.length===2) areaIndexes[central]=triangularAreas;
  }
  const objectives=icons.map((icon,index)=>({
    name:names[icon.kind]+' '+(index+1), marker:fit(icon),
    areas:areaIndexes[index].length?areaIndexes[index].map(i=>areas[i]):undefined,
  }));
  const terrain=entry.terrain.flatMap((area,areaIndex)=>area.parts.map((part,partIndex)=>{
    const place = (p: Point) => board(transform(transform({
      x: part.mirroredX ? part.boundsWidthIn - p.x : p.x,
      y: part.mirroredY ? part.boundsHeightIn - p.y : p.y,
    }, part), area.footprint));
    const walls = part.walls.flatMap(wall => {
      const points = wall.points;
      return points.length >= 4 && dist(points[0], points.at(-1)!) < .00001 && !part.hasRoof ?
        [points.slice(0, -1)] : wallPolygons([wall]);
    }).map(poly => contour(poly.map(place)));
    const roof=part.outline?.points ? contour(part.outline.points.map(place)) : undefined;
    const height=part.hasRoof && part.name!=='Tower'?5.1:part.material==='dense'?3:1.5;
    const [wall] = part.walls;
    const openWall = part.material === 'light' && !roof && part.walls.length === 1 &&
      dist(wall.points[0], wall.points.at(-1)!) > .00001;
    const polygon = contour(openWall ? wallOutline(wall).map(place) : hull([...walls.flat(), ...(roof ?? [])]));
    return { name:part.name+' · '+(areaIndex+1)+'.'+(partIndex+1), category:part.material,
      polygon, height, estimatedHeight:true as const, solids:walls.map(polygon=>({polygon,bottom:0,top:height,estimated:true as const})),
      platforms:roof&&part.hasRoof?[{polygon:roof,height,estimated:true}]:[] };
  }));
  const boundary = entry.deployment.territories.find(section=>section.role==='attacker')?.points.map(p=>fit(board(p)));
  const line = boundary?.map((p,i)=>[p,boundary[(i+1)%boundary.length]] as const).find(([a,b])=>
    dist(a,b)>1 && (a.x!==b.x || a.x!==0 && a.x!==60) && (a.y!==b.y || a.y!==0 && a.y!==44));
  const parsed = layout.parse({ ...original, id:'armageddon-v1.4-p'+page, name:original.name,
    source:{ url:companion+'#page='+page, version:'1.4' }, terrainRevision:2,
    zones, terrainAreas:areas, objectives, terrain, territoryLine:line });
  console.log(page, entry.layout.slug, entry.layout.layoutKey, areaIndexes.map((indices,i)=>icons[i].kind[0]+':'+indices.join(',')).join(' '));
  result.push(parsed);
}

const report=auditConfiguration(result,missions);
if (report.issues.length || report.missingVariants.length || report.incompleteLayouts.length) throw Error(JSON.stringify(report.issues));
await writeFile(output, '[\n'+result.map(board=>JSON.stringify(board)).join(',\n')+'\n]\n');

