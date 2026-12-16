import { BoardNote } from './board-note';
import { useEffect, useRef, useState } from 'react';
import type { Layout, Snapshot } from '@techlab/protocol';
import type { SightFrame, SightRequest, SightScene, SightTarget } from './line-of-sight.worker';

type Model = NonNullable<Snapshot['models']>[number];

export function LineOfSight({ observer, originalId, models, layout, level, hovered }: {
  observer: Model; originalId: string; models: Model[]; layout?: Layout; level: number; hovered?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const worker = useRef<Worker>(null);
  const pending = useRef<SightRequest>(undefined);
  const busy = useRef(false);
  const [targets, setTargets] = useState<SightTarget[]>([]);
  const ray = targets.find(target => target.id === hovered)?.ray;

  function submitLatest() {
    if (!worker.current || busy.current || !pending.current) return;
    busy.current = true;
    worker.current.postMessage(pending.current);
    pending.current = undefined;
  }

  useEffect(() => {
    const instance = new Worker(new URL('./line-of-sight.worker.ts', import.meta.url), { type: 'module' });
    worker.current = instance;
    instance.onmessage = ({ data }: MessageEvent<SightFrame>) => {
      busy.current = false;
      const layer = canvas.current;
      if (layer) {
        if (layer.width !== data.width || layer.height !== data.height) {
          layer.width = data.width;
          layer.height = data.height;
        }
        layer.getContext('2d')?.putImageData(
          new ImageData(new Uint8ClampedArray(data.pixels), data.width, data.height), 0, 0);
      }
      setTargets(data.targets);
      submitLatest();
    };
    return () => {
      instance.terminate();
      worker.current = null;
      pending.current = undefined;
      busy.current = false;
    };
  }, []);

  useEffect(() => {
    const scene: SightScene = { type: 'scene', layout, models };
    worker.current?.postMessage(scene);
  }, [layout, models]);

  useEffect(() => {
    pending.current = { type: 'render', observer, originalId, level };
    submitLatest();
  }, [layout, models, observer, originalId, level]);
  return <div className="line-of-sight" aria-label="Приблизительная область видимости">
    <canvas ref={canvas} aria-hidden="true" />
    <svg viewBox="0 0 60 44" preserveAspectRatio="none" aria-hidden="true">
      {targets.flatMap(({ id, polygons }) => polygons.map((points, index) => <polygon key={`${id}:${index}`} data-sight-target={id}
        vectorEffect="non-scaling-stroke" points={points.map(p => p.x + ',' + p.y).join(' ')} />))}
      {ray && <line x1={ray.from.x} y1={ray.from.y} x2={ray.to.x} y2={ray.to.y} vectorEffect="non-scaling-stroke" />}
    </svg>
    <BoardNote><span className="line-of-sight-label">Видимость · {observer.name} · по контурам стола</span></BoardNote>
  </div>;
}
