import {
  automaticWeaponAbilities, baseDistance, boardModelProfile, canChargeAfterAdvance, coherence, deploymentZoneIssue, disembarkIssues, distanceToObjective, enemyWithin, fitsBattlefield, fitsZone,
  gridPositions, hasExtraAttacks, hasInfiltrators, hasKeyword, isHidden, loneOperativeDistance, movementCharacteristic, normalMoveCrossesEnemy, objectiveAreas, overlapsAt,
  scoutRange, sightGeometry, touchesZone, validateTerrain, visibleToShooter, type Command, type Layout, type Seat, type Snapshot,
} from '@techlab/protocol';
import { roleLabel, rosterRoles, targetClass } from './ai-roles.ts';

type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Positioned = Model & { position: Point };
type Deploy = Extract<Command['action'], { type: 'deployGrid' }>;
type Candidate = { action: Deploy; members: Positioned[]; forward: boolean };
type Weapon = NonNullable<NonNullable<ReturnType<typeof boardModelProfile>>['weapons']>[number];
type DamageEstimate = (state: Snapshot, attacker: Positioned, target: Positioned, targets: Positioned[], weapon: Weapon) => number;
type RatedDeployment = { action: Deploy; reason: string; score: number; risk: ReturnType<typeof rangedThreat>;
  protection: number; firstTurnThreats: number; shootingDamage?: number; chargeDamage?: number;
  response?: { value: number; progress: number; attackValue: number; passengers: number }; leavesRoom?: boolean; nextHidden?: number; pressure?: AggressiveDeployment };
export type AggressiveDeployment = { lossShare: number; front: number; exit: number };

function deploymentTier(option: AggressiveDeployment) {
  // Reject assessed heavy exposure before using distance. A blocked exit
  // doesn't count as a close combat staging position.
  return option.lossShare >= .48 ? 3 : option.exit < .2 ? 2 : option.lossShare >= .30 ? 1 : 0;
}

export function compareAggressiveDeployment(a: AggressiveDeployment, b: AggressiveDeployment) {
  const tier = deploymentTier(a) - deploymentTier(b);
  return tier || (deploymentTier(a) === 0 ? a.front - b.front || a.lossShare - b.lossShare || b.exit - a.exit
    : a.lossShare - b.lossShare || b.exit - a.exit || a.front - b.front);
}

export type DeploymentTasks = ReadonlyMap<string, { objective?: number; home: boolean }>;

const deploymentWeights = {
  current: { reserveHidden: .35, rearScreen: 2, infantryThreat: .4, formations: 8 },
  'reserve-cover': { reserveHidden: .75, rearScreen: 2.5, infantryThreat: .4, formations: 12 },
  'wider-formations': { reserveHidden: .55, rearScreen: 3, infantryThreat: .25, formations: 16 },
  'early-threat': { reserveHidden: .55, rearScreen: 4, infantryThreat: .75, formations: 10 },
} as const;
export const deploymentTrainingVariants = Object.keys(deploymentWeights);
let trainingSeat: string | undefined;
let configuredWeights: typeof deploymentWeights[keyof typeof deploymentWeights] = deploymentWeights.current;

// Called only in isolated match evaluation workers.
export function configureDeploymentTraining(variant?: string, seat?: string) {
  configuredWeights = variant && Object.hasOwn(deploymentWeights, variant)
    ? deploymentWeights[variant as keyof typeof deploymentWeights] : deploymentWeights.current;
  trainingSeat = seat;
}

const unitOf = (model: Model) => model.id.split('-').slice(0, 2).join('-');
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const radius = (model: Model) => Math.hypot(model.width, model.length) / 50.8;
const hides = (model: Model) => hasKeyword(model.keywords, 'INFANTRY', 'BEAST', 'BEASTS', 'SWARM');
const positionKey = ({ x, y }: Point) => x.toFixed(3) + ':' + y.toFixed(3);
const average = (points: Point[]): Point => ({ x: points.reduce((sum, p) => sum + p.x, 0) / points.length,
  y: points.reduce((sum, p) => sum + p.y, 0) / points.length });

function firstTurnFiringPositions(state: Snapshot, actor: Seat, enemyZone: Point[], ownZone: Point[], occupied: Positioned[], estimateDamage = false) {
  const enemy = actor === 1 ? 2 : 1;
  const formation = state.setup?.formations?.[enemy];
  const front = average(ownZone);
  const enemyCentre = average(enemyZone);
  const starts = [enemyCentre, ...enemyZone.flatMap((point, index) => {
    const next = enemyZone[(index + 1) % enemyZone.length];
    return [.15, .4, .65, .9].flatMap(fraction => [.22, .45].map(inset => ({
      x: (point.x + (next.x - point.x) * fraction) * (1 - inset) + enemyCentre.x * inset,
      y: (point.y + (next.y - point.y) * fraction) * (1 - inset) + enemyCentre.y * inset,
    })));
  })];
  const heavyStarts = [...starts];
  for (let x = Math.min(...enemyZone.map(point => point.x)) + 1; x <= Math.max(...enemyZone.map(point => point.x)); x += 3) {
    for (let y = Math.min(...enemyZone.map(point => point.y)) + 1; y <= Math.max(...enemyZone.map(point => point.y)); y += 3) {
      heavyStarts.push({ x, y });
    }
  }
  const positions = [];
  const represented = new Set<string>();
  const multiplicities = new Map<string, number>();
  const loadout = (model: Model) => unitOf(model) + ':' + model.name + ':' + JSON.stringify(boardModelProfile(state, model)?.weapons);
  if (estimateDamage) for (const model of state.models ?? []) {
    if (model.owner !== enemy || model.position || model.wounds <= 0) continue;
    const key = loadout(model);
    multiplicities.set(key, (multiplicities.get(key) ?? 0) + 1);
  }
  for (const boardModel of state.models ?? []) {
    if (boardModel.owner !== enemy || boardModel.wounds <= 0) continue;
    const unit = unitOf(boardModel);
    const index = Number(unit.split('-')[1]);
    if (formation?.reserves.includes(index) || formation?.deepStrike?.includes(index) ||
        formation?.passengers.some(passenger => passenger.unit === index)) continue;
    const profile = boardModelProfile(state, boardModel);
    const allWeapons = profile?.weapons ?? [];
    const weapons = allWeapons.filter(weapon => weapon.range !== null);
    const melee = estimateDamage ? allWeapons.filter(weapon => weapon.range === null) : [];
    if (!weapons.length && !melee.length) continue;
    const key = estimateDamage ? loadout(boardModel) : unit + ':' + boardModel.name;
    if (!boardModel.position && represented.has(key)) continue;
    represented.add(key);
    const range = Math.max(0, ...weapons.map(weapon => weapon.range!));
    const assault = Math.max(0, ...weapons.map(weapon => automaticWeaponAbilities(weapon)?.assault ? weapon.range! : 0));
    const angle = boardModel.angle ?? 0;
    const heavy = !boardModel.position && Math.max(boardModel.width, boardModel.length) >= 100;
    const legal = (point: Point, angle: number) => fitsBattlefield(boardModel, point, angle) && !overlapsAt(boardModel, point, angle, occupied) &&
      !validateTerrain(state.layout!, { ...boardModel, position: null }, point, angle, []).length;
    const squad = (state.models ?? []).filter(model => model.wounds > 0 && unitOf(model) === unit);
    const normalStarts = (heavy ? heavyStarts : starts).flatMap(point => {
      const orientation = (heavy && boardModel.shape !== 'round' ? [angle, 90, 45, 135] : [angle])
        .find(orientation => fitsZone(boardModel, point, orientation, enemyZone) && legal(point, orientation));
      return orientation === undefined ? [] : [{ point, angle: orientation }];
    });
    const infiltration = !boardModel.position && hasInfiltrators(state, squad) ? forwardPositions(state.layout!).filter(point => legal(point, angle) &&
      !touchesZone(boardModel, point, angle, ownZone, 8) && !enemyWithin(boardModel, point, angle, occupied, 8)).slice(0, 12) : [];
    const deployment = boardModel.position ? [{ point: boardModel.position, angle }] : [...normalStarts, ...infiltration.map(point => ({ point, angle }))];
    const baseScout = scoutRange({ ...state, preBattle: { next: enemy, passes: 0 } }, enemy,
      squad.map(model => ({ ...model, position: model.position ?? enemyCentre }))) ?? 0;
    const movement = Math.max(boardModel.movement, movementCharacteristic(state, boardModel));
    const advanceCharge = melee.length > 0 && canChargeAfterAdvance(state, enemy, squad, true);
    for (const { point: origin, angle } of deployment) {
      const bearing = Math.atan2(front.y - origin.y, front.x - origin.x);
      const scout = fitsZone(boardModel, origin, angle, enemyZone) ? baseScout : 0;
      const modes = [{ budget: movement + scout, range, advanced: false },
        ...(assault || advanceCharge ? [{ budget: movement + scout + 6, range: assault, advanced: true }] : [])];
      const turns = heavy ? [0, -.65, .65, -1.3, 1.3, Math.PI] : [0, -.65, .65];
      const destinations = [{ position: origin, range, advanced: false }, ...modes.flatMap(mode => turns.flatMap(turn => [1, .55].map(scale => ({
        range: mode.range, advanced: mode.advanced, position: { x: origin.x + Math.cos(bearing + turn) * mode.budget * scale,
          y: origin.y + Math.sin(bearing + turn) * mode.budget * scale },
      }))))];
      for (const entry of destinations) {
        if (entry.position !== origin && !legal(entry.position, angle)) continue;
        const model = { ...boardModel, position: entry.position, angle };
        const sight = sightGeometry(state.layout, [], model, model.id);
        if (sight) positions.push({ unit, model, range: entry.range, sight, unplaced: !boardModel.position,
          count: boardModel.position ? 1 : multiplicities.get(key) ?? 1,
          shooting: entry.advanced ? weapons.filter(weapon => automaticWeaponAbilities(weapon)?.assault) : weapons,
          melee: !entry.advanced || advanceCharge ? melee : [] });
      }
    }
  }
  return positions;
}

