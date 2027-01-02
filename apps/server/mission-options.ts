import {
  secondaryCardMaximum, footprintInTableQuarter, sensorRelicSecured, punishmentDeparturePoints,
  surveilTheFoePoints, deathTrapAreas, missionTerritory, burdenGuardedObjectives, burdenOfTrustPoints,
  destroyedEnemyUnitsThisTurn, noPrisonersPoints, overwhelmingForceDestroyedUnits, overwhelmingForcePoints,
  modelInObjectiveRange, defendStrongholdPoints, displayOfMightPoints, forwardPositionPoints,
  secureNoMansLandPoints, temptingTargetPoints, distanceToObjective, fitsZone, hasKeyword,
  exactFootprintPointDistance, minimumFootprintProjection, movementPhaseKey, objectiveAreas,
  objectiveControlForState, touchesZone, type Command, type Layout, type RoomEvent, type Seat, type Snapshot,
  beaconSecondaryPoints, cleansedObjectives, plunderSecondaryPoints, plunderTerrainAreas,
  vanguardOperationOptions, vanguardOperationCompleted, cpTurn
} from '@techlab/protocol';

type Action = Command['action'];
type Model = NonNullable<Snapshot['models']>[number];
type Point = NonNullable<Model['position']>;
type Positioned = Model & { position: Point };
type Unit = Positioned[];
type ScoringOption = { action: Action; reason?: string };
type ScoringFrame = Partial<ReturnType<typeof decisionHistory>> & {
  state: Snapshot;
  actor: Seat;
  turnStart: Snapshot;
};
const enemySeat = (seat: Seat): Seat => seat === 1 ? 2 : 1;
const unitOf = (model: Model) => model.id.split('-').slice(0, 2).join('-');
const onField = (model: Model): model is Positioned => !!model.position && model.wounds > 0;
const describe = (action: Action, reason?: string): ScoringOption => ({ action, reason });

export function effectiveControl(state: Snapshot) {
  return objectiveControlForState(state).map((entry, index) => {
    const saved = state.objectiveState?.[index];
    return { ...entry, controller: saved?.override ? saved.override.controller : entry.controller ?? saved?.secured ?? null };
  });
}

export function destroyedUnitKeys(before: Snapshot, after: Snapshot, owner: Seat) {
  const live = new Set((after.models ?? []).filter(model => model.owner === owner && model.wounds > 0).map(unitOf));
  return new Set((before.models ?? []).filter(model => model.owner === owner && model.wounds > 0 && !live.has(unitOf(model))).map(unitOf));
}

