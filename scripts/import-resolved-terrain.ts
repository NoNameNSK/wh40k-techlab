import { readFile, writeFile } from 'node:fs/promises';
import { z } from 'zod';
import { layout, point } from '@techlab/protocol';
import { auditConfiguration } from '../apps/server/configuration.ts';

const terrainInfo = layout.shape.terrain.element.omit({ name: true, polygon: true }).partial();
const metadata = layout.omit({ terrain: true }).extend({
  measurements: z.record(z.string(), terrainInfo).default({}),
});
const resolved = z.object({ pieces: z.array(z.object({
  id: z.string().min(1), name: z.string().nullish(), piece_type: z.enum(['area', 'feature']),
  floor: z.number().int().nonnegative(), vertices: z.array(point).min(3),
  terrain_category: z.enum(['dense', 'light', 'exposed']).nullish(),
})) });

const [geometryFile, metadataFile, outputFile] = process.argv.slice(2);
if (!geometryFile || !metadataFile || !outputFile) throw Error('Укажите JSON решённой геометрии, метаданные и выходной файл');
const read = async (file: string) => JSON.parse(await readFile(file, 'utf8')) as unknown;
const { pieces } = resolved.parse(await read(geometryFile));
const { measurements, ...board } = metadata.parse(await read(metadataFile));
const features = pieces.filter(piece => piece.piece_type === 'feature');
const ids = new Set(features.map(feature => feature.id));
if (ids.size !== features.length) throw Error('Повторяющиеся идентификаторы элементов террейна');
for (const id of Object.keys(measurements)) if (!ids.has(id)) throw Error('Замер для неизвестного элемента: ' + id);
const terrain = features.map(feature => {
  const info = Object.hasOwn(measurements, feature.id) ? measurements[feature.id] : undefined;
  const category = info?.category ?? feature.terrain_category;
  if (!category) throw Error('Укажите категорию элемента ' + feature.id);
  const surface = { name: feature.name ?? feature.id, polygon: feature.vertices, height: null, ...info, category };
  if (feature.floor === 0) return surface;
  if (surface.height === null) throw Error('Укажите высоту верхней площадки в дюймах: ' + feature.id);
  const { estimatedHeight, ...elevated } = surface;
  return { ...elevated, solids: elevated.solids ?? [], platforms: [
    { polygon: feature.vertices, height: elevated.height, estimated: estimatedHeight }, ...(elevated.platforms ?? []),
  ] };
});
const result = layout.parse({ ...board, terrain });
const { issues } = auditConfiguration([{ ...result, missionPair: undefined, variant: undefined }]);
if (issues.length) throw Error(issues.join('\n'));
await writeFile(outputFile, JSON.stringify([result], null, 2) + '\n', { flag: 'wx' });
