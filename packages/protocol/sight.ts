import { baseDistance, distanceToUnit, footprintPieces, outline, solidOpeningSections, touchesZone, type Layout } from './geometry.ts';
import { hasKeyword, normalizeKeyword } from './keywords.ts';
import { activeAttackDefenceStratagem, activeHagiomnifex, boardModelProfile, hasModelRule, activePostShotEffects, ambushPredatorsUpgrade, fightGeometryModels,
  daemonDetachmentBearer, gscBodyguardUpgradeActive, guardSharpEyes, loneOperativeDistance, orkUnitIs, orkUpgrade, outcastRangedUnit, postShotImpactRules, retainedOnBattlefield, rosterStratagemActive, selectedShootingUnit,
  shadowmarkDetectionReduced, unitShotThisPhase, type Snapshot } from './index.ts';

type Model = NonNullable<Snapshot['models']>[number];
type Point = { x: number; y: number };
export type SightPoint = Point & { z: number };
type Polygon = ReturnType<typeof polygon>;
type Obstacle = { shape: Polygon; bottom: number; top: number; unit?: string; dense?: boolean };

function polygon(points: Point[]) {
  return { points, left: Math.min(...points.map(p => p.x)), right: Math.max(...points.map(p => p.x)),
    top: Math.min(...points.map(p => p.y)), bottom: Math.max(...points.map(p => p.y)) };
}

function inside({ x, y }: Point, shape: Polygon) {
  if (x < shape.left || x > shape.right || y < shape.top || y > shape.bottom) return false;
  let result = false;
  for (let i = 0, j = shape.points.length - 1; i < shape.points.length; j = i++) {
    const a = shape.points[i], b = shape.points[j];
    if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) result = !result;
  }
  return result;
}

function crosses(a: Point, b: Point, shape: Polygon) {
  if (Math.max(a.x, b.x) < shape.left || Math.min(a.x, b.x) > shape.right ||
      Math.max(a.y, b.y) < shape.top || Math.min(a.y, b.y) > shape.bottom) return false;
  if (inside(a, shape) || inside(b, shape)) return true;
  const dx = b.x - a.x, dy = b.y - a.y;
  for (let i = 0; i < shape.points.length; i++) {
    const p = shape.points[i], q = shape.points[(i + 1) % shape.points.length];
    const ex = q.x - p.x, ey = q.y - p.y;
    const determinant = dx * ey - dy * ex;
    if (Math.abs(determinant) < 1e-9) continue;
    const x = p.x - a.x, y = p.y - a.y;
    const alongRay = (x * ey - y * ex) / determinant;
    const alongEdge = (x * dy - y * dx) / determinant;
    if (alongRay > 0 && alongRay < 1 && alongEdge >= 0 && alongEdge <= 1) return true;
  }
  return false;
}

// Map outlines are measured separately. A ray grazing a footprint edge within
// a quarter millimetre should not become a line of sight through a rounding gap.
const footprintEdgeTolerance = .01;
function blocksAcrossFootprint(a: Point, b: Point, area: Polygon) {
  if (crosses(a, b, area)) return true;
  const tolerance = footprintEdgeTolerance;
  if (Math.max(a.x, b.x) < area.left - tolerance || Math.min(a.x, b.x) > area.right + tolerance ||
      Math.max(a.y, b.y) < area.top - tolerance || Math.min(a.y, b.y) > area.bottom + tolerance) return false;
  const near = (point: Point, start: Point, end: Point) => {
    const dx = end.x - start.x, dy = end.y - start.y;
    const squared = dx * dx + dy * dy;
    const t = squared ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / squared)) : 0;
    return (point.x - start.x - t * dx) ** 2 + (point.y - start.y - t * dy) ** 2 <= tolerance ** 2;
  };
  return area.points.some((start, index) => {
    const end = area.points[(index + 1) % area.points.length];
    return near(start, a, b) || near(a, start, end) || near(b, start, end);
  });
}

function intersects(a: SightPoint, b: SightPoint, { shape, bottom, top }: Obstacle) {
  if (a.z === b.z) return a.z >= bottom && a.z <= top && crosses(a, b, shape);
  const enter = (bottom - a.z) / (b.z - a.z), exit = (top - a.z) / (b.z - a.z);
  const from = Math.max(0, Math.min(enter, exit)), to = Math.min(1, Math.max(enter, exit));
  if (from > to) return false;
  const at = (t: number) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  return crosses(at(from), at(to), shape);
}