export function decisionHistory(events: (RoomEvent & { after?: Snapshot; before?: Snapshot })[], state: Snapshot, actor: Seat) {
  const suffix = ' · окно ' + movementPhaseKey(state);
  const own = events.filter(event => !event.voided && event.actor === actor);
  // Legacy Secure Asset bot decisions used a generic action and the unit's
  // generated label, rather than a recorded objective action. Never infer it
  // from arbitrary score reasons, and do not assign an ambiguous performer.
  const assetLegacy = [...own].reverse().flatMap(event => {
    if (event.actionType !== 'setUnitAction') return [];
    const match = /^(.*?) · Экшен · ИИ: Secure Asset · цель (\d+) · ход (\d+):([12])$/.exec(event.label);
    if (!match || Number(match[3]) !== state.round || Number(match[4]) !== actor ||
        event.after && (event.after.phase !== 2 || event.after.active !== actor)) return [];
    const turn = cpTurn(state);
    const identity = event.after ?? state;
    // A genuine old policy only started Secure Asset if no other friendly
    // unit had started an action. Use that historical selection, not the
    // present name (several same-named units can exchange roles).
    const units = [...new Set((identity.models ?? []).filter(model => model.owner === actor && model.unit === match[1] &&
      (!event.after || identity.unitActions?.[unitOf(model)] === turn &&
        identity.interruptedUnitActions?.[unitOf(model)] !== turn)).map(unitOf))];
    return units.length === 1 && state.unitActions?.[units[0]] === turn &&
      state.interruptedUnitActions?.[units[0]] !== turn ? [{ unit: units[0], objective: Number(match[2]) }] : [];
  })[0];
  // Compatibility with already-started legacy bot actions. The entire label
  // must be a real setUnitAction result with an agent suffix, not a user-entered
  // score reason that merely contains the same suffix.
  const sabotageObjectives = Object.fromEntries(own.flatMap(event => {
    if (event.actionType !== 'setUnitAction') return [];
    const match = /^(.*?) · Экшен · ИИ: Sabotage · отряд ([12]-\d+) · цель (\d+) · ход (\d+):([12])$/.exec(event.label);
    const model = match && state.models?.find(model => model.owner === actor && unitOf(model) === match[2]);
    return match && model?.unit === match[1] && Number(match[4]) === state.round && Number(match[5]) === actor &&
      (!event.after || event.after.phase === 2 && event.after.active === actor) ? [[match[2], Number(match[3])]] : [];
  }));
  // Old bot turns stored a generic action label. Accept only the
  // original typed event, never an arbitrary proposed score reason.
  const vanguard = [...own].reverse().flatMap(event => {
    if (event.actionType !== 'setUnitAction') return [];
    const match = /^(.*?) · Экшен · ИИ: Vanguard Operation · unit ([12]-\d+) · area (\d+) · turn (\d+):([12])$/.exec(event.label);
    if (!match || Number(match[4]) !== state.round || Number(match[5]) !== actor || !match[2].startsWith(actor + '-')) return [];
    const unit = match[2], area = Number(match[3]), turn = cpTurn(state), identity = event.after ?? state;
    if (!identity.models?.some(model => model.owner === actor && unitOf(model) === unit && model.unit === match[1])) return [];
    if (event.after) {
      if (identity.phase !== 2 || identity.active !== actor || identity.unitActions?.[unit] !== turn ||
          identity.interruptedUnitActions?.[unit] === turn) return [];
      // Use the saved actual pre-action state. Very old rows may not have
      // before_state; undo only the action entry in that after snapshot.
      const opening = event.before ?? { ...identity, unitActions: { ...identity.unitActions } };
      if (!event.before) delete opening.unitActions?.[unit];
      if (!vanguardOperationOptions(opening, actor, unit).includes(area)) return [];
    } else if (!plunderTerrainAreas(state, actor).some(entry => entry.index === area) ||
        state.unitActions?.[unit] !== turn) return [];
    return [{ unit, area }];
  })[0];
  let previousTurnLosses: number | undefined;
  if (state.phase >= 2 && state.active === actor && state.round >= 2 &&
      ['Meatgrinder', "Destroyer's Wrath"].includes(state.missions?.players?.[actor]?.primary ?? '')) {
    const previousRound = state.round - Number(state.firstPlayer === actor);
    const previous = events.find(event => !event.voided && event.after?.firstPlayer && !event.after.preBattle &&
      event.after.active === enemySeat(actor) && event.after.round === previousRound && event.after.phase === 0)?.after;
    const current = events.find(event => !event.voided && event.after?.firstPlayer && !event.after.preBattle &&
      event.after.active === actor && event.after.round === state.round && event.after.phase === 0)?.after;
    if (previous && current) previousTurnLosses = destroyedUnitKeys(previous, current, actor).size;
  }
  let destroyedFromObjective = state.primaryObjectiveKillTurn === state.round * 2 + actor;
  if (!destroyedFromObjective && state.phase === 4 && state.active === actor && state.missions?.players?.[actor]?.primary === 'Purge and Secure') {
    let previous: Snapshot | undefined;
    for (const event of events) {
      if (event.voided || !event.after) continue;
      const before = previous;
      previous = event.after;
      if (!before || before.active !== actor || before.round !== state.round || before.pending?.type !== 'shot' ||
          before.pending.player !== actor || !destroyedUnitKeys(before, event.after, enemySeat(actor)).size) continue;
      const shooter = before.pending.attacker.split('-').slice(0, 2).join('-');
      if (before.models?.some(model => unitOf(model) === shooter && onField(model) &&
          before.layout?.objectives.some(objective => onObjective(model, objective)))) {
        destroyedFromObjective = true;
        break;
      }
    }
  }
  return {
    // A window label by itself is not a VP award: manual score edits
    // can legitimately record an unchanged value. Never let a zero/decrease
    // or a non-primary command suppress the engine's pending award.
    primaryScored: own.some(event => {
      if (event.actionType != null && event.actionType !== 'proposeScore') return false;
      const label = event.label.split(' · ИИ: ', 1)[0];
      const score = /^(?:Игрок ([12])) · основная миссия · (\d+) → (\d+) VP(?: · |$)/.exec(label);
      if (!score || Number(score[1]) !== actor || Number(score[3]) <= Number(score[2]) ||
          !label.endsWith(suffix)) return false;
      // Current rooms expose authoritative deltas. Old replay records (and
      // pre-ledger agent turns) may only carry the numeric receipt.
      if (event.vp) return event.vp.some(entry => entry.player === actor &&
        entry.category === 'primary' && entry.round === state.round && entry.delta > 0);
      if (event.before && event.after) return (event.after.scores?.[actor]?.primary ?? 0) >
        (event.before.scores?.[actor]?.primary ?? 0);
      return true;
    }),
    secureAssetObjective: assetLegacy?.objective, secureAssetUnit: assetLegacy?.unit,
    sabotageObjectives,
    vanguardAction: vanguard,
    previousTurnLosses,
    destroyedFromObjective,
  };
}

function unitsOf(models: Positioned[], actor: Seat) {
  const units = new Map<string, Unit>();
  for (const model of models.filter(model => model.owner === actor)) {
    const unit = unitOf(model);
    const entries = units.get(unit) ?? [];
    entries.push(model);
    units.set(unit, entries);
  }
  return units;
}

