import { orderTyranidGuideArrivals } from './ai-pdf-arrival-playbook.ts';
import { retainFeasibleOutflankAdvances } from './ai-outflank-advance.ts';
import { memoizedMovementPreview } from './ai-movement-preview-cache.ts';
import { acceptsPracticeMovementEndpoint } from './ai-movement-endpoint.ts';
import { forwardTeamOpening } from './ai-forward-team.ts';
import { randomUUID } from 'node:crypto';
import { movementPhaseKey, phases, type Layout, type MissionPack, type Room, type Snapshot } from '@techlab/protocol';
import { candidates, frontierTradeChoices, prioritizeFavorableTrades, decisionHistory, destroyedUnitKeys, enemyReplyChoices, objectiveDenialChoices, playerView, priorityAttackChoices } from './ai-policy.ts';
import { searchPracticePlan, practiceSearchLimit, canPlanRound, type SearchLimit } from './ai-background-search.ts';
export { canPlanRound, practiceSearchLimit };
import { prioritize, reviseCoordinatedPlan, threatenedHome, transportDeliveryLanding, type CoordinatedPlan } from './ai-plan-simulation.ts';
import { activeTacticalPolicy, type TacticalPolicy } from './ai-tactical-policy.ts';
import { critical, StaleStrategy } from './ai-registry.ts';
import { policyFingerprint } from './ai-evaluation-version.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan, rosterDeploymentTasks, rosterPlanMissionKey, rosterPlanStage, strategicRosterKey, executionRosterKey, type RosterTurnPlan } from './ai-roster-plan.ts';
import { understandRoster, type UnderstoodRoster } from './ai-roster-understanding.ts';
import { assessOpponent } from './ai-opponent-understanding.ts';
import { practiceRoster } from './ai-presets.ts';
import type { Database } from './database.ts';
import { applyAction, MatchError } from './match.ts';
import { withEvaluationSeed, withRecordedMatchRandom } from './match-random.ts';
import { CodexOpponentError, chooseCodexDecision } from './codex-opponent.ts';
import { chooseDeepSeekDecision, forgetDeepSeekRoomKey } from './deepseek-opponent.ts';
import { codexGame, codexShouldDecide, modelRedeploymentDecision } from './codex-game.ts';
import { appendCodexTrace, type CodexTraceSink } from './codex-trace.ts';
import { canSkipAiPhase } from './empty-ai-phase.ts';


export function practicePause(state: Snapshot, layouts: Layout[], missions?: MissionPack) {
  if (!state.firstPlayer || state.finished || state.finalScoring || state.preBattle) return;
  if (state.attackRollWindow?.owner === 1) return 'Выберите результат броска атаки';
  if (state.pending) {
    if (!state.pending.approvals.includes(1)) return 'Ответьте на запрос соперника';
    return;
  }
  if (state.active !== 2) return;
  try {
    withEvaluationSeed(0, () => applyAction(state, [], 2, { type: 'request' }, layouts, missions));
  } catch (error) {
    if (!(error instanceof MatchError)) throw error;
    // The rule error is phrased for the bot. Show it as the reason for the pause.
    return error.message.replace(/^Дождитесь (выбора|решения|подтверждения) (?:соперника )?/i,
      (_, kind) => kind === 'выбора' ? 'От вас требуется выбор ' :
        kind === 'решения' ? 'От вас требуется решение ' : 'От вас требуется подтверждение ');
  }
  return 'Бот не нашёл доступного действия для продолжения хода.';
}

