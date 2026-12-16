import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { activeFightOnDeath, activePostShotChoice, activeProximityShot, baseDistance, boardModelProfile, bondsmanOptions, canSelectHyperAdaptation, canWarCry, command, currentFightMovement, datasheetRedeployOptions, detonatorOptions, fightOrder, forcedMoraleDecision, incoherentUnits, invalidMovementPositions, matchesMissionPair, missionRulesDatasetUrl, mortalWoundTargets, objectiveControlForState, officialPhaseNames, pendingAttackStratagemOptions,
  counteroffensiveOptions, counteroffensiveOwner, khorneBlessingWindow, moraleAbilityOptions, openingObjectiveStratagemOptions, openingRosterStratagemOptions, primaryPair, smokescreenOptions, temptingTargetChoices, visibleToShooter,
  type Command, type Layout, type MissionPack, type Room, type Seat, type Snapshot } from '@techlab/protocol';
import { decisionHistory, pendingModelReturns, primaryScoringOption, secondaryScoringOptions } from './ai-policy.ts';
import { armyReference } from './army-reference.ts';
import { applyAction, fieldUnits, MatchError } from './match.ts';
import { withEvaluationSeed } from './match-random.ts';
import { checkedDeployments } from './model-deployment.ts';

type MissionRules = { version: string; primaries: { matrix: Record<string, Record<string, { mission: string }>> };
  secondaries: { cards: { name: string; id?: string }[] } };
let missionRules: Promise<MissionRules | undefined> | undefined;

function loadMissionRules() {
  missionRules ??= fetch(missionRulesDatasetUrl, { signal: AbortSignal.timeout(3_000) })
    .then(response => response.ok ? response.json() as Promise<MissionRules> : undefined)
    .catch(() => undefined);
  return missionRules;
}
const forbidden = /^(?:adjust|edit|recordManual|declareManual|rollManual|proposeManual|setRoster|setWounds|setBattleShock|setObjective|setFree|destroyModels|rollback|redo|endMatch|replaceRoster|markUnit)/;
const schemas = new Map<string, (typeof command.shape.action.options)[number]>();
for (const schema of command.shape.action.options) {
  const type = schema.shape.type;
  for (const name of 'values' in type ? type.values : 'options' in type ? type.options : []) {
    if (typeof name === 'string' && !forbidden.test(name)) schemas.set(name, schema);
  }
}

export function codexGameAction(payload: unknown, version: number): Command {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const raw = payload as Record<string, unknown>;
    const type = raw.type ?? raw.action;
    if (type === 'deployGrid' || type === 'completeDeployment') {
      const id = raw.id ?? raw.anchor;
      if (raw.type !== undefined && raw.action !== undefined && raw.type !== raw.action ||
          raw.id !== undefined && raw.anchor !== undefined && raw.id !== raw.anchor) {
        throw new MatchError('Для развёртывания укажите один type и один id без противоречащих значений.');
      }
      if (typeof id !== 'string' || raw.unit !== undefined &&
          (typeof raw.unit !== 'string' || !id.startsWith(raw.unit + '-'))) {
        throw new MatchError(`${type}: поле id должно содержать ID модели из выбранного отряда, например 2-0-0-0.`);
      }
      payload = { ...raw, type, id };
    }
    if (typeof type !== 'string' || !schemas.has(type)) {
      throw new MatchError('Такая команда или отсутствие поля type недоступны ИИ. Для поиска используйте инструмент commands.');
    }
  }
  const parsed = command.safeParse({ id: randomUUID(), version, action: payload });
  if (!parsed.success) throw new MatchError('Команда не соответствует схеме: ' +
    parsed.error.issues.slice(0, 3).map(issue => issue.path.join('.') + ' · ' + issue.message).join('; '));
  const action = parsed.data.action;
  if (!schemas.has(action.type) || 'override' in action && action.override !== undefined ||
      'external' in action && action.external !== undefined ||
      'externalTarget' in action && action.externalTarget !== undefined ||
      'source' in action && typeof action.source === 'object' && action.source?.kind === 'manual') {
    throw new MatchError('Эта команда или ручное переопределение недоступны ИИ');
  }
  return parsed.data;
}