export function deploymentChargeChance(gap: number) {
  const required = Math.ceil(gap - 1 - 1e-7);
  let outcomes = 0;
  for (let first = 1; first <= 6; first++) {
    outcomes += Math.max(0, Math.min(6, 7 + first - required));
  }
  return outcomes / 36;
}

function projectedDamage(state: Snapshot, positions: ReturnType<typeof firstTurnFiringPositions>,
    targets: Positioned[], estimate: DamageEstimate) {
  const byModel = new Map<string, { model: Positioned; shooting: number; charge: number }>();
  const lone = loneOperativeDistance(state, targets) ?? Infinity;
  const nearby = new Map<string, { entry: (typeof positions)[number]; distances: { target: Positioned; gap: number }[]; nearest: { target: Positioned; gap: number } }[]>();
  for (const entry of positions) {
    const distances = targets.map(target => ({ target, gap: baseDistance(entry.model, target) }));
    const nearest = distances.reduce((a, b) => a.gap <= b.gap ? a : b);
    if (nearest.gap > Math.max(entry.range, entry.melee.length ? 13 : 0) || nearest.gap < 1 - 1e-7) continue;
    const samples = nearby.get(entry.model.id) ?? [];
    samples.push({ entry, distances, nearest });
    nearby.set(entry.model.id, samples);
  }
  for (const samples of nearby.values()) {
    const nearestSamples = samples.sort((a, b) => a.nearest.gap - b.nearest.gap);
    const firingTarget = ({ entry, distances }: (typeof samples)[number]) => distances
      .filter(({ gap, target }) => gap <= Math.min(entry.range, lone) && visibleToShooter(state, entry.model, target, entry.sight))
      .sort((a, b) => a.gap - b.gap)[0];
    // A close position behind a ruin cannot rule out a shot from a more distant lane.
    const firingSample = nearestSamples.find(sample => sample.entry.range > 0 && firingTarget(sample));
    for (const { entry, distances, nearest } of new Set([...nearestSamples.slice(0, 12), ...(firingSample ? [firingSample] : [])])) {
      const target = firingTarget({ entry, distances, nearest });
      const modes = new Map<string | number, number>();
      if (target) entry.shooting.forEach((weapon, index) => {
        if (weapon.range! < target.gap) return;
        const mode = weapon.modeGroup ?? index;
        modes.set(mode, Math.max(modes.get(mode) ?? 0, estimate(state, entry.model, target.target, targets, weapon)));
      });
      const shooting = [...modes.values()].reduce((sum, value) => sum + value, 0);
      let charge = 0;
      const chance = entry.melee.length ? deploymentChargeChance(nearest.gap) : 0;
      if (chance > 0) {
        let main = 0;
        let extra = 0;
        for (const weapon of entry.melee) {
          const damage = estimate(state, entry.model, nearest.target, targets, weapon);
          if (hasExtraAttacks(weapon)) extra += damage;
          else main = Math.max(main, damage);
        }
        charge = (main + extra) * chance;
      }
      const current = byModel.get(entry.model.id);
      if (!current || (shooting + charge) * entry.count > current.shooting + current.charge) {
        byModel.set(entry.model.id, { model: entry.model, shooting: shooting * entry.count, charge: charge * entry.count });
      }
    }
  }
  const threats = [...byModel.values()].filter(model => model.shooting + model.charge > 0)
    .sort((a, b) => b.shooting + b.charge - a.shooting - a.charge);
  return { shooting: threats.reduce((sum, model) => sum + model.shooting, 0),
    charge: threats.reduce((sum, model) => sum + model.charge, 0), threats: threats.map(entry => entry.model) };
}

// Count every attack at maximum output, even when attacks would compete for the same activation.
// Unknown or extensible profiles never certify an exposed deployment as safe.
export function openDeploymentDamageBound(state: Snapshot, actor: Seat) {
  const opponent = actor === 1 ? 2 : 1;
  const roster = state.armies?.[opponent];
  if (!roster?.length || state.armyFactions?.[opponent] || state.rosterDetachments?.[opponent]?.length) return Infinity;
  const maximum = (value: number | string | null) => {
    if (typeof value === 'number') return value;
    const dice = /^(\d*)D(3|6)(?:\+(\d+))?$/i.exec(value ?? '');
    return dice ? Number(dice[1] || 1) * Number(dice[2]) + Number(dice[3] || 0) : Infinity;
  };
  let damage = 0;
  for (const unit of roster) for (const model of unit.models) {
    if (!model.weapons?.length || model.rules?.length || hasKeyword(model.keywords, 'GRENADES', 'DEADLY DEMISE') ||
        model.weapons.some(weapon => weapon.keywords.length > 0)) return Infinity;
    for (const weapon of model.weapons) damage += model.count * weapon.count * maximum(weapon.attacks) * maximum(weapon.damage);
  }
  return damage;
}

function objectiveCentre(objective: Layout['objectives'][number]) {
  const area = objectiveAreas(objective)[0];
  return objective.marker ?? (area?.length ? average(area) : undefined);
}

function deploymentCandidate(state: Snapshot, actor: Seat, unit: Model[], position: Point,
  angle: number, zone: Point[], models: Positioned[], modelsPerRow = Math.ceil(Math.sqrt(unit.length)),
  positions = gridPositions(unit, position, modelsPerRow, angle), tailored = false): Candidate | undefined {
  const members = unit.map((model, index) => ({ ...model, position: positions[index], angle }));
  if (members.some(model => !fitsBattlefield(model, model.position, angle))) return;
  if (tailored && !coherence(members)) return;
  const all = [...models, ...members];
  if (deploymentZoneIssue(state, actor, unitOf(unit[0]), all) ||
      members.some(model => overlapsAt(model, model.position, angle, all) ||
        validateTerrain(state.layout!, { ...model, position: null }, model.position, angle, []).length)) return;
  return { members, forward: members.some(model => !fitsZone(model, model.position, angle, zone)),
    action: { type: 'deployGrid', id: unit[0].id, position, angle, modelsPerRow,
      ...(tailored ? { placements: members.map(model => ({ id: model.id, position: model.position, angle })) } : {}) } };
}

