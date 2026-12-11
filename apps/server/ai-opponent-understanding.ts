import {
  automaticWeaponAbilities, boardModelProfile, canChargeAfterAdvance, closeDeepStrikeOptions, hasSubterraneanAssault,
  isBurrowerUnit, mayEnterReserveInFirstRound, movementCharacteristic, registeredReserveExitStratagemNames, registeredReserveExitTargets,
  reserveExitStratagems, reserveReturnOptions, retreatBelowTargets, sightGeometry,
  type Seat, type Snapshot,
} from '@techlab/protocol';
import type { RosterStratagem, UnderstoodRoster } from './ai-roster-understanding.ts';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Unit = UnderstoodRoster['units'][number];
type Capability = {
  id: string;
  name: string;
  location: 'field' | 'reserve' | 'transport' | 'undeployed' | 'lost';
  position?: Point;
  movement: number;
  range: number;
  indirect: boolean;
  advanceAndShoot: boolean;
  advanceAndCharge: boolean;
  charge: boolean;
  deepStrike: boolean;
  burrower: boolean;
  closeEntry: string[];
  reserveReturns: string[];
  potentialReserveReturns: string[];
  shootingPower: number;
  meleePower: number;
  rules: Unit['rules'];
  abilities: Unit['abilities'];
  stratagems: string[];
};

export type OpponentCapabilities = {
  actor: Seat;
  faction?: string;
  detachments: string[];
  factionRules: string[];
  stratagems: RosterStratagem[];
  cp: number;
  nextRound: number;
  markerPositions: Point[];
  tunnelOpeners: string[];
  units: Capability[];
  combinations: { unit: string; steps: string[]; enablers: string[]; cp: number; conditional: boolean }[];
  catalogueAvailable: boolean;
};

const key = (id: string) => id.split('-').slice(0, 2).join('-');
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);