export function objectivePoint(objective: Layout['objectives'][number]): Point | undefined {
  if (objective.marker) return objective.marker;
  const points = objectiveAreas(objective)[0];
  if (points?.length) return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

const centre = { x: 30, y: 22 };
const eligibleForMission = (model: Positioned) => !model.battleShocked && !hasKeyword(model.keywords, 'AIRCRAFT');

export function homeObjective(state: Snapshot, actor: Seat) {
  return state.layout?.objectives.findIndex(objective => objective.name.startsWith('Домашняя цель ' +
    (state.setup?.defender === actor ? 'защитника' : 'атакующего'))) ?? -1;
}

function onObjective(model: Positioned, objective: Layout['objectives'][number]) {
  return distanceToObjective(model, objective) <= (objectiveAreas(objective).length ? 1e-7 : 3);
}

export function unitQuarter(unit: Unit, requireMissionEligibility = true) {
  if (requireMissionEligibility && !unit.every(eligibleForMission)) return -1;
  const position = unit[0].position;
  const quarter = Number(position.x > 30) + 2 * Number(position.y > 22);
  return unit.every(model => footprintInTableQuarter(model, quarter) &&
    exactFootprintPointDistance(model, centre) > 6 + 1e-7) ? quarter : -1;
}

const edgeGaps = [(p: Point) => p.x, (p: Point) => 60 - p.x, (p: Point) => p.y, (p: Point) => 44 - p.y];

function outflankTerritoryDistance(state: Snapshot, actor: Seat) {
  const other = missionTerritory(state, enemySeat(actor));
  if (other) return { measure: other.signedDistance, threshold: 1e-7 };
  const home = state.layout?.objectives[homeObjective(state, actor)];
  const enemy = state.layout?.objectives[homeObjective(state, enemySeat(actor))];
  const a = home && objectivePoint(home), b = enemy && objectivePoint(enemy);
  if (!a || !b) return;
  const dx = b.x - a.x, dy = b.y - a.y;
  if (Math.abs(dx) > Math.abs(dy) * 2) return { measure: (p: Point) => (p.x - 30) * Math.sign(dx), threshold: 0 };
  if (Math.abs(dy) > Math.abs(dx) * 2) return { measure: (p: Point) => (p.y - 22) * Math.sign(dy), threshold: 0 };
}

// Core 14.01: a terrain objective is the area itself, not its display
// marker. A non-terrain objective is a 40 mm disc. For "within territory"
// a part must extend into the relevant territory; do not use the centroid.
function objectiveInTerritory(objective: Layout['objectives'][number],
    territory: NonNullable<ReturnType<typeof outflankTerritoryDistance>>) {
  const areas = objectiveAreas(objective);
  return areas.length ? areas.some(area => area.some(point => territory.measure(point) > territory.threshold)) :
    !!objective.marker && territory.measure(objective.marker) + 20 / 25.4 > territory.threshold;
}

// Sabotage's additional VP are earned by the performing unit, not
// necessarily on the selected objective. For terrain objectives, the area
// itself is the objective; a point/centroid on the other side is not decisive.
function sabotageBonus(state: Snapshot, actor: Seat, unit: string) {
  const territory = outflankTerritoryDistance(state, actor);
  if (!territory) return 0;
  const members = (state.models ?? []).filter(model => model.owner === actor && unitOf(model) === unit && onField(model));
  const forward = state.layout?.objectives.filter(objective => objectiveInTerritory(objective, territory)) ?? [];
  return forward.some(objective => members.some(model => modelInObjectiveRange(model, objective))) ? 2 : 0;
}

export function outflankStatus(state: Snapshot, actor: Seat, own: Map<string, Unit>) {
  const territory = outflankTerritoryDistance(state, actor);
  return [...own].flatMap(([unit, members]) => {
    if (!members.every(eligibleForMission)) return [];
    const outside = !!territory && members.every(model => minimumFootprintProjection(model, territory.measure) > 1e-7);
    return edgeGaps.flatMap((edge, index) => members.some(model => minimumFootprintProjection(model, edge) <= 6 + 1e-7)
      ? [{ unit, edge: index, outside }] : []);
  });
}

function primaryVP(frame: ScoringFrame, controls = effectiveControl(frame.state)) {
  const { state, actor, turnStart } = frame;
  const mission = state.missions?.players?.[actor]?.primary;
  if (frame.primaryScored || !state.layout || !mission || state.phase !== 0 && state.phase !== 4 || state.phase === 0 && state.round < 2) return;
  const own = controls.filter(goal => goal.controller === actor).length;
  const opposing = controls.filter(goal => goal.controller === enemySeat(actor)).length;
  const home = homeObjective(state, actor);
  const homeHeld = controls[home]?.controller === actor;
  const regular = state.round >= 2 && (state.round === 5 ? state.phase === 4 : state.phase === 0);
  const endTurn = state.phase === 4;
  const tokens = (state.missionObjectiveTokens ?? []).filter(token => token.owner === actor);
  const completed = (state.primaryObjectiveActions ?? []).filter(action => action.owner === actor &&
    action.turn === cpTurn(state) && action.completed && action.mission === mission);
  const nonHome = own > Number(homeHeld);
  const centreHeld = state.layout.objectives.some((goal, index) =>
    goal.name.startsWith('Центральная') && controls[index]?.controller === actor);
  const hostileHome = controls[homeObjective(state, enemySeat(actor))]?.controller === actor;
  const details: string[] = [];
  let amount = 0;
  if (mission === 'Battlefield Dominance') {
    amount = (regular ? own * 3 + (homeHeld ? Math.max(0, own - 1) * 2 : 0) : 0) +
      (state.phase === 4 && state.round <= 2 && own > opposing ? 2 : 0);
  }
  if (mission === 'Inescapable Dominion') {
    amount = (regular ? Number(own >= 2) * 5 + Number(own > opposing) * 4 : 0) +
      (state.phase === 4 && own >= 3 ? 4 : 0);
  }
  if (mission === 'Determined Acquisition') {
    const enemyTerritory = outflankTerritoryDistance(state, actor);
    const opening = effectiveControl(turnStart);
    const capturedObjective = controls.some((goal, index) => index !== home && goal.controller === actor &&
      opening[index]?.controller !== actor);
    const forward = controls.filter((goal, index) =>
      index !== home && goal.controller === actor && !!enemyTerritory &&
      objectiveInTerritory(state.layout!.objectives[index], enemyTerritory)).length;
    amount = (regular ? 3 * (own - Number(homeHeld) + forward) : 0) + (endTurn && capturedObjective ? 2 : 0);
  }
  if (['Punishment', 'Consecrate', 'Surveil the Foe', 'Vital Link', 'Death Trap', 'Smoke and Mirrors',
    'Locate and Deny', 'Triangulation', 'Gather Intel', 'Extract Relic'].includes(mission)) {
    amount = regular && nonHome ? 4 : 0;
    if (regular && own > opposing) {
      if (mission === 'Punishment') amount += 5;
      if (mission === 'Consecrate' || mission === 'Surveil the Foe') amount += 4;
    }
    if (regular && centreHeld && mission === 'Vital Link') amount += 4;
    if (endTurn && centreHeld && mission === 'Vital Link') amount += 2;
    if (endTurn && mission === 'Vital Link') amount += tokens.filter(token => token.kind === 'link' &&
      controls[token.objective]?.controller === actor && state.layout?.objectives[token.objective]?.name.startsWith('Центральная')).length;
    if (endTurn && mission === 'Triangulation' && state.round >= 2) {
      const count = tokens.filter(token => token.kind === 'triangulated').length;
      amount += [0, 3, 6, 10][Math.min(3, count)];
    }
    if (endTurn && mission === 'Smoke and Mirrors') {
      // Like Determined Acquisition, the card scores the objective itself,
      // not its operation marker, control centroid or UI display point.
      const enemyTerritory = outflankTerritoryDistance(state, actor);
      amount += tokens.filter(token => token.kind === 'decoy').reduce((sum, token) => {
        const objective = state.layout?.objectives[token.objective];
        return sum + 2 + 2 * Number(!!objective && !!enemyTerritory && objectiveInTerritory(objective, enemyTerritory));
      }, 0);
    }
    if (endTurn && mission === 'Punishment') amount += punishmentDeparturePoints(state, actor);
    if (endTurn && mission === 'Consecrate') {
      const count = tokens.filter(token => token.kind === 'consecrated').length;
      amount += count >= 3 ? 6 : count > 0 ? 3 : 0;
    }
    if (endTurn && mission === 'Gather Intel' && state.round >= 2) amount += 7 * completed.length;
    if (endTurn && mission === 'Death Trap') {
      const traps = tokens.filter(token => token.kind === 'trap');
      amount += 5 * traps.filter(token => token.turn === cpTurn(state)).length;
      const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
      const trappedAreas = traps.flatMap(token => {
        const objective = state.layout!.objectives[token.objective];
        return objective ? objectiveAreas(objective) : [];
      });
      const areas = deathTrapAreas(state.layout);
      const claimed = new Set<number>();
      for (const trap of state.deathTraps ?? []) {
        if (trap.owner !== actor || claimed.has(trap.area)) continue;
        const entry = areas[trap.area];
        if (!entry) continue;
        claimed.add(trap.area);
        trappedAreas.push(entry.area);
        if (trap.turn === cpTurn(state)) amount += entry.objective === undefined ? 2 : 5;
      }
      if ((turnStart.models ?? []).some(model => onField(model) && destroyed.has(unitOf(model)) &&
          trappedAreas.some(area => touchesZone(model, model.position, model.angle ?? 0, area)))) amount += 3;
    }
    if (endTurn && mission === 'Surveil the Foe') amount += surveilTheFoePoints(state, actor);
    if (endTurn && state.round >= 2 && mission === 'Surveil the Foe' &&
        !state.missionObjectiveTokens?.some(token => token.owner === enemySeat(actor)) &&
        !state.deathTraps?.some(trap => trap.owner === enemySeat(actor))) amount += 5;
    if (endTurn && centreHeld && state.round === 1 && mission === 'Gather Intel') amount += 6;
    if (endTurn && (mission === 'Locate and Deny' || mission === 'Extract Relic')) {
      const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
      const onMarker = (turnStart.models ?? []).some(model => onField(model) && destroyed.has(unitOf(model)) &&
        state.layout!.objectives.some(objective => onObjective(model, objective)));
      if (onMarker) amount += mission === 'Locate and Deny' ? 4 : 3;
      if (mission === 'Extract Relic' && completed.length) amount += 4;
      if (sensorRelicSecured(state, actor)) amount += 4;
    }
  }
  if (mission === 'Outmanoeuvre') {
    const objectivePoints = state.round === 1 ? (endTurn ? 4 : 0) :
      state.round < 4 ? (state.phase === 0 ? 5 : 0) : (endTurn ? 6 : 0);
    amount = (own - Number(homeHeld)) * objectivePoints + (endTurn && hostileHome ? 10 : 0);
  }
  if (mission === 'Delaying Action') {
    const holds = (prefix: string) => state.layout!.objectives.some((goal, index) =>
      goal.name.startsWith(prefix) && controls[index]?.controller === actor);
    const forwardHeld = state.layout.objectives.some((goal, index) =>
      !goal.name.startsWith('Домашняя цель') && controls[index]?.controller === actor);
    amount = regular && forwardHeld ? 4 : 0;
    if (state.phase === 4) {
      amount += 2 * destroyedUnitKeys(turnStart, state, enemySeat(actor)).size;
      if (state.round >= 2 && holds('Центральная') && holds('Цель расширения')) amount += 3;
    }
  }
  if (mission === 'Immovable Object' || mission === 'Unstoppable Force') {
    amount = regular ? (own - Number(homeHeld)) * (mission === 'Immovable Object' ? 5 : 4) : 0;
    if (state.phase === 4 && mission === 'Immovable Object' && state.layout.objectives.some((objective, index) =>
      objective.name.startsWith('Центральная') && controls[index]?.controller === actor)) amount += 3;
    if (state.phase === 4 && mission === 'Unstoppable Force') {
      if (destroyedUnitKeys(turnStart, state, enemySeat(actor)).size) amount += 3;
      if (state.round >= 2) {
        const opening = effectiveControl(turnStart);
        if (controls.some((goal, index) => index !== home && goal.controller === actor &&
            opening[index]?.controller !== actor)) amount += 3;
      }
    }
  }
  if (mission === 'Reconnaissance Sweep') {
    amount = regular && own > Number(homeHeld) ? 3 : 0;
    if (state.phase === 4) {
      const quarters = new Set([...unitsOf((state.models ?? []).filter(onField), actor).values()]
        .map(unit => unitQuarter(unit, false)).filter(quarter => quarter >= 0));
      amount += quarters.size >= 3 ? (quarters.size - 2) * 3 : 0;
      amount += destroyedUnitKeys(turnStart, state, enemySeat(actor)).size;
    }
  }
  if (mission === 'Purge and Secure') {
    amount = regular ? (own - Number(homeHeld)) * 4 : 0;
    if (state.phase === 4) {
      const destroyed = destroyedUnitKeys(turnStart, state, enemySeat(actor));
      if (state.primaryObjectiveKillTurn === state.round * 2 + actor || frame.destroyedFromObjective ||
          (turnStart.models ?? []).some(model => onField(model) &&
          destroyed.has(unitOf(model)) && state.layout!.objectives.some(objective => onObjective(model, objective)))) amount += 3;
      if (state.round >= 2) {
        const opening = effectiveControl(turnStart);
        if (controls.some((goal, index) => index !== home && goal.controller === actor && opening[index]?.controller !== actor)) amount += 3;
      }
    }
  }
  if (mission === 'Secure Asset') {
    amount = regular ? Number(own > Number(homeHeld)) * 4 + Number(own >= 3) * 4 : 0;
    if (state.phase === 4) {
      const explicit = (state.primaryObjectiveActions ?? []).some(entry =>
        entry.owner === actor && entry.turn === cpTurn(state) && entry.mission === 'Secure Asset');
      const legacyUnit = frame.secureAssetUnit, legacyIndex = frame.secureAssetObjective;
      const legacyControl = legacyIndex === undefined ? undefined : controls[legacyIndex];
      const legacyCompleted = !explicit && legacyUnit && legacyUnit.startsWith(actor + '-') &&
        legacyIndex !== home && legacyControl?.controller === actor &&
        legacyControl.contributing.some(id => id.split('-').slice(0, 2).join('-') === legacyUnit) &&
        state.unitActions?.[legacyUnit] === cpTurn(state) && state.interruptedUnitActions?.[legacyUnit] !== cpTurn(state);
      if (completed.length || legacyCompleted) amount += 4;
      const centralMarkers = state.layout.objectives.filter(goal => goal.name.startsWith('Центральная'));
      const central = new Set((turnStart.models ?? []).filter(model => model.position && model.wounds > 0 &&
        centralMarkers.some(marker => modelInObjectiveRange(model, marker)))
        .map(unitOf));
      if ([...central].some(unit => unit.startsWith(enemySeat(actor) + '-') &&
          state.models?.filter(model => unitOf(model) === unit).every(model => model.wounds <= 0))) amount += 2;
    }
  }
  if (mission === 'Sabotage') {
    amount = regular && own > Number(homeHeld) ? 4 : 0;
    if (state.phase === 4) {
      const creditedUnits = new Set<string>(), creditedObjectives = new Set<number>();
      for (const action of completed) {
        if (creditedUnits.has(action.unit) || creditedObjectives.has(action.objective)) continue;
        amount += 3 + sabotageBonus(state, actor, action.unit);
        creditedUnits.add(action.unit);
        creditedObjectives.add(action.objective);
      }
      // Only real legacy bot actions from before explicit mission actions
      // existed. Do not double-count units or objectives with explicit records.
      const explicit = (state.primaryObjectiveActions ?? []).filter(entry =>
        entry.owner === actor && entry.turn === cpTurn(state) && entry.mission === 'Sabotage');
      for (const [unit, index] of Object.entries(frame.sabotageObjectives ?? {})) {
        if (!unit.startsWith(actor + '-') || index === home || creditedUnits.has(unit) || creditedObjectives.has(index) ||
            explicit.some(entry => entry.unit === unit || entry.objective === index) ||
            state.unitActions?.[unit] !== cpTurn(state) || state.interruptedUnitActions?.[unit] === cpTurn(state) ||
            controls[index]?.controller !== actor ||
            !controls[index].contributing.some(id => id.startsWith(unit + '-'))) continue;
        amount += 3 + sabotageBonus(state, actor, unit);
        creditedUnits.add(unit); creditedObjectives.add(index);
      }
    }
  }
  if (mission === 'Search and Scour' || mission === 'Vanguard Operation') {
    const terrain = state.layout.terrainAreas ?? [];
    const within = (model: Positioned, area: Point[]) => touchesZone(model, model.position, model.angle ?? 0, area);
    const rival = enemySeat(actor);
    const fallen = destroyedUnitKeys(turnStart, state, rival);
    const destroyed = (turnStart.models ?? []).some(model => model.owner === rival && model.wounds > 0 && fallen.has(unitOf(model)) &&
      (mission === 'Vanguard Operation' || onField(model) && terrain.some(area => within(model, area))));
    const nonHome = own - Number(homeHeld);
    amount = regular ? 4 * (mission === 'Search and Scour' ? nonHome : Number(nonHome > 0)) : 0;
    if (state.phase === 4) {
      amount += Number(destroyed) * 2;
      if (mission === 'Search and Scour') amount += Number(state.layout.objectives.some((goal, index) =>
        goal.name.startsWith('Центральная') && controls[index]?.controller === actor)) * 3;
      const action = frame.vanguardAction;
      const registered = state.vanguardOperations?.find(entry => entry.owner === actor && entry.turn === state.round * 2 + actor);
      const performed = registered ? registered.completed === true : !!(action &&
        vanguardOperationCompleted(state, actor, action));
      if (mission === 'Vanguard Operation' && performed) {
        amount += 4;
        details.push('Vanguard Operation · действие выполнено: +4 VP');
      }
    }
  }
  if (mission === 'Meatgrinder' || mission === "Destroyer's Wrath") {
    const wrath = mission === "Destroyer's Wrath";
    amount = regular && own > Number(homeHeld) ? 4 : 0;
    if (wrath && amount) details.push('Контроль цели вне домашней: +4 VP');
    if (wrath && regular && own > opposing) {
      amount += 6;
      details.push('Больше целей, чем у соперника: +6 VP');
    }
    if (state.phase === 4) {
      const rival = enemySeat(actor);
      const destroyed = destroyedUnitKeys(turnStart, state, rival).size;
      if (destroyed) {
        amount += 3;
        if (wrath) details.push('Уничтожено отрядов: ' + destroyed + ' · +3 VP');
      }
      if (state.round >= 2) {
        if (frame.previousTurnLosses !== undefined && destroyed > frame.previousTurnLosses) {
          amount += wrath ? 4 : 5;
          if (wrath) details.push('Уничтожено больше отрядов, чем потеряно в предыдущем ходу: +4 VP');
        }
        if (!wrath && controls[homeObjective(state, rival)]?.controller === actor) amount += 5;
      }
    }
  }
  const previous = state.scores?.[actor]?.primary ?? 0;
  const pack = state.missions?.pack.scoring;
  const spent = state.scoringByRound?.[actor]?.[String(state.round)]?.primary ?? 0;
  const attainable = Math.min(amount, (pack?.primaryMax ?? 45) - previous, (pack?.primaryPerRound ?? 15) - spent);
  if (attainable <= 0) return;
  const calculation = details.length ? details.join(' · ') + (attainable < amount ? ' · лимит: +' + attainable + ' VP' : '') :
    'контролирует целей: ' + own + ', соперник: ' + opposing;
  return describe({ type: 'proposeScore', category: 'primary', value: previous + attainable,
    reason: mission + ' · ' + calculation + ' · окно ' + movementPhaseKey(state) });
}

export function primaryScoringOption(state: Snapshot, actor: Seat, turnStart: Snapshot,
  history: Partial<ReturnType<typeof decisionHistory>> = {}, previousTurnStart?: Snapshot) {
  const action = primaryVP({ state, actor, turnStart, ...history,
    previousTurnLosses: previousTurnStart ? destroyedUnitKeys(previousTurnStart, turnStart, actor).size : history.previousTurnLosses })?.action;
  return action?.type === 'proposeScore' ? action : undefined;
}

// Search and Scour checks whole enemy units. The dividing line belongs
// to each closed territory for containment: a base tangent to the line is
// wholly inside, but a base which crosses it is not. Use the exact footprint
// projection (including rotating ovals and multi-part hulls), not a sampled outline.
function searchTerritoryClear(state: Snapshot, actor: Seat) {
  const measure = missionTerritory(state, actor)?.signedDistance ??
    outflankTerritoryDistance(state, enemySeat(actor))?.measure;
  if (!measure) return false;
  return ![...unitsOf((state.models ?? []).filter(onField), enemySeat(actor)).values()].some(unit =>
    unit.every(model => minimumFootprintProjection(model, measure) >= -1e-7));
}

export function endOfBattlePrimaryOption(state: Snapshot, actor: Seat, controls = effectiveControl(state)) {
  const mission = state.missions?.players?.[actor]?.primary;
  if (!mission || !state.layout) return;
  const ownsEnemyHome = controls[homeObjective(state, enemySeat(actor))]?.controller === actor;
  const ownsCentre = state.layout.objectives.some((goal, index) =>
    goal.name.startsWith('Центральная') && controls[index]?.controller === actor);
  const clearTerritory = mission === 'Search and Scour' && searchTerritoryClear(state, actor);
  const objectives = controls.filter(goal => goal.controller === actor).length;
  const tokens = (state.missionObjectiveTokens ?? []).filter(token => token.owner === actor);
  const enemyHome = homeObjective(state, enemySeat(actor));
  const intel = tokens.filter(token => token.kind === 'intel');
  const intelBonus = 5 * (Number(intel.length >= 3) + Number(intel.some(token => token.objective === enemyHome)));
  const rule = sensorRelicSecured(state,actor) ? [5, 'Единственный маркер операции и область без соперника'] as const :
    mission === 'Inescapable Dominion' && ownsEnemyHome ? [5, 'Контроль домашней цели соперника'] as const :
    mission === 'Punishment' && ownsEnemyHome ? [8, 'Контроль домашней цели соперника'] as const :
    (mission === 'Vital Link' || mission === 'Vanguard Operation') && ownsEnemyHome ? [10, 'Контроль домашней цели соперника'] as const :
    mission === 'Unstoppable Force' && ownsCentre ? [5, 'Контроль центральной цели'] as const :
    mission === 'Triangulation' && objectives >= 4 ? [10, 'Контроль четырёх или более целей'] as const :
    mission === 'Smoke and Mirrors' && tokens.filter(token => token.kind === 'decoy').length >= 4 ? [10, 'Четыре точки с Decoy'] as const :
    mission === 'Consecrate' && tokens.some(token => token.kind === 'consecrated' && token.objective === enemyHome) ? [5, 'Освящена домашняя цель соперника'] as const :
    mission === 'Gather Intel' && intelBonus ? [intelBonus, 'Токены Intelligence'] as const :
    mission === 'Search and Scour' && clearTerritory ? [5, 'На вашей территории нет полностью вошедших в неё отрядов противника'] as const : undefined;
  if (!rule) return;
  const points = Math.min(rule[0], (state.missions?.pack.scoring?.primaryMax ?? 45) - (state.scores?.[actor]?.primary ?? 0));
  if (points > 0) return { mission, points, reason: rule[1] };
}

function secondaryAward(state: Snapshot, actor: Seat, award: number, allowPartial = false) {
  const limits = state.missions?.pack.scoring;
  const remaining = (limits?.secondaryMax ?? 45) - (state.scores?.[actor]?.secondary ?? 0);
  const roundRemaining = state.finalScoring ? Infinity :
    (limits?.secondaryPerRound ?? Infinity) - (state.scoringByRound?.[actor]?.[String(state.round)]?.secondary ?? 0);
  const value = Math.min(award, remaining);
  // Automatic scoring may keep a Tactical card rather than spend it for a reduced award.
  if (!allowPartial && state.missions?.players?.[actor]?.mode === 'tactical' && state.round < 5 && value > roundRemaining) return 0;
  return Math.max(0, Math.min(value, roundRemaining));
}

function beaconDecision(state: Snapshot, actor: Seat, allowPartial = false) {
  const award = beaconSecondaryPoints(state, actor);
  const points = secondaryAward(state, actor, award, allowPartial);
  if (points > 0) return describe({ type: 'scoreSecondary', card: 'beacon', points,
    reason: award === 5 ? 'Назначенный отряд вне своей территории' : 'Назначенный отряд вне своей зоны развёртывания' });
}

function cleanseDecision(state: Snapshot, actor: Seat, allowPartial = false) {
  const cleansed = cleansedObjectives(state, actor);
  if (!cleansed.length) return;
  const points = secondaryAward(state, actor, cleansed.length >= 2 ? 5 : 2, allowPartial);
  if (points > 0) return describe({ type: 'scoreSecondary', card: 'cleanse', points,
    reason: 'Очищены цели: ' + cleansed.map(entry => state.layout!.objectives[entry.objective].name).join(', ') });
}

function plunderDecision(state: Snapshot, actor: Seat, allowPartial = false) {
  const points = secondaryAward(state, actor, plunderSecondaryPoints(state, actor), allowPartial);
  if (points > 0) return describe({ type: 'scoreSecondary', card: 'plunder', points,
    reason: 'Plunder · действие выполнено на подложке вне своей территории' });
}

function secondaries(frame: Pick<ScoringFrame, 'state' | 'turnStart' | 'actor'>, own: Map<string, Unit>, sharedControl?: () => ReturnType<typeof effectiveControl>,
  allowPartial = false) {
  const { state, turnStart, actor } = frame;
  const mission = state.missions?.players?.[actor];
  if (!mission || state.phase !== 4) return [];
  const turn = state.round * 2 + state.active;
  const fixed = mission.mode === 'fixed';
  if (!secondaryAward(state, actor, 1, allowPartial)) return [];
  const out: ScoringOption[] = [];
  const beacon = beaconDecision(state, actor, allowPartial);
  if (beacon) out.push(beacon);
  const cleanse = cleanseDecision(state, actor, allowPartial);
  if (cleanse) out.push(cleanse);
  const plunder = plunderDecision(state, actor, allowPartial);
  if (plunder) out.push(plunder);
  const add = (card: string, points: number, reason: string) => {
    if (points > 0 && mission.active.includes(card) && !mission.earned[card] && mission.scoredAt?.[card] !== turn) {
      const value = secondaryAward(state, actor, points, allowPartial);
      if (value) out.push(describe({ type: 'scoreSecondary', card, points: value, reason }));
    }
  };
  if (!fixed && state.layout) {
    const controls = sharedControl?.() ?? effectiveControl(state);
    if (mission.active.includes('display-of-might')) add('display-of-might', displayOfMightPoints(state, actor),
      'Больше отрядов целиком в нейтральной зоне');
    if (state.active !== actor || (state.round === 5 && state.active !== state.firstPlayer)) {
      const guarded = burdenGuardedObjectives(state, actor);
      add('burden-of-trust', burdenOfTrustPoints(state, actor), 'Охраняемые цели: ' +
        guarded.map(guard => state.layout!.objectives[guard.objective].name).join(', '));
      const stronghold = defendStrongholdPoints(state, actor, controls);
      add('defend-stronghold', stronghold, stronghold === 5 ? 'Домашняя цель удержана, врагов в деплое нет' : 'Домашняя цель удержана');
    }
    if (state.active === actor) {
      const tempting = mission.temptingTarget;
      if (mission.active.includes('a-tempting-target') && tempting !== undefined && state.layout.objectives[tempting]) {
        add('a-tempting-target', temptingTargetPoints(state, actor, controls),
          'Под контролем назначенная цель «' + state.layout.objectives[tempting].name + '»');
      }
      add('forward-position', forwardPositionPoints(state, actor, controls),
        'Взята домашняя цель противника или все цели расширения');
      add('secure-no-man-s-land', secureNoMansLandPoints(state, actor, controls),
        'Под контролем две цели в нейтральной зоне');
      const flank = outflankStatus(state, actor, own);
      if (flank.some(entry => entry.outside)) {
        const opposite = flank.some(a => a.outside && flank.some(b => a.unit !== b.unit && (a.edge ^ 1) === b.edge));
        add('outflank', opposite ? 5 : 3, opposite ? 'Отряды у противоположных краёв' : 'Отряд у края вне своей территории');
      }
    }
  }
  if (!fixed && state.active === actor && state.layout) {
    const centre = { x: 30, y: 22 };
    const eligible = (model: Positioned) => !model.battleShocked && !hasKeyword(model.keywords, 'AIRCRAFT');
    const enemy = (state.models ?? []).filter((model): model is Positioned => model.owner !== actor && onField(model));
    const nearCentre = (model: Positioned, range: number) =>
      exactFootprintPointDistance(model, centre) <= range + 1e-7;
    if (mission.active.includes('centre-ground') &&
        [...own.values()].some(unit => unit.every(eligible) && unit.some(model => nearCentre(model, 3))) &&
        !enemy.some(model => nearCentre(model, 3))) {
      add('centre-ground', enemy.some(model => nearCentre(model, 6)) ? 3 : 5, 'Центр прикрыт, вражеских моделей в центре нет');
    }
    const zone = state.layout.zones?.[state.setup?.defender === actor ? 'attacker' : 'defender'];
    if (zone) {
      const infiltrated = [...own.values()].filter(unit => unit.every(model =>
        eligible(model) && fitsZone(model, model.position, model.angle ?? 0, zone))).length;
      add('behind-enemy-lines', Math.min(5, infiltrated * 3), 'Отряды целиком в зоне развёртывания противника: ' + infiltrated);
    }
  }
  const enemyStarts = new Map<string, Model[]>();
  for (const model of turnStart.models ?? []) {
    if (model.owner !== actor) {
      const key = unitOf(model), group = enemyStarts.get(key) ?? [];
      group.push(model);
      enemyStarts.set(key, group);
    }
  }
  const enemyNow = new Map((state.models ?? []).filter(model => model.owner !== actor).map(model => [model.id, model.wounds]));
  const destroyedUnits = [...enemyStarts.values()].filter(unit => unit.some(model => model.wounds > 0) &&
    unit.every(model => enemyNow.get(model.id) === 0));
  if (!fixed) {
    const prisoners = destroyedEnemyUnitsThisTurn(state, actor, turnStart);
    add('no-prisoners', noPrisonersPoints(state, actor, turnStart),
      'Уничтожены отряды: ' + prisoners.map(unit => unit[0].unit).join(', ').slice(0, 175));
  }
  if (!fixed) {
    const onObjectives = overwhelmingForceDestroyedUnits(state, actor, turnStart);
    add('overwhelming-force', overwhelmingForcePoints(state, actor, turnStart),
      'Уничтожены отряды, начавшие ход у целей: ' + onObjectives.length);
  }
  const largeUnits = destroyedUnits.filter(unit => unit.filter(model => !turnStart.horrorSplitAdded?.includes(model.id)).length >= 13);
  if (largeUnits.length) {
    const reason = 'Уничтожены отряды с исходной численностью 13+ · ' + largeUnits.map(unit => unit[0].unit).join(', ');
    if (fixed && mission.active.includes('a-grievous-blow') && mission.scoredAt?.['a-grievous-blow'] !== turn) {
      const points = secondaryAward(state, actor, Math.min(largeUnits.length * 4,
        (state.missions?.pack.scoring?.fixedCardMax ?? 20) - (mission.earned['a-grievous-blow'] ?? 0)), allowPartial);
      if (points > 0) out.push(describe({ type: 'scoreSecondary', card: 'a-grievous-blow', points, reason }));
    } else if (!fixed) add('a-grievous-blow', 5, reason);
  }
  const characters = (turnStart.models ?? []).filter(model => model.owner !== actor && hasKeyword(model.keywords, 'CHARACTER'));
  const killedCharacters = characters.filter(model => model.wounds > 0 &&
    state.models?.some(current => current.id === model.id && current.wounds <= 0));
  if (!fixed && characters.length && (killedCharacters.length ||
      characters.every(model => state.models?.some(current => current.id === model.id && current.wounds <= 0)))) {
    add('assassination', 5, 'Уничтожены вражеские CHARACTER');
  }
  if (fixed && killedCharacters.length && mission.active.includes('assassination') && mission.scoredAt?.assassination !== turn &&
      (mission.earned.assassination ?? 0) < (state.missions?.pack.scoring?.fixedCardMax ?? 20)) {
    out.push(describe({ type: 'scoreSecondary', card: 'assassination',
      points: killedCharacters.reduce((total, model) => total + 3 + Number(model.maxWounds >= 4), 0),
      reason: 'Уничтожены CHARACTER · ' + killedCharacters.map(model => model.name).join(', ') }));
  }
  const destroyed = (turnStart.models ?? []).filter(model =>
    model.owner !== actor && model.maxWounds >= 10 && model.wounds > 0 &&
    state.models?.some(current => current.id === model.id && current.wounds <= 0));
  if (destroyed.length && mission.active.includes('bring-it-down') && mission.scoredAt?.['bring-it-down'] !== turn &&
    (!fixed || (mission.earned['bring-it-down'] ?? 0) < (state.missions?.pack.scoring?.fixedCardMax ?? 20))) {
    out.push(describe({ type: 'scoreSecondary', card: 'bring-it-down', points: fixed ? destroyed.length * 4 : 5,
      reason: 'Уничтожены модели с W10+ · ' + destroyed.map(model => model.name).join(', ') }));
  }
  if (state.active !== actor || !mission.active.includes('engage-on-all-fronts') ||
      mission.scoredAt?.['engage-on-all-fronts'] === turn ||
      (fixed && (mission.earned['engage-on-all-fronts'] ?? 0) >= (state.missions?.pack.scoring?.fixedCardMax ?? 20))) return out;
  const quarters = new Set<number>();
  for (const members of own.values()) {
    const quarter = unitQuarter(members);
    if (quarter >= 0) quarters.add(quarter);
  }
  if (quarters.size >= 3) out.push(describe({ type: 'scoreSecondary', card: 'engage-on-all-fronts',
    points: (quarters.size === 4 ? 4 : 2) + Number(!fixed), reason: 'Присутствие в четвертях · ' + quarters.size }));
  return out;
}

export function secondaryScoringOptions(state: Snapshot, actor: Seat, turnStart: Snapshot, sharedControl?: () => ReturnType<typeof effectiveControl>,
  { allowPartial = false } = {}) {
  return secondaries({ state, actor, turnStart }, unitsOf((state.models ?? []).filter(onField), actor), sharedControl, allowPartial)
    .flatMap(({ action }) => {
      if (action.type !== 'scoreSecondary') return [];
      const mission = state.missions?.players?.[actor];
      const cap = mission ? (secondaryCardMaximum(state.missions?.pack, mission.mode) ?? (mission.mode === 'fixed' ? 20 : Infinity)) - (mission.earned[action.card] ?? 0) : Infinity;
      const points = secondaryAward(state, actor, Math.min(action.points, cap), allowPartial);
      return points > 0 ? [{ ...action, points, reason: action.reason?.slice(0, 240) }] : [];
    });
}
