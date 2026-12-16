import { localBotChoices, otherBotIfIdle } from './self-play-bots.ts';
import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { boardMovementMode, closingRosterStratagemOptions, initial, officialPhaseNames,
  type Command, type Room, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, directMovementOptions, pendingModelReturns, enemyReplyChoices, objectiveDenialChoices, playerView, priorityAttackChoices, type Decision, type DecisionFrame } from '../apps/server/ai-policy.ts';
import { searchPracticePlan } from '../apps/server/ai-background-search.ts';
import { missionMovementChoices } from '../apps/server/ai-opening-policy.ts';
import { prioritize, type CoordinatedPlan } from '../apps/server/ai-plan-simulation.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan, rosterDeploymentTasks, rosterPlanStage, type RosterTurnPlan } from '../apps/server/ai-roster-plan.ts';
import { understandRoster, type UnderstoodRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { codexGame, codexShouldDecide } from '../apps/server/codex-game.ts';
import { CodexOpponentError } from '../apps/server/codex-opponent.ts';
import { loadConfiguration } from '../apps/server/configuration.ts';
import { Database } from '../apps/server/database.ts';
import { chooseDeepSeekDecision, deepSeekAvailable } from '../apps/server/deepseek-opponent.ts';
import { canApproveEmptyAiPhase, canSkipAiPhase } from '../apps/server/empty-ai-phase.ts';
import { randomRecentListhammerRoster } from '../apps/server/listhammer.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';
import { enrichGdcRoster, loadMovementTraits } from '../apps/server/roster.ts';

const seats = [1, 2] as const;
const emptyPhaseReason = 'Движок · пустая фаза';
const output = new URL('../test-results-ai-opponent/deepseek-self-play/', import.meta.url);
const args = process.argv.slice(2);
const deploymentSource = args.find(arg => /^--deployment-from=[A-F0-9]{10}$/.test(arg))?.split('=')[1];
const excludeSources = args.filter(arg => /^--exclude-from=[A-F0-9]{10}$/.test(arg)).map(arg => arg.split('=')[1]);
const existingCode = args.find(arg => !arg.startsWith('--deployment-from=') && !arg.startsWith('--exclude-from=') &&
  !['--bot', '--tactical', '--mission', '--roster-plan', '--deployment-drill', '--local-bots'].includes(arg));
const localBots = args.includes('--local-bots');
let deploymentDrill = args.includes('--deployment-drill') || !!deploymentSource;
let botSeat: Seat | undefined = args.includes('--bot') ? 2 : undefined;
let tactical = args.includes('--tactical');
let missionBot = args.includes('--mission');
let rosterPlanBot = args.includes('--roster-plan') || !!botSeat && !missionBot;
if (!existingCode && (missionBot || rosterPlanBot) && !botSeat) throw Error('Для эксперимента укажите --bot.');
if (existingCode && !/^[A-F0-9]{10}$/.test(existingCode)) throw Error('Укажите код партии из 10 символов.');

const { layouts, missions } = await loadConfiguration(process.env.TECHLAB_LAYOUTS_FILE, process.env.TECHLAB_MISSIONS_FILE);
const db = new Database(await loadMovementTraits());
const plans: Partial<Record<Seat, string>> = {};
const botRosters: Partial<Record<Seat, UnderstoodRoster>> = {};
const botPlans: Partial<Record<Seat, RosterTurnPlan>> = {};
const botPlanStages: Partial<Record<Seat, string>> = {};
let coordinated: { round: number; actor: Seat; version: number; plan?: CoordinatedPlan } | undefined;
let room: Room | undefined;

async function newMatch() {
  if (deploymentSource) {
    const { snapshot } = await db.state(deploymentSource);
    const { code } = await db.create();
    await db.join(code);
    let current = await db.state(code);
    for (const seat of seats) {
      const roster = snapshot.armies?.[seat];
      if (!roster?.length) throw Error('Missing roster for seat ' + seat);
      const action: Command['action'] = { type: 'setRoster', roster: await enrichGdcRoster(roster),
        dispositions: snapshot.armyDispositions?.[seat], detachments: snapshot.rosterDetachments?.[seat], armyFaction: snapshot.armyFactions?.[seat] };
      current = (await db.dispatch(code, seat, { id: randomUUID(), version: current.version, action }, layouts, missions)).room;
    }
    return current;
  }
  console.log('Выбираю два случайных ростера Listhammer.');
  const excluded = (await Promise.all(excludeSources.map(code => db.state(code))))
    .flatMap(({ snapshot }) => Object.values(snapshot.armyFactions ?? {}));
  const first = await randomRecentListhammerRoster(new Date(), [], undefined, excluded);
  if (!first) throw Error('Первый подходящий свежий ростер Listhammer не найден.');
  const second = await randomRecentListhammerRoster(new Date(), [first.source.id], first.source.faction, excluded);
  if (!second || second.source.id === first.source.id) throw Error('Второй отличный от первого ростер Listhammer не найден.');
  const { code } = await db.create();
  await db.join(code);
  let current = await db.state(code);
  for (const [index, roster] of [first, second].entries()) {
    current = (await db.dispatch(code, seats[index], { id: randomUUID(), version: current.version, action: roster.action },
      layouts, missions, 'Listhammer · ' + roster.source.faction + ' · ' + roster.source.id)).room;
  }
  return current;
}

async function summarizeUsage(journal: URL) {
  const empty = () => ({ requests: 0, promptTokens: 0, cacheHitTokens: 0, cacheMissTokens: 0, completionTokens: 0 });
  type Counters = ReturnType<typeof empty>;
  const total = empty();
  const retries = empty();
  const byPhase: Record<string, Counters> = {};
  const history = await readFile(journal, 'utf8');
  for (const line of history.split('\n').filter(Boolean)) {
    const entry = JSON.parse(line) as Partial<Counters> & { type: string; stage?: string; phase?: number; attempt?: number };
    if (entry.type !== 'token-usage') continue;
    const phase = byPhase[entry.stage ?? String(entry.phase)] ??= empty();
    for (const counters of (entry.attempt ?? 1) > 1 ? [total, phase, retries] : [total, phase]) {
      counters.requests++;
      counters.promptTokens += entry.promptTokens ?? 0;
      counters.cacheHitTokens += entry.cacheHitTokens ?? 0;
      counters.cacheMissTokens += entry.cacheMissTokens ?? 0;
      counters.completionTokens += entry.completionTokens ?? 0;
    }
  }
  return { total, retries, byPhase };
}

try {
  if (!localBots || !existingCode) await db.migrate();
  await mkdir(output, { recursive: true });
  if (existingCode && !localBots) {
    const history = await readFile(new URL(existingCode + '.jsonl', output), 'utf8');
    for (const line of history.split('\n').filter(Boolean)) {
      const entry = JSON.parse(line) as { type: string; actor?: Seat; plan?: string; botSeat?: Seat; tactical?: boolean;
        missionBot?: boolean; rosterPlanBot?: boolean; deploymentDrill?: boolean; stage?: string; rosterPlan?: RosterTurnPlan };
      if (entry.type === 'start') {
        botSeat = entry.botSeat;
        tactical = entry.tactical ?? false;
        missionBot = entry.missionBot ?? false;
        rosterPlanBot = entry.rosterPlanBot ?? false;
        deploymentDrill = entry.deploymentDrill ?? false;
      }
      if (entry.type === 'applied' && entry.actor && entry.plan) plans[entry.actor] = entry.plan;
      if (entry.type === 'roster-turn-plan' && entry.actor) {
        botPlans[entry.actor] = entry.rosterPlan;
        botPlanStages[entry.actor] = entry.stage;
      }
    }
  }
  if (!deploymentDrill && !localBots && !deepSeekAvailable()) throw Error('Добавьте DEEPSEEK_API_KEY в .env.');
  if (deploymentDrill || localBots) rosterPlanBot = true;
  room = existingCode ? await db.state(existingCode) : await newMatch();
  const code = room.code;
  const journal = new URL(code + '.jsonl', output);
  const record = (event: object) => appendFile(journal, JSON.stringify(event) + '\n');
  console.log('Матч ' + code + ', версия ' + room.version);
  await record({ type: existingCode ? 'resume' : 'start', version: room.version, factions: room.snapshot.armyFactions,
    botSeat, tactical, missionBot, rosterPlanBot, deploymentDrill, localBots });

  const retry: { alternate?: Seat } = {};
  while (!room.snapshot.finished) {
    const snapshot: Snapshot = room.snapshot;
    const version: number = room.version;
    if (deploymentDrill && snapshot.setup?.deployment && !snapshot.setup.deployment.next &&
        !snapshot.setup.redeployment?.next) {
      const result = { type: 'deployment-complete', code, version, factions: snapshot.armyFactions };
      await record(result);
      console.log(JSON.stringify(result));
      break;
    }
    const closingSeat = snapshot.pending?.type === 'transition' && !snapshot.pending.reaction && !pendingModelReturns(snapshot).length
      ? seats.find(seat => closingRosterStratagemOptions(snapshot, seat).length)
      : undefined;
    const eligible: Seat[] = closingSeat ? [closingSeat] : seats.filter(seat => codexShouldDecide(snapshot, missions, seat));
    if (!eligible.length && !localBots) throw Error('Движок не определил сторону для следующего решения.');
    const triedOther: boolean = retry.alternate !== undefined;
    const actor: Seat = retry.alternate ?? (eligible.includes(snapshot.active) ? snapshot.active : eligible[0] ?? snapshot.active);
    retry.alternate = undefined;
    const view = playerView(snapshot, actor);
    const approveEmptyPhase: boolean = !closingSeat && canApproveEmptyAiPhase(room, actor, emptyPhaseReason);
    const skipEmptyPhase = !snapshot.finalScoring && canSkipAiPhase(snapshot, actor, layouts, missions);
    const required: Command['action'] | undefined = snapshot.finalScoring
      ? snapshot.pending?.type === 'finish' ? { type: 'approve' } as const :
        { type: 'endMatch', reason: 'Завершены пять боевых раундов' } as const
      : approveEmptyPhase ? { type: 'approve' } as const : skipEmptyPhase ? { type: 'request' } as const : undefined;
    if (required) {
      room = (await db.dispatch(code, actor, { id: randomUUID(), version, action: required },
        layouts, missions, skipEmptyPhase ? emptyPhaseReason : 'Движок')).room;
      await record({ type: 'applied', version: room.version, actor, action: required, round: room.snapshot.round, phase: room.snapshot.phase });
      console.log('v' + room.version + ' · движок · ' + required.type);
      continue;
    }
    const opening = snapshot.firstPlayer ? await db.turnStartingState(code, snapshot.round, snapshot.active, version) : undefined;
    const publicEvents: Room['events'] = room.events.map(event => ({ ...event, label: event.label.split(' · ИИ: ')[0] }));
    const frame: DecisionFrame = { state: view, turnStart: opening ?? view, actor, layouts, missions, profile: 'territory',
      automaticMissionScoring: true, movementSearch: 'rollout', ...decisionHistory(publicEvents, view, actor) };
    const deploying = tactical && !snapshot.firstPlayer && !snapshot.pending && snapshot.setup?.deployment?.next === actor &&
      !snapshot.setup.deployment.drafting;
    const tacticalWindow = snapshot.firstPlayer && !snapshot.preBattle && !snapshot.pending;
    const planningTurn = tacticalWindow && snapshot.phase === 1 && snapshot.active === actor;
    const policyChoices = (): Decision[] => {
      const deploymentTasks = (localBots || deploymentDrill || actor === botSeat) && !snapshot.firstPlayer ? rosterDeploymentTasks(botPlans[actor]) : undefined;
      const options: Decision[] = (localBots ? localBotChoices : candidates)({ ...frame, deploymentTasks });
      const plan = coordinated?.round === snapshot.round && coordinated.actor === actor ? coordinated.plan : undefined;
      if (!plan || plan.continuation === 'baseline') return options;
      const ranked = prioritize(options, plan, actor, actor, 'baseline');
      if (coordinated?.version !== version) return ranked;
      const openingAction = JSON.stringify(plan.opening.action);
      return [plan.opening, ...ranked.filter(option => JSON.stringify(option.action) !== openingAction)];
    };
    const closingCard = closingSeat ? closingRosterStratagemOptions(snapshot, closingSeat)[0] : undefined;
    if (closingCard) {
      const action = policyChoices().find(({ action }) => action.type === 'useRosterStratagem' && action.rule === closingCard.rule)?.action
        ?? { type: 'declineClosingRosterStratagem', rule: closingCard.rule } as const;
      room = (await db.dispatch(code, actor, { id: randomUUID(), version, action }, layouts, missions, 'Self-play')).room;
      await record({ type: 'applied', version: room.version, actor, action, round: room.snapshot.round, phase: room.snapshot.phase });
      console.log('v' + room.version + ' · ' + action.type + ' · ' + closingCard.rule);
      continue;
    }
    if (!localBots && !deploymentDrill && tactical && actor !== botSeat && planningTurn && (coordinated?.round !== snapshot.round || coordinated.actor !== actor)) {
      const history = (await db.replayEvents(code)).filter(event => event.version <= version);
      const plan = await searchPracticePlan(snapshot, history, version, activeTacticalPolicy, activeTacticalPolicy, undefined, 8_000)
        .catch(async (error: unknown) => {
          const detail = error instanceof Error ? error.message : String(error);
          await record({ type: 'tactical-search-error', version, actor, detail });
          return undefined;
        });
      coordinated = { round: snapshot.round, actor, version, plan };
      await record({ type: 'tactical-search', version, actor, plan: plan?.continuation, units: plan?.units });
    }
    if (localBots || deploymentDrill || actor === botSeat) {
      if (rosterPlanBot) {
        const stage = rosterPlanStage(snapshot, actor, !!missions);
        if (stage && (stage !== botPlanStages[actor] || !botRosters[actor] || !botRosters[actor === 1 ? 2 : 1])) {
          const signatures = JSON.stringify(snapshot.rosterDetachments?.[actor] ?? []);
          const previousRoster = botRosters[actor];
          const roster = previousRoster && signatures === JSON.stringify(previousRoster.detachments)
            && stage !== 'deployment' ? previousRoster : await understandRoster(view, actor);
          botRosters[actor] = roster;
          const enemy = actor === 1 ? 2 : 1;
          const enemyRoster = botRosters[enemy] && stage !== 'deployment' &&
            JSON.stringify(botRosters[enemy]?.detachments) === JSON.stringify(view.rosterDetachments?.[enemy] ?? []) ? botRosters[enemy] :
            await understandRoster(view, enemy);
          botRosters[enemy] = enemyRoster;
          const botPlan = buildRosterTurnPlan(view, roster, botPlans[actor], assessOpponent(view, actor, enemyRoster));
          botPlans[actor] = botPlan;
          botPlanStages[actor] = stage;
          await record({ type: 'roster-turn-plan', version, actor, stage, rosterPlan: botPlan });
        }
      }
      const casualty = snapshot.attackRollWindow?.casualtyTargets?.[0];
      const cached = rosterPlanBot && !casualty ? botPlans[actor] : undefined;
      const opponent = assessOpponent(view, actor, botRosters[actor === 1 ? 2 : 1]);
      const planned = cached ? { ...cached, opponent } : undefined;
      const missionTurn = !planned && missionBot && planningTurn && !view.moveImpacts?.length && boardMovementMode(view, actor) === 'normal';
      const ordinary: Decision[] = casualty ? [{ action: { type: 'resolveAttackRoll', choice: { casualtyTarget: casualty } } }] :
        missionTurn ? missionMovementChoices(frame) : policyChoices();
      const validator: ReturnType<typeof codexGame> | undefined = missionTurn || planned && planningTurn ?
        codexGame({ ...room, events: publicEvents }, view, layouts, missions, opening, actor) : undefined;
      const ranked: Decision[] = planned ? prioritizeRosterPlan(view, planned, ordinary, (action): Snapshot | undefined => {
        try {
          const checked: Command['action'] = validator?.makeCommand(action).action ?? action;
          return withEvaluationSeed(0, (): Snapshot => applyAction(snapshot, [], actor, checked, layouts, missions).state);
        } catch (error) {
          if (error instanceof MatchError) return;
          throw error;
        }
      }) : ordinary;
      const previewReply = (action: Command['action'], from = snapshot, seat: Seat = actor) => {
        try {
          return withEvaluationSeed(0, () => applyAction(from, [], seat, action, layouts, missions).state);
        } catch (error) {
          if (!(error instanceof MatchError)) throw error;
        }
      };
      const attacks = planned ? priorityAttackChoices(view, actor, ranked, previewReply, opponent) : ranked;
      const denied = planned ? objectiveDenialChoices(view, actor, attacks, previewReply, ordinary) : attacks;
      const prioritized = planned ? enemyReplyChoices(view, actor, denied, previewReply, opponent) : denied;
      // An empty choice list can mean the other side has a mandatory decision.
      const options: Decision[] = !prioritized.length && snapshot.pending?.type === 'transition' && !snapshot.pending.reaction &&
        previewReply({ type: 'approve' })
        ? [{ action: { type: 'approve' } }]
        : prioritized;
      // The Codex turn hint may miss a mandatory choice by the other army (e.g. Harbingers of Dread).
      if (localBots) {
        retry.alternate = otherBotIfIdle(actor, triedOther, options.length);
        if (retry.alternate) continue;
      }
      let lastError: MatchError | undefined;
      for (const option of options) {
        const { action } = option;
        try {
          if (validator && (action.type === 'moveUnit' || action.type === 'reformUnit')) validator.makeCommand(action);
          room = (await db.dispatch(code, actor, { id: randomUUID(), version, action }, layouts, missions, 'Обычный бот')).room;
          await record({ type: 'applied', version: room.version, actor, controller: 'bot', action,
            reason: option.reason,
            round: room.snapshot.round, phase: room.snapshot.phase });
          console.log('v' + room.version + ' · обычный бот · ' + action.type);
          break;
        } catch (error) {
          if (!(error instanceof MatchError)) throw error;
          lastError = error;
          await record({ type: 'rejected', version, actor, controller: 'bot', action, error: error.message });
        }
      }
      if (room.version === version) throw lastError ?? new MatchError('Обычный бот не нашёл допустимого действия.');
      continue;
    }
    const deploymentOptions: { action: Command['action']; reason?: string }[] = [];
    if (deploying) for (const { action, reason } of policyChoices()) {
      if (action.type !== 'deployGrid' && action.type !== 'deployAegis') continue;
      const placement = action.type === 'deployGrid' ? { ...action, finish: true as const } : action;
      try {
        withEvaluationSeed(0, () => applyAction(snapshot, [], actor, placement, layouts, missions));
        deploymentOptions.push({ action: placement, reason });
        if (deploymentOptions.length === 4) break;
      } catch (error) {
        if (!(error instanceof MatchError)) throw error;
      }
    }
    const game = codexGame({ ...room, events: publicEvents, codexPlan: plans[actor] },
      view, layouts, missions, opening && playerView(opening, actor), actor, deploymentOptions.length > 0);
    let feedback: string | undefined;
    let rejectedActions = 0;
    let suggestions: { id: string; action: Command['action']; reason?: string }[] | undefined;
    for (let attempt = 1; attempt <= 6; attempt++) {
      let attemptedAction: unknown;
      try {
        if (!suggestions && (deploymentOptions.length || !game.context.deploymentDecision && (tacticalWindow || rejectedActions >= 2))) {
          const options = deploymentOptions.length ? deploymentOptions : !tactical && planningTurn &&
            !game.context.moveImpactDecision && boardMovementMode(view, actor) === 'normal' ?
            directMovementOptions(view, actor) : policyChoices();
          suggestions = [];
          for (const { action, reason } of options) {
            if (action.type === 'moveUnit' && suggestions.some(option =>
              option.action.type === 'moveUnit' && option.action.id === action.id)) continue;
            try {
              const checked = game.makeCommand(action, true).action;
              suggestions.push({ id: 'option-' + (suggestions.length + 1), action: checked, reason });
              if (suggestions.length === 4) break;
            }
            catch (error) {
              if (!(error instanceof MatchError)) throw error;
            }
          }
        }
        const deployment = game.context.deploymentDecision;
        const positions = deployment?.units.flatMap(unit => unit.positions ?? []);
        const redeployment = game.context.redeploymentDecision;
        const automatic = redeployment?.automaticPass ? redeployment.pass :
          deployment?.units.length === 1 && positions?.length === 1 ? { type: 'chooseDeploymentPosition', id: positions[0].id } : undefined;
        const compact = rejectedActions < 2;
        const context = compact ? game.compactContext() : game.context;
        const plan = coordinated?.round === snapshot.round && coordinated.actor === actor ? coordinated.plan : undefined;
        const turnPlan = plan && plan.continuation !== 'baseline' ?
          { intent: plan.continuation, units: plan.units, target: plan.targetUnit, homeGuard: plan.homeGuard } : undefined;
        const engineSuggestions = compact ? suggestions?.map(({ id, action, reason }) => ({
          id, type: action.type, reason, unit: 'id' in action ? action.id : undefined,
          target: 'target' in action ? action.target : undefined,
          position: 'position' in action ? action.position : undefined,
          submit: { type: 'chooseSuggestedAction', id },
        })) : suggestions;
        const usage: object[] = [];
        let decision;
        try {
          decision = automatic ? { payload: automatic, reason: 'Единственное доступное действие', plan: '' } :
            await chooseDeepSeekDecision({ ...context, engineSuggestions, turnPlan }, game.query, feedback, event => {
              if (event.type === 'token-usage') usage.push(event);
            });
        } finally {
          const stage = !snapshot.firstPlayer ? 'setup' : snapshot.preBattle ? 'preBattle' : officialPhaseNames[snapshot.phase];
          for (const entry of usage) await record({ ...entry, version, actor, attempt, compact,
            round: snapshot.round, phase: snapshot.phase, stage });
        }
        if (!decision) throw new MatchError('Сейчас требуется действие этой стороны. Выберите допустимую команду вместо ожидания.');
        attemptedAction = decision.payload;
        const choice = decision.payload as { type?: unknown; id?: unknown } | null;
        const suggested = choice?.type === 'chooseSuggestedAction' || choice?.type === 'chooseDeploymentPosition' && deploymentOptions.length ?
          suggestions?.find(option => option.id === choice.id) : undefined;
        if (choice?.type === 'chooseSuggestedAction' && !suggested) throw new MatchError('Выберите id из context.engineSuggestions.');
        const command = game.makeCommand(suggested?.action ?? decision.payload);
        const result = await db.dispatch(code, actor, command, layouts, missions, 'DeepSeek');
        room = result.room;
        if (decision.plan) plans[actor] = decision.plan;
        await record({ type: 'applied', version: room.version, actor, attempt, action: command.action,
          reason: decision.reason, plan: decision.plan, round: room.snapshot.round, phase: room.snapshot.phase });
        console.log('v' + room.version + ' · ИИ ' + actor + ' · ' + command.action.type);
        break;
      } catch (error) {
        if (!(error instanceof MatchError || error instanceof CodexOpponentError)) throw error;
        if (error instanceof MatchError) rejectedActions++;
        feedback = error.message;
        await record({ type: 'rejected', version, actor, attempt, action: attemptedAction, error: feedback });
        console.warn('v' + version + ' · ИИ ' + actor + ' · попытка ' + attempt + ' · ' + feedback);
        if (attempt === 6 || /отклонил ключ API|Недостаточно средств|HTTP 4(?!29)/i.test(feedback)) throw error;
        if (error instanceof CodexOpponentError) await delay(Math.min(30_000, 1000 * 2 ** attempt));
      }
    }
  }
  if (!deploymentDrill) {
    const result = { code, finished: true, version: room.version, botSeat, missionBot, rosterPlanBot,
      scores: room.snapshot.scores, usage: await summarizeUsage(journal) };
    await writeFile(new URL(code + '-replay.json', output),
      JSON.stringify({ format: 1, initial, events: await db.replayEvents(code) }));
    await writeFile(new URL(code + '-result.json', output), JSON.stringify(result, null, 2));
    console.log(JSON.stringify(result));
  }
} catch (error) {
  if (room) console.error('Для продолжения матча: npm run self-play:deepseek -- ' + room.code + (localBots ? ' --local-bots' : ''));
  throw error;
} finally {
  await db.pool.end();
}