function deadlyDemiseDecision(state: Snapshot) {
  const damage = state.deadlyDemiseDamage?.[0];
  if (damage) {
    const models = mortalWoundTargets(state, damage.target);
    return { owner: models[0]?.owner, action: 'allocateDeadlyDemise', target: damage.target, wounds: damage.wounds,
      models: models.map(model => model.id) };
  }
  const id = state.deadlyDemise?.[0];
  const model = state.models?.find(model => model.id === id);
  if (model) {
    const detonators = detonatorOptions(state, model);
    return { owner: detonators[0]?.owner ?? model.owner, action: 'resolveDeadlyDemise', id: model.id,
      unit: model.unit, detonators };
  }
}

export function codexShouldDecide(state: Snapshot, missions?: MissionPack, actor: Seat = 2) {
  const pending = state.pending;
  if (state.finished) return false;
  if (state.psychostaticDisruption) return state.psychostaticDisruption.arriving !== actor;
  if (state.attackRollWindow) return state.attackRollWindow.owner === actor;
  if (state.stratagemTaxWindow) return state.stratagemTaxWindow.owner === actor;
  const returning = pendingModelReturns(state);
  if (returning.length) return returning.some(entry => state.models?.some(model => model.id === entry.id && model.owner === actor));
  if (state.reanimation) return state.reanimation.owner === actor;
  if (state.yieldCommand) return state.yieldCommand.owner === actor;
  const postShot = !pending && activePostShotChoice(state);
  if (postShot) return postShot.owner === actor;
  if (state.proximityMove) return state.proximityMove.owner === actor;
  const morale = forcedMoraleDecision(state);
  if (morale) return morale.owner === actor;
  if (state.floatingDeathDamage) return state.floatingDeathDamage.target.startsWith(actor + '-');
  if (state.floatingDeath?.length) return state.floatingDeath[0].startsWith(actor + '-');
  if (state.emergencyDisembarkDamage) return state.emergencyDisembarkDamage.owner === actor;
  const demise = deadlyDemiseDecision(state);
  if (demise) return demise.owner === actor;
  const impact = state.moveImpacts?.[0];
  if (impact && !state.chargeImpacts && !state.chargeBattleShock && !state.proximityMove) return impact.owner === actor;
  if (activeProximityShot(state, actor) || activeFightOnDeath(state, actor).length) return true;
  if (pending?.type === 'shot' && pendingAttackStratagemOptions(state).length) return pending.player === actor;
  if (pending?.type === 'transition' && pending.reaction) return pending.reaction === actor;
  if (pending) return !pending.approvals.includes(actor);
  if (!state.firstPlayer) {
    if (!state.armies?.[1]?.length || !state.armies?.[2]?.length) return false;
    const pack = state.missions?.pack ?? missions;
    if (pack?.stagedSelection && !state.missions?.dispositions) return !state.missions?.dispositionQueued?.includes(actor);
    if (pack && !state.missions?.players && (!pack.stagedSelection || state.setup?.defender)) return !state.missions?.queued.includes(actor);
    if (!state.layout || !state.setup) return true;
    if (!state.setup.defender) return state.setup.sideWinner === actor;
    if (!state.setup.formations) return !state.setup.declared?.includes(actor);
    if (state.setup.deployment?.next) return state.setup.deployment.next === actor;
    if (state.setup.redeployment?.next) return state.setup.redeployment.next === actor;
    return !state.setup.ready.includes(actor);
  }
  if (state.preBattle) return state.preBattle.next === actor;
  if (state.phase === 4 && state.phaseOpening) {
    const openingMoraleOwner = ([state.active, state.active === 1 ? 2 : 1] as const).find(seat =>
      state.models?.some(model => model.owner === seat &&
        moraleAbilityOptions(state, seat, model.id).some(option => !option.recovery)));
    if (openingMoraleOwner !== undefined) return openingMoraleOwner === actor;
  }
  const blessingOwner = ([state.active, state.active === 1 ? 2 : 1] as const)
    .find(seat => khorneBlessingWindow(state, seat));
  if (blessingOwner !== undefined) return blessingOwner === actor;
  if (canWarCry(state, actor) || canWarCry(state, actor === 1 ? 2 : 1)) return canWarCry(state, actor);
  if (canSelectHyperAdaptation(state, actor) || canSelectHyperAdaptation(state, actor === 1 ? 2 : 1))
    return canSelectHyperAdaptation(state, actor);
  const ownTargetChoice = temptingTargetChoices(state, actor).length > 0;
  if (ownTargetChoice || temptingTargetChoices(state, actor === 1 ? 2 : 1).length) return ownTargetChoice;
  if (state.phase === 4) {
    const owner = counteroffensiveOwner(state);
    if (counteroffensiveOptions(state, owner)) return actor === owner;
  }
  if (state.phase === 2) {
    const defender = state.active === 1 ? 2 : 1;
    if (state.models?.some(model => model.owner === defender && smokescreenOptions(state, defender, model.id))) {
      const opening = ([state.active, defender] as const).find(seat =>
        openingRosterStratagemOptions(state, seat).length || openingObjectiveStratagemOptions(state, seat).length);
      return actor === (opening ?? defender);
    }
  }
  const fightMovement = currentFightMovement(state);
  if (fightMovement?.next) return fightMovement.next === actor;
  const nextFighter = state.phase === 4 ? fightOrder(state).next : undefined;
  if (nextFighter) return nextFighter === actor;
  return state.active === actor;
}

