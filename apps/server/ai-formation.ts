import { boardModelProfile, formationSplitOptions, hasDeepStrike, hasKeyword, hasModelRule, inside, reservePointsStatus, skyborneReserveExemption, transportAcceptsRoster, transportCapacityAvailable,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { rosterRoles } from './ai-roles.ts';

type Formation = Extract<Command['action'], { type: 'declareFormation' }>['formation'];

export function planDeploymentFormation(state: Snapshot, actor: Seat, initial: Formation) {
  const army = state.armies?.[actor] ?? [];
  const aircraft = army.flatMap((unit, index) => unit.models.some(model => hasKeyword(model.keywords, 'AIRCRAFT')) ? [index] : []);
  const formation = planTransportPassengers(state, actor, {
    ...initial, reserves: [...new Set([...initial.reserves, ...aircraft])],
  });
  const enemy = state.armies?.[actor === 1 ? 2 : 1] ?? [];
  const roles = rosterRoles(state);
  const passengers = new Set(formation.passengers.map(entry => entry.unit));
  const loaded = new Set(formation.passengers.map(entry => Number(entry.transport.split('-')[1])));
  const reserves = new Set(formation.reserves);
  const deep = new Set(formation.deepStrike);
  const reasons: string[] = [];
  const rival = actor === 1 ? 2 : 1;
  const enemyDetachments = state.rosterDetachments?.[rival];
  const enemyIngress = enemy.filter(unit => hasDeepStrike(unit, enemyDetachments));
  const enemyEdgeThreat = enemy.filter((unit, index) => {
    const role = roles.get(rival + '-' + index);
    return !hasDeepStrike(unit, enemyDetachments) && !!role?.melee && (role.points ?? 0) >= 175 &&
      unit.models.some(model => (model.movement ?? 8) <= 6);
  }).length;
  const threatened = enemyIngress.length + enemyEdgeThreat >= 2 || enemyIngress.some(unit => (unit.points ?? 0) >= 150);
  const models = state.models?.filter(model => model.owner === actor && model.wounds > 0) ?? [];
  const eligible = army.flatMap((unit, index) => {
    const role = roles.get(actor + '-' + index);
    if (unit.attachedTo !== undefined || passengers.has(index) || loaded.has(index) || reserves.has(index) ||
        unit.models.some(profile => hasKeyword(profile.keywords, 'FORTIFICATION', 'AIRCRAFT', 'DEDICATED TRANSPORT'))) return [];
    const members = models.filter(model => Number(model.id.split('-')[1]) === index);
    const footprint = members.reduce((sum, model) => sum + model.width * model.length / 25.4 ** 2, 0);
    const infantry = members.filter(model => hasKeyword(model.keywords, 'INFANTRY', 'BEAST', 'BEASTS', 'SWARM')).length;
    const scout = unit.models.some(profile => profile.rules?.some(rule => /^scouts\b/i.test(rule)));
    const infiltrator = unit.models.some(profile => hasModelRule(profile, 'Infiltrators'));
    return [{ index, unit, role, footprint, infantry, members, scout, infiltrator,
      deep: hasDeepStrike(unit, state.rosterDetachments?.[actor]) }];
  });
  const screens = eligible.filter(entry => entry.infantry > 0 && (entry.role?.points ?? Infinity) <= 130)
    .sort((a, b) => (a.role!.points! / a.infantry) - (b.role!.points! / b.infantry)).slice(0, threatened ? 2 : 1);
  const screenIds = new Set(screens.map(entry => entry.index));
  if (threatened && screens.length) reasons.push('Скрин против Ingress: ' + screens.map(entry => entry.unit.name).join(', '));

  const total = army.reduce((sum, unit) => sum + (unit.points ?? 0), 0);
  const known = army.every(unit => unit.points !== undefined);
  const pointLimit = formation.pointLimit ?? (known && total > 0 && total <= 10000 ? total : undefined);
  const detachments = state.rosterDetachments?.[actor];
  const reservedPoints = () => [...reserves].filter(index => !skyborneReserveExemption(army[index], detachments))
    .reduce((sum, index) => sum + (roles.get(actor + '-' + index)?.points ?? army[index]?.points ?? 0), 0);
  const add = (entry: typeof eligible[number], mode: 'deepStrike' | 'strategic', reason: string) => {
    const { index, role, unit } = entry;
    if ((reserves.size + 1) * 2 > army.filter(candidate => candidate.attachedTo === undefined).length ||
        pointLimit !== undefined && (role?.points === undefined || (reservedPoints() + role.points) * 2 > Math.min(pointLimit, total || pointLimit))) return false;
    const proposal = { ...formation, pointLimit, reserves: [...reserves, index],
      deepStrike: mode === 'deepStrike' ? [...deep, index] : [...deep] };
    if (mode === 'strategic' && reservePointsStatus(proposal, army, detachments) !== 'valid') return false;
    reserves.add(index);
    if (mode === 'deepStrike') deep.add(index);
    reasons.push(unit.name + ' · ' + reason);
    return true;
  };
  for (const entry of eligible.filter(entry => entry.deep && !screenIds.has(entry.index))
    .sort((a, b) => Number(!!a.role?.support) - Number(!!b.role?.support) ||
      Number(!!b.role?.melee) - Number(!!a.role?.melee) || (a.role?.points ?? 0) - (b.role?.points ?? 0))) {
    if (!entry.role?.support) add(entry, 'deepStrike', 'Deep Strike для Ingress');
  }

  const zone = state.layout?.zones?.[actor === state.setup?.defender ? 'defender' : 'attacker'];
  let room = 0, cover = 0;
  if (zone?.length) for (let x = 1; x < 60; x += 2) for (let y = 1; y < 44; y += 2) {
    if (!inside({ x, y }, zone)) continue;
    room += 4;
    if (state.layout?.terrainAreas?.some(area => inside({ x, y }, area))) cover += 4;
  }
  const remaining = eligible.filter(entry => !reserves.has(entry.index));
  const infantryArea = remaining.reduce((sum, entry) => sum + entry.footprint *
    entry.infantry / Math.max(1, entry.members.length), 0);
  const largeArea = remaining.reduce((sum, entry) => sum + entry.footprint *
    (1 - entry.infantry / Math.max(1, entry.members.length)), 0);
  const crowded = room > 0 && (infantryArea > cover * .48 || largeArea > (room - cover) * .33);
  if ((crowded || threatened) && pointLimit) {
    const candidates = remaining.filter(entry => !screenIds.has(entry.index) && !entry.scout && !entry.infiltrator &&
      !entry.role?.support && (entry.role?.points ?? 0) >= (crowded ? 125 : 190) &&
      (entry.members.length >= 5 || entry.footprint >= 14))
      .sort((a, b) => (b.footprint - a.footprint) + ((b.role?.points ?? 0) - (a.role?.points ?? 0)) / 20);
    let placed = 0;
    for (const entry of candidates) {
      if (add(entry, 'strategic', crowded ? 'резерв из-за тесного деплоя' : 'резерв против угрозы Ingress')) placed++;
      if (placed >= (crowded ? 2 : 1)) break;
    }
  }
  return { formation: { ...formation, pointLimit, reserves: [...reserves], deepStrike: [...deep] }, reasons };
}

export function plannedDedicatedTransportSplit(state: Snapshot, actor: Seat, formation: Formation) {
  const army = state.armies?.[actor] ?? [];
  // Keep the conservative setup unless a dedicated hull would otherwise start empty.
  const prepared = planTransportPassengers(state, actor, formation);
  const reserved = new Set(formation.reserves);
  const loaded = new Set(prepared.passengers.map(entry => entry.transport));
  const assigned = new Set(prepared.passengers.map(entry => entry.unit));
  for (const option of formationSplitOptions(state, actor)) {
    if (option.rule !== 'Transport' || reserved.has(option.index) || assigned.has(option.index) || option.attachments.size) continue;
    for (const { model, profile } of option.carriers) {
      if (loaded.has(model.id) || !hasKeyword(model.keywords, 'DEDICATED TRANSPORT')) continue;
      const second = option.bodyguard.slice(-Math.floor(option.bodyguard.length / 2));
      // Test the two actual sets of profiles, not just headcount (e.g. some models take extra seats).
      const fits = (members: typeof option.bodyguard) => {
        const profiles = members.flatMap(member => {
          const datasheet = boardModelProfile(state, member);
          return datasheet ? [{ ...datasheet, count: 1 }] : [];
        });
        return profiles.length === members.length &&
          transportAcceptsRoster(profile, model.keywords ?? [], option.unit.name, profiles) &&
          transportCapacityAvailable(profile, profiles.map(entry => ({
            group: option.id, unit: option.unit.name, name: entry.name, keywords: entry.keywords, wounds: entry.wounds, count: 1,
          })));
      };
      const first = option.bodyguard.slice(0, option.bodyguard.length - second.length);
      if (!fits(first) && !fits(second)) continue;
      return { type: 'splitFormationUnit' as const, unit: option.index, transport: model.id,
        models: second.map(member => member.id),
        ...(profile.splitCherub && option.cherub ? { cherub: (fits(first) ? 'first' : 'second') as 'first' | 'second' } : {}) };
    }
  }
}

export function planTransportPassengers(state: Snapshot, actor: Seat, formation: Formation): Formation {
  const army = state.armies?.[actor] ?? [];
  const passengers = [...formation.passengers];
  const reserved = new Set(formation.reserves);
  const assigned = new Set(passengers.map(entry => entry.unit));
  const roles = rosterRoles(state);
  const carriers = (state.models ?? []).flatMap(model => {
    if (model.owner !== actor || model.wounds <= 0) return [];
    const index = Number(model.id.split('-')[1]);
    const profile = boardModelProfile(state, model);
    const transport = profile?.transport;
    if (!transport || assigned.has(index)) return [];
    const aerial = hasModelRule(profile, 'Aerial Seeding');
    const capacity = aerial && !transport.additionalBays ? { ...transport,
      additionalBays: [{ capacity: 1, requiresAny: [['MONSTER']], baseSeats: 20 }],
      woundedModelSeats: { above: 1, seats: 3 },
    } : transport;
    return [{ model, index, profile, transport, capacity, aerial,
      dedicated: hasKeyword(profile.keywords, 'DEDICATED TRANSPORT') }];
  });
  if (!carriers.length) return formation;
  const carrierUnits = new Set(carriers.map(carrier => carrier.index));
  const loads = (indexes: number[]) => indexes.flatMap(index => army[index].models.map(profile => ({
    group: String(index), unit: profile.sourceUnit ?? army[index].name, name: profile.name, keywords: profile.keywords,
    wounds: profile.wounds, count: profile.count,
  })));
  const options = new Map(carriers.map(carrier => [carrier.model.id, army.flatMap((unit, index) => {
    if (reserved.has(index) || assigned.has(index) || carrierUnits.has(index) || unit.attachedTo !== undefined) return [];
    if (carrier.aerial && unit.models.some(profile => hasKeyword(profile.keywords, 'MONSTER') && (profile.wounds ?? Infinity) > 12)) return [];
    if (!transportAcceptsRoster(carrier.transport, carrier.profile.keywords, unit.name, unit.models) ||
        !transportCapacityAvailable(carrier.capacity, loads([index]))) return [];
    const role = roles.get(actor + '-' + index);
    const body = unit.models.filter(profile => !profile.sourceUnit);
    const profiles = body.length ? body : unit.models;
    const speed = Math.min(...profiles.map(profile => profile.movement ?? 6));
    const fragility = Math.max(...profiles.map(profile =>
      (profile.save ?? 4) + (profile.toughness ?? 4) * -.55 - (profile.wounds ?? 1) * .25));
    const scout = profiles.every(profile => profile.rules?.some(rule => /^scouts\b/i.test(rule)));
    const infiltrator = profiles.every(profile => hasKeyword(profile.keywords, 'INFILTRATORS') || hasModelRule(profile, 'Infiltrators'));
    const score = fragility + Math.max(0, carrier.model.movement - speed) * .45 + Number(scout) * 2 +
      Number(!!role?.melee) * 3 + Number(!!role?.trade) * 2 + Number(!!role?.action) * 1.5 +
      Math.min(3, (role?.points ?? 0) / 100) - Number(!!role?.support) * 5 - Number(infiltrator) * 3;
    return [{ index, score }];
  }).sort((a, b) => b.score - a.score)]));

  // A transport that divided a squad must carry exactly one of its halves. Satisfy this
  // obligation before optional loadouts can consume either fitting half.
  for (const { model } of carriers) {
    const halves = state.transportFormationSplits?.[model.id];
    if (!halves || passengers.some(entry => entry.transport === model.id && halves.includes(entry.unit))) continue;
    const fitting = (options.get(model.id) ?? []).find(({ index }) => halves.includes(index) && !assigned.has(index));
    if (!fitting) continue;
    passengers.push({ unit: fitting.index, transport: model.id });
    assigned.add(fitting.index);
  }
  const dedicated = carriers.filter(carrier => carrier.dedicated &&
    !passengers.some(entry => entry.transport === carrier.model.id));
  dedicated.sort((a, b) => options.get(a.model.id)!.length - options.get(b.model.id)!.length);
  const matched = new Map<number, string>();
  function assign(transport: string, visited: Set<number>): boolean {
    for (const { index } of options.get(transport) ?? []) {
      if (visited.has(index) || assigned.has(index)) continue;
      visited.add(index);
      const previous = matched.get(index);
      if (!previous || assign(previous, visited)) {
        matched.set(index, transport);
        return true;
      }
    }
    return false;
  }
  for (const carrier of dedicated) assign(carrier.model.id, new Set());
  for (const [unit, transport] of matched) {
    passengers.push({ unit, transport });
    assigned.add(unit);
  }
  const candidates = carriers.flatMap(carrier => (options.get(carrier.model.id) ?? []).map(option => ({ ...option, carrier })))
    .sort((a, b) => b.score - a.score);
  for (const { index, score, carrier } of candidates) {
    if (assigned.has(index) || score < 4) continue;
    const transport = carrier.model.id;
    const occupants = passengers.filter(entry => entry.transport === transport).map(entry => entry.unit);
    if (!transportCapacityAvailable(carrier.capacity, loads([...occupants, index]))) continue;
    passengers.push({ unit: index, transport });
    assigned.add(index);
  }
  return { ...formation, passengers };
}