export function assessOpponent(state: Snapshot, ours: Seat, roster?: UnderstoodRoster): OpponentCapabilities | undefined {
  const actor: Seat = ours === 1 ? 2 : 1;
  if (!roster || roster.actor !== actor) return;
  const formation = state.setup?.formations?.[actor];
  const cp = state.scores?.[actor]?.cp ?? 0;
  const nextRound = state.round + Number(state.firstPlayer === actor && state.active !== actor);
  const end: Snapshot = { ...state, active: ours, phase: 4, pending: { type: 'transition', approvals: [], reaction: null, endTurn: true } };
  const arrival: Snapshot = { ...state, round: nextRound, active: actor, phase: 1, pending: null };
  const returnWindows = [...reserveExitStratagems.map(rule => ({ rule, targets: retreatBelowTargets(end, actor, rule) })),
    ...registeredReserveExitStratagemNames.map(rule => ({ rule, targets: registeredReserveExitTargets(end, actor, rule) }))];
  const cards = new Map(roster.stratagems.map(card => [card.id, card]));
  const units: Capability[] = roster.units.map(unit => {
    const index = Number(unit.id.split('-')[1]);
    const models = (state.models ?? []).filter(model => key(model.id) === unit.id);
    const living = models.filter(model => model.wounds > 0);
    const piece = living.find(model => model.position);
    const weapons = living.flatMap(model => boardModelProfile(state, model)?.weapons ?? []);
    const reserveReturns = returnWindows.filter(window => window.targets.some(target => target.unit === unit.id)).map(window => window.rule as string);
    if (piece) reserveReturns.push(...reserveReturnOptions(end, actor, piece.id).map(option => option.rule));
    const location: Capability['location'] = models.length && !living.length ? 'lost' : piece ? 'field' :
      formation?.passengers.some(entry => entry.unit === index) ? 'transport' : formation?.reserves.includes(index) ? 'reserve' : 'undeployed';
    const stratagems = unit.stratagems.flatMap(id => { const card = cards.get(id); return card ? [card] : []; });
    const potentialReserveReturns = stratagems.filter(card => card.detachment &&
      /(?:place|put|remove).{0,120}(?:strategic reserves|into reserves)/i.test(card.effect ?? '')).map(card => card.name);
    return { id: unit.id, name: unit.name, location, position: piece?.position ?? undefined,
      movement: living.length ? Math.min(...living.map(model => movementCharacteristic(arrival, model))) : unit.movement,
      range: Math.max(unit.weaponRange, ...weapons.map(weapon => weapon.range ?? 0)),
      indirect: unit.weapons.indirect || weapons.some(weapon => automaticWeaponAbilities(weapon)?.indirectFire),
      advanceAndShoot: unit.weapons.assault || weapons.some(weapon => automaticWeaponAbilities(weapon)?.assault),
      advanceAndCharge: living.length > 0 && canChargeAfterAdvance(arrival, actor, living, true),
      charge: !unit.aircraft && unit.weapons.meleePower > 0,
      deepStrike: formation ? !!formation.deepStrike?.includes(index) : unit.deepStrike,
      burrower: isBurrowerUnit(state, actor, unit.id), closeEntry: closeDeepStrikeOptions(arrival, actor, unit.id),
      reserveReturns: [...new Set(reserveReturns)], potentialReserveReturns, shootingPower: unit.weapons.rangedPower, meleePower: unit.weapons.meleePower,
      rules: unit.rules, abilities: unit.abilities, stratagems: stratagems.map(card => card.id) };
  });
  const markerPositions = Object.values(state.tunnelMarkers ?? {}).filter(marker => marker.owner === actor).map(marker => marker.position);
  const subterranean = hasSubterraneanAssault(state, actor);
  const tunnelOpeners = subterranean ? units.filter(unit => unit.burrower && (unit.location === 'reserve' ||
    !formation && unit.location === 'undeployed' && unit.deepStrike || unit.reserveReturns.includes('Retreat Below'))).map(unit => unit.id) : [];
  const combinations = units.flatMap(unit => {
    const exit = unit.reserveReturns[0] ?? (!state.firstPlayer ? unit.potentialReserveReturns[0] : undefined);
    const conditional = unit.location === 'undeployed' || !!exit && !unit.reserveReturns.includes(exit);
    const available = unit.location === 'reserve' || !!exit || (!formation && unit.location === 'undeployed' && unit.deepStrike);
    if (!available || !unit.range && !unit.charge || nextRound > 5 ||
        state.firstPlayer && nextRound < 2 && !mayEnterReserveInFirstRound(arrival, unit.id)) return [];
    const exitCost = exit ? (roster.stratagems.find(card => card.name === exit)?.cost ?? Number(reserveExitStratagems.some(rule => rule === exit))) : 0;
    const result = [{ unit: unit.id, steps: [...(exit ? [exit] : []), unit.deepStrike ? 'Deep Strike' : 'Strategic Reserves',
      unit.range ? 'стрельба' : 'чардж'], enablers: [] as string[], cp: exitCost, conditional }];
    const enablers = tunnelOpeners.filter(id => id !== unit.id);
    if (subterranean && (!state.firstPlayer || nextRound >= 2) && (markerPositions.length || enablers.length)) {
      const needsExit = unit.location !== 'reserve' && !!exit;
      const bonus = unit.range && (!state.firstPlayer || cp + 1 >= exitCost + 1);
      result.push({ unit: unit.id, steps: [...(needsExit ? [exit] : []), 'Surprise Assault · Tunnel Marker',
        ...(bonus ? ['Enfilading Emergence'] : []), unit.range ? 'стрельба' : 'чардж'], enablers,
        cp: exitCost + Number(!!bonus), conditional: conditional || !markerPositions.length });
    }
    return result;
  });
  return { actor, faction: roster.faction, detachments: roster.detachments, factionRules: roster.factionRules.map(card => card.name), stratagems: roster.stratagems,
    cp, nextRound, markerPositions, tunnelOpeners, units, combinations, catalogueAvailable: !roster.factionUnavailable };
}

export function incomingPressure(state: Snapshot, opponent: OpponentCapabilities | undefined, point: Point,
    protectedPosition = false) {
  if (!opponent) return 0;
  const threats = opponent.units.map(unit => {
    if (unit.location === 'lost' || unit.location === 'transport') return 0;
    let shooting = 0, charge = 0;
    if (unit.position) {
      const gap = distance(unit.position, point);
      const model = state.models?.find(model => key(model.id) === unit.id && model.position && model.wounds > 0);
      const blocked = protectedPosition && !unit.indirect && model &&
        !sightGeometry(state.layout, [], model, model.id)?.seesPoint({ ...point, z: (point.z ?? 0) + .5 });
      if (unit.range && gap <= unit.range + unit.movement + (unit.advanceAndShoot ? 4 : 0)) {
        shooting = Math.min(6, unit.shootingPower / 10) * (blocked ? .25 : gap > unit.range ? .55 : 1);
      }
      if (unit.charge && gap <= unit.movement + 9 + (unit.advanceAndCharge ? 4 : 0)) charge = Math.min(5, unit.meleePower / 10) * .7;
    }
    const tunnel = opponent.combinations.some(route => route.unit === unit.id && route.steps.some(step => step.includes('Tunnel Marker')));
    if (tunnel && unit.range && opponent.markerPositions.some(marker => distance(marker, point) <= unit.range + 9)) {
      shooting = Math.max(shooting, Math.min(6, unit.shootingPower / 10) * (protectedPosition ? .35 : .8));
    }
    return shooting + charge;
  });
  return threats.sort((a, b) => b - a).slice(0, 3).reduce((sum, value) => sum + value, 0);
}