const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');
export const rayHeight = (z = 0) => z + 1 / 25.4;

function samples(model: Model, position: NonNullable<Model['position']>) {
  return footprintPieces({ ...model, position }).flatMap((part, index) => {
    const center = part.position!;
    const contour = outline(part, center);
    const height = model.parts?.[index]?.height;
    const ground = center.z ?? 0;
    const elevations = height === undefined ? [rayHeight(ground)] : [ground + height / 50.8, ground + height / 25.4];
    const footprints = elevations.flatMap(z => [center, ...contour.filter((_, index) => index % Math.max(1, Math.floor(contour.length / 8)) === 0)]
      .map(({ x, y }) => ({ x, y, z })));
    // Without measured hull sections, use the centre of tall models for the additional eye-level ray.
    if (height === undefined && hasKeyword(model.keywords, 'WALKER', 'MONSTER')) {
      const estimatedHeight = Math.min(3, Math.max(1.5, 1.2 * Math.min(part.width, part.length) / 25.4));
      footprints.push({ x: center.x, y: center.y, z: ground + estimatedHeight });
    }
    return footprints;
  });
}

const layoutSight = new WeakMap<Layout, { areas: Polygon[]; obstacles: Obstacle[] }>();
function terrainSight(layout: Layout | undefined) {
  const cached = layout && layoutSight.get(layout);
  if (cached) return cached;
  const terrain = (layout?.terrain ?? []).filter(feature => feature.category !== 'exposed');
  const features = terrain.map(feature => polygon(feature.polygon));
  const areas = (layout?.terrainAreas ?? []).map(polygon).filter(area => features.some(feature => polygonsIntersect(feature, area)));
  const obstacles: Obstacle[] = terrain.flatMap(feature => [
    ...(feature.solids ? [...feature.solids, ...solidOpeningSections(feature)] : (feature.platforms.length ? [] :
      [{ polygon: feature.polygon, bottom: 0, top: feature.height ?? 3 }])).map(section => ({
      shape: polygon(section.polygon), bottom: section.bottom,
      top: section.top, dense: feature.category === 'dense',
    })),
    ...feature.platforms.map(platform => ({ shape: polygon(platform.polygon), bottom: platform.height - .02, top: platform.height,
      dense: feature.category === 'dense' })),
  ]);
  const result = { areas, obstacles };
  if (layout) layoutSight.set(layout, result);
  return result;
}

