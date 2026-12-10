import { footprintPieces, outline, rayHeight, sightGeometry, type SightPoint, type Layout, type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];
type Point = { x: number; y: number };

export type SightScene = { type: 'scene'; layout?: Layout; models: Model[] };
export type SightRequest = { type: 'render'; observer: Model; originalId: string; level: number };
export type SightTarget = { id: string; polygons: Point[][]; ray: { from: SightPoint; to: SightPoint } };
export type SightFrame = { width: number; height: number; pixels: ArrayBuffer; targets: SightTarget[] };

let scene: SightScene = { type: 'scene', models: [] };
self.onmessage = ({ data }: MessageEvent<SightRequest | SightScene>) => {
  if (data.type === 'scene') {
    scene = data;
    return;
  }
  const { observer, originalId, level } = data;
  const geometry = sightGeometry(scene.layout, scene.models, observer, originalId);
  const step = .5;
  const width = 60 / step, height = 44 / step;
  const pixels = new Uint8ClampedArray(width * height * 4);
  const targets: SightTarget[] = [];
  if (geometry) {
    const z = rayHeight(level);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (!geometry.seesPoint({ x: (x + .5) * step, y: (y + .5) * step, z })) continue;
      const offset = (y * width + x) * 4;
      pixels[offset] = 83;
      pixels[offset + 1] = 212;
      pixels[offset + 2] = 255;
      pixels[offset + 3] = 61;
    }
    for (const model of scene.models) {
      if (!model.position || model.owner === observer.owner || (model.position.z ?? 0) !== level) continue;
      const ray = geometry.rayToModel(model);
      if (ray) targets.push({ id: model.id, polygons: footprintPieces(model).map(part => outline(part, part.position!)), ray });
    }
  }
  const frame: SightFrame = { width, height, pixels: pixels.buffer, targets };
  self.postMessage(frame, { transfer: [frame.pixels] });
};