function onRuin(state: Snapshot, model: Positioned) {
  return state.layout?.terrainAreas?.some(area => touchesZone(model, model.position, model.angle ?? 0, area)) ?? false;
}

function refineFormation(state: Snapshot, actor: Seat, seed: Candidate, unit: Model[], zone: Point[],
    occupied: Positioned[], cover: (model: Positioned) => number) {
  let members = seed.members;
  const centre = average(members.map(model => model.position));
  const score = (model: Positioned) => hides(model) ? Number(isHidden(state, model)) * 4 :
    cover(model) * 8 - Number(onRuin(state, model)) * 8;
  const sequence = unit.map((_, index) => index).sort((a, b) => Number(hides(unit[a])) - Number(hides(unit[b])));
  for (const step of [1, .5, 1.5, .15]) for (const i of sequence) {
    const current = members[i];
    let best = score(current) - distance(current.position, centre) * .001;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) {
      const position = { ...current.position, x: current.position.x + dx * step, y: current.position.y + dy * step };
      const moved = { ...current, position };
      const value = score(moved) - distance(moved.position, centre) * .001;
      if (value <= best) continue;
      const updated = members.map((model, index) => index === i ? moved : model);
      const option = deploymentCandidate(state, actor, unit, seed.action.position, seed.action.angle ?? 0, zone,
        occupied, seed.action.modelsPerRow, updated.map(model => model.position), true);
      if (!option) continue;
      best = value;
      members = option.members;
    }
  }
  if (members === seed.members) return;
  return deploymentCandidate(state, actor, unit, seed.action.position, seed.action.angle ?? 0, zone, occupied,
    seed.action.modelsPerRow, members.map(model => model.position), true);
}

function forwardPositions(layout: Layout) {
  const seen = new Map<string, Point>();
  const offsets = [0, 1.5, 3, 5, 7.5, 10];
  for (const objective of layout.objectives) {
    const point = objectiveCentre(objective);
    if (!point) continue;
    for (const range of offsets) for (let index = 0; index < (range ? 8 : 1); index++) {
      const angle = index * Math.PI / 4;
      const option = { x: point.x + Math.cos(angle) * range, y: point.y + Math.sin(angle) * range };
      if (option.x > 0 && option.x < 60 && option.y > 0 && option.y < 44) seen.set(positionKey(option), option);
    }
  }
  for (const area of layout.terrainAreas ?? []) {
    const point = average(area);
    seen.set(positionKey(point), point);
  }
  return [...seen.values()];
}

export function coverPositions(layout: Layout, danger: Point, depth: number) {
  return (layout.terrainAreas ?? []).flatMap(area => {
    const middle = average(area);
    const bearing = Math.atan2(middle.y - danger.y, middle.x - danger.x);
    const rear = [...area].sort((a, b) => distance(a, danger) - distance(b, danger)).slice(-2);
    const back = average(rear);
    const x = Math.cos(bearing), y = Math.sin(bearing);
    return [middle, ...[-2, 0, 2].map(offset => ({
      x: back.x + depth * x - offset * y, y: back.y + depth * y + offset * x,
    }))];
  });
}

// Keep stable shooter profiles in the lifetime of a single read-only decision.
export function rangedThreatEvaluator(state: Snapshot, opponents: Positioned[], broad = true) {
  const profiles = new Map<Positioned, { range: number; advanceRange: number; move: number } | null>();
  return (candidate: Pick<Candidate, 'members'>, models: Model[]) => {
    const seen = [...models, ...candidate.members];
    const view = { ...state, models: seen };
    const lone = loneOperativeDistance(view, candidate.members) ?? Infinity;
    const shooters = opponents.flatMap(model => {
      if (!profiles.has(model)) {
        const guns = (boardModelProfile(state, model)?.weapons ?? []).filter(weapon => weapon.range !== null);
        profiles.set(model, guns.length ? {
          range: Math.max(...guns.map(weapon => weapon.range!)),
          advanceRange: Math.max(0, ...guns.filter(weapon =>
            automaticWeaponAbilities(weapon)?.assault).map(weapon => weapon.range!)),
          move: movementCharacteristic(state, model),
        } : null);
      }
      const profile = profiles.get(model);
      if (!profile) return [];
      const range = Math.min(lone, profile.range);
      const advanceRange = Math.min(lone, profile.advanceRange);
      const move = profile.move;
      const gap = Math.min(...candidate.members.map(target =>
        distance(model.position, target.position) - radius(model) - radius(target)));
      return gap <= Math.max(range + move, advanceRange ? advanceRange + move + 6 : 0)
        ? [{ model, gap, move, range, advanceRange }] : [];
    }).sort((a, b) => a.gap - a.range - (b.gap - b.range)).slice(0, broad ? 5 : 3);
    let direct = 0, afterMove = 0;
    for (const { model, gap, move, range, advanceRange } of shooters) {
      const geometry = sightGeometry(state.layout, seen, model, model.id);
      if (gap <= range && candidate.members.some(target => baseDistance(model, target) <= range &&
        visibleToShooter(view, model, target, geometry))) {
        direct++;
        continue;
      }
      const target = candidate.members.reduce((closest, member) =>
        baseDistance(model, member) < baseDistance(model, closest) ? member : closest);
      const bearing = Math.atan2(target.position.y - model.position.y, target.position.x - model.position.x);
      const modes = [{ budget: move, weaponRange: range }, ...(advanceRange ?
        [{ budget: move + 6, weaponRange: advanceRange }] : [])];
      const angles = broad ? [0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2] : [0, Math.PI / 4, -Math.PI / 4];
      const exposed = modes.some(({ budget, weaponRange }) => angles.some(delta => (broad ? [1, .55] : [1]).some(scale => {
        const step = Math.min(budget * scale, Math.max(0, distance(model.position, target.position) - radius(model) - radius(target) - 2));
        if (step < .1) return false;
        const position = { ...model.position, x: model.position.x + Math.cos(bearing + delta) * step,
          y: model.position.y + Math.sin(bearing + delta) * step };
        if (!fitsBattlefield(model, position, model.angle ?? 0) || overlapsAt(model, position, model.angle ?? 0, seen) ||
            enemyWithin(model, position, model.angle ?? 0, seen, 1) ||
            validateTerrain(state.layout!, model, position, model.angle ?? 0, []).length) return false;
        const moved = { ...model, position };
        const projected = { ...view, models: seen.map(piece => piece.id === model.id ? moved : piece) };
        const projectedGeometry = sightGeometry(state.layout, projected.models, moved, moved.id);
        return candidate.members.some(member => baseDistance(moved, member) <= weaponRange &&
          visibleToShooter(projected, moved, member, projectedGeometry));
      })));
      if (exposed) afterMove++;
    }
    return { direct, afterMove };
  };
}

export function rangedThreat(state: Snapshot, candidate: Pick<Candidate, 'members'>, opponents: Positioned[],
  models: Model[], broad = true) {
  return rangedThreatEvaluator(state, opponents, broad)(candidate, models);
}

function deploymentRank(state: Snapshot, candidate: Candidate,
  home: Layout['objectives'][number] | undefined, guard: boolean, advanceRole: boolean,
  coverage: { friendly: number; rival: number; pressure: number }[], assigned?: number) {
  const layout = state.layout!;
  const objectives = layout.objectives.map((objective, index) => {
    const gap = Math.min(...candidate.members.map(model => distanceToObjective(model, objective)));
    const range = objectiveAreas(objective).length ? 1e-6 : 3;
    const { friendly, rival, pressure } = coverage[index];
    const added = candidate.members.reduce((oc, model) =>
      oc + (!model.battleShocked && distanceToObjective(model, objective) <= range ? model.oc : 0), 0);
    const secures = friendly <= rival && friendly > 0 && friendly + added > rival;
    const reinforces = friendly > rival && friendly <= pressure && added > 0;
    const redundant = friendly > rival && !reinforces && !(guard && objective === home);
    const approach = Math.max(0, gap - range);
    return { objective, approach, secures, reinforces, redundant,
      score: (objective === home && guard ? 12 : objective.name.startsWith('Домашняя цель') ? 3 : 8)
        + (objective === home && advanceRole ? -12 : 0)
        - approach * 1.4 - Number(redundant) * 9 + Number(secures) * 3 + Number(reinforces) * 1.5 };
  }).sort((a, b) => b.score - a.score);
  const target = assigned === undefined ? objectives[0] : objectives.find(option => option.objective === layout.objectives[assigned]);
  const hidingModels = candidate.members.filter(hides);
  const hiddenCount = hidingModels.filter(model => isHidden(state, model)).length;
  const hidden = hidingModels.length > 0 && hiddenCount === hidingModels.length;
  const duplicate = objectives.some(option => option.redundant && option.approach <= 1e-6);
  return { target, hidden, hiddenCount, hidingCount: hidingModels.length, positional: (target?.score ?? 0) +
    12 * hiddenCount / candidate.members.length + Number(hidden) * 12 - Number(duplicate) * 3 };
}