export function sightGeometry(layout: Layout | undefined, models: Model[], observer: Model, originalId: string) {
  const position = observer.position;
  if (!position) return;
  const terrain = terrainSight(layout);
  const areas = terrain.areas.filter(area => !touchesZone(observer, position, observer.angle ?? 0, area.points));
  const obstacles = [...terrain.obstacles];
  const observerUnit = unitOf(observer.id);
  for (const model of models) {
    // Core 06.01: ignore the observing unit here, and the observed unit for each target below.
    const unit = unitOf(model.id);
    if (!model.position || model.wounds <= 0 || unit === observerUnit) continue;
    for (const [index, part] of footprintPieces(model).entries()) {
      const center = part.position!;
      const height = model.parts?.[index]?.height;
      const bottom = height === undefined ? rayHeight(center.z) : center.z ?? 0;
      const top = height === undefined ? bottom : bottom + height / 25.4;
      obstacles.push({ shape: polygon(outline(part, center)), bottom, top, unit });
    }
  }
  const origins = samples(observer, position).filter(p => p.x >= 0 && p.x <= 60 && p.y >= 0 && p.y <= 44);
  function rayTo(points: SightPoint[], relevantAreas: Polygon[], targetUnit?: string) {
    for (const to of points) for (const from of origins) {
      if (relevantAreas.some(area => blocksAcrossFootprint(from, to, area))) continue;
      if (obstacles.some(obstacle => (!obstacle.unit || obstacle.unit !== targetUnit) && intersects(from, to, obstacle))) continue;
      return { from, to };
    }
  }
  return {
    obscuredByDense(target: Model) {
      if (!target.position || !origins.length) return false;
      const dense = obstacles.filter(obstacle => obstacle.dense);
      return dense.length > 0 && samples(target, target.position).some(to =>
        origins.every(from => dense.some(obstacle => intersects(from, to, obstacle))));
    },
    obscuredByTerrain(target: Model) {
      if (!target.position || !origins.length) return false;
      const targetPosition = target.position;
      const intervening = areas.filter(area => !touchesZone(target, targetPosition, target.angle ?? 0, area.points));
      return samples(target, targetPosition).some(to => origins.every(from =>
        intervening.some(area => blocksAcrossFootprint(from, to, area)) ||
        terrain.obstacles.some(obstacle => intersects(from, to, obstacle))));
    },
    seesPoint: (point: SightPoint) => !!rayTo([point], areas.filter(area => !inside(point, area))),
    rayToModel(target: Model) {
      if (!target.position || target.wounds <= 0 || target.id === originalId) return;
      const targetPosition = target.position;
      return rayTo(samples(target, targetPosition), areas.filter(area =>
        !touchesZone(target, targetPosition, target.angle ?? 0, area.points)), unitOf(target.id));
    },
    partlyBlockedByUnit(target: Model, screeningUnit: string) {
      if (!target.position || target.wounds <= 0) return false;
      const screen = obstacles.filter(obstacle => obstacle.unit === screeningUnit);
      const targetUnit = unitOf(target.id);
      if (!screen.length || screeningUnit === targetUnit) return false;
      const targetPosition = target.position;
      const relevantAreas = areas.filter(area => !touchesZone(target, targetPosition, target.angle ?? 0, area.points));
      const otherObstacles = obstacles.filter(obstacle => obstacle.unit !== targetUnit && obstacle.unit !== screeningUnit);
      return samples(target, targetPosition).some(to => {
        const clearOrigins = origins.filter(from => !relevantAreas.some(area => blocksAcrossFootprint(from, to, area)) &&
          !otherObstacles.some(obstacle => intersects(from, to, obstacle)));
        return clearOrigins.length > 0 && clearOrigins.every(from => screen.some(obstacle => intersects(from, to, obstacle)));
      });
    },
  };
}

/** Cover belongs to the whole target unit, but is evaluated for each attacking model. */
export function terrainCoverForAttack(state: Snapshot, observer: Model, targets: Model[]) {
  const layout = state.layout;
  if (!layout || !targets.length || !(layout.terrainAreas?.length || layout.terrain.length)) return false;
  let geometry: ReturnType<typeof sightGeometry>;
  return targets.every(model => !!model.position && (
    hasKeyword(model.keywords, 'INFANTRY', 'BEAST', 'BEASTS', 'SWARM') &&
      layout.terrainAreas?.some(area => touchesZone(model, model.position!, model.angle ?? 0, area)) ||
    (geometry ??= sightGeometry(layout, fightGeometryModels(state), observer, observer.id))?.obscuredByTerrain(model)
  ));
}

export function stalwartProtectorModelCover(state: Snapshot, attacker: Model, target: Model) {
  if (state.phase !== 2 || attacker.owner === target.owner || !attacker.position || !target.position ||
      !hasKeyword(target.keywords, 'ASTRA MILITARUM') || !hasKeyword(target.keywords, 'INFANTRY')) return false;
  const living = (state.models ?? []).filter(model => model.position && model.wounds > 0);
  const vehicle = living.find(model => model.owner === target.owner && rosterStratagemActive(state, 'Stalwart Protector', model.id));
  if (!vehicle) return false;
  const models = fightGeometryModels(state);
  return living.some(observer => unitOf(observer.id) === unitOf(attacker.id) &&
    sightGeometry(state.layout, models, observer, observer.id)?.partlyBlockedByUnit(target, unitOf(vehicle.id)) === true);
}

/** Sump-smog is checked at target selection, against each firing model. */
export function sumpSmogUnitCover(state: Snapshot, attacker: Model, target: Model) {
  if (state.phase !== 2 || state.active === target.owner || attacker.owner === target.owner ||
      !attacker.position || !target.position || !state.rosterStratagemEffects) return false;
  if (rosterStratagemActive(state, 'Sump-smog Screen', target.id)) return true;
  const living = (state.models ?? []).filter(model => model.position && model.wounds > 0);
  const screen = living.find(model => model.owner === target.owner && rosterStratagemActive(state, 'Sump-smog Screen', model.id));
  if (!screen) return false;
  const geometry = sightGeometry(state.layout, fightGeometryModels(state), attacker, attacker.id);
  return living.some(member => unitOf(member.id) === unitOf(target.id) &&
    geometry?.partlyBlockedByUnit(member, unitOf(screen.id)) === true);
}

