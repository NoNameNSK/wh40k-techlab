import { BoardNote } from './board-note';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { advanceFor, automaticWeaponAbilities, boardModelProfile, canChargeAfterAdvance, canShootAfterRetreat, chargeFor, chargeLimit,
  disembarkDistance, fixedAdvance, movementCharacteristic, movementPhaseKey, movementSpent, nearestFootprintPoint, transportArrival,
  unitRangedAssault, type Snapshot, type TemplateToken } from '@techlab/protocol';
import { expandedOutline } from './weapon-ranges';

type Model = NonNullable<Snapshot['models']>[number];
const chargeRolls = Array.from({ length: 36 }, (_, index) => 2 + index % 6 + Math.floor(index / 6));

function contour(model: Model, radius: number, attrs: { fill?: string; className?: string; 'data-chance'?: string }) {
  const point = model.position!;
  return model.shape === 'round'
    ? <circle {...attrs} vectorEffect="non-scaling-stroke" cx={point.x} cy={point.y} r={radius + model.width / 50.8} />
    : <polygon {...attrs} vectorEffect="non-scaling-stroke" points={expandedOutline(model, point, radius)} />;
}

export const ThreatRange = memo(function ThreatRange({ snapshot, ids, level, templates }: {
  snapshot: Snapshot; ids: string[]; level: number; templates: TemplateToken[];
}) {
  const overlay = useRef<HTMLDivElement>(null);
  const [readout, setReadout] = useState<{ charge?: number; shooting?: number }>();
  const { rings, outlines, distributions } = useMemo(() => {
    const selected = new Set(ids);
    const allModels = [...(snapshot.models ?? []), ...templates];
    const models = allModels.filter(model => selected.has(model.id) && model.position &&
      model.wounds > 0 && (model.position.z ?? 0) === level);
    const phase = movementPhaseKey({ ...snapshot, phase: 1 });
    const rings = new Map<string, { model: Model; radius: number; chance: number }>();
    const outlines = new Map<string, { model: Model; radius: number; kind: string }>();
    const distributions: { model: Model; movement: number; chances: number[]; kind: 'charge' | 'shooting' }[] = [];
    const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');
    const groups = new Map<string, Model[]>();
    for (const model of snapshot.models ?? []) {
      if (model.wounds <= 0) continue;
      const key = unitOf(model.id);
      const group = groups.get(key);
      if (group) group.push(model);
      else groups.set(key, [model]);
    }
    const addOutline = (model: Model, radius: number, kind: string) => {
      const key = model.id + ':' + kind;
      if (radius > (outlines.get(key)?.radius ?? 0)) outlines.set(key, { model, radius, kind });
    };
    const addDistribution = (model: Model, movement: number, outcomes: number[], kind: 'charge' | 'shooting') => {
      const chances = Array.from({ length: Math.max(0, ...outcomes) + 1 }, (_, distance) =>
        outcomes.filter(outcome => outcome >= distance).length / outcomes.length);
      distributions.push({ model, movement, chances, kind });
      return chances;
    };
    for (const model of models) {
      const ownTurn = !model.id.startsWith('template-') && snapshot.active === model.owner;
      const advance = ownTurn ? advanceFor(snapshot, model.id) : undefined;
      const embarked = snapshot.setup?.formations?.[model.owner]?.passengers.filter(entry =>
        entry.transport === model.id && !snapshot.arrivals?.[model.owner + '-' + entry.unit]) ?? [];
      const unitSlots = new Set(embarked.map(entry => entry.unit));
      const passengers = unitSlots.size ? allModels.filter(entry => entry.owner === model.owner && !entry.position &&
        entry.wounds > 0 && unitSlots.has(Number(entry.id.split('-')[1]))) : [];
      const rapid = passengers.length > 0 && ownTurn && transportArrival({ ...snapshot, phase: 1 }, model).moved;
      if (passengers.length && ownTurn && snapshot.firstPlayer && (snapshot.phase > 1 || advance)) continue;
      const landing = passengers.length ? disembarkDistance(rapid ? 'rapid' : 'tactical') : 0;
      if (landing) addOutline(model, landing, 'landing');
      if (rapid) continue;
      const movementEnded = !!snapshot.firstPlayer && ownTurn && snapshot.phase > 1;
      const original = 'source' in model ? allModels.find(entry => entry.id === model.source) ?? model : model;
      const sources = passengers.length ? passengers : [original];
      for (const source of sources) {
        const movement = passengers.length ? landing + movementCharacteristic(snapshot, source) : movementEnded ? 0 :
          Math.max(0, movementCharacteristic(snapshot, source) + (advance ?? 0) - (ownTurn ? movementSpent(model, phase) : 0));
        if (movement) addOutline(model, movement, 'move');
        const members = groups.get(unitOf(source.id)) ?? [source];
        const canAdvanceCharge = canChargeAfterAdvance(snapshot, source.owner, members, !advance);
        const fixed = fixedAdvance(snapshot, source.id);
        const advanceRolls = fixed ? [fixed.distance] : [1, 2, 3, 4, 5, 6];
        const planning = advance === undefined && !movementEnded;
        if (planning && canAdvanceCharge) addOutline(model, movement + Math.max(...advanceRolls), 'advance');
        if (planning || advance !== undefined) {
          const unrestricted = canShootAfterRetreat(snapshot, source) || unitRangedAssault(snapshot, source);
          const range = Math.max(0, ...(boardModelProfile(snapshot, source)?.weapons ?? [])
            .filter(weapon => weapon.range !== null && (unrestricted || automaticWeaponAbilities(weapon)?.assault))
            .map(weapon => weapon.range ?? 0));
          if (range) {
            const rolls = planning ? advanceRolls : [0];
            addOutline(model, movement + range + Math.max(...rolls), 'shooting');
            addDistribution(model, movement + range, rolls, 'shooting');
          }
        }
        if (advance !== undefined && !canAdvanceCharge) continue;
        const charge = ownTurn && snapshot.phase === 3 ? chargeFor(snapshot, source.id) : undefined;
        const rolls = charge ? [charge.failed ? -1 : chargeLimit(charge)] : chargeRolls.map(roll => roll === 2 ? -1 : roll);
        const outcomes = (planning && canAdvanceCharge ? advanceRolls : [0]).flatMap(bonus =>
          rolls.map(roll => roll < 0 ? roll : bonus + roll));
        const chances = addDistribution(model, movement, outcomes, 'charge');
        for (const [extra, chance] of chances.entries()) {
          const radius = movement + extra;
          const key = model.id + ':' + radius;
          if (radius > 0 && chance > (rings.get(key)?.chance ?? 0)) rings.set(key, { model, radius, chance });
        }
      }
    }
    return { rings: [...rings.values()].sort((a, b) => a.chance - b.chance || b.radius - a.radius),
      outlines: [...outlines.values()], distributions };
  }, [snapshot, ids, level, templates]);

  useEffect(() => {
    const board = overlay.current?.parentElement;
    if (!board) return;
    function read(event: PointerEvent) {
      if (!board) return;
      const rect = board.getBoundingClientRect();
      const target = { x: (event.clientX - rect.left) / rect.width * 60, y: (event.clientY - rect.top) / rect.height * 44 };
      const best: { charge?: number; shooting?: number } = {};
      for (const { movement, model, chances, kind } of distributions) {
        const edge = nearestFootprintPoint(model, model.position!, target);
        const distance = Math.hypot(target.x - edge.x, target.y - edge.y);
        const needed = Math.max(0, Math.ceil(distance - movement - 1e-6));
        const chance = chances[needed] ?? 0;
        best[kind] = Math.max(best[kind] ?? 0, chance);
      }
      setReadout(best);
    }
    function leave() { setReadout(undefined); }
    board.addEventListener('pointermove', read);
    board.addEventListener('pointerleave', leave);
    return () => {
      board.removeEventListener('pointermove', read);
      board.removeEventListener('pointerleave', leave);
    };
  }, [distributions]);


  const heatmap = useMemo(() => (
    <svg viewBox="0 0 60 44" preserveAspectRatio="none" aria-hidden="true">
      <g className="threat-heat">
        {rings.map(({ model, radius, chance }, index) => <g key={index}>
          {contour(model, radius, { fill: 'hsl(' + chance * 125 + ' 78% ' + (82 - chance * 43) + '%)',
            'data-chance': chance.toFixed(4) })}
        </g>)}
      </g>
      {outlines.map(({ model, radius, kind }, index) => <g key={index}>
        {contour(model, radius, { className: 'threat-' + kind })}
      </g>)}
    </svg>
  ), [rings, outlines]);

  return <div ref={overlay} className="threat-range" aria-label="Область угрозы чарджа">
    {heatmap}
    {readout && (readout.charge !== undefined || readout.shooting !== undefined) && <BoardNote order={-3}>
      <output className="threat-legend" aria-label="Вероятность достижения точки">
        {readout.charge !== undefined && <span>Чардж {(readout.charge * 100).toFixed(1)}%</span>}
        {readout.shooting !== undefined && <span>Стрельба после Advance {(readout.shooting * 100).toFixed(1)}%</span>}
      </output>
    </BoardNote>}
  </div>;
});