export function modelRedeploymentDecision(state: Snapshot, actor: Seat = 2) {
  const step = state.setup?.redeployment;
  if (state.firstPlayer || state.pending || step?.next !== actor) return;
  const options = datasheetRedeployOptions(state, actor).map(({ source, rule, targets, required }) => ({
    command: { type: 'beginDatasheetRedeploy', id: source.id, rule: rule.name } as const,
    unit: source.unit, limit: rule.limit, targets, required,
  }));
  return { plan: step.plan, options, pass: step.plan ? undefined : { type: 'passRedeploy' } as const,
    automaticPass: !step.plan && options.length === 0 };
}

const queryInput = z.discriminatedUnion('tool', [
  z.object({ tool: z.literal('commands'), search: z.string().max(80).optional() }),
  z.object({ tool: z.literal('schema'), action: z.string().max(80) }),
  z.object({ tool: z.literal('profile'), ids: z.array(z.string().max(80)).min(1).max(8) }),
  z.object({ tool: z.literal('reference'), seat: z.union([z.literal(1), z.literal(2)]), search: z.string().max(80).optional() }),
  z.object({ tool: z.literal('map'), start: z.number().int().nonnegative().optional(), id: z.string().max(80).optional() }),
  z.object({ tool: z.literal('missions') }),
  z.object({ tool: z.literal('state'), keys: z.array(z.string().max(80)).min(1).max(6) }),
  z.object({ tool: z.literal('models'), units: z.array(z.string().max(80)).min(1).max(6) }),
  z.object({ tool: z.literal('measure'), from: z.string().max(80), to: z.string().max(80),
    position: z.object({ x: z.number(), y: z.number(), z: z.number().optional() }).optional(), angle: z.number().min(0).max(360).optional() }),
  z.object({ tool: z.literal('validate'), action: z.unknown() }),
]);