function exitProgress(state: Snapshot, members: Positioned[], target: Point, occupied: Positioned[]) {
  const anchor = members.reduce((nearest, model) =>
    distance(model.position, target) < distance(nearest.position, target) ? model : nearest);
  const budget = Math.min(...members.map(model => movementCharacteristic(state, model)));
  const bearing = Math.atan2(target.y - anchor.position.y, target.x - anchor.position.x);
  const original = distance(anchor.position, target);
  const maximum = Math.min(budget, original);
  return Math.max(0, ...[0, Math.PI / 4, -Math.PI / 4, Math.PI / 2, -Math.PI / 2].flatMap(delta =>
    [maximum, maximum / 2, Math.min(1.5, maximum)].map(step => {
      const dx = Math.cos(bearing + delta) * step, dy = Math.sin(bearing + delta) * step;
      const progress = original - distance({ x: anchor.position.x + dx, y: anchor.position.y + dy }, target);
      return progress > 0 && members.every(model => {
        const position = { ...model.position, x: model.position.x + dx, y: model.position.y + dy };
        return fitsBattlefield(model, position, model.angle ?? 0) && !overlapsAt(model, position, model.angle ?? 0, occupied) &&
          !validateTerrain(state.layout!, model, position, model.angle ?? 0, []).length;
      }) ? progress : 0;
    })));
}

function responseOpportunity(state: Snapshot, candidate: Candidate, objective: Layout['objectives'][number],
    field: Positioned[], threats: Positioned[], estimate: DamageEstimate, roles: ReturnType<typeof rosterRoles>) {
  const members = candidate.members;
  const lead = members[0];
  const point = objectiveCentre(objective);
  if (!point) return;
  const budget = Math.min(...members.map(model => movementCharacteristic(state, model)));
  const bearing = Math.atan2(point.y - lead.position.y, point.x - lead.position.x);
  const opponents = field.filter(model => model.owner !== lead.owner);
  const enemyScenarios = [...opponents, ...threats.slice(0, 6)];
  const enemies = enemyScenarios.sort((a, b) => distance(lead.position, a.position) - distance(lead.position, b.position)).slice(0, 8);
  const cargo = (state.setup?.formations?.[lead.owner]?.passengers ?? []).filter(entry => entry.transport === lead.id)
    .map(entry => (state.models ?? []).filter(model => unitOf(model) === lead.owner + '-' + entry.unit && model.wounds > 0));
  const gap = (group: Positioned[]) => Math.min(...group.map(model => distanceToObjective(model, objective)));
  const initialGap = gap(members);
  const moves = [members, ...[0, -.6, .6, -1.15, 1.15].flatMap(delta => [1, .5].flatMap(scale => {
    const dx = Math.cos(bearing + delta) * budget * scale, dy = Math.sin(bearing + delta) * budget * scale;
    const moved = members.map(model => ({ ...model, position: { ...model.position, x: model.position.x + dx, y: model.position.y + dy } }));
    return moved.every((model, index) => fitsBattlefield(model, model.position, model.angle ?? 0) &&
      !overlapsAt(model, model.position, model.angle ?? 0, field) && !enemyWithin(model, model.position, model.angle ?? 0, field, 1) &&
      !normalMoveCrossesEnemy(state, members[index], model.position, model.angle ?? 0) &&
      !validateTerrain(state.layout!, members[index], model.position, model.angle ?? 0, []).length) ? [moved] : [];
  }))];
  const landing = (carrier: Positioned, passengers: Model[], occupied: Positioned[]) => {
    const headings = [0, -.65, .65, -1.2, 1.2, Math.PI].map(delta => bearing + delta);
    for (const heading of headings) for (const margin of [.8, 1.5]) for (const width of [Math.ceil(Math.sqrt(passengers.length)), passengers.length]) {
      const reach = radius(carrier) * .75 + margin;
      const anchor = { x: carrier.position.x + Math.cos(heading) * reach, y: carrier.position.y + Math.sin(heading) * reach };
      const angle = (heading * 180 / Math.PI + 360) % 360;
      const positions = gridPositions(passengers, anchor, width, angle);
      const placed = passengers.map((model, index) => ({ ...model, position: positions[index], angle }));
      if (coherence(placed) && placed.every(model => fitsBattlefield(model, model.position, angle) &&
        !overlapsAt(model, model.position, angle, occupied) && !disembarkIssues(model, model.position, angle, carrier, 'rapid', occupied).length &&
        !validateTerrain(state.layout!, model, model.position, angle, []).length)) return placed;
    }
    return [];
  };
  const attackValue = (group: Positioned[], enemy: Positioned, occupied: Positioned[], canCharge: boolean) => {
    const enemyUnit = unitOf(enemy);
    const targets = [enemy, ...opponents.filter(model => unitOf(model) === enemyUnit && model.id !== enemy.id)];
    const wounds = (state.models ?? []).filter(model => unitOf(model) === enemyUnit).reduce((sum, model) => sum + model.wounds, 0);
    let damage = 0;
    for (const attacker of group) {
      const distance = baseDistance(attacker, enemy);
      const weapons = boardModelProfile(state, attacker)?.weapons ?? [];
      const ranged = weapons.filter(weapon => weapon.range !== null && weapon.range >= distance);
      if (ranged.length && distance <= (loneOperativeDistance(state, targets) ?? Infinity) &&
          visibleToShooter(state, attacker, enemy, sightGeometry(state.layout, occupied, attacker, attacker.id))) {
        const modes = new Map<string | number, number>();
        ranged.forEach((weapon, index) => {
          const mode = weapon.modeGroup ?? index;
          modes.set(mode, Math.max(modes.get(mode) ?? 0, estimate(state, attacker, enemy, targets, weapon)));
        });
        damage += [...modes.values()].reduce((sum, value) => sum + value, 0);
      }
      if (canCharge && distance <= 13) {
        const melee = weapons.filter(weapon => weapon.range === null);
        const main = Math.max(0, ...melee.filter(weapon => !hasExtraAttacks(weapon)).map(weapon => estimate(state, attacker, enemy, targets, weapon)));
        const extra = melee.filter(hasExtraAttacks).reduce((sum, weapon) => sum + estimate(state, attacker, enemy, targets, weapon), 0);
        damage += (main + extra) * deploymentChargeChance(distance);
      }
    }
    return Math.min(1, damage / Math.max(1, wounds)) * (roles.get(enemyUnit)?.points ?? 100);
  };
  return moves.map(moved => {
    const occupied = [...field, ...moved];
    const passengers = cargo.filter(group => group.length).flatMap(group => {
      const placed = landing(moved[0], group, occupied);
      occupied.push(...placed);
      return placed;
    });
    const approached = gap([...moved, ...passengers]);
    const progress = Math.max(0, initialGap - approached);
    const attack = Math.max(0, ...enemies.map(enemy => Math.min(roles.get(unitOf(enemy))?.points ?? 100,
      attackValue(moved, enemy, occupied, true) + attackValue(passengers, enemy, occupied, false))));
    const missionValue = Math.max(0, 2 * budget - approached) * 2 + progress * 2;
    return { value: attack + missionValue, progress, attackValue: attack, passengers: passengers.length };
  }).sort((a, b) => b.value - a.value)[0];
}