export function smokyGubbinzCover(state: Snapshot, attacker: Model, target: Model) {
  if (state.phase !== 2 || attacker.owner === target.owner || !attacker.position || !target.position) return false;
  const living = (state.models ?? []).filter(model => model.position && model.wounds > 0);
  const screens = new Set(living.filter(model => unitOf(model.id) !== unitOf(target.id) && hasKeyword(model.keywords, 'ORKS') &&
    hasKeyword(model.keywords, 'SPEED FREEKS') && !hasKeyword(model.keywords, 'AIRCRAFT') &&
    orkUpgrade(state, model, 'Kult of Speed', 'Smoky Gubbinz (Upgrade)')).map(model => unitOf(model.id)));
  if (!screens.size) return false;
  const geometry = sightGeometry(state.layout, fightGeometryModels(state), attacker, attacker.id);
  return living.some(member => unitOf(member.id) === unitOf(target.id) &&
    [...screens].some(screen => geometry?.partlyBlockedByUnit(member, screen)));
}

// A Starstele can screen either player's models. Check each visible part of
// the allocated model against all living models of the attacking unit.
export function ancientCoverModelCover(state: Snapshot, attacker: Model, target: Model) {
  if (attacker.owner === target.owner || !attacker.position || !target.position) return false;
  const living = (state.models ?? []).filter(model => model.position && model.wounds > 0);
  const screens = living.filter(model => unitOf(model.id) !== unitOf(target.id) &&
    hasKeyword(model.keywords, 'FORTIFICATION') &&
    hasModelRule(boardModelProfile(state, model) ?? { keywords: [] }, 'Ancient Cover'));
  if (!screens.length) return false;
  const models = fightGeometryModels(state);
  return living.some(observer => unitOf(observer.id) === unitOf(attacker.id) && screens.some(screen =>
    sightGeometry(state.layout, models, observer, observer.id)?.partlyBlockedByUnit(target, unitOf(screen.id)) === true));
}

export function modelScreenCover(state: Snapshot, attacker: Model, target: Model, includeStalwart = true) {
  return sumpSmogUnitCover(state, attacker, target) || smokyGubbinzCover(state, attacker, target) || ancientCoverModelCover(state, attacker, target) ||
    includeStalwart && stalwartProtectorModelCover(state, attacker, target);
}

function polygonsIntersect(a: Polygon, b: Polygon) {
  return b.points.some(point => inside(point, a)) ||
    a.points.some((point, index) => crosses(point, a.points[(index + 1) % a.points.length], b));
}

export function isHidden(state: Snapshot, target: Model) {
  const { layout, firstPlayer, active, round } = state;
  const position = target.position;
  if (!position || !layout || !hasKeyword(target.keywords, 'INFANTRY', 'BEAST', 'BEASTS', 'SWARM')) return false;
  const targetUnit = unitOf(target.id);
  const camouflaged = hasKeyword(outcastRangedUnit(state, target.id)?.enhancements, 'Camouflaged Snipers (Upgrade)');
  if (state.postShotEffects?.[targetUnit]?.some(effect => effect.rule === 'Burna Bomb')) return false;
  if (firstPlayer) {
    const current = round * 2 + active;
    const previous = active === firstPlayer ? (round - 1) * 2 + (3 - firstPlayer) : round * 2 + firstPlayer;
    const shotTurns = [state.lastRangedAttackTurn?.[targetUnit], state.previousRangedAttackTurn?.[targetUnit]];
    const exempt = state.rosterStratagemEffects?.['Absolute Sensory Overload:' + targetUnit];
    const shadows = state.rosterStratagemEffects?.['Shadows’ Reach Hidden:' + targetUnit];
    const shadowMasters = state.rosterStratagemEffects?.['Shadow Masters Hidden:' + targetUnit];
    const suppressed = state.rosterStratagemEffects?.['Suppressed Weapons Hidden:' + targetUnit];
    const lowProfile = state.rosterStratagemEffects?.['Low Profile Hidden:' + targetUnit];
    const tookShot = (turn: number) => !camouflaged && exempt !== String(turn) && shadows !== String(turn) &&
      shadowMasters !== String(turn) && suppressed !== String(turn) && lowProfile !== String(turn) &&
      state.baffledHiddenAt?.[targetUnit] !== turn && state.tauHiddenShots?.[targetUnit] !== turn && (turn === current ||
      ((round > 1 || active !== firstPlayer) && turn === previous));
    if (shotTurns.some(turn => turn !== undefined && tookShot(turn)) ||
        (state.shooting && tookShot(state.shooting.turn) && !!state.shooting.targets?.[targetUnit]?.length)) return false;
  }
  return (layout.terrainAreas ?? []).some(area => {
    if (!touchesZone(target, position, target.angle ?? 0, area)) return false;
    const boundary = polygon(area);
    return layout.terrain.some(feature => feature.category !== 'exposed' &&
      polygonsIntersect(polygon(feature.polygon), boundary));
  });
}

