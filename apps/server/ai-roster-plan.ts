import { baseDistance, boardModelProfile, distanceToObjective, isHidden, movementCharacteristic, movementPhaseKey, modelInObjectiveRange, normalizeKeyword, objectiveControlForState, visibleToShooter,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { coverPositions, type DeploymentTasks } from './ai-deployment.ts';
import { decisionUnit } from './ai-plan-simulation.ts';
import { actionableTacticalCards, effectiveControl, homeObjective, movementPrimaryForecast, objectiveMissionValues, type Decision } from './ai-policy.ts';
import type { UnderstoodRoster } from './ai-roster-understanding.ts';
import { incomingPressure, type OpponentCapabilities } from './ai-opponent-understanding.ts';

type Point = { x: number; y: number; z?: number };
type Role = 'home' | 'mission' | 'lead' | 'escort' | 'fire' | 'reserve' | 'lost';
type Location = 'field' | 'deploy' | 'reserve' | 'transport' | 'lost';
type Stage = { round: number; task: string; objective?: number; position?: Point };
type Assignment = {
  unit: string; name: string; role: Role; location: Location; partner?: string; carrier?: string; entry?: 'deepStrike' | 'strategic';
  now: Stage; next: Stage; holdReason?: string; reconsider: string;
  link?: 'combat-pair' | 'bio-stimulus' | 'symbiotic-targeting';
  stratagem?: { id: string; name: string; cost?: number; when?: string; target?: string; restrictions?: string };
};

export type RosterTurnPlan = {
  actor: Seat; round: number; revision: number; primary?: string; secondary: string[]; cp: number;
  objectiveValues?: number[];
  strategicLanes?: boolean;
  groupHoldPlanning?: boolean;
  holderSuccession?: boolean;
  cpReservation?: { unit: string; stratagem: string; cost: number };
  opponent?: OpponentCapabilities;
  units: Assignment[];
};

export function rosterPlanStage(state: Snapshot, actor: Seat, missionsRequired: boolean) {
  if (!state.layout || !state.setup?.defender || !state.armies?.[actor]?.length) return;
  if (!state.firstPlayer) {
    if (state.setup.formations) return 'deployment';
    if (state.missions?.players || !missionsRequired) return 'formation';
    return;
  }
  if (!state.preBattle && state.active === actor) return 'round-' + state.round;
}

export function rosterPlanMissionKey(state: Snapshot, actor: Seat) {
  const mission = state.missions?.players?.[actor];
  const cards = actionableTacticalCards(state, actor);
  return JSON.stringify([mission?.primary ?? null, [...cards].sort(),
    cards.includes('beacon') ? mission?.beaconUnit ?? null : null,
    cards.includes('a-tempting-target') ? mission?.temptingTarget ?? null : null]);
}

export function strategicRosterKey(state: Snapshot, actor: Seat) {
  const alive = new Set((state.models ?? []).filter(model => model.wounds > 0).map(model => unitId(model.id)));
  return JSON.stringify([rosterPlanMissionKey(state, actor), [...alive].sort(), state.scores?.[actor]?.cp ?? 0]);
}

export function executionRosterKey(state: Snapshot, actor: Seat, groupHoldPlanning = false) {
  const ready = new Set((state.models ?? []).filter(m => m.owner === actor && m.position && m.wounds > 0 && m.oc > 0 && !m.battleShocked).map(m => unitId(m.id)));
  const key: unknown[] = [strategicRosterKey(state, actor), [...ready].sort(), state.armyFactions?.[actor], state.rosterDetachments?.[actor]];
  if (groupHoldPlanning && state.firstPlayer && state.active === actor && state.phase === 1 && !state.preBattle) {
    // Discrete changes only: an inch of inert repositioning need not replan
    // once the moved unit, objective owners and contributing units are unchanged.
    const spent = new Set((state.models ?? []).filter(model => model.owner === actor &&
      model.wounds > 0 && model.movementUsed?.phase === movementPhaseKey(state)).map(model => unitId(model.id)));
    key.push(effectiveControl(state).map(goal => [goal.controller, goal.oc[1], goal.oc[2],
      [...new Set(goal.contributing.map(unitId))].sort()]), [...spent].sort());
  }
  return JSON.stringify(key);
}

export function rosterDeploymentTasks(plan?: RosterTurnPlan): DeploymentTasks | undefined {
  return plan && new Map(plan.units.map(unit => [unit.unit, { objective: unit.now.objective, home: unit.role === 'home' }]));
}

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const unitId = (id: string) => id.split('-').slice(0, 2).join('-');
const middle: Point = { x: 30, y: 22 };
const usefulEffects: Record<Role, RegExp> = {
  home: /objective control|benefit of cover|battle.shock|invulnerable|objective marker/i,
  mission: /advance|normal move|objective control|action/i,
  lead: /eligible to (?:shoot|charge)|melee attacks|charge roll|wound roll/i,
  escort: /heroic intervention|counter.offensive|fights first|your opponent.s charge/i,
  fire: /ranged attacks|ignore.*cover|hit roll|sustained hits/i,
  reserve: /arrive|set up.*from|using.*deep strike|ingress/i,
  lost: /(?!)/
};
const rolePhases: Record<Role, string[]> = {
  home: ['command', 'movement', 'shooting', 'fight'], mission: ['command', 'movement', 'shooting'],
  lead: ['movement', 'charge', 'fight'], escort: ['charge', 'fight'], fire: ['movement', 'shooting'],
  reserve: ['movement'], lost: [],
};

export function buildRosterTurnPlan(state: Snapshot, roster: UnderstoodRoster, previous?: RosterTurnPlan,
    opponent?: OpponentCapabilities, strategicLanes = false, executionPlanning = false, groupHoldPlanning = false, holderSuccession = false): RosterTurnPlan {
  const actor = roster.actor;
  const mission = state.missions?.players?.[actor];
  const secondaryCards = actionableTacticalCards(state, actor);
  const formation = state.setup?.formations?.[actor];
  const layout = state.layout;
  const homeIndex = homeObjective(state, actor);
  const enemy = actor === 1 ? 2 : 1;
  const enemyHomeIndex = homeObjective(state, enemy);
  const danger = layout?.objectives[enemyHomeIndex]?.marker ?? middle;
  const objectives = (layout?.objectives ?? []).flatMap((objective, index) =>
    objective.marker ? [{ index, position: objective.marker, name: objective.name }] : []);
  const home = objectives.find(goal => goal.index === homeIndex);
  const objectiveValues = objectiveMissionValues(state, actor);
  const value = (index: number) => objectiveValues[index] ?? 0;
  const pressure = new Map(objectives.map(goal => [goal.index, incomingPressure(state, opponent, goal.position)]));
  const riskAt = (index: number) => pressure.get(index) ?? 0;
  const targets = objectives.filter(goal => goal.index !== homeIndex && (goal.index !== enemyHomeIndex || value(goal.index) > 0));
  const centre = targets.find(goal => goal.name.startsWith('Центральная')) ?? targets[0];
  const forward = targets.filter(goal => goal.index !== enemyHomeIndex);
  const beacon = secondaryCards.includes('beacon') && mission?.beaconUnit ? unitId(mission.beaconUnit) : undefined;
  const tempting = secondaryCards.includes('a-tempting-target') ?
    objectives.find(goal => goal.index === mission?.temptingTarget) : undefined;
  const occupied = objectiveControlForState(state);
  const models = state.models ?? [];
  const previousByUnit = new Map(previous?.units.map(plan => [plan.unit, plan]));
  const assessments = roster.units.map(unit => {
    const pieces = models.filter(model => unitId(model.id) === unit.id);
    const live = pieces.filter(model => model.wounds > 0);
    const placed = live.find(model => model.position);
    const index = Number(unit.id.split('-')[1]);
    const carrier = formation?.passengers.find(entry => entry.unit === index)?.transport;
    const location: Location = pieces.length && !live.length ? 'lost' : placed ? 'field' : carrier ? 'transport' :
      unit.aircraft || formation?.reserves.includes(index) ? 'reserve' : state.firstPlayer ? 'reserve' : 'deploy';
    return { unit, location, carrier, position: placed?.position ?? home?.position, live };
  });
  const eligible = assessments.filter(entry => entry.location === 'field' || entry.location === 'deploy');
  const guard = home && value(home.index) > 0 && value(home.index) >= Math.max(0, ...forward.map(goal => value(goal.index))) && eligible.filter(entry => entry.location === 'field' ?
    entry.live.some(model => model.oc > 0 && !model.battleShocked) : entry.unit.oc > 0).sort((a, b) => {
    const value = (entry: typeof a) => (entry.unit.points ?? 100) / 50 -
      (occupied[home.index]?.contributing.some(id => unitId(id) === entry.unit.id) ? 30 : 0) +
      dist(entry.position ?? middle, home.position) / Math.max(1, entry.unit.movement);
    return Number(a.unit.id === beacon) - Number(b.unit.id === beacon) || value(a) - value(b);
  })[0];
  const completionTask = tempting ? 'занять назначенную цель для A Tempting Target' :
    secondaryCards.includes('centre-ground') ? 'занять центр для Centre Ground' :
    secondaryCards.includes('beacon') ? 'подготовить позицию для Beacon, если отряд назначен носителем' :
      'занять цель и подготовить действие по активной миссии';
  const runnerReady = (entry: typeof eligible[number]) => !executionPlanning || entry.location === 'deploy' ||
    entry.live.some(model => model.position && model.oc > 0 && !model.battleShocked);
  const canReachMission = (entry: typeof eligible[number]) => {
    if (!executionPlanning) return false;
    const jobs = tempting ? [tempting] : forward;
    return jobs.some(goal => entry.live.some(model => model.position &&
      distanceToObjective(model, layout!.objectives[goal.index]) <= entry.unit.movement));
  };
  const runner = eligible.filter(entry => entry !== guard && !entry.unit.aircraft && entry.unit.oc > 0 && runnerReady(entry))
    .sort((a, b) => Number(b.unit.id === beacon) - Number(a.unit.id === beacon) ||
      Number(canReachMission(b)) - Number(canReachMission(a)) || Number(b.unit.mission) - Number(a.unit.mission) ||
      ((a.unit.points ?? 125) - (b.unit.points ?? 125)) / 100 ||
      b.unit.movement - a.unit.movement)[0];
  const secondRunner = eligible.filter(entry => entry !== guard && entry !== runner && entry.unit.oc > 0 && runnerReady(entry) &&
    (entry.unit.mission || entry.unit.keywords.some(keyword => normalizeKeyword(keyword) === 'infantry')))
    .sort((a, b) => Number(b.unit.mission) - Number(a.unit.mission) || (a.unit.points ?? 125) - (b.unit.points ?? 125))[0];
  const attackUnits = eligible.filter(entry => entry !== guard && entry !== runner && entry !== secondRunner && entry.unit.melee);
  const destination = new Map<string, { role: Role; target?: typeof centre; partner?: string; link?: Assignment['link'] }>();
  const lanes = targets.length ? targets : centre ? [centre] : [];
  if (guard) destination.set(guard.unit.id, { role: 'home', target: home });
  const missionGoal = runner && forward.slice().sort((a, b) => {
    const priority = (goal: typeof a) => value(goal.index) * 2 - riskAt(goal.index) * .45 - dist(runner.position ?? middle, goal.position) / Math.max(1, runner.unit.movement) +
      Number(goal.name.startsWith('Центральная') && secondaryCards.includes('centre-ground')) * 20;
    return priority(b) - priority(a);
  })[0];
  if (runner) destination.set(runner.unit.id, { role: 'mission', target: tempting ?? missionGoal ?? centre });
  const assignedLanes = new Map<number, number>();
  const runnerTarget = runner && destination.get(runner.unit.id)?.target;
  if (runnerTarget) assignedLanes.set(runnerTarget.index, 1);
  const secondTarget = secondRunner && forward.filter(goal => goal.index !== runnerTarget?.index).sort((a, b) => {
    const priority = (goal: typeof a) => value(goal.index) * 2 - riskAt(goal.index) * .45 - dist(secondRunner.position ?? middle, goal.position) /
      Math.max(1, secondRunner.unit.movement);
    return priority(b) - priority(a);
  })[0];
  if (secondRunner && secondTarget) {
    destination.set(secondRunner.unit.id, { role: 'mission', target: secondTarget });
    assignedLanes.set(secondTarget.index, 1);
  }
  if (strategicLanes) attackUnits.sort((a, b) =>
    (b.unit.weapons.meleePower * Math.min(1, b.unit.movement / 8)) -
    (a.unit.weapons.meleePower * Math.min(1, a.unit.movement / 8)) || a.unit.id.localeCompare(b.unit.id));
  for (let index = 0; index < attackUnits.length; index++) {
    const lead = attackUnits[index];
    if (destination.has(lead.unit.id)) continue;
    const target = lanes.slice().sort((a, b) => {
      const rate = (goal: typeof a) => dist(lead.position ?? middle, goal.position) / Math.max(1, lead.unit.movement) +
        (assignedLanes.get(goal.index) ?? 0) * 3 - value(goal.index) + riskAt(goal.index) * .2 -
        Number(previousByUnit.get(lead.unit.id)?.next.objective === goal.index) * 1.5;
      return rate(a) - rate(b);
    })[0];
    if (target) assignedLanes.set(target.index, (assignedLanes.get(target.index) ?? 0) + 1);
    const supportAbility = (entry: typeof lead): Assignment['link'] => {
      if (!strategicLanes) return;
      const rules = [...entry.unit.rules, ...entry.unit.abilities.map(item => item.name)].map(normalizeKeyword);
      if ((rules.includes('bio stimulus') || rules.includes('bio-stimulus')) && lead.unit.weapons.meleePower > 0) return 'bio-stimulus';
      if (rules.includes('symbiotic targeting') && lead.unit.weapons.rangedPower > 0) return 'symbiotic-targeting';
    };
    const escortOptions = strategicLanes ? eligible.filter(entry =>
      entry !== lead && entry !== guard && entry !== runner && entry !== secondRunner &&
      (attackUnits.slice(index + 1).includes(entry) || !!supportAbility(entry))) : attackUnits.slice(index + 1);
    const escort = escortOptions.filter(entry => !destination.has(entry.unit.id)).sort((a, b) => {
      const reach = (entry: typeof a) => dist(entry.position ?? home?.position ?? middle,
        lead.position ?? home?.position ?? middle) / Math.max(1, entry.unit.movement) +
        Math.abs(entry.unit.movement - lead.unit.movement) / 3 - Number(!!supportAbility(entry)) * 2;
      return reach(a) - reach(b);
    })[0];
    const link = escort && strategicLanes ? supportAbility(escort) ?? 'combat-pair' : undefined;
    destination.set(lead.unit.id, { role: 'lead', target, partner: escort?.unit.id, link });
    if (escort) destination.set(escort.unit.id, { role: 'escort', target, partner: lead.unit.id, link });
  }
  const shelters = layout ? coverPositions(layout, danger, 1.5).filter(point =>
    point.x > 3 && point.x < 57 && point.y > 3 && point.y < 41) : [];
  const shelterRisk = new Map(shelters.map(point => [point, incomingPressure(state, opponent, point, true)]));
  const cards = new Map(roster.stratagems.map(card => [card.id, card]));
  const assignments: Assignment[] = assessments.map(({ unit, location, carrier, position, live }) => {
    const assigned = destination.get(unit.id);
    const role: Role = location === 'lost' ? 'lost' : location === 'reserve' || location === 'transport' ? 'reserve' :
      assigned?.role ?? 'fire';
    const carrierTarget = carrier && destination.get(unitId(carrier))?.target;
    const fallback = targets.slice().sort((a, b) => {
      const priority = (goal: typeof a) => value(goal.index) - riskAt(goal.index) * .25 - dist(position ?? middle, goal.position) / Math.max(1, unit.movement) -
        (assignedLanes.get(goal.index) ?? 0) * 1.5;
      return priority(b) - priority(a);
    })[0];
    const reserveTarget = role === 'reserve' && !carrier ? targets.slice().sort((a, b) =>
      (assignedLanes.get(a.index) ?? 0) - (assignedLanes.get(b.index) ?? 0) ||
      dist(position ?? middle, a.position) - dist(position ?? middle, b.position))[0] : undefined;
    if (reserveTarget) assignedLanes.set(reserveTarget.index, (assignedLanes.get(reserveTarget.index) ?? 0) + 1);
    const target = assigned?.target ?? (carrierTarget || undefined) ?? reserveTarget ?? fallback ?? centre;
    if (target && !assigned && !reserveTarget && role === 'fire') assignedLanes.set(target.index, (assignedLanes.get(target.index) ?? 0) + 1);
    const shelter = target && shelters.filter(point => dist(point, target.position) <= Math.min(9, Math.max(4, unit.movement)))
      .sort((a, b) => dist(position ?? middle, a) + dist(a, target.position) + (shelterRisk.get(a) ?? 0) -
        dist(position ?? middle, b) - dist(b, target.position) - (shelterRisk.get(b) ?? 0))[0];
    const staging = role === 'home' || role === 'mission' ? target?.position : shelter ?? target?.position;
    const qualified = (name: string) => unit.stratagems.map(id => cards.get(id))
      .find(card => card && normalizeKeyword(card.name) === name);
    const named = role === 'escort' ? ['heroic intervention', 'counteroffensive'] : role === 'reserve' ? ['rapid ingress'] :
      role === 'fire' ? ['fire overwatch', 'smokescreen'] : role === 'lead' ? ['crushing impact', 'command re-roll'] :
        ['insane bravery', 'smokescreen'];
    const armyCard = unit.stratagems.map(id => cards.get(id)).find(card => card?.detachment &&
      (!card.phases?.length || card.phases.some(phase => rolePhases[role].includes(normalizeKeyword(phase)))) &&
      !(unit.aircraft && role === 'reserve') &&
      usefulEffects[role].test([card.when, card.effect].filter(Boolean).join(' ')));
    const stratagem = role === 'lost' ? undefined : armyCard ?? named.map(qualified).find(Boolean);
    const here = role === 'home' && home && layout && live.some(model =>
      model.position && modelInObjectiveRange(model, layout.objectives[home.index]));
    const coveredGoal = role === 'mission' && target && layout && live.length > 0 &&
      live.every(model => model.position && isHidden(state, model)) &&
      live.some(model => model.position && modelInObjectiveRange(model, layout.objectives[target.index]));
    const holdReason = here ? 'Отряд уже находится в зоне домашней цели и сохраняет гарнизон.' :
      coveredGoal ? 'Отряд уже в Hidden в зоне назначенной цели и готов к миссионному действию.' : undefined;
    const tasks: Record<Role, [string, string]> = {
      home: ['Удержать домашнюю цель и экранировать подступы.', 'Сохранить контроль. Передать задачу только после прибытия смены.'],
      mission: [completionTask + '.', 'Перейти к следующей доступной цели или повторить миссионное действие.'],
      lead: ['Продвинуться через Hidden или за подложку к позиции атаки.', 'Оспорить цель и атаковать подходящую цель в пределах поддержки.'],
      escort: ['Выйти в укрытие рядом с ведущим, сохранив маршрут для контрчарджа.', 'Прикрыть ведущего. Если угроза сместится, взять его задачу или закрыть подход.'],
      fire: ['Занять прикрытую позицию с выходом на линию огня по приоритетному направлению.', 'Выйти на огневую позицию для поддержки выбранного направления.'],
      reserve: [carrier ? 'Согласовать точку высадки с маршрутом транспорта.' : 'Спланировать легальную точку выхода из резерва.',
        'Выйти при открытии окна и занять назначенное направление или восстановить поддержку.'],
      lost: ['Выведен из боя.', 'Задача переназначена оставшимся отрядам.'],
    };
    const stage = (round: number, task: string, point?: Point): Stage => ({
      round, task, objective: role === 'lost' ? undefined : target?.index, position: role === 'lost' ? undefined : point,
    });
    return { unit: unit.id, name: unit.name, role, location, partner: assigned?.partner, carrier, holdReason,
      entry: location === 'reserve' ? unit.aircraft ? 'strategic' :
        formation ? formation.deepStrike?.includes(Number(unit.id.split('-')[1])) ? 'deepStrike' : 'strategic' :
          unit.deepStrike ? 'deepStrike' : 'strategic' : undefined,
      now: stage(state.round, tasks[role][0], staging),
      next: stage(Math.min(5, state.round + 1), state.round === 5 && role !== 'lost' ?
        'Сохранить вклад отряда до финального подсчёта очков.' : tasks[role][1], target?.position),
      reconsider: role === 'home' ? 'Контроль потерян или прибыла смена.' :
        'Маршрут перекрыт, поддержки больше нет, приоритет миссии изменился или цель вышла из доступной зоны.',
      ...(assigned?.link ? { link: assigned.link } : {}),
      stratagem: stratagem && { id: stratagem.id, name: stratagem.name, cost: stratagem.cost,
        when: stratagem.when, target: stratagem.target, restrictions: stratagem.restrictions } };
  });
  const cp = state.scores?.[actor]?.cp ?? 0;
  const reserve = assignments.filter(unit => unit.stratagem?.cost && unit.stratagem.cost <= cp)
    .sort((a, b) => Number(b.role === 'escort') - Number(a.role === 'escort') ||
      Number(b.role === 'mission') - Number(a.role === 'mission'))[0];
  return { actor, round: state.round, revision: (previous?.revision ?? 0) + 1, primary: mission?.primary,
    secondary: secondaryCards, cp, units: assignments, objectiveValues, opponent, ...(strategicLanes ? { strategicLanes } : {}),
    ...(groupHoldPlanning ? { groupHoldPlanning } : {}),
    ...(holderSuccession ? { holderSuccession } : {}),
    cpReservation: reserve?.stratagem?.cost ? { unit: reserve.unit, stratagem: reserve.stratagem.id, cost: reserve.stratagem.cost } : undefined };
}

// Compare the whole board, not merely how many units arrived at their
// assigned markers. The enemy approach is a pressure bound from geometry;
// it is not treated as a witnessed route or a forecast of future VP.
export function groupHoldValue(state: Snapshot, actor: Seat, values: readonly number[] = []) {
  const rival = actor === 1 ? 2 : 1;
  const occupants = effectiveControl(state);
  const enemies = (state.models ?? []).filter(model => model.owner === rival && model.position && model.wounds > 0 && !model.battleShocked);
  return occupants.reduce((total, goal, index) => {
    const objective = state.layout?.objectives[index];
    if (!objective) return total;
    const potential = new Map<string, number>();
    for (const piece of enemies) {
      if (modelInObjectiveRange(piece, objective) ||
          distanceToObjective(piece, objective) > movementCharacteristic(state, piece) + 3) continue;
      const id = unitId(piece.id);
      potential.set(id, (potential.get(id) ?? 0) + piece.oc);
    }
    const hostile = goal.oc[rival];
    const pressure = Math.max(0, ...potential.values());
    if (!hostile && !pressure) return total;
    const defending = goal.oc[actor];
    if (!defending) return total;
    const own = new Set(goal.contributing.filter(id => id.startsWith(actor + '-')).map(unitId));
    const target = Math.max(1, Math.min(12, hostile + pressure + 1));
    const weight = Math.max(.75, Math.min(2, (values[index] ?? 3) / 3));
    return total + weight * (
      2 * Math.min(1, defending / target) +
      Number(goal.controller === actor) * (1 + .5 * Number(own.size > 1 && defending >= target))
    );
  }, 0);
}

// Experimental stress test, not a damage forecast. Only one exposed scoring
// unit is removed, and only a different, physically contributing unit can
// be credited as the replacement. Visibility/range here are geometric.
export function prepareHolderSuccession(state: Snapshot, actor: Seat) {
  if (![2, 4, 5].includes(state.round) || state.active !== actor || state.phase !== 1 ||
      !state.layout || !state.missions || !state.firstPlayer || state.preBattle ||
      (state.round === 5 && state.firstPlayer !== actor)) return;
  const board = state.models ?? [];
  const shooters = board.flatMap(model => {
    if (model.owner === actor || !model.position || model.wounds <= 0) return [];
    const range = Math.max(0, ...(boardModelProfile(state, model)?.weapons ?? []).map(weapon => weapon.range ?? 0));
    return range ? [{ model, range }] : [];
  });
  if (!shooters.length) return;
  const frame = { state, actor, turnStart: state, layouts: [state.layout], missions: state.missions.pack };
  const remove = (s: Snapshot, holder: string) => ({ ...s, models: s.models?.filter(m => unitId(m.id) !== holder) });
  const values = objectiveMissionValues(state, actor);
  const control = objectiveControlForState(state, false);
  const prior = movementPrimaryForecast(frame, state);
  const goals = control.map((goal, index) => ({ goal, index }))
    .filter(({ goal, index }) => goal.controller === actor && (values[index] ?? 0) > 0)
    .sort((a, b) => values[b.index] - values[a.index]);
  let selected: { index: number; holder: string; lossBoardVP: number } | undefined;
  for (const { goal, index } of goals) {
    const exposed = board.filter(piece => piece.owner === actor && piece.position && piece.wounds > 0 &&
      !piece.battleShocked && goal.contributing.includes(piece.id) &&
      shooters.some(({ model, range }) => baseDistance(model, piece) <= range && visibleToShooter(state, model, piece)))
      .sort((a, b) => b.oc - a.oc);
    if (!exposed.length) continue;
    const holder = unitId(exposed[0].id);
    const lossBoardVP = movementPrimaryForecast(frame, state, remove(state, holder)).hold;
    const backed = new Set(goal.contributing.filter(id => id.startsWith(actor + '-')).map(unitId)).size > 1;
    if (backed || lossBoardVP < prior.hold) { selected = { index, holder, lossBoardVP }; break; }
  }
  if (!selected) return;
  const { index, holder, lossBoardVP } = selected;
  const marker = state.layout.objectives[index];
  return (projected: Snapshot, moved: string | undefined) => {
    if (!moved || moved === holder) return 0;
    const nearby = (s: Snapshot) => s.models?.some(piece => unitId(piece.id) === moved && piece.position &&
      piece.wounds > 0 && piece.oc > 0 && !piece.battleShocked && modelInObjectiveRange(piece, marker));
    const before = nearby(state), after = nearby(projected);
    if (before === after) return 0;
    const withoutHolder = remove(projected, holder);
    const goal = objectiveControlForState(withoutHolder, false)[index];
    if (after && !(goal?.controller === actor && goal.contributing.some(model => unitId(model) === moved))) return 0;
    const forecast = movementPrimaryForecast(frame, projected, withoutHolder);
    if (forecast.now < prior.now) return 0;
    if (after && objectiveControlForState(projected, false).some((entry, i) => i !== index &&
      control[i]?.controller === actor && entry.controller !== actor && (values[i] ?? 0) > 0)) return 0;
    return Math.max(-4, Math.min(4, forecast.hold - lossBoardVP));
  };
}

export function rankRosterPlanMoves(state: Snapshot, plan: RosterTurnPlan, options: Decision[],
    preview: (action: Command['action']) => Snapshot | undefined) {
  const movement = options.filter(option => option.action.type === 'moveUnit' || option.action.type === 'reformUnit');
  const groupBefore = plan.groupHoldPlanning ? groupHoldValue(state, plan.actor, plan.objectiveValues) : 0;
  const succession = plan.holderSuccession && prepareHolderSuccession(state, plan.actor);
  const candidates = movement.slice(0, 18).flatMap(option => {
    const id = decisionUnit(option);
    const task = plan.units.find(unit => unit.unit === id);
    if (!task) return [];
    const unit = (snapshot: Snapshot) => (snapshot.models ?? []).filter(model =>
      unitId(model.id) === id && model.position && model.wounds > 0);
    const current = unit(state);
    if (!current.length) return [];
    const projected = preview(option.action);
    if (!projected) return [];
    const moved = unit(projected);
    const first = current[0].position, second = moved[0]?.position;
    if (!first || !second) return [];
    const target = task.now.position;
    const progress = target ? dist(first, target) - dist(second, target) : 0;
    const hiddenAfter = moved.filter(model => isHidden(projected, model)).length / moved.length;
    const concealment = hiddenAfter -
      current.filter(model => isHidden(state, model)).length / current.length;
    const immediateVP = option.movement?.features.mission ?? 0;
    const goal = task.now.objective === undefined ? undefined : state.layout?.objectives[task.now.objective];
    const reachesGoal = goal && !current.some(model => modelInObjectiveRange(model, goal)) &&
      moved.some(model => modelInObjectiveRange(model, goal));
    if (task.holdReason && goal && immediateVP <= 0 && !moved.some(model => modelInObjectiveRange(model, goal))) return [];
    const longStep = progress >= 2 && dist(first, second) >= 2;
    const firingTargets = (snapshot: Snapshot, shooters: typeof moved) => {
      const enemies = (snapshot.models ?? []).filter(model => model.owner !== plan.actor && model.position && model.wounds > 0);
      return new Set(shooters.flatMap(shooter => {
        const range = Math.max(0, ...(boardModelProfile(snapshot, shooter)?.weapons ?? []).map(weapon => weapon.range ?? 0));
        return range ? enemies.filter(target => baseDistance(shooter, target) <= range &&
          visibleToShooter(snapshot, shooter, target)).map(target => unitId(target.id)) : [];
      }));
    };
    const opensFire = !longStep && concealment <= 0 && immediateVP <= 0 && !reachesGoal && (() => {
      const before = firingTargets(state, current);
      return [...firingTargets(projected, moved)].some(target => !before.has(target));
    })();
    const groupDelta = plan.groupHoldPlanning ? Math.max(-4, Math.min(4,
      groupHoldValue(projected, plan.actor, plan.objectiveValues) - groupBefore)) : 0;
    const successionDelta = succession ? succession(projected, id) : 0;
    if (!longStep && concealment <= 0 && immediateVP <= 0 && !reachesGoal && !opensFire && groupDelta <= .3 && successionDelta <= 0) return [];
    const safety = option.movement?.features.safety ?? 0;
    const edge = Math.min(second.x, second.y, 60 - second.x, 44 - second.y) < 3 && task.role !== 'home';
    const partner = task.partner && (state.models ?? []).find(model =>
      unitId(model.id) === task.partner && model.position && model.wounds > 0)?.position;
    const coordination = partner ? Math.max(-3, Math.min(3, (dist(first, partner) - dist(second, partner)) / 2)) : 0;
    const exposure = incomingPressure(projected, plan.opponent, second, hiddenAfter > .5) -
      incomingPressure(state, plan.opponent, first, current.every(model => isHidden(state, model)));
    // Only credit preparation that can be converted by another living unit.
    // A shorter gap alone must not pull the lead through an exposed lane.
    const partnerTask = plan.strategicLanes && task.partner ? plan.units.find(unit => unit.unit === task.partner) : undefined;
    const partnerModels = partnerTask ? (state.models ?? []).filter(model =>
      unitId(model.id) === partnerTask.unit && model.position && model.wounds > 0) : [];
    const partnerReach = partnerModels.length ? Math.min(...partnerModels.map(model => boardModelProfile(state, model)?.movement ?? 0)) : 0;
    const team = plan.strategicLanes && task.link && target && partner && partnerReach > 0 && progress > 0
      ? Math.max(-4, Math.min(4,
          (Math.max(0, dist(first, partner) - partnerReach) - Math.max(0, dist(second, partner) - partnerReach)) * .75
          + (dist(second, target) <= partnerReach + 3 && dist(partner, target) <= partnerReach + 3 ? 2 : 0)
          - (exposure > 0 && dist(second, partner) > partnerReach + 3 && immediateVP <= 0 ? 3 : 0)))
      : 0;
    const score = groupDelta * 2.5 + successionDelta * 1.5 + progress + concealment * 5 + hiddenAfter * 3 + immediateVP * 2 + safety + coordination + team +
      Number(!!reachesGoal) * 3 + Number(opensFire) * 2 - Number(edge) * 4 - exposure * .45;
    const reason = concealment > 0 ? 'больше моделей в Hidden' : immediateVP > 0 ? 'лучше выполняет миссию' :
      reachesGoal ? 'выходит в зону назначенной цели' : opensFire ? 'открывает линию огня по дополнительному отряду' :
        'приближается к назначенной позиции на ' + progress.toFixed(1) + '″';
    return [{ option: { ...option, reason: [option.reason, reason, Math.abs(exposure) >= 1 &&
      (exposure > 0 ? 'выше ответная угроза соперника' : 'ниже ответная угроза соперника'),
      Math.abs(team) >= 1 && (team > 0 ? 'движение в связке · ' + task.link : 'поддержка не успевает'),
      successionDelta !== 0 && (successionDelta > 0 ? 'готовит смену держателя к начислению' : 'лишает точку смены'),
      Math.abs(groupDelta) >= .3 && (groupDelta > 0 ? 'усиливает совместное удержание' : 'ослабляет совместное удержание')].filter(Boolean).join(' · ') }, score, unit: task.unit }];
  });
  return candidates.sort((a, b) => b.score - a.score);
}

export function rankRosterPlanDeployments(plan: RosterTurnPlan, options: Decision[],
    preview: (action: Command['action']) => Snapshot | undefined) {
  return options.filter(({ action }) => action.type === 'deployGrid' || action.type === 'deployAegis').slice(0, 64)
    .flatMap(option => {
      const id = decisionUnit(option);
      const task = plan.units.find(unit => unit.unit === id);
      if (!task || task.location !== 'deploy') return [];
      const projected = preview(option.action);
      if (!projected) return [];
      const members = (projected.models ?? []).filter(model => unitId(model.id) === id && model.position && model.wounds > 0);
      if (!members.length) return [];
      const goal = task.now.objective === undefined ? undefined : projected.layout?.objectives[task.now.objective];
      const home = projected.layout?.objectives[homeObjective(projected, plan.actor)];
      const hidden = members.filter(model => isHidden(projected, model)).length;
      const protection = option.deployment?.protection ?? 0;
      const threats = option.deployment?.firstTurnThreats ?? 0;
      const estimatedDamage = option.deployment?.shootingDamage === undefined ? undefined :
        option.deployment.shootingDamage + (option.deployment.chargeDamage ?? 0);
      const response = option.deployment?.response;
      const damageShare = Math.min(1, (estimatedDamage ?? 0) / members.reduce((sum, model) => sum + model.wounds, 0));
      const index = Number(id?.split('-')[1]);
      const unitPoints = projected.armies?.[plan.actor]?.[index]?.points ?? 100;
      const cargoPoints = projected.setup?.formations?.[plan.actor]?.passengers.filter(entry => unitId(entry.transport) === id)
        .reduce((sum, entry) => sum + (projected.armies?.[plan.actor]?.[entry.unit]?.points ?? 100), 0) ?? 0;
      const trade = response && estimatedDamage !== undefined ? response.value * (1 - damageShare) -
        damageShare * (unitPoints + cargoPoints * damageShare) : undefined;
      const holdsGoal = goal && members.some(model => model.oc > 0 && modelInObjectiveRange(model, goal));
      const holdsHome = home && members.some(model => model.oc > 0 && modelInObjectiveRange(model, home));
      const gap = goal ? Math.min(...members.map(model => distanceToObjective(model, goal))) : 0;
      const shelteredApproach = hidden === members.length && (response?.progress ?? 0) >= 1;
      const matches = task.role === 'home' ? !!holdsGoal || gap <= 6 : !holdsHome || !!holdsGoal || shelteredApproach;
      const edge = Math.min(...members.map(({ position }) => Math.min(position!.x, 60 - position!.x, position!.y, 44 - position!.y)));
      const allies = (projected.models ?? []).filter(model => model.owner === plan.actor && model.position && model.wounds > 0 && unitId(model.id) !== id);
      const supportGap = allies.length ? Math.min(...members.flatMap(model => allies.map(ally => dist(model.position!, ally.position!)))) : 0;
      const pressure = incomingPressure(projected, plan.opponent, members[0].position!, hidden * 2 >= members.length);
      const score = -gap - Math.max(0, 3 - edge) * 3 - Math.max(0, supportGap - 6) * .8 - pressure * .5;
      const reason = matches && goal ? `По плану · ${goal.name} · до цели ${gap.toFixed(1)}″` : undefined;
      return [{ option: reason ? { ...option, reason: [option.reason, reason].filter(Boolean).join(' · ') } : option,
        score, hidden, protection, threats, estimatedDamage, trade, matches, unit: task.unit, task: task.role }];
    }).sort((a, b) => Number(b.matches) - Number(a.matches) ||
      Number(b.option.deployment?.leavesRoom === true) - Number(a.option.deployment?.leavesRoom === true) ||
      (a.trade !== undefined && b.trade !== undefined ? b.trade - a.trade : 0) ||
      (a.estimatedDamage !== undefined && b.estimatedDamage !== undefined ? a.estimatedDamage - b.estimatedDamage : a.threats - b.threats) ||
      b.hidden - a.hidden || (a.estimatedDamage === undefined && a.threats ? b.protection - a.protection : 0) ||
      b.score - a.score || b.protection - a.protection);
}

export function prioritizeRosterPlan(state: Snapshot, plan: RosterTurnPlan, options: Decision[],
    preview: (action: Command['action']) => Snapshot | undefined): Decision[] {
  const declaration = options.find(({ action }) => action.type === 'declareFormation')?.action;
  if (declaration?.type === 'declareFormation') {
    const protectedUnits = new Set(plan.units.filter(unit => unit.role === 'home' || unit.role === 'mission')
      .map(unit => Number(unit.unit.split('-')[1])));
    const formation = declaration.formation;
    const adjusted = { ...declaration, formation: { ...formation,
      reserves: formation.reserves.filter(index => !protectedUnits.has(index)),
      deepStrike: formation.deepStrike?.filter(index => !protectedUnits.has(index)),
      passengers: formation.passengers.filter(entry => !protectedUnits.has(entry.unit)),
    } };
    if (JSON.stringify(adjusted) !== JSON.stringify(declaration) && preview(adjusted)) {
      return [{ action: adjusted, reason: 'Гарнизон и исполнитель миссии начинают на поле.' }, ...options];
    }
    return options;
  }
  if (!state.firstPlayer) {
    const ranked = rankRosterPlanDeployments(plan, options, preview);
    const administrative = options.filter(({ action }) => action.type !== 'deployGrid' && action.type !== 'deployAegis');
    const preferred = ranked.filter(entry => entry.matches).map(({ option }) => option);
    if (preferred.length || administrative.length) return [...preferred, ...administrative];
    // The roster assignment is a preference, never a new deployment rule.
    // If even every reducer-approved placement fails the role preference,
    // retain all legal choices in the original order rather than stalling.
    const legal = new Set(ranked.map(({ option }) => option.action));
    return legal.size ? options.filter(({ action }) => legal.has(action)) : options;
  }
  if (state.phase !== 1 || state.active !== plan.actor || state.preBattle || state.pending || state.moveImpacts?.length) return options;
  const isMove = (decision: Decision) => decision.action.type === 'moveUnit' || decision.action.type === 'reformUnit';
  const ranked = rankRosterPlanMoves(state, plan, options, preview).map(({ option }) => option);
  const specials = options.filter(option => !isMove(option) && option.action.type !== 'request');
  const opening = options[0];
  const tactical = opening && specials.includes(opening) ? [...specials, ...ranked] : [...ranked, ...specials];
  const close = options.find(option => option.action.type === 'request');
  const screened = new Set(ranked.map(({ action }) => JSON.stringify(action)));
  return [...tactical, ...(close ? [{ ...close, reason: ranked.length ? close.reason :
    'В проверенных вариантах нет движения, которое улучшает позицию, укрытие или задачу.' }] : []),
    ...options.filter(option => isMove(option) && !screened.has(JSON.stringify(option.action)))];
}