export function deploymentOptions(state: Snapshot, actor: Seat, defendHome = false, attackPressure = 0,
    tasks?: DeploymentTasks, estimate?: DamageEstimate, aggressive = false): RatedDeployment[] {
  const weights = !trainingSeat || trainingSeat === String(actor) ? configuredWeights : deploymentWeights.current;
  const setup = state.setup;
  const zone = state.layout?.zones?.[actor === setup?.defender ? 'defender' : 'attacker'];
  const formation = setup?.formations?.[actor];
  if (!zone?.length || !setup?.deployment || !formation) return [];
  const available = new Map<string, Model[]>();
  for (const model of state.models ?? []) {
    const key = unitOf(model), index = Number(model.id.split('-')[1]);
    if (model.owner !== actor || model.position || model.wounds <= 0 || setup.deployment.completed.includes(key) ||
        formation.reserves.includes(index) || formation.deepStrike?.includes(index) ||
        formation.passengers.some(passenger => passenger.unit === index)) continue;
    const group = available.get(key) ?? [];
    group.push(model);
    available.set(key, group);
  }
  const onBoard = (state.models ?? []).filter((model): model is Positioned => !!model.position && model.wounds > 0);
  const opponents = onBoard.filter(model => model.owner !== actor);
  const damageBound = openDeploymentDamageBound(state, actor);
  const enemyZone = state.layout!.zones?.[actor === setup.defender ? 'attacker' : 'defender'];
  const firingPositions = enemyZone?.length ? firstTurnFiringPositions(state, actor, enemyZone, zone, onBoard, !!estimate) : [];
  const fireCache = new Map<string, Set<string>>();
  const projectedShooters = (model: Positioned) => {
    const key = `${model.id}:${positionKey(model.position)}:${model.angle ?? 0}`;
    const cached = fireCache.get(key);
    if (cached) return cached;
    const units = new Set<string>();
    for (const entry of firingPositions) {
      if (!units.has(entry.unit) && baseDistance(entry.model, model) <= entry.range &&
          visibleToShooter(state, entry.model, model, entry.sight)) units.add(entry.unit);
    }
    fireCache.set(key, units);
    return units;
  };
  const enemySide = opponents.length ? average(opponents.map(model => model.position)) :
    enemyZone?.length ? average(enemyZone) : { x: 30, y: 22 };
  const probePoints = [enemySide, ...(enemyZone ?? []).map(vertex => ({
    x: .75 * vertex.x + .25 * enemySide.x, y: .75 * vertex.y + .25 * enemySide.y,
  }))];
  const enemyModel = opponents[0] ?? state.models?.find(model => model.owner !== actor && model.wounds > 0);
  const shelterSight = enemyModel ? probePoints.flatMap(position => {
    const probe = { ...enemyModel, position };
    const sight = sightGeometry(state.layout, [], probe, probe.id);
    return sight ? [sight] : [];
  }) : [];
  const actualSight = opponents.flatMap(model => {
    const range = Math.max(0, ...(boardModelProfile(state, model)?.weapons ?? []).map(weapon => weapon.range ?? 0));
    if (!range) return [];
    const sight = sightGeometry(state.layout, [], model, model.id);
    return sight ? [{ model, reach: range + movementCharacteristic(state, model) + 6, sight }] : [];
  });
  const coverCache = new Map<string, number>();
  const cover = (model: Positioned) => {
    const key = `${model.id}:${positionKey(model.position)}:${model.angle ?? 0}`;
    const cached = coverCache.get(key);
    if (cached !== undefined) return cached;
    const views = [...actualSight.filter(enemy => baseDistance(enemy.model, model) <= enemy.reach).map(enemy => enemy.sight), ...shelterSight];
    const result = views.length ? views.filter(sight => !sight.rayToModel(model)).length / views.length : 0;
    coverCache.set(key, result);
    return result;
  };
  const coverage = state.layout!.objectives.map(objective => {
    const range = objectiveAreas(objective).length ? 1e-6 : 3;
    let friendly = 0, rival = 0, pressure = 0;
    for (const model of onBoard) {
      if (model.battleShocked || model.oc <= 0) continue;
      const gap = distanceToObjective(model, objective);
      if (model.owner === actor && gap <= range) friendly += model.oc;
      if (model.owner !== actor) {
        if (gap <= range) rival += model.oc;
        if (gap <= range + movementCharacteristic(state, model)) pressure += model.oc;
      }
    }
    return { friendly, rival, pressure };
  });
  const centre = average(zone);
  const minX = Math.min(...zone.map(p => p.x)), minY = Math.min(...zone.map(p => p.y));
  const maxX = Math.max(...zone.map(p => p.x)), maxY = Math.max(...zone.map(p => p.y));
  const grid = [centre, ...Array.from({ length: Math.floor((maxX - minX) / 1.5) + 1 }, (_, col) =>
    Array.from({ length: Math.floor((maxY - minY) / 1.5) + 1 }, (_, row) => ({
      x: minX + col * 1.5, y: minY + row * 1.5,
    }))).flat()];
  const outward = { x: Math.abs(centre.x - 30) > Math.abs(centre.y - 22) ? (centre.x < 30 ? 0 : 60) : centre.x,
    y: Math.abs(centre.x - 30) <= Math.abs(centre.y - 22) ? (centre.y < 22 ? 0 : 44) : centre.y };
  grid.sort((a, b) => distance(a, outward) - distance(b, outward));
  const units = [...available.values()].map(models => models.sort((a, b) => radius(b) - radius(a)));
  const roles = rosterRoles(state);
  const objectives = state.layout!.objectives;
  const nearestObjective = (group: Positioned[]) => objectives.reduce((best, objective, index) => {
    const gap = Math.min(...group.map(model => distanceToObjective(model, objective)));
    return gap < best.gap ? { index, gap } : best;
  }, { index: -1, gap: Infinity }).index;
  const claimedForward = new Map<number, Set<string>>();
  for (const model of onBoard.filter(model => model.owner === actor && roles.get(unitOf(model))?.action)) {
    const index = nearestObjective([model]);
    if (index < 0 || distanceToObjective(model, objectives[index]) > 5) continue;
    const units = claimedForward.get(index) ?? new Set<string>();
    units.add(unitOf(model));
    claimedForward.set(index, units);
  }
  const home = state.layout!.objectives.find(objective => objective.name.startsWith(
    'Домашняя цель ' + (setup.defender === actor ? 'защитника' : 'атакующего')));
  const homeRange = home && objectiveAreas(home).length ? 1e-6 : 3;
  const homeCovered = home && onBoard.some(model => {
    if (model.owner !== actor || model.oc <= 0 || distanceToObjective(model, home) > homeRange) return false;
    const role = roles.get(unitOf(model));
    return role?.support || role?.action || !role?.melee && (role?.points ?? 125) < 140;
  });
  const guardCost = (unit: Model[]) => {
    const role = roles.get(unitOf(unit[0]));
    return (role?.points ?? 125) - (role?.support ? 55 : 0) + (role?.melee && !role.action ? 55 : 0);
  };
  const guards = units.filter(unit => unit.some(model => model.oc > 0)).sort((a, b) => guardCost(a) - guardCost(b));
  const preferredGuard = !homeCovered && (defendHome || guards[0] && roles.get(unitOf(guards[0][0]))?.support) ? guards[0] : undefined;
  const space = (unit: Model[]) => radius(unit[0]) * Math.sqrt(unit.length);
  // Give infantry first choice of Hidden terrain before large bases occupy its approaches.
  units.sort((a, b) => (tasks ? Number(b.some(hides)) - Number(a.some(hides)) : 0) || space(b) - space(a));
  const options: RatedDeployment[] = [];
  const order = (a: RatedDeployment, b: RatedDeployment) =>
    Number(!!a.pressure) - Number(!!b.pressure) ||
    (a.pressure && b.pressure ? compareAggressiveDeployment(a.pressure, b.pressure) : 0) ||
    b.protection - a.protection || b.score - a.score;
  for (const unit of units) {
    const task = tasks?.get(unitOf(unit[0]));
    const role = roles.get(unitOf(unit[0]));
    const infiltrates = hasInfiltrators(state, unit);
    const bodyguards = unit.filter(hides);
    const exposed = unit.filter(model => !hides(model));
    const canHide = bodyguards.length > 0;
    const largeTarget = unit.some(model => hasKeyword(model.keywords, 'MONSTER', 'VEHICLE'));
    const angles = unit.some(model => model.shape !== 'round') ? [0, 90, 30, 60, 120, 150] : unit.length >= 4 ? [0, 90] : [0];
    const columns = Math.ceil(Math.sqrt(unit.length));
    const candidates: Candidate[] = [];
    for (const position of grid) {
      for (const angle of angles) {
        const option = deploymentCandidate(state, actor, unit, position, angle, zone, onBoard);
        if (option && !option.forward) candidates.push(option);
      }
      if (candidates.length >= (infiltrates ? 6 : largeTarget ? 44 : 12)) break;
    }
    if (exposed.length) {
      const before = candidates.length;
      for (const position of grid) {
        for (const angle of angles) {
          const option = deploymentCandidate(state, actor, unit, position, angle, zone, onBoard);
          if (option && !option.forward && option.members.filter(model => !hides(model)).every(model => !onRuin(state, model))) {
            candidates.push(option);
          }
        }
        if (candidates.length >= before + 12) break;
      }
      if (unit.length === 1 && candidates.length === before) {
        // Large bases can fit in pockets between a ruin footprint and the deployment edge.
        for (const position of grid) {
          for (const x of [-.5, 0, .5]) for (const y of [-.5, 0, .5]) for (const angle of angles) {
            if (!x && !y) continue;
            const option = deploymentCandidate(state, actor, unit, { x: position.x + x, y: position.y + y }, angle, zone, onBoard);
            if (option && !option.forward && !onRuin(state, option.members[0])) candidates.push(option);
          }
          if (candidates.length >= before + 12) break;
        }
      }
    }
    if (task?.objective !== undefined || role?.melee || coverage.some(({ friendly, rival }) => friendly > rival)) {
      for (const objective of task?.objective === undefined ? objectives : objectives.slice(task.objective, task.objective + 1)) {
        const point = objectiveCentre(objective);
        if (!point) continue;
        const approaches = [...grid].sort((a, b) => distance(a, point) - distance(b, point));
        let added = 0;
        for (const position of approaches) {
          for (const angle of angles) {
            for (const width of new Set([columns, role?.melee ? Math.max(2, Math.floor(Math.sqrt(unit.length))) : columns])) {
              const option = deploymentCandidate(state, actor, unit, position, angle, zone, onBoard, width);
              if (option && !option.forward) {
                candidates.push(option);
                added++;
              }
            }
          }
          if (added >= (task ? 18 : role?.melee ? 8 : 2)) break;
        }
      }
    }
    if (canHide) {
      for (const area of state.layout!.terrainAreas ?? []) {
        const position = average(area);
        if (!infiltrates && ![position, ...area].some(point => touchesZone(unit[0], point, 0, zone))) continue;
        const offsets = [position, ...area.flatMap(point => [.25, .45].map(scale =>
          ({ x: position.x + (point.x - position.x) * scale, y: position.y + (point.y - position.y) * scale })))];
        const widths = unit.length >= 5 ? [...new Set([2, columns, columns + 1, columns + 2, unit.length])] : [columns];
        for (const anchor of offsets) for (const angle of angles) {
          for (const width of widths) {
            const option = deploymentCandidate(state, actor, unit, anchor, angle, zone, onBoard, width);
            if (option && (infiltrates || !option.forward)) candidates.push(option);
          }
        }
        if (!exposed.length && unit.length > 1) {
          const minX = Math.min(...area.map(point => point.x)), maxX = Math.max(...area.map(point => point.x));
          const minY = Math.min(...area.map(point => point.y)), maxY = Math.max(...area.map(point => point.y));
          const anchors = [];
          for (let x = minX + .5; x <= maxX; x += .75) for (let y = minY + .5; y <= maxY; y += .75) {
            const anchor = { x, y };
            if (fitsZone(unit[0], anchor, 0, zone) && isHidden(state, { ...unit[0], position: anchor })) anchors.push(anchor);
          }
          const goal = task?.objective === undefined ? enemySide : objectiveCentre(objectives[task.objective]) ?? enemySide;
          let hiddenOptions = 0;
          for (const anchor of anchors.sort((a, b) => distance(a, goal) - distance(b, goal))) {
            for (const angle of [0, 45, 90, 135, 180, 225, 270, 315]) for (const width of widths) {
              if (!gridPositions(unit, anchor, width, angle).every((position, index) =>
                isHidden(state, { ...unit[index], position, angle }))) continue;
              const option = deploymentCandidate(state, actor, unit, anchor, angle, zone, onBoard, width, undefined, true);
              if (option && !option.forward) {
                candidates.push(option);
                hiddenOptions++;
              }
            }
            if (hiddenOptions >= 4) break;
          }
        }
        if (exposed.length === 1) {
          const rear = Math.atan2(position.y - enemySide.y, position.x - enemySide.x);
          const leader = exposed[0];
          for (const direction of [rear, rear - Math.PI / 4, rear + Math.PI / 4]) {
            const angle = ((direction * 180 / Math.PI + 90) % 360 + 360) % 360;
            const deploymentAnchors = [position, ...area, ...offsets].flatMap(point => [point,
              { x: point.x + .5, y: point.y }, { x: point.x - .5, y: point.y },
              { x: point.x, y: point.y + .5 }, { x: point.x, y: point.y - .5 }]);
            for (const anchor of deploymentAnchors) {
              for (const columns of [2, 3, Math.ceil(bodyguards.length / 2)]) {
                const positions = gridPositions(bodyguards, anchor, columns, angle);
                if (!bodyguards.every((model, index) => isHidden(state, { ...model, position: positions[index], angle }))) continue;
                const back = positions.reduce((a, b) =>
                  (b.x - a.x) * Math.cos(direction) + (b.y - a.y) * Math.sin(direction) > 0 ? b : a);
                for (const [gap, side] of [[0, 0], [.5, 0], [1, 0], [0, .8], [0, -.8], [.5, .8], [.5, -.8]]) {
                  const spacing = (Math.max(leader.width, leader.length) +
                    Math.max(...bodyguards.map(model => Math.max(model.width, model.length)))) / 50.8 + gap;
                  const point = { x: back.x + Math.cos(direction) * spacing - Math.sin(direction) * side,
                    y: back.y + Math.sin(direction) * spacing + Math.cos(direction) * side };
                  if (onRuin(state, { ...leader, position: point, angle })) continue;
                  const allPositions = unit.map(model => model === leader ? point : positions[bodyguards.indexOf(model)]);
                  const option = deploymentCandidate(state, actor, unit, anchor, angle, zone, onBoard, columns, allPositions, true);
                  if (option) candidates.push(option);
                }
              }
            }
          }
        }
      }
    }
    const shelter = coverPositions(state.layout!, enemySide, radius(unit[0]) + .35)
      .filter(position => angles.some(angle => fitsZone(unit[0], position, angle, zone)));
    for (const position of shelter) for (const angle of angles) {
      for (const width of new Set([columns, Math.max(1, Math.round(Math.sqrt(unit.length)))])) {
        const option = deploymentCandidate(state, actor, unit, position, angle, zone, onBoard, width);
        if (option && !option.forward) candidates.push(option);
      }
    }
    if (infiltrates) {
      for (const position of forwardPositions(state.layout!)) for (const angle of angles) {
        const option = deploymentCandidate(state, actor, unit, position, angle, zone, onBoard);
        if (option && option.forward) candidates.push(option);
      }
    }
    const guard = tasks ? !!task?.home : unit === preferredGuard;
    if (guard && home) {
      const point = objectiveCentre(home);
      if (point) for (const position of [point, ...grid.filter(position => distance(position, point) <= 5)]) {
        for (const angle of angles) {
          const option = deploymentCandidate(state, actor, unit, position, angle, zone, onBoard);
          if (option && !option.forward) candidates.push(option);
        }
      }
    }
    if (unit.length > 1) {
      const bestSeeds = candidates.map(candidate => ({ candidate,
        value: candidate.members.reduce((sum, model) => sum + (hides(model) ? Number(isHidden(state, model)) :
          (onRuin(state, model) ? -1 : cover(model) * 2)), 0),
      })).sort((a, b) => b.value - a.value);
      const distinct = new Set<string>();
      for (const { candidate } of bestSeeds) {
        const key = positionKey(candidate.action.position);
        if (distinct.has(key)) continue;
        distinct.add(key);
        const refined = refineFormation(state, actor, candidate, unit, zone, onBoard, cover);
        if (refined) candidates.push(refined);
        if (distinct.size >= weights.formations) break;
      }
    }
    const scoringPrimary = state.missions?.players?.[actor]?.primary ?? state.layout?.missionPair?.[actor - 1];
    const actionPrimary = ['Sabotage', 'Secure Asset', 'Vanguard Operation'].includes(scoringPrimary ?? '');
    const assigned = task?.objective === undefined ? undefined : objectives[task.objective];
    const controls = (candidate: Candidate, objective: (typeof objectives)[number]) => candidate.members.some(model =>
      model.oc > 0 && distanceToObjective(model, objective) <= (objectiveAreas(objective).length ? 1e-6 : 3));
    const matching = candidates.filter(candidate => !task || (task.home
      ? !assigned || candidate.members.some(model => distanceToObjective(model, assigned) <= 6)
      : !home || !controls(candidate, home) || !!assigned && controls(candidate, assigned) ||
        !candidate.forward && candidate.members.every(model => isHidden(state, model))));
    const ranked = matching.map(candidate => {
      const rank = deploymentRank(state, candidate, home, guard, !!role?.melee && !role.action && !guard, coverage, task?.objective);
      const actionBonus = !task && actionPrimary && role?.action && !guard ?
        Math.max(0, 14 - Math.min(...state.layout!.objectives.flatMap(objective => objective === home ? [] :
          candidate.members.map(model => distanceToObjective(model, objective)))) * 1.2) : 0;
      return { candidate, ...rank, positional: rank.positional + actionBonus };
    })
      .sort((a, b) => b.positional - a.positional);
    const evaluated = infiltrates ? [...new Set([
      ...ranked.slice(0, 10),
      ...ranked.filter(option => !option.candidate.forward).slice(0, 3),
      ...state.layout!.objectives.flatMap(objective => ranked.filter(option => option.target?.objective === objective).slice(0, 1)),
    ])] : [...new Set([
      ...ranked.slice(0, largeTarget ? 20 : role?.melee ? 12 : 5),
      ...ranked.filter(option => option.hidden).slice(0, 5),
      ...ranked.filter(option => option.candidate.action.placements).slice(0, 12),
      ...ranked.filter(option => option.candidate.members.filter(model => !hides(model)).every(model => !onRuin(state, model))).slice(0, 6),
      ...(unit.length === 1 && exposed.length ? ranked.filter(option => !onRuin(state, option.candidate.members[0]))
        .sort((a, b) => projectedShooters(a.candidate.members[0]).size - projectedShooters(b.candidate.members[0]).size ||
          cover(b.candidate.members[0]) - cover(a.candidate.members[0])).slice(0, 8) : []),
      ...(role?.melee ? state.layout!.objectives.flatMap(objective =>
        ranked.filter(option => option.target?.objective === objective).slice(0, 2)) : []),
      ...angles.flatMap(angle => ranked.filter(option => option.candidate.action.angle === angle &&
        shelter.includes(option.candidate.action.position)).slice(0, 3)),
    ])];
    const tradeShortlist = estimate && evaluated.length > 18 ? [...new Set([
      ...(aggressive && !guard ? [...evaluated].sort((a, b) => distance(a.candidate.action.position, enemySide) - distance(b.candidate.action.position, enemySide)).slice(0, 6) : []),
      ...evaluated.slice(0, 10),
      ...evaluated.filter(option => option.hidden).slice(0, 4),
      ...evaluated.filter(option => option.candidate.members.every(model => hides(model) || !onRuin(state, model))).slice(0, 4),
    ])] : evaluated;
    const evaluateRisk = rangedThreatEvaluator(state, opponents);
    for (const { candidate, target, hidden, hiddenCount, hidingCount, positional } of tradeShortlist) {
      const risk = evaluateRisk(candidate, onBoard);
      const damage = estimate && projectedDamage(state, firingPositions, candidate.members, estimate);
      const response = !aggressive && damage && target && estimate ? responseOpportunity(state, candidate, target.objective,
        onBoard, damage.threats, estimate, roles) : undefined;
      const point = target && objectiveCentre(target.objective);
      const needsExit = !guard && !infiltrates && (largeTarget || !!role?.melee || !!role && !role.action && unit.length >= 4);
      const progress = needsExit && point ? exitProgress(state, candidate.members, point, onBoard) : 0;
      const pressure = attackPressure && !guard && role && !role.action && !role.control && !role.support;
      const targetPositions = opponents.filter(model => role && role.matchup[targetClass([model])] >= role.matchup[role.specialist] * .6)
        .map(model => model.position);
      const attackLane = pressure ? (targetPositions.length ? targetPositions : [enemySide]).reduce((nearest, position) =>
        distance(candidate.members[0].position, nearest) < distance(candidate.members[0].position, position) ? nearest : position) : undefined;
      const attackExit = attackLane ? exitProgress(state, candidate.members, attackLane, onBoard) : 0;
      const aggressivePosition = aggressive && attackLane && damage ? {
        lossShare: Math.max(risk.direct ? .36 : risk.afterMove ? .22 : 0,
          (damage.shooting + damage.charge) / Math.max(1, candidate.members.reduce((sum, member) => sum + member.wounds, 0))),
        front: Math.min(...candidate.members.map(model => distance(model.position, attackLane))), exit: attackExit,
      } : undefined;
      const preparation = attackLane && attackExit > 0 ? attackPressure *
        Math.min(6, attackExit * 1.25 + Math.max(0, 24 - distance(candidate.members[0].position, attackLane)) * .3) : 0;
      const onHome = !!home && candidate.members.some(model => model.oc > 0 && distanceToObjective(model, home) <= homeRange);
      const wastedHome = !guard && onHome && ((role?.points ?? 0) >= 140 || !!role?.melee && !role.action);
      const formation = unit.length < 3 ? 0 : Math.max(...candidate.members.map(model =>
        distance(model.position, candidate.members[0].position))) / Math.sqrt(unit.length);
      const needsShelter = candidate.members.filter(model => !hides(model));
      const shelterTargets = needsShelter.length && hidden ? needsShelter : candidate.members;
      const onFootprint = shelterTargets.some(model => onRuin(state, model));
      const leaderCover = needsShelter.length ? Math.min(...needsShelter.map(cover)) : 0;
      const behind = !onFootprint && !risk.direct && !risk.afterMove && shelterTargets.every(model => cover(model) === 1);
      const bounded = damageBound < candidate.members.reduce((sum, member) => sum + member.wounds, 0);
      const unhiddenOnRuin = needsShelter.some(model => onRuin(state, model));
      const firstTurnShooters = new Set(candidate.members.flatMap(model => [...projectedShooters(model)]));
      const threatenedLeaders = new Set(needsShelter.flatMap(model => [...projectedShooters(model)]));
      const unplacedThreats = [...firstTurnShooters].filter(unit => firingPositions.some(entry => entry.unit === unit && entry.unplaced));
      const protectedLeader = !unhiddenOnRuin && !risk.direct && !risk.afterMove;
      const duplicateForward = infiltrates && role?.action && claimedForward.has(nearestObjective(candidate.members));
      const baseProtection = hidden && (hidingCount === candidate.members.length || behind) ? 5 :
        !needsShelter.length && hiddenCount ? 3.5 + hiddenCount / hidingCount :
        protectedLeader && hiddenCount && needsShelter.length ? 3 + leaderCover + hiddenCount / hidingCount :
        behind ? 3.5 : bounded ? 2 :
          (!unhiddenOnRuin ? 1 : 0) + (hidingCount ? hiddenCount / hidingCount / 2 : 0);
      const protection = baseProtection - (threatenedLeaders.size ? 4 + threatenedLeaders.size : 0) -
        (firstTurnShooters.size - threatenedLeaders.size) * weights.infantryThreat - Number(!!duplicateForward) * 2 -
        Number(unhiddenOnRuin && largeTarget) * 100;
      const chargeThreats = opponents.filter(model => candidate.members.some(member =>
        baseDistance(model, member) <= movementCharacteristic(state, model) + 20)).length;
      const front = Math.min(...candidate.members.map(model => distance(model.position, enemySide)));
      const leaders = candidate.members.filter(model => {
        const profile = boardModelProfile(state, model);
        return profile?.sourceUnit && hasKeyword(profile.keywords, 'CHARACTER') &&
          profile.weapons?.some(weapon => weapon.range === null && weapon.ap <= -1);
      });
      const leaderDepth = role?.melee ? leaders.filter(hides).reduce((sum, model) =>
        sum + Math.max(0, distance(model.position, enemySide) - front - .75), 0) : 0;
      const screen = candidate.members.filter(hides);
      const aheadOfScreen = screen.length ? needsShelter.reduce((sum, leader) => sum + Math.max(0,
        distance(average(screen.map(model => model.position)), enemySide) - distance(leader.position, enemySide)), 0) : 0;
      const score = positional + progress * .85 + preparation - formation - leaderDepth * 1.8 - aheadOfScreen * weights.rearScreen -
        Number(wastedHome) * 9 - (needsExit && progress < .2 ? 7 : 0) +
        (candidate.action.placements ? 1 : 0) +
        Number(behind) * 4 - Number(onFootprint) * 3 -
        risk.direct * (largeTarget ? 22 : 12) - risk.afterMove * (largeTarget ? 12 : 7) - chargeThreats * .35;
      options.push({ action: candidate.action, score, risk, protection, pressure: aggressivePosition, firstTurnThreats: firstTurnShooters.size,
        shootingDamage: damage?.shooting, chargeDamage: damage?.charge, response,
        reason: [unit[0].unit, candidate.forward ? 'Infiltrators' : 'свой деплой',
          target && (target.approach <= 1e-6 ? 'в пределах цели ' : 'подход к цели ') + target.objective.name,
          target?.secures && 'дополнительный OC меняет контроль',
          target?.reinforces && 'резерв OC против ближайшей угрозы',
          guard && onHome && 'гарнизон домашней цели',
          hidingCount > 0 && `Hidden ${hiddenCount}/${hidingCount}`,
          behind && 'за подложкой руин',
          hidingCount > 0 && needsShelter.length > 0 && `укрытие моделей без Hidden: ${Math.round(leaderCover * 100)}% проверенных линий`,
          `угрозы первого хода: ${firstTurnShooters.size} · ещё не выставлены: ${unplacedThreats.length}`,
          `угрозы чарджа: ${chargeThreats}`,
          aggressivePosition && `натиск · до цели ${aggressivePosition.front.toFixed(1)}″, оценка потерь ${Math.round(100 * aggressivePosition.lossShare)}%`,
          damage && `ожидаемый урон: стрельба ${damage.shooting.toFixed(1)}, бой после чарджа ${damage.charge.toFixed(1)}`,
          response && `ответный ход: продвижение ${response.progress.toFixed(1)}″, ценность атаки ${response.attackValue.toFixed(1)}, высадка ${response.passengers} моделей`,
          duplicateForward && 'задача уже занята другим отрядом',
          bounded && baseProtection === 2 && `верхняя граница урона: ${damageBound}`,
          (baseProtection < 2 || firstTurnShooters.size > 0 && !bounded) && 'безопасная расстановка не подтверждена',
          roleLabel(role) && 'роль: ' + roleLabel(role),
          progress > 0 && 'доступный выход к цели: ' + progress.toFixed(1) + '″',
          preparation > 0 && 'есть легальный выход к подходящим целям для атаки · ' + attackExit.toFixed(1) + '″',
          `видят сейчас: ${risk.direct}, после пробного движения: ${risk.afterMove}`,
          'оценка ' + score.toFixed(1),
        ].filter(Boolean).join(' · ') });
    }
    // Reserve room for large formations. Once one fits, keep its deployment alternatives together.
    if (options.length && (!infiltrates || units.some(group => !hasInfiltrators(state, group)))) {
      const remaining = units.slice(units.indexOf(unit) + 1).filter(group => group.filter(hides).length >= 5).slice(0, 2);
      if (remaining.length && unit.length >= 5) {
        const anchors = (state.layout!.terrainAreas ?? []).flatMap(area => {
          const center = average(area);
          return [center, ...area.map(vertex => ({ x: (vertex.x + center.x) / 2, y: (vertex.y + center.y) / 2 }))];
        });
        const shelters = remaining.map(group => {
          const width = Math.ceil(Math.sqrt(group.length));
          return anchors.flatMap(position => [0, 90, 180, 270].flatMap(angle =>
            [...new Set([width, width + 1, Math.max(2, width - 1)])].flatMap(columns => {
              const fitting = deploymentCandidate(state, actor, group, position, angle, zone, onBoard, columns);
              if (!fitting || fitting.forward) return [];
              const hidden = fitting.members.filter(model => isHidden(state, model)).length;
              return hidden ? [{ fitting, hidden }] : [];
            }))).sort((a, b) => b.hidden - a.hidden);
        });
        const overlaps = (candidate: Candidate, members: Positioned[]) => candidate.members.some(model =>
          overlapsAt(model, model.position, model.angle ?? 0, members));
        const width = Math.ceil(Math.sqrt(remaining[0].length));
        const shortlist = options.slice().sort(order).slice(0, 14);
        const hiddenNow = new Map<RatedDeployment, number>();
        for (const option of shortlist) {
          const placed = candidates.find(candidate => candidate.action === option.action);
          if (!placed) continue;
          const combined = [...onBoard, ...placed.members];
          option.leavesRoom = grid.some(position => [0, 90].some(angle =>
            [width, width + 1].some(columns => deploymentCandidate(state, actor, remaining[0], position, angle, zone, combined, columns))));
          const first = shelters[0].filter(({ fitting }) => !overlaps(fitting, placed.members)).slice(0, 8);
          const second = shelters[1]?.filter(({ fitting }) => !overlaps(fitting, placed.members)) ?? [];
          const combinedHidden = Math.max(0, second[0]?.hidden ?? 0, ...first.map(({ fitting, hidden }) =>
            hidden + (second.find(option => !overlaps(option.fitting, fitting.members))?.hidden ?? 0)));
          option.nextHidden = combinedHidden;
          hiddenNow.set(option, placed.members.filter(model => isHidden(state, model)).length);
          option.reason += ' · совместный запас Hidden: ' + combinedHidden + ' моделей';
        }
        if (shortlist.some(option => option.leavesRoom)) return options.sort((a, b) =>
          Number(!!b.leavesRoom) - Number(!!a.leavesRoom) ||
          (a.pressure && b.pressure ? compareAggressiveDeployment(a.pressure, b.pressure) : 0) ||
          (b.protection + ((b.nextHidden ?? 0) + (hiddenNow.get(b) ?? 0) * 1.5) * weights.reserveHidden) -
          (a.protection + ((a.nextHidden ?? 0) + (hiddenNow.get(a) ?? 0) * 1.5) * weights.reserveHidden) || order(a, b));
      }
      break;
    }
  }
  // Keep legality checks, but don't let an unattainable roster assignment block setup.
  if (!options.length && tasks?.size) {
    return deploymentOptions(state, actor, defendHome, attackPressure, undefined, estimate, aggressive)
      .map(option => ({ ...option, reason: option.reason + ' · задача расстановки недоступна: выбрать легальное размещение' }));
  }
  return options.sort(order);
}

export function deploymentExposure(state: Snapshot, actor: Seat, unit: string) {
  const models = (state.models ?? []).filter((model): model is Positioned => !!model.position && model.wounds > 0);
  const members = models.filter(model => model.owner === actor && unitOf(model) === unit);
  return state.layout && members.length ? rangedThreat(state, { members }, models.filter(model => model.owner !== actor),
    models.filter(model => !members.includes(model))) : undefined;
}
