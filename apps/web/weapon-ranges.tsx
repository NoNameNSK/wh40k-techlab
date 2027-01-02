import { roomApiPath } from './practice-path';
import { BoardNote } from './board-note';
import { useEffect, useState } from 'react';
import { attackBoostWeaponRangeBonus, boardModelProfile, burningLanceActive, outline, type ArmyReference, type Seat, type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];
type Point = { x: number; y: number };
const colors = ['#8fdcc9', '#efc777', '#a3b9ff', '#e8a8d7', '#ff9d85', '#c7df86'];

export function expandedOutlinePoints(model: Model, position: Point, range: number) {
  const footprint = outline(model, position);
  const normals = footprint.map((point, index) => {
    const next = footprint[(index + 1) % footprint.length];
    return Math.atan2(point.x - next.x, next.y - point.y);
  });
  return footprint.flatMap((point, index) => {
    const from = normals[(index + normals.length - 1) % normals.length];
    const sweep = (normals[index] - from + Math.PI * 2) % (Math.PI * 2);
    const steps = Math.max(1, Math.ceil(sweep / (Math.PI / 16)));
    return Array.from({ length: steps + 1 }, (_, step) => {
      const angle = from + sweep * step / steps;
      return { x: point.x + range * Math.cos(angle), y: point.y + range * Math.sin(angle) };
    });
  });
}

export function expandedOutline(model: Model, position: Point, range: number) {
  return expandedOutlinePoints(model, position, range).map(({ x, y }) => x + ',' + y).join(' ');
}

function useRangeProfiles(snapshot: Snapshot, models: Model[], roomCode?: string) {
  const modelsWithEquipment = models.map(model => {
    const equipment = boardModelProfile(snapshot, model);
    const bonus = burningLanceActive(snapshot, model) ? 6 : 0;
    const universalBonus = attackBoostWeaponRangeBonus(snapshot, model.id);
    const known = new Set((equipment?.rangedWeaponDistances ?? []).map(weapon => weapon.name.toLowerCase()));
    return { model, equipment, bonus, universalBonus, missing: (equipment?.unresolvedWeapons ?? []).filter(name => bonus || !known.has(name.toLowerCase())) };
  });
  const owners = ([1, 2] as const).filter(owner =>
    modelsWithEquipment.some(entry => entry.model.owner === owner && entry.missing.length)).join(',');
  const [catalogue, setCatalogue] = useState<{ roomCode: string; owners: string;
    profiles: Partial<Record<Seat, ArmyReference['profiles']>> }>();
  useEffect(() => {
    if (!owners || !roomCode) return;
    const controller = new AbortController();
    Promise.all(owners.split(',').map(async owner => {
      try {
        const response = await fetch(roomApiPath(roomCode) + '/army-reference/' + owner, { signal: controller.signal });
        if (response.ok) {
          const data: ArmyReference = await response.json();
          return [owner, data.profiles] as const;
        }
      } catch { /* The equipped profile still supplies any recorded ranges. */ }
      return [owner, []] as const;
    })).then(entries => {
      if (!controller.signal.aborted) setCatalogue({ roomCode, owners, profiles: Object.fromEntries(entries) });
    });
    return () => controller.abort();
  }, [roomCode, owners]);
  const cached = catalogue && catalogue.roomCode === roomCode && catalogue.owners === owners ? catalogue.profiles : undefined;
  return modelsWithEquipment.flatMap(({ model, equipment, bonus, universalBonus, missing }) => {
    const supplement = cached?.[model.owner]?.find(profile => profile.unit === model.unit && profile.model === model.name);
    const unavailable = new Set(missing.map(name => name.toLowerCase()));
    const distances = new Map((equipment?.rangedWeaponDistances ?? []).map(weapon => [weapon.name.toLowerCase(), weapon]));
    for (const weapon of supplement?.rangedWeaponDistances ?? []) {
      const name = weapon.name.toLowerCase();
      if (unavailable.has(name)) distances.set(name, { ...weapon, range: weapon.range + universalBonus + (weapon.melta ? bonus : 0) });
    }
    return [...(equipment?.weapons ?? []), ...distances.values()].flatMap(weapon => weapon.range === null ? [] :
      [{ model, name: weapon.name, range: weapon.range }]);
  });
}

export function AimRange({ snapshot, source, distance, roomCode }: {
  snapshot: Snapshot; source: Model; distance: number; roomCode?: string;
}) {
  const profiles = useRangeProfiles(snapshot, [source], roomCode);
  if (!profiles.length) return <small>Дальность неизвестна</small>;
  const maximum = Math.max(...profiles.map(profile => profile.range));
  const gap = distance - maximum;
  return <small data-outside={gap > 1e-7 || undefined}>
    До {maximum}″ · {gap > 1e-7 ? 'не хватает ' + (gap < .05 ? '<0.1' : gap.toFixed(1)) + '″' : 'в пределах дальности'}
  </small>;
}

export function WeaponRanges({ snapshot, models, level, roomCode }: {
  snapshot: Snapshot; models: Model[]; level: number; roomCode: string;
}) {
  const profiles = useRangeProfiles(snapshot, models, roomCode);
  const distances = [...new Set(profiles.map(profile => profile.range))].sort((a, b) => a - b);
  const rings = [...new Map(profiles.map(profile => [profile.model.id + ':' + profile.range, profile])).values()]
    .sort((a, b) => b.range - a.range);
  return <div className="weapon-range-overlay" aria-label="Дальность оружия">
    <svg className="weapon-range-map" viewBox="0 0 60 44" preserveAspectRatio="none" aria-hidden="true">
      {rings.map(({ model, range }) => {
        if (!model.position) return null;
        const height = Math.abs((model.position.z ?? 0) - level);
        if (height > range) return null;
        const horizontal = Math.sqrt(range ** 2 - height ** 2);
        const color = colors[distances.indexOf(range) % colors.length];
        const attributes = { className: 'weapon-range-ring', fill: color, stroke: color,
          vectorEffect: 'non-scaling-stroke', 'data-weapon-range': range };
        const key = model.id + ':' + range;
        return model.shape === 'round'
          ? <circle key={key} {...attributes} cx={model.position.x} cy={model.position.y} r={horizontal + model.width / 50.8} />
          : <polygon key={key} {...attributes} points={expandedOutline(model, model.position, horizontal)} />;
      })}
    </svg>
    <BoardNote>
      <div className="weapon-range-legend">
        {distances.map((range, index) => <span key={range} style={{ borderColor: colors[index % colors.length] }}>
          <strong>{range}″</strong> {Array.from(new Set(profiles.filter(profile => profile.range === range).map(profile => profile.name))).join(' · ')}
        </span>)}
        {!distances.length && <span>В профиле нет известной дальности стрельбы</span>}
      </div>
    </BoardNote>
  </div>;
}