export function codexGame(room: Room, view: Snapshot, layouts: Layout[], missions?: MissionPack, opening?: Snapshot, actor: Seat = 2,
  engineDeployment = false) {
  const { armies, models, layout, missions: missionState, spawnedProfiles: _spawned, ...windows } = view;
  const movementProblems = (state: Snapshot) => {
    if (!state.firstPlayer || state.phase !== 1 || state.active !== actor || state.preBattle) return [];
    return [
      ...invalidMovementPositions(state).flatMap(({ model, issues }) =>
        issues.map(reason => ({ id: model.id, unit: model.unit, reason }))),
      ...incoherentUnits((state.models ?? []).filter(model => model.owner === actor))
        .filter(([model]) => !state.casualtyCoherence?.includes(model.id.split('-').slice(0, 2).join('-')))
        .map(([model]) => ({ id: model.id, unit: model.unit, reason: 'Отряд нарушает когеренцию' })),
    ];
  };
  const existingMovementProblems = movementProblems(view);
  const compatibleLayouts = () => layouts.filter(entry => matchesMissionPair(entry.missionPair, primaryPair(missionState)));
  const missionInfo = () => ({
    players: missionState?.players,
    pack: missionState?.pack ?? missions,
    calculatedPrimary: primaryScoringOption(view, actor, opening ?? view, decisionHistory(room.events, view, actor)),
    calculatedSecondaries: secondaryScoringOptions(view, actor, opening ?? view),
    temptingTargetChoices: targetChoices,
  });
  const controls = objectiveControlForState(view);
  const targetChoices = !view.pending ? temptingTargetChoices(view, actor).map(({ index, objective }) => ({
    objective: index, name: objective.name, position: objective.marker, controller: controls[index]?.controller,
  })) : [];
  const deployment = view.setup?.deployment;
  const role = view.setup?.defender === actor ? 'defender' : 'attacker';
  const zone = layout?.zones?.[role];
  const available = !view.firstPlayer && !view.pending && deployment?.next === actor ? fieldUnits(view, actor).filter(unit =>
    !deployment.completed.includes(unit) && (!deployment.drafting || deployment.drafting === unit)) : undefined;
  const checked = !engineDeployment && zone && available && !deployment?.drafting &&
    checkedDeployments(view, actor, available, zone, layouts, missions);
  const deploymentDecision = available && deployment ? {
    role, zone, drafting: deployment.drafting,
    units: available.map((unit, index) => {
      const members = (models ?? []).filter(model => model.owner === actor && model.wounds > 0 && model.id.startsWith(unit + '-'));
      return { unit, name: members[0]?.unit, id: members[0]?.id, modelIds: members.map(model => model.id),
        customCommand: members[0]?.unit === 'Aegis Defence Line' ? 'deployAegis' : undefined,
        unplaced: members.filter(model => !model.position).map(model => model.id), positions: checked ? checked[index] : undefined };
    }),
  } : undefined;
  const pack = missionState?.pack ?? missions;
  const rollWindow = room.snapshot.attackRollWindow;
  const attackDecision = rollWindow?.owner === actor ? {
    command: 'resolveAttackRoll',
    rule: rollWindow.rule,
    stage: rollWindow.stage,
    casualtyChoices: rollWindow.casualtyTargets?.map(casualtyTarget =>
      ({ type: 'resolveAttackRoll', choice: { casualtyTarget } })),
  } : undefined;
  const setupDecision = !view.firstPlayer && !view.pending && !deploymentDecision ? (
    pack?.stagedSelection && !missionState?.dispositions ? 'chooseDisposition' :
    pack && !missionState?.players && (!pack.stagedSelection || view.setup?.defender) ? 'chooseMissions' :
    !layout ? 'chooseLayout' :
    !view.setup ? 'rollSides' :
    !view.setup.defender ? 'chooseRole' :
    !view.setup.formations ? 'declareFormation' :
    view.setup.redeployment?.next ? 'redeploymentDecision' : 'readyForFirstTurn'
  ) : undefined;
  const context = {
    tacticalGuidance: room.codexTactics,
    currentPlan: room.codexPlan,
    version: room.version, seat: actor, phases: deploymentDecision ? undefined : officialPhaseNames,
    settings: deploymentDecision ? { active: view.active, stage: 'deployment', setup: view.setup, rosterDetachments: view.rosterDetachments } : windows,
    missions: missionState?.players,
    dispositionOptions: view.armyDispositions?.[actor] ?? missions?.dispositions,
    selectedDisposition: missionState?.dispositions?.[actor],
    setupDecision,
    preBattleDecision: view.preBattle?.next === actor ? { pass: { type: 'passPreBattle' } } : undefined,
    confirmation: !attackDecision && !view.stratagemTaxWindow && view.pending && !view.pending.approvals.includes(actor) && {
      type: view.pending.type,
      approve: view.pending.type !== 'transition' || !view.pending.reaction ? { type: 'approve' } : undefined,
    },
    currentPhase: officialPhaseNames[view.phase],
    counteroffensive: view.phase === 4 && counteroffensiveOwner(view) === actor ? (() => {
      const offer = counteroffensiveOptions(view, actor);
      return offer && { pass: { type: 'resolveCounteroffensive' },
        choices: offer.choices.flatMap(target => target.costs.map(({ cost, ...payment }) =>
          ({ action: { type: 'resolveCounteroffensive', id: target.source.id, ...payment }, cost }))) };
    })() : undefined,
    smokescreenChoices: view.phase === 2 && actor !== view.active ? (models ?? []).flatMap(model => {
      if (model.owner !== actor) return [];
      const offer = smokescreenOptions(view, actor, model.id);
      return offer?.members[0].id === model.id ? offer.choices.map(choice => ({
        type: 'resolveSmokescreen', id: model.id, mode: choice.mode, cost: choice.cost,
        discount: 'discount' in choice ? choice.discount : undefined,
      })) : [];
    }) : undefined,
    bondsmanChoices: view.phase === 0 && view.armyFactions?.[actor] === 'Imperial Knights' ? (models ?? []).flatMap(model => {
      if (model.owner !== actor) return [];
      const offer = bondsmanOptions(view, actor, model.id);
      return offer ? [{ id: model.id, rule: offer.rule, max: offer.max,
        targets: offer.targets.map(target => target.id),
        helmTargets: offer.payments.length ? offer.extended.map(target => target.id) : undefined,
        payments: offer.payments.length ? offer.payments : undefined }] : [];
    }) : undefined,
    fightMovement: currentFightMovement(view),
    fightActivation: view.phase === 4 && !view.pending ? fightOrder(view) : undefined,
    moveImpactDecision: view.moveImpacts?.[0]?.owner === actor ? view.moveImpacts[0] : undefined,
    attackDecision,
    warCryDecision: canWarCry(view, actor) ? [{ type: 'warCry', use: true }, { type: 'warCry', use: false }] : undefined,
    rosters: armies && Object.fromEntries(Object.entries(armies).map(([seat, roster]) =>
      [seat, roster?.map(({ name, points }) => ({ name, points }))])),
    modelTokens: deploymentDecision ? models?.filter(model => model.position).map(({ id, unit, owner, position, width, length, angle }) =>
      ({ id, unit, owner, position, width, length, angle })) : models, objectives: layout?.objectives, objectiveControl: controls,
    temptingTargetDecision: targetChoices.length ? { beneficiary: actor === 1 ? 2 : 1, action: 'selectTemptingTarget', choices: targetChoices } : undefined,
    movementProblems: existingMovementProblems.length ? existingMovementProblems : undefined,
    deployment: deploymentDecision ? undefined : layout?.zones,
    terrainAreas: deploymentDecision ? undefined : layout?.terrainAreas, layout: layout?.id,
    deploymentDecision,
    redeploymentDecision: modelRedeploymentDecision(view, actor),
    layouts: !layout ? compatibleLayouts().map(({ id, name }) => ({ id, name })) : undefined,
    attackRollChoices: room.snapshot.attackRollWindow?.owner === actor ? room.snapshot.attackRollWindow.choices : undefined,
    deadlyDemiseDecision: deadlyDemiseDecision(view),
    journal: room.events.filter(event => !event.voided).slice(-10).map(({ actor, label }) => ({ actor, label })),
  };
  const compactContext = () => {
    const { rosterSources: _sources, diceStats: _dice, lastShot: _shot, scoringByRound: _scoring, ...settings } = windows;
    const { terrainAreas: _terrain, deployment: _zones, ...rest } = context;
    const groups = new Map<string, NonNullable<Snapshot['models']>>();
    for (const model of models ?? []) {
      if (model.wounds <= 0) continue;
      const key = model.id.split('-').slice(0, 2).join('-');
      const members = groups.get(key);
      if (members) members.push(model);
      else groups.set(key, [model]);
    }
    const unitTokens = [...groups].map(([id, members]) => {
      const anchor = members.find(model => model.position) ?? members[0];
      const position = anchor.position;
      return { id, anchor: anchor.id, name: anchor.unit, count: members.length,
        position: position && [position.x, position.y, position.z ?? 0].map(value => Math.round(value * 10) / 10),
        wounds: members.reduce((sum, model) => sum + model.wounds, 0),
        battleShocked: anchor.battleShocked, moved: anchor.movementUsed };
    });
    return { ...rest, compact: true, settings: deploymentDecision ? context.settings : settings,
      deploymentDecision: deploymentDecision && { ...deploymentDecision, units: deploymentDecision.units.map(unit => ({
        ...unit, positions: unit.positions?.map(({ command: _command, ...position }) => position),
      })) },
      modelTokens: deploymentDecision ? context.modelTokens : undefined,
      unitTokens: deploymentDecision ? undefined : unitTokens,
      objectives: context.objectives?.map(({ name, marker }, index) => ({ index, name, marker })),
      journal: context.journal.slice(-3),
    };
  };
  const references = new Map<number, ReturnType<typeof armyReference>>();
  function referenceFor(seat: 1 | 2) {
    const pending = references.get(seat) ?? armyReference(armies?.[seat], view.rosterDetachments?.[seat], view.armyFactions?.[seat]);
    references.set(seat, pending);
    return pending;
  }

  function makeCommand(payload: unknown, validate = false) {
    if (payload && typeof payload === 'object' && 'type' in payload && payload.type === 'chooseDeploymentPosition') {
      const id = 'id' in payload ? payload.id : undefined;
      const choice = deploymentDecision?.units.flatMap(unit => unit.positions ?? []).find(position => position.id === id);
      if (!choice) throw new MatchError('Выберите id из списка проверенных позиций для текущего развёртывания.');
      payload = choice.command;
    }
    const declared = codexGameAction(payload, room.version);
    const action = declared.action;
    if (action.type === 'selectTemptingTarget' && !targetChoices.length) {
      throw new MatchError('A Tempting Target сейчас не требует выбора цели. Смотрите текущее решение в контексте.');
    }
    if (action.type === 'deployGrid' && action.placements && deploymentDecision) {
      const unit = deploymentDecision.units.find(entry => entry.modelIds.includes(action.id));
      if (unit) {
        const submitted = new Set(action.placements.map(placement => placement.id));
        const missing = unit.modelIds.filter(id => !submitted.has(id));
        const extra = [...submitted].filter(id => !unit.modelIds.includes(id));
        if (missing.length || extra.length || submitted.size !== action.placements.length) {
          throw new MatchError(`Для ${unit.name} нужны все ${unit.modelIds.length} моделей ровно по одному разу. ` +
            [missing.length && 'Пропущены: ' + missing.join(', '), extra.length && 'Лишние: ' + extra.join(', '),
              submitted.size !== action.placements.length && 'Указаны повторы.'].filter(Boolean).join(' · '));
        }
      }
    }
    if (action.type === 'proposeScore' || action.type === 'scoreSecondary') {
      throw new MatchError('Игровой сервер начисляет VP за миссии автоматически при завершении фазы или хода');
    }
    {
      const movement = view.firstPlayer && view.phase === 1 && view.active === actor && !view.preBattle &&
        (action.type === 'placeModel' || action.type === 'positionSelection' || action.type === 'moveUnit' ||
          action.type === 'reformUnit' && !action.fightMove);
      if (validate || movement) {
        const preview = withEvaluationSeed(0, () => applyAction(structuredClone({ ...room.snapshot, layout }), [], actor,
          action, layouts, missions).state);
        if (movement) {
          const existing = new Set(existingMovementProblems.map(({ id, reason }) => JSON.stringify([id, reason])));
          const previousModels = new Map(models?.map(model => [model.id, model]));
          const moved = new Set(preview.models?.filter(model => {
            const previous = previousModels.get(model.id);
            return previous?.owner === actor && (previous.angle !== model.angle ||
              previous.position?.x !== model.position?.x || previous.position?.y !== model.position?.y ||
              (previous.position?.z ?? 0) !== (model.position?.z ?? 0));
          }).map(model => model.id));
          const invalid = movementProblems(preview).filter(({ id, reason }) => moved.has(id) ||
            !existing.has(JSON.stringify([id, reason])));
          if (invalid.length) throw new MatchError('Недопустимая конечная позиция: ' +
            invalid.map(({ id, unit, reason }) => unit + ' (' + id + ') · ' + reason).join('; '));
        }
      }
    }
    return declared;
  }

  async function answer(input: z.infer<typeof queryInput>) {
    switch (input.tool) {
      case 'state':
        return Object.fromEntries(input.keys.filter(key => Object.hasOwn(context.settings, key))
          .map(key => [key, (context.settings as Record<string, unknown>)[key]]));
      case 'models':
        return (models ?? []).filter(model => input.units.includes(model.id.split('-').slice(0, 2).join('-')));
      case 'commands':
        return [...schemas.keys()].filter(name => !input.search || name.toLowerCase().includes(input.search.toLowerCase())).slice(0, 80);
      case 'schema': {
        const schema = schemas.get(input.action);
        return schema ? z.toJSONSchema(schema, { unrepresentable: 'any' }) : { error: 'Неизвестная или недоступная команда' };
      }
      case 'profile':
        return Promise.all(input.ids.map(async id => {
          const model = models?.find(entry => entry.id === id);
          if (!model) return { id, error: 'Модель не найдена' };
          const profile = boardModelProfile(view, model);
          const unit = profile?.sourceUnit ?? model.unit;
          const reference = await referenceFor(model.owner).catch(() => undefined);
          const rules = reference?.profiles.find(entry => entry.unit === unit && entry.model === model.name)?.abilities ??
            reference?.profiles.find(entry => entry.unit === unit)?.abilities;
          return { id, profile, rules };
        }));
      case 'reference': {
        const { profiles: _profiles, ...reference } = await referenceFor(input.seat);
        if (!input.search) return reference;
        const search = input.search.toLowerCase();
        const matches = (entry: unknown) => JSON.stringify(entry).toLowerCase().includes(search);
        return { core: reference.core.filter(matches), factions: reference.factions.map(faction => ({
          name: faction.name, rules: faction.rules.filter(matches),
          detachments: faction.detachments.map(detachment => ({ name: detachment.name,
            rules: detachment.rules.filter(matches), stratagems: detachment.stratagems.filter(matches) })),
        })) };
      }
      case 'map': {
        const board = input.id ? compatibleLayouts().find(entry => entry.id === input.id) : layout;
        if (!board) return compatibleLayouts().slice(0, 12).map(({ id, name }) => ({ id, name }));
        const start = input.start ?? 0;
        const terrain = board.terrain.slice(start, start + 10);
        return { ...board, terrain, next: start + terrain.length < board.terrain.length ? start + terrain.length : undefined };
      }
      case 'missions': {
        const info = missionInfo();
        const dataset = await loadMissionRules();
        if (!info.pack || !dataset || dataset.version !== info.pack.source?.version) return info;
        const primaryNames = new Set(Object.values(info.players ?? {}).map(mission => mission.primary));
        const secondaryNames = new Set(info.pack.secondary.filter(card =>
          Object.values(info.players ?? {}).some(mission => mission.active.includes(card.id))).map(card => card.name));
        const primaryRules = Object.values(dataset.primaries.matrix).flatMap(Object.values).filter(entry => primaryNames.has(entry.mission));
        return { ...info, primaryRules: [...new Map(primaryRules.map(entry => [entry.mission, entry])).values()],
          secondaryRules: dataset.secondaries.cards.filter(card => secondaryNames.has(card.name)) };
      }
      case 'measure': {
        const from = models?.find(model => model.id === input.from);
        const target = models?.find(model => model.id === input.to);
        if (!from || !target?.position || !(input.position ?? from.position)) return { error: 'Нужны две позиции моделей' };
        const origin = { ...from, position: input.position ?? from.position, angle: input.angle ?? from.angle };
        const hypothesis = { ...view, models: models?.map(model => model.id === origin.id ? origin : model) };
        return { distance: baseDistance(origin, target), visible: visibleToShooter(hypothesis, origin, target) };
      }
      case 'validate': {
        makeCommand(input.action, true);
        return { legal: true };
      }
    }
  }

  const query = async (payload: unknown) => {
    if (!Array.isArray(payload) || !payload.length || payload.length > 6) return { error: 'Нужен массив из 1–6 запросов' };
    const results = [];
    for (const entry of payload) {
      const parsed = queryInput.safeParse(entry);
      if (!parsed.success) { results.push({ error: 'Неизвестный инструмент или параметры' }); continue; }
      try { results.push(await answer(parsed.data)); }
      catch (error) { results.push({ error: error instanceof MatchError ? error.message : 'Данные недоступны' }); }
    }
    return results.map(result => {
      const json = JSON.stringify(result);
      return json && json.length > 35_000 ? { error: 'Слишком большой результат. Уточните запрос.' } : result;
    });
  };
  return { context, compactContext, query, makeCommand };
}