export function hiddenBeyondDetection(state: Snapshot, observer: Model, target: Model,
  geometry?: ReturnType<typeof sightGeometry>, shooter?: string) {
  if (!observer.position || observer.owner === target.owner || !isHidden(state, target)) return false;
  const distance = baseDistance(observer, target);
  const source = shooter ?? selectedShootingUnit(state);
  const farReaching = state.phase === 2 && state.active === observer.owner && !!source?.startsWith(observer.owner + '-') &&
    !!outcastRangedUnit(state, source);
  const increase = increasedDetectionRange(state, observer.owner, target, source, observer.id) +
    (shooter && activeHagiomnifex(state, shooter) === 'Rite of Revelation' ? 6 : 0) + 6 * Number(farReaching);
  if (distance > 15 + increase + 1e-7) return true;
  if (distance <= 12 + increase + 1e-7) return false;
  const sight = geometry ?? sightGeometry(state.layout, state.models ?? [], observer, observer.id);
  return sight?.obscuredByDense(target) ?? false;
}

export function increasedDetectionRange(state: Snapshot, observer: Model['owner'], target: Model, shooting = selectedShootingUnit(state), observerModel?: string) {
  const turn = state.round * 2 + Number(state.active !== state.firstPlayer);
  const unit = unitOf(target.id);
  const spotter = state.phase === 2 && state.active === observer && shooting && (!observerModel || unitOf(shooting) === unitOf(observerModel)) &&
    !unitShotThisPhase(state, unitOf(shooting)) &&
    state.timedEnemyMarks?.[unitOf(shooting) + ':Spotter']?.target === unit &&
    state.timedEnemyMarks?.[unitOf(shooting) + ':Spotter']?.phase === [state.round, state.active, state.phase].join(':');
  const members = (state.models ?? []).filter(model => unitOf(model.id) === unit && model.wounds > 0);
  const oblivion = shooting && state.phase === 2 && state.active === observer && !unitShotThisPhase(state, shooting) &&
    state.rosterStratagemEffects?.['Eye of Oblivion:' + unitOf(shooting)] === `${[state.round, state.active, state.phase].join(':')}/${unit}`;
  const puppeteer = state.phase === 2 && state.active === observer && shooting && !unitShotThisPhase(state, shooting) &&
    hasKeyword(state.rosterDetachments?.[observer], 'Scintillating Legion') && state.models?.some(model =>
    model.owner === observer && model.position && model.wounds > 0 && unitOf(model.id) === unitOf(shooting) &&
    daemonDetachmentBearer(state, model, 'Scintillating Legion', 'Infernal Puppeteer', 'TZEENTCH', 'MONSTER')) &&
    state.models?.some(model => {
      if (model.owner !== observer || !model.position || model.wounds <= 0 ||
          !hasKeyword(model.keywords, 'LEGIONES DAEMONICA') || !hasKeyword(model.keywords, 'TZEENTCH')) return false;
      const geometry = sightGeometry(state.layout, state.models ?? [], model, model.id);
      return members.some(member => member.position && geometry?.rayToModel(member));
    });
  const found = Object.values(state.timedEnemyMarks ?? {}).some(mark => mark.rule === 'Found ’Em!' &&
    mark.owner === observer && mark.target === unit && mark.turn === turn);
  const detected = state.phase === 2 && Object.values(state.timedEnemyMarks ?? {}).some(mark =>
    (mark.rule === 'Purity of Execution' || mark.rule === 'Omni-scramblers') && mark.target === unit && mark.turn === turn);
  const spotted = Object.values(state.timedEnemyMarks ?? {}).some(mark => mark.rule === 'Auspex Triangulation Shrines' &&
    mark.target === unit && mark.phase === [state.round, state.active, state.phase].join(':'));
  const vigilance = Object.values(state.timedEnemyMarks ?? {}).some(mark => mark.rule === 'Vigilance of Titan' &&
    mark.owner === observer && mark.target === unit && mark.phase === [state.round, state.active, state.phase].join(':'));
  const optics = state.phase === 2 && Object.entries(state.timedEnemyMarks ?? {}).some(([key, mark]) => {
    if (!['Special-issue Optics and Ammunition', 'Pterrorshade Rookery'].includes(mark.rule) ||
        mark.target !== unit || mark.owner === target.owner || mark.turn !== turn) return false;
    const source = key.split(':')[0];
    return state.shooting?.turn !== state.round * 2 + state.active || !state.shooting.used.some(entry => entry.startsWith(source + '-'));
  });
  const scenting = Object.values(state.timedEnemyMarks ?? {}).some(mark => mark.rule === 'Scenting Fear' && mark.target === unit);
  const adaptations = state.phase === 2 && state.rosterStratagemEffects?.['Stratagem Detection:' + observer + ':' + unit] ===
    [state.round, state.active, state.phase].join(':');
  const particlePulse = state.phase === 2 && state.rosterStratagemEffects?.['Particle Pulse:' + observer + ':' + unit] ===
    [state.round, state.active, state.phase].join(':');
  const storm = state.unitPsychicEffects?.[unit + ':Storm Caller']?.phase === `${state.round}:${state.active}:${state.phase}`;
  const terrain = state.layout?.terrain ?? [];
  const closeRange = state.phase === 2 && state.active === observer && (state.models ?? []).some(source =>
    source.owner === observer && source.position && source.wounds > 0 &&
    (rosterStratagemActive(state, 'Close-range Detection', source.id) ||
      rosterStratagemActive(state, 'Skyborne Surveillance', source.id)) && members.some(member =>
      member.position && baseDistance(source, member) <= 6 + 1e-7 &&
      sightGeometry(state.layout, fightGeometryModels(state), source, source.id)?.rayToModel(member)));
  const identified = Object.values(state.priorityTerrain ?? {}).some(mark => {
    const feature = terrain[mark.feature];
    return mark.owner === observer && mark.turn === turn && !!feature && members.some(model => model.position &&
      touchesZone(model, model.position, model.angle ?? 0, feature.polygon));
  });
  const eyes = state.phase === 2 && state.active === observer && state.layout?.terrainAreas?.some((area, index) =>
    state.rosterStratagemEffects?.['Eyes of the Cult:' + observer + ':' + index] === [state.round, state.active, state.phase].join(':') &&
    members.some(model => model.position && touchesZone(model, model.position, model.angle ?? 0, area)));
  const defence = activeAttackDefenceStratagem(state, target.id)?.detectionReduction ?? 0;
  const condemned = state.condemnedUnits?.includes(unit) ?? false;
  const analysed = state.analysedUnits?.includes(unit) ?? false;
  const camouflage = ambushPredatorsUpgrade(state, target, 'Cryptophotaic Camouflage');
  const marked = activePostShotEffects(state, unit).some(effect => effect.owner === observer && postShotImpactRules.get(effect.rule)?.effect === 'detection');
  const prey = state.tauPreyMarked?.includes(unit) ?? false;
  const designated = state.designatedUnits?.includes(unit) ?? false;
  const panSpectral = state.panSpectralSpots?.includes(unit) ?? false;
  const shroudwërke = hasKeyword(state.rosterDetachments?.[target.owner], 'Farseekers') &&
    hasKeyword(target.keywords, 'YAEGIRS', 'HERNKYN YAEGIRS') &&
    hasKeyword(state.armies?.[target.owner]?.[Number(unit.split('-')[1])]?.enhancements, 'Shroudwërke Talismans (Upgrade)');
  const mutantHordes = state.phase === 2 && state.active === observer && target.owner !== observer &&
    hasKeyword(state.rosterDetachments?.[observer], 'Servants of Change') && shooting?.startsWith(observer + '-') &&
    (state.models ?? []).some(source => source.id.startsWith(shooting + '-') && source.wounds > 0 &&
      (hasKeyword(source.keywords, 'MUTANT') || hasKeyword(state.armies?.[observer]?.[Number(shooting.split('-')[1])]?.models[
        Number(source.id.split('-')[2])]?.keywords, 'MUTANT')));
  const sharpEyes = shooting?.startsWith(observer + '-') && target.owner !== observer &&
    (state.models ?? []).some(source => source.id.startsWith(shooting + '-') && source.position && source.wounds > 0 && guardSharpEyes(state, source));
  const unmasked = Object.entries(state.timedEnemyMarks ?? {}).some(([source, mark]) => mark.rule === 'Unmasking Suite' &&
    mark.target === unit && mark.owner === observer && mark.phase === [state.round, state.active, state.phase].join(':') &&
    selectedShootingUnit(state) === unitOf(source.split(':')[0]));
  const negation = hasKeyword(state.rosterDetachments?.[target.owner], 'Advanced Acquisition Cadre') &&
    normalizeKeyword(target.unit) === 'stealth battlesuits' &&
    hasKeyword(state.armies?.[target.owner]?.[Number(unit.split('-')[1])]?.enhancements, 'Negation Emitters (Upgrade)');
  const disguise = gscBodyguardUpgradeActive(state, target, 'Devious Disguises (Upgrade)');
  const plagueveil = hasKeyword(state.rosterDetachments?.[target.owner], 'Flyblown Host') && hasKeyword([target.unit], 'Plague Marines') &&
    hasKeyword(state.armies?.[target.owner]?.[Number(unit.split('-')[1])]?.enhancements, 'Plagueveil (Upgrade)');
  const sneaky = orkUnitIs(state, target, 'Gretchin') && orkUpgrade(state, target, 'Runt Swarm', 'Extra Sneaky (Upgrade)');
  return (Number(found) + Number(identified) + Number(detected) + Number(condemned) + Number(analysed) + Number(spotted) -
      Number(sneaky) +
      Number(prey) + Number(closeRange) + Number(designated) + Number(panSpectral) -
      Number(shroudwërke) - Number(storm) - Number(camouflage) - Number(negation) - Number(disguise) - Number(plagueveil)) * 3 +
    6 * (Number(!!spotter) + Number(optics) + Number(adaptations) + Number(marked) + Number(vigilance) + Number(!!sharpEyes) + Number(scenting) + Number(!!mutantHordes) + Number(!!oblivion)) +
    3 * Number(particlePulse) +
    9 * (Number(unmasked) + Number(!!puppeteer)) - defence - 3 * Number(shadowmarkDetectionReduced(state, target)) -
    6 * Number(rosterStratagemActive(state, 'Crawling Horror', target.id, true)) -
    3 * Number(rosterStratagemActive(state, 'Repolarised Augurs', target.id, true)) + 6 * Number(!!eyes);
}

/** Conservative targeting with the measured hull geometry and terrain detection distances. */
export function visibleToShooter(state: Snapshot, observer: Model, target: Model, geometry = sightGeometry(
  state.layout, fightGeometryModels(state), observer, observer.id), shooter?: string) {
  const subject = target.wounds <= 0 && retainedOnBattlefield(state, target) ? { ...target, wounds: 1 } : target;
  if (hiddenBeyondDetection(state, observer, subject, geometry, shooter) || !geometry?.rayToModel(subject)) return false;
  // Lone Operative affects enemy visibility, not just whether a declared ranged attack can resolve.
  if (observer.owner === subject.owner || loneOperativeDistance(state, [subject]) === undefined) return true;
  const unit = unitOf(subject.id);
  const members = fightGeometryModels(state).filter(model => model.id !== subject.id &&
    model.owner === subject.owner && model.position && model.wounds > 0 && unitOf(model.id) === unit);
  members.push(subject);
  const range = loneOperativeDistance(state, members);
  return range === undefined || distanceToUnit(observer, members) <= range + 1e-7;
}