export function practiceOpponent(db: Pick<Database, 'dispatch' | 'replayEvents' | 'turnStartingState'> & Partial<Pick<Database,'registry'|'state'>>, layouts: Layout[], missions: MissionPack | undefined,
  publish: (room: Room) => void, report: (error: unknown) => void, defaultPolicy: TacticalPolicy = activeTacticalPolicy,
  searchLimit: SearchLimit = practiceSearchLimit,
  codexStatus?: (code: string, status: 'thinking' | 'ready' | 'error', detail?: string) => void,
  codexView: (snapshot: Snapshot) => Snapshot = playerView,
  askCodex = chooseCodexDecision, askDeepSeek = chooseDeepSeekDecision,
  onPause?: (room: Room, reason: string) => void) {
  const running = new Set<string>();
  const failures=new Map<string,{key:string;attempts:number}>();
  const cachedPolicy=new Map<string,string>();
  function invalidate(code:string) {
    plans.delete(code);
    forwardFollowUp.delete(code);
    rosterPlans.delete(code);
    cachedPolicy.delete(code);
  }
  const pending = new Map<string, Room>();
  const plans = new Map<string, { round: number; searches: number; plan?: CoordinatedPlan }>();
  const forwardFollowUp = new Map<string, { version: number; decision: ReturnType<typeof candidates>[number] }>();
  const rosterPlans = new Map<string, { stage: string; missionKey: string; roster: UnderstoodRoster; enemyRoster?: UnderstoodRoster; plan: RosterTurnPlan }>();
  const deploymentFailures = new Map<string, { version: number; entries: { reason: string; action: unknown }[] }>();
  let searching = false;

  async function skipEmptyPhase(room: Room) {
    const state = room.snapshot;
    const marker = 'Движок · ' + phases[state.phase] + ' · у ИИ нет действий · окно ' + movementPhaseKey(state);
    const transition = state.pending;
    if (state.willOfIron?.some(entry => entry.roll)) return false;
    const approve = state.active === 2 && transition?.type === 'transition' && !transition.endTurn && !transition.reaction &&
      !transition.approvals.includes(2) && room.events.some(event => !event.voided && event.label.endsWith(' · ИИ: ' + marker));
    if (!approve && !canSkipAiPhase(state, 2, layouts, missions)) return false;
    try {
      const action = { type: approve ? 'approve' : 'request' } as const;
      const applied = await db.dispatch(room.code, 2, { id: randomUUID(), version: room.version, action }, layouts, missions, marker);
      if (room.codexOpponent) {
        appendCodexTrace(room.code, room.version, { type: 'empty-phase', phase: state.phase, action: action.type, reason: marker });
        codexStatus?.(room.code, 'ready');
      }
      publish(applied.room);
      queue(applied.room);
      return true;
    } catch (error) {
      if (!(error instanceof MatchError)) throw error;
      return pending.has(room.code);
    }
  }

  async function directTurn(room: Room) {
    const { code, version } = room;
    const provider = room.modelProvider === 'deepseek' ? 'DeepSeek' : 'Codex';
    const view = codexView(room.snapshot);
    if (!codexShouldDecide(view, missions)) return;
    const trace: CodexTraceSink = event => appendCodexTrace(code, version, { ...event, provider });
    codexStatus?.(code, 'thinking');
    try {
      const redeploy = modelRedeploymentDecision(view);
      if (redeploy?.automaticPass && redeploy.pass) {
        const reason = 'Движок · у ИИ нет доступных способностей передислокации';
        const command = { id: randomUUID(), version, action: redeploy.pass };
        const applied = await db.dispatch(code, 2, command, layouts, missions, reason);
        trace({ type: 'action-applied', reason, action: command.action, newVersion: applied.version });
        codexStatus?.(code, 'ready');
        publish(applied.room);
        queue(applied.room);
        return;
      }
      const opening = view.phase >= 2 ? await db.turnStartingState(code, view.round, view.active, version) : undefined;
      const game = codexGame(room, view, layouts, missions, opening && codexView(opening));
      const deployment = game.context.deploymentDecision;
      const positions = deployment?.units.flatMap(unit => unit.positions ?? []);
      if (deployment && !deployment.drafting && positions?.length === 0 && !deployment.units.some(unit => unit.customCommand)) {
        const reason = 'Автоматический поиск не нашёл допустимой расстановки. Проверьте свободное место в зоне развёртывания.';
        trace({ type: 'deployment-search-empty', reason });
        codexStatus?.(code, 'error', reason);
        return;
      }
      if (room.modelProvider === 'deepseek' && deployment?.units.length === 1 && positions?.length === 1) {
        const command = game.makeCommand({ type: 'chooseDeploymentPosition', id: positions[0].id });
        const reason = 'Движок · единственная найденная позиция для последнего отряда';
        const applied = await db.dispatch(code, 2, command, layouts, missions, reason);
        trace({ type: 'action-applied', reason, action: command.action, newVersion: applied.version });
        deploymentFailures.delete(code);
        codexStatus?.(code, 'ready');
        publish(applied.room);
        queue(applied.room);
        return;
      }
      let deploymentLog = deploymentFailures.get(code);
      if (!game.context.deploymentDecision) { deploymentFailures.delete(code); deploymentLog = undefined; }
      else if (deploymentLog?.version !== version) {
        deploymentLog = { version, entries: [] };
        deploymentFailures.set(code, deploymentLog);
      }
      let rejection: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        const log: CodexTraceSink = event => trace({ ...event, attempt: attempt + 1, tacticsVersion: room.codexTactics?.version ?? 'default' });
        const context = deploymentLog ? { ...game.context, deploymentFailures: deploymentLog.entries } : game.context;
        const decision = room.modelProvider === 'deepseek' ?
          await askDeepSeek(context, game.query, rejection, log, undefined, room) :
          await askCodex(context, game.query, rejection, log);
        if ((pending.get(code)?.version ?? version) > version) {
          trace({ type: 'stale-response', reason: 'Версия комнаты изменилась' });
          codexStatus?.(code, 'ready');
          return;
        }
        if (!decision) {
          if (game.context.temptingTargetDecision || game.context.deploymentDecision || game.context.redeploymentDecision) {
            rejection = game.context.redeploymentDecision ? 'Движок ждёт твоё решение по передислокации из redeploymentDecision.' :
              game.context.deploymentDecision ? 'Движок ждёт твоё развёртывание. Выбери допустимую команду из deploymentDecision.' :
                'Движок ждёт, пока ты выберешь цель A Tempting Target командой selectTemptingTarget.';
            trace({ type: 'action-required', reason: rejection });
            continue;
          }
          trace({ type: 'wait', reason: provider + ' ждёт решения другого игрока' });
          codexStatus?.(code, 'ready');
          return;
        }
        try {
          const command = game.makeCommand(decision.payload);
          const applied = await db.dispatch(code, 2, command, layouts, missions,
            provider + (decision.reason ? ' · ' + decision.reason : ''), decision.plan);
          trace({ type: 'action-applied', attempt: attempt + 1, action: command.action, newVersion: applied.version,
            tacticsVersion: room.codexTactics?.version ?? 'default', plan: decision.plan || undefined });
          codexStatus?.(code, 'ready');
          deploymentFailures.delete(code);
          publish(applied.room);
          queue(applied.room);
          return;
        } catch (error) {
          if (!(error instanceof MatchError)) throw error;
          trace({ type: 'action-rejected', attempt: attempt + 1, action: decision.payload, reason: error.message });
          if ((pending.get(code)?.version ?? version) > version) return;
          if (deploymentLog) {
            const payload = decision.payload as { type?: unknown; id?: unknown; position?: unknown; angle?: unknown } | null;
            deploymentLog.entries.push({ reason: error.message.slice(0, 240), action: payload &&
              { type: payload.type, id: payload.id, position: payload.position, angle: payload.angle } });
            deploymentLog.entries.splice(0, Math.max(0, deploymentLog.entries.length - 4));
          }
          rejection = error.message;
        }
      }
      codexStatus?.(code, 'error', 'Движок отклонил команду ' + provider + ': ' + rejection);
    } catch (error) {
      trace({ type: 'turn-error', reason: error instanceof Error ? error.message : String(error) });
      codexStatus?.(code, 'error', error instanceof CodexOpponentError ? error.message : 'Не удалось обработать ход ' + provider);
      if (!(error instanceof CodexOpponentError)) report(error);
    }
  }

  function queue(room: Room) {
    if (!room.practice || room.snapshot.finished) {
      deploymentFailures.delete(room.code);
      failures.delete(room.code);
      cachedPolicy.delete(room.code);
      if (room.snapshot.finished) forgetDeepSeekRoomKey(room.code);
      plans.delete(room.code);
      forwardFollowUp.delete(room.code);
      rosterPlans.delete(room.code);
      return;
    }
    const queued = pending.get(room.code);
    if (!queued || queued.version <= room.version) pending.set(room.code, room);
    if (running.has(room.code)) return;
    running.add(room.code);
    setImmediate(() => void tick(room.code).catch(report));
  }

  async function tick(code: string) {
    const room=pending.get(code);
    let selected:TacticalPolicy|undefined;
    try {
      pending.delete(code);
      if (!room?.practice || room.attackReview !== undefined) return;
      if (await skipEmptyPhase(room)) return;
      if (room.codexOpponent) return await directTurn(room);
      selected=db.registry?await db.registry.room(code):undefined;
      const policy=selected??defaultPolicy;
      const fingerprint=selected?policyFingerprint(selected):undefined;
      if(fingerprint && cachedPolicy.get(code)!==fingerprint) {
        invalidate(code);
        cachedPolicy.set(code,fingerprint);
      }
      const state = playerView(room.snapshot, 2);
      const roster = state.armies?.[2] || room.practice === 'listhammer' ? undefined : await practiceRoster(room.practice);
      const meatgrinder = state.phase >= 2 && state.active === 2 &&
        ['Meatgrinder', "Destroyer's Wrath"].includes(state.missions?.players?.[2]?.primary ?? '');
      const needsShootingHistory = state.phase === 2 && state.active === 2 &&
        state.missions?.players?.[2]?.primary === 'Unstoppable Force';
      const openingState = state.phase === 4 || meatgrinder || needsShootingHistory
        ? await db.turnStartingState(code, state.round, state.active, room.version) : undefined;
      const context = decisionHistory(room.events, state, 2);
      if (openingState && meatgrinder && state.round >= 2) {
        const previousRound = state.round - Number(state.firstPlayer === 2);
        const previous = await db.turnStartingState(code, previousRound, 1, room.version);
        if (previous) context.previousTurnLosses = destroyedUnitKeys(previous, openingState, 2).size;
      }
      const existing = plans.get(code);
      const guarded = policy.prepareAttacks && !!state.firstPlayer && !state.preBattle;
      const stage = rosterPlanStage(state, 2, !!missions);
      const strategic = policy.strategicLanes === true;
      const execution = policy.executionPlanning === true;
      const groupHold = policy.groupHoldPlanning === true;
      const succession = policy.holderSuccession === true;
      const missionKey = stage ? (groupHold || execution || succession ? executionRosterKey(state, 2, groupHold || succession) : strategic ? strategicRosterKey(state, 2) : rosterPlanMissionKey(state, 2)) : undefined;
      let scheduled = rosterPlans.get(code);
      if (stage && missionKey && (stage !== scheduled?.stage || missionKey !== scheduled?.missionKey)) {
        const reuse = (entry: UnderstoodRoster | undefined, actor: 1 | 2) => entry &&
          JSON.stringify(entry.detachments) === JSON.stringify(state.rosterDetachments?.[actor] ?? []) && stage !== 'deployment' ? entry : undefined;
        const [understood, enemyRoster] = await Promise.all([
          reuse(scheduled?.roster, 2) ?? understandRoster(state, 2),
          reuse(scheduled?.enemyRoster, 1) ?? (state.armies?.[1]?.length ? understandRoster(state, 1) : undefined),
        ]);
        scheduled = { stage, missionKey, roster: understood, enemyRoster,
          plan: buildRosterTurnPlan(state, understood, scheduled?.plan, assessOpponent(state, 2, enemyRoster), strategic, execution, groupHold, succession) };
        rosterPlans.set(code, scheduled);
      }
      const opponent = assessOpponent(state, 2, scheduled?.enemyRoster);
      const deploymentTasks = !state.firstPlayer ? rosterDeploymentTasks(scheduled?.plan) : undefined;
      const frame = { state, turnStart: playerView(openingState ?? state, 2), actor: 2 as const,
        layouts, missions, roster, deploymentTasks, profile: 'territory' as const, ...context, automaticMissionScoring: true };
      const regularChoices = () => candidates({ ...frame, tacticalPolicy: policy });
      const planChoices = (plan?: CoordinatedPlan) => candidates({ ...frame, tacticalPolicy: policy,
        attackUnits: guarded ? plan?.units : undefined });
      let options = guarded && !existing?.plan ? regularChoices() : planChoices(existing?.plan);
      let opening: CoordinatedPlan['opening'] | undefined;
      const defenseSearch = state.active === 2 && state.phase === 1 && !state.pending && !state.preBattle &&
        existing?.round !== state.round && !!threatenedHome(state, 2);
      if ((policy.prepareAttacks || existing?.plan || defenseSearch) && state.active === 2) {
        const searches = existing?.searches ?? 0;
        const carryLanding = !state.pending && state.phase === 1 && existing?.round === state.round - 1 &&
          existing.plan && transportDeliveryLanding(existing.plan, options);
        if (carryLanding && existing?.plan) {
          plans.set(code, { round: state.round, searches, plan: existing.plan });
          opening = carryLanding;
          options = prioritize(options, existing.plan, 2, 2, 'baseline');
        } else if (!searching && !state.preBattle && !state.pending && state.phase === 1 &&
            (policy.prepareAttacks || defenseSearch) && canPlanRound(state.round, existing, searchLimit) &&
            (defenseSearch || options[0]?.movement || options[0]?.transportIntent)) {
          searching = true;
          plans.set(code, { round: state.round, searches: searches + 1 });
          try {
            const history = (await db.replayEvents(code)).filter(event => event.version <= room.version);
            const plan = await searchPracticePlan(room.snapshot, history, room.version * 31 + state.round * 67,
              policy, policy,
              existing?.round === state.round - 1 ? existing.plan : undefined,
              searchLimit.timeoutMs ?? practiceSearchLimit.timeoutMs, defenseSearch,
              result => console.info('AI search', { round: state.round, actor: 2, ...result }));
            const queued = pending.get(code);
            if (queued && queued.version > room.version) return;
            const coordinated = plan?.continuation === 'baseline' ? undefined : plan;
            plans.set(code, { round: state.round, searches: searches + 1, plan: coordinated });
            opening = coordinated?.opening;
            if (guarded && coordinated) options = planChoices(coordinated);
            if (opening) options = [opening, ...options.filter(option =>
              JSON.stringify(option.action) !== JSON.stringify(opening!.action))];
            else if (guarded && existing?.plan) options = regularChoices();
          } catch (error) {
            report(error);
            if (guarded && existing?.plan) options = regularChoices();
          } finally {
            searching = false;
          }
        } else if (existing?.plan && existing.round === state.round) {
          const revised = reviseCoordinatedPlan(existing.plan, state, 2, options);
          plans.set(code, { round: state.round, searches, plan: revised });
          if (guarded && revised && revised.units !== existing.plan.units) options = planChoices(revised);
          if (revised) options = prioritize(options, revised, 2, 2, 'baseline');
          else if (guarded) options = regularChoices();
        }
      }
      const uncachedPreview = (action: Parameters<typeof applyAction>[3], from = room.snapshot, actor: 1 | 2 = 2) => {
        try {
          return withEvaluationSeed(0, () => applyAction(from, [], actor, action, layouts, missions).state);
        } catch (error) {
          if (!(error instanceof MatchError)) throw error;
        }
      };
      const memoized = memoizedMovementPreview(uncachedPreview, room.snapshot, state);
      const preview = (action: Parameters<typeof applyAction>[3], from = room.snapshot, actor: 1 | 2 = 2) =>
        memoized(action, from, actor);
      const originalOptions = options;
      if (scheduled) options = prioritizeRosterPlan(state, { ...scheduled.plan, opponent }, options, preview);
      options = priorityAttackChoices(state, 2, options, preview, opponent);
      if (policy.foreseeMovingGuns) options = frontierTradeChoices(state, 2, options, preview, frame.turnStart);
      if (policy.factionGuideArrivals) options = orderTyranidGuideArrivals(state, 2, options);
      options = objectiveDenialChoices(state, 2, options, preview, originalOptions,
        policy.verifiedCharges === true);
      options = enemyReplyChoices(state, 2, options, preview, opponent);
      const defense = plans.get(code);
      if (defense?.plan?.screen && (defense.round === state.round || state.active !== 2 && defense.round === state.round - 1)) {
        const current = reviseCoordinatedPlan(defense.plan, state, 2, options);
        if (current) {
          options = prioritize(options, current, 2, 2, 'baseline');
          if (opening) options = [opening, ...options.filter(option => JSON.stringify(option.action) !== JSON.stringify(opening!.action))];
        }
      }
      const aggressive = !!policy.aggressiveTrade;
      if (aggressive) options = prioritizeFavorableTrades(options);
      const follow = forwardFollowUp.get(code);
      forwardFollowUp.delete(code);
      const continuation = follow?.version === room.version && state.active === 2 && state.phase === 1 && !state.pending
        && preview(follow.decision.action) ? follow.decision : undefined;
      const team = aggressive && !follow && !opening && !plans.get(code)?.plan
        ? forwardTeamOpening(state, 2, options, (action, from) => preview(action, from)) : undefined;
      const coordinated = continuation ?? team?.opening;
      if (coordinated) options = [coordinated, ...options.filter(option => option.action !== coordinated.action)];
      options = retainFeasibleOutflankAdvances(state, 2, options, action => {
        try { return withRecordedMatchRandom(Array(24).fill(6), () => applyAction(room.snapshot, [], 2, action, layouts, missions).state); }
        catch (error) { if (!(error instanceof MatchError)) throw error; }
      });
      for (const { action, reason } of options) {
        if (!acceptsPracticeMovementEndpoint(state, 2, action, preview)) continue;
        try {
          const applied = await db.dispatch(code, 2, { id: randomUUID(), version: room.version, action }, layouts, missions,
            reason ?? (action.type === 'approve' ? undefined : 'Соперник'),undefined,!!selected,fingerprint);
          failures.delete(code);
          if (team && action === team.opening.action) forwardFollowUp.set(code, { version: applied.room.version,
            decision: { ...team.followUp, reason: 'Передовая группа · удар в той же фазе · ' + (team.followUp.reason ?? '') } });
          publish(applied.room);
          queue(applied.room);
          return;
        } catch (error) {
          if (!(error instanceof MatchError)) throw error;
          if(selected && selected.version!==activeTacticalPolicy.version && db.registry && db.state) {
            const current=await db.state(code);
            if(current.version===room.version && current.attackReview===undefined)
              await db.registry.revoke(selected,'illegal');
            invalidate(code);
            queue(current);
            return;
          }
          if (action === opening?.action) plans.set(code, { round: state.round, searches: plans.get(code)?.searches ?? 0 });
          if (pending.has(code)) return;
        }
      }
      if (onPause && !pending.has(code)) {
        const reason = practicePause(room.snapshot, layouts, missions);
        if (reason) onPause(room, reason);
      }
    } catch(error) {
      if(!room || !db.registry || !db.state || !selected) throw error;
      const current=await db.state(code);
      invalidate(code);
      if(error instanceof StaleStrategy || current.version!==room.version) {
        queue(current);
        return;
      }
      const key=room.version+'-'+selected.version;
      const prior=failures.get(code);
      const attempts=prior?.key===key?prior.attempts+1:1;
      failures.set(code,{key,attempts});
      if(critical('exception',attempts)) await db.registry.revoke(selected,'exception');
      queue(current);
      report(error);
    } finally {
      running.delete(code);
      const next = pending.get(code);
      if (next) queue(next);
    }
  }
  return queue;
}
