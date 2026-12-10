import { useId, useMemo } from 'react';
import { canActAsFighter, movementPhaseKey, nearestFootprintPoint, sightGeometry, visibleToShooter, type Snapshot } from '@techlab/protocol';

type Models = NonNullable<Snapshot['models']>;
export type AttackPair = { source: string; target: string };
const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');

function attackPairs(shot?: Extract<Snapshot['pending'], { type: 'shot' }>, manual?: Snapshot['manualAttack']) {
  if (shot) return [shot, ...(shot.additionalWeapons ?? [])].flatMap(selection =>
    [selection.target ?? shot.target, ...(selection.splitTargets ?? []).map(split => split.target)]
      .map(target => ({ source: selection.attacker, target })));
  return manual?.targets.map(target => ({ source: manual.unit, target })) ?? [];
}

export function AttackArrows({ snapshot, models, level, showLastSight, draft }: {
  snapshot: Snapshot; models: Models; level?: number; showLastSight?: boolean; draft?: AttackPair[];
}) {
  const marker = useId();
  const shot = snapshot.pending?.type === 'shot' ? snapshot.pending : undefined;
  const manual = snapshot.manualAttack?.phase === movementPhaseKey(snapshot) ? snapshot.manualAttack : undefined;
  const arrows = useMemo(() => {
    const last = !shot && !manual && !draft?.length && showLastSight ? snapshot.lastShot : undefined;
    const pairs = last?.declarations?.map(entry => ({ source: entry.attacker, target: entry.targetId })) ??
      (shot || manual ? attackPairs(shot, manual) : draft ?? []);
    if (!pairs.length) return [];
    const casualties = new Set(last?.losses.map(loss => loss.id));
    const geometryModels = last ? models.map(model => casualties.has(model.id) && model.wounds <= 0 ? { ...model, wounds: 1 } : model) : models;
    const positioned = geometryModels.filter(model => model.position && (model.wounds > 0 || canActAsFighter(snapshot, model)) &&
      (level === undefined || level === (model.position.z ?? 0)));
    const byId = new Map(positioned.map(model => [model.id, model]));
    const byUnit = new Map<string, Models>();
    for (const model of positioned) {
      const unit = unitOf(model.id);
      const group = byUnit.get(unit);
      if (group) group.push(model);
      else byUnit.set(unit, [model]);
    }
    const unique = new Map<string, { x1: number; y1: number; x2: number; y2: number; sight?: boolean }>();
    for (const pair of pairs) {
      const source = byId.get(pair.source) ?? byUnit.get(pair.source)?.[0];
      if (!source?.position) continue;
      const origin = source.position;
      if (last) {
        const geometry = sightGeometry(snapshot.layout, geometryModels, source, source.id);
        for (const member of byUnit.get(unitOf(pair.target)) ?? []) {
          if (member.owner === source.owner || !visibleToShooter(snapshot, source, member, geometry)) continue;
          const ray = geometry?.rayToModel(member);
          if (!ray) continue;
          unique.set(source.id + ':' + unitOf(member.id), {
            x1: ray.from.x, y1: ray.from.y, x2: ray.to.x, y2: ray.to.y, sight: true,
          });
          break;
        }
        continue;
      }
      const target = byId.get(pair.target) ?? byUnit.get(unitOf(pair.target))?.reduce((nearest, model) =>
        Math.hypot(model.position!.x - origin.x, model.position!.y - origin.y) <
        Math.hypot(nearest.position!.x - origin.x, nearest.position!.y - origin.y) ? model : nearest);
      if (!target?.position || target.owner === source.owner) continue;
      const key = source.id + ':' + target.id;
      if (unique.has(key)) continue;
      const tail = nearestFootprintPoint(source, origin, target.position);
      const tip = nearestFootprintPoint(target, target.position, origin);
      unique.set(key, { x1: (origin.x + tail.x) / 2, y1: (origin.y + tail.y) / 2,
        x2: tip.x * .8 + target.position.x * .2, y2: tip.y * .8 + target.position.y * .2 });
    }
    return [...unique].map(([key, coordinates]) => ({ key, coordinates }));
  }, [shot, manual, models, level, snapshot, showLastSight, draft]);
  if (!arrows.length) return null;
  return <svg className="attack-arrows" viewBox="0 0 60 44" preserveAspectRatio="none" role="img" aria-label="Направления атак">
    <defs><marker id={marker} viewBox="0 0 10 10" refX="9" refY="5" markerWidth=".48" markerHeight=".48"
      markerUnits="userSpaceOnUse" orient="auto">
      <path d="M 0 3.25 L 10 5 L 0 6.75 Z" />
    </marker></defs>
    {arrows.map(({ key, coordinates: { sight, ...coordinates } }) => <line key={key} {...coordinates}
      className={sight ? 'attack-sight-ray' : undefined} markerEnd={sight ? undefined : `url(#${marker})`} />)}
  </svg>;
}
