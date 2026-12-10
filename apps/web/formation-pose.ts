import type { Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
export type FormationMove = { id: string; position: Point; waypoints?: Point[]; angle?: number };

export function rotateAngle(angle: number, degrees: number) {
  return ((angle + degrees) % 360 + 360) % 360;
}

export function formationPose(members: Model[], pivot: Model, target: Point, degrees: number,
  draft: Record<string, FormationMove> = {}) {
  const origin = draft[pivot.id]?.position ?? pivot.position!;
  const radians = degrees * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return members.flatMap(model => {
    const previous = draft[model.id];
    const point = previous?.position ?? model.position;
    if (!point) return [];
    const dx = point.x - origin.x;
    const dy = point.y - origin.y;
    return [{
      id: model.id,
      position: { x: target.x + dx * cos - dy * sin, y: target.y + dx * sin + dy * cos,
        z: (target.z ?? 0) + (point.z ?? 0) - (origin.z ?? 0) },
      angle: rotateAngle(previous?.angle ?? model.angle ?? 0, degrees),
      waypoints: previous?.waypoints,
    }];
  });
}
