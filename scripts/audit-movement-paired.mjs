import { createHash } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { candidates, decisionHistory, effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy as current } from '../apps/server/ai-tactical-policy.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { buildRosterTurnPlan, executionRosterKey, prioritizeRosterPlan } from '../apps/server/ai-roster-plan.ts';
import { material } from '../apps/server/ai-plan-simulation.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../apps/server/mission-scoring-hook.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [filename, at, comparison] = process.argv.slice(2);
const replyCount = Number(process.env.TECHLAB_AUDIT_REPLY_COUNT ?? 1);
if (!Number.isInteger(replyCount) || replyCount < 1 || replyCount > 3) throw Error('Invalid reply count');
const seed = Number(process.env.TECHLAB_AUDIT_SEED ?? 1717);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Invalid seed');
const history = JSON.parse((filename.endsWith('.zst') ? zstdDecompressSync : gunzipSync)(readFileSync(filename))).events.filter(e => !e.voided && e.version <= Number(at));
const start = history.at(-1)?.after;
if (history.at(-1)?.version !== Number(at) || !start || start.pending || start.preBattle ||
    (start.phase !== 1 && !(comparison && [2,3].includes(start.phase)))) throw Error('Invalid decision fixture');
const actor = start.active, rival = 3 - actor;
const groupStudy = process.env.TECHLAB_AUDIT_GROUP_HOLD === '1';
const unifiedStudy = process.env.TECHLAB_AUDIT_UNIFIED === '1';
const successionStudy = process.env.TECHLAB_AUDIT_SUCCESSION === '1';
const reference = unifiedStudy ? JSON.parse(readFileSync(new URL('../data/ai-pre-unified.json', import.meta.url))) : successionStudy ? { ...current, holderSuccession: false } : groupStudy ? current : { ...current, version: 'legacy-primary-reference', exactPrimaryMovement: false, objectiveHoldReply: false };
const experimental = successionStudy ? { ...current, holderSuccession: true } : groupStudy ? { ...current, groupHoldPlanning: true } : current;
const understood = await understandRoster(start, actor);
const opponent = assessOpponent(start, actor, await understandRoster(start, rival));
const rolePlan = buildRosterTurnPlan(start, understood, undefined, opponent, false, true);
const assigned = rolePlan.units.filter(task => task.now.objective !== undefined);
const metrics = state => {
  const control = effectiveControl(state);
  const survivors = new Set((state.models ?? []).filter(m => m.wounds > 0).map(m => m.id.split('-').slice(0, 2).join('-')));
  return { round: state.round, active: state.active, phase: state.phase, controlled: control.map(goal => goal.controller),
    contributors: control.map(goal => [...new Set(goal.contributing.map(id => id.split('-').slice(0, 2).join('-')))]),
    markerLedger: control.map((goal, index) => ({ index, name: state.layout?.objectives[index]?.name,
      controller: goal.controller, oc: goal.oc,
      holders: [...new Set(goal.contributing.map(id => id.split('-').slice(0, 2).join('-')))],
    })),
    live: [...survivors], tasks: assigned.map(({ unit, role, now }) => ({ unit, role, target: now.objective, alive: survivors.has(unit),
      present: control[now.objective]?.contributing.some(id => id.startsWith(unit + '-')) ?? false,
      owns: control[now.objective]?.controller === actor })),
    score: state.scores,
    missionActions: (state.primaryObjectiveActions ?? []).filter(row => row.owner === actor),
    missionTokens: (state.missionObjectiveTokens ?? []).filter(row => row.owner === actor),
  };
};
const getOpening = (state, ledger, seat, round = state.round) => ledger.find(event =>
  event.after.active === seat && event.after.round === round && event.after.phase === 0 && !event.after.preBattle)?.after;
const preview = (state, seat, action) => {
  try {
    return withRecordedMatchRandom([], () => applyAction(state, [], seat, action, [start.layout], start.missions.pack).state, true);
  } catch (error) {
    if (!(error instanceof MatchError || error instanceof UnrecordedMatchRoll)) throw error;
  }
};
const ranked = (state, ledger, seat, policy, movementSearch) => candidates({
  state: playerView(state, seat), actor: seat, turnStart: playerView(getOpening(state, ledger, state.active) ?? state, seat),
  ...decisionHistory(ledger, state, seat), layouts: [start.layout], missions: start.missions.pack, tacticalPolicy: policy,
  automaticMissionScoring: true, autoFinish: true, movementSearch, profile: 'territory',
});
const choose = policy => {
  const ms = performance.now();
  const choices = ranked(start, history, actor, policy, 'expanded');
  const ordered = prioritizeRosterPlan(start, { ...rolePlan, groupHoldPlanning: policy.groupHoldPlanning }, choices, action => preview(start, actor, action));
  const opening = ordered.find(({ action }) => ['moveUnit', 'reformUnit'].includes(action.type) && preview(start, actor, action));
  return { opening, decisionMs: performance.now() - ms };
};
const referencePanel = comparison && JSON.parse(readFileSync(comparison));
if (referencePanel && (referencePanel.version !== Number(at) || referencePanel.actor !== actor)) throw Error('Mismatched audit position');
const candidatesByPolicy = referencePanel ? {
  scalar: { opening: referencePanel.best.eight?.decision, follow: referencePanel.best.eight?.follow ?? [], openingDice: referencePanel.best.eight?.openingDice, followCharge: referencePanel.best.eight?.followCharge, decisionMs: null },
  mission: { opening: referencePanel.primaryReference.all?.decision, follow: referencePanel.primaryReference.all?.follow ?? [], openingDice: referencePanel.primaryReference.all?.openingDice, followCharge: referencePanel.primaryReference.all?.followCharge, decisionMs: null },
} : (successionStudy || unifiedStudy) ? { old: {}, current: {} } : { old: choose(reference), current: choose(experimental) };
if (!(successionStudy || unifiedStudy) && Object.values(candidatesByPolicy).some(pick => !pick.opening)) throw Error('No applicable ordinary movement opening');
const simulation = {};
const receiptPrefix = process.env.TECHLAB_AUDIT_BRANCH_PREFIX;
const replayPrefix = process.env.TECHLAB_AUDIT_REPLAY_PREFIX;
const cacheSignature = process.env.TECHLAB_AUDIT_CACHE_SIGNATURE;
const digest = data => createHash('sha256').update(data).digest('hex');
const cacheKey = cacheSignature && digest(JSON.stringify({
  cacheSignature, inputs: [digest(readFileSync(filename)), comparison && digest(readFileSync(comparison))],
  replyCount, seed, groupStudy, successionStudy, unifiedStudy, damage: process.env.TECHLAB_AUDIT_DAMAGE === '1', replay: !!replayPrefix,
}));
for (const [tag, pick] of Object.entries(candidatesByPolicy)) {
  const branchPath = receiptPrefix && receiptPrefix + '-' + tag + '.json';
  const replayPath = replayPrefix && replayPrefix + '-' + tag + '.json.zst';
  if (cacheKey && branchPath && existsSync(branchPath)) {
    try {
      const saved = JSON.parse(readFileSync(branchPath));
      const verified = saved.key === cacheKey && saved.tag === tag && saved.seed === seed && saved.version === Number(at) &&
        saved.result.status === 'complete' && saved.result.reconciliation.length === 2 &&
        digest(JSON.stringify(saved.result)) === saved.resultDigest &&
        saved.result.reconciliation.every(r => r.matched === true && r.awardsTotal === r.actualTotal) &&
        JSON.stringify(saved.result.opening) === JSON.stringify(pick.opening.action) &&
        (!replayPath || existsSync(replayPath) && digest(readFileSync(replayPath)) === saved.replayDigest);
      if (verified) {
        simulation[tag] = saved.result;
        console.error(tag, 'resumed verified completed branch', saved.result.actions);
        continue;
      }
    } catch (error) {
      console.error(tag, 'unreadable cached branch, rerunning:', error.message);
    }
  }
  const awards = [], actions = [], ledger = [...history], roles = {};
  const damageLedger = [];
  let state = start;
  let replies = 0;
  const timeline = [];
  const replans = [];
  let plannedKey = '';
  let plan = rolePlan;
  const rejected = new Set();
  const tryAction = (seat, decision) => {
    const { action, reason } = decision;
    try {
      const acceptedAwards = [];
      const result = withMissionScoring((window, timing) => {
        const opening = getOpening(window, ledger, window.active);
        const previous = getOpening(window, ledger, 3 - window.active, window.round - Number(window.active === window.firstPlayer));
        const rows = awardMissionsAtTransition(window, timing, ledger, opening, previous);
        acceptedAwards.push(...rows.map(a => ({ ...a, window: timing, active: window.active })));
        return rows.map(a => 'Авто VP · ' + a.player + ' · ' + a.source + ' · +' + a.delta);
      }, () => applyAction(state, ledger, seat, action, [start.layout], start.missions.pack));
      awards.push(...acceptedAwards);
      actions.push({ seat, round: state.round, phase: state.phase, action });
      if (process.env.TECHLAB_AUDIT_DAMAGE === '1') {
        const next = new Map((result.state.models ?? []).map(model => [model.id, model]));
        const losses = (state.models ?? []).flatMap(model => {
          const wounds = next.get(model.id)?.wounds ?? 0;
          return model.wounds > wounds ? [{ id: model.id, unit: model.unit, owner: model.owner,
            lost: model.wounds - wounds, dead: wounds <= 0 }] : [];
        });
        if (losses.length) damageLedger.push({ round: state.round, active: state.active, phase: state.phase,
          label: result.label, actionType: action.type, losses });
      }
      if (state.active === actor && result.state.active === rival) roles.beforeReply = metrics(result.state);
      if (state.active === rival && result.state.active === actor) {
        roles.afterReply = metrics(result.state);
        replies++;
        timeline.push({ round: state.round, focus: roles.afterReply.controlled,
          beforeReply: roles.beforeReply, afterReply: roles.afterReply });
      }
      state = result.state;
      ledger.push({ version: ledger.at(-1).version + 1, actor: seat, label: result.label + (reason ? ' · ИИ: ' + reason : ''),
        after: state, voided: false });
      return true;
    } catch (error) {
      if (!(error instanceof MatchError)) throw error;
      rejected.add(error.message);
      return false;
    }
  };
  const status = withEvaluationSeed(seed, () => {
    if (pick.opening) {
      const pinned = 'openingDice' in pick ? pick.openingDice : undefined;
      if (pinned && (pick.opening.action.type !== 'rollCharge' || pinned.length !== 2 ||
          !pinned.every(die => Number.isInteger(die) && die >= 1 && die <= 6))) throw Error('Only two exact Charge dice may be scripted');
      const opened = pinned
        ? withRecordedMatchRandom([...pinned], () => tryAction(actor, pick.opening), true)
        : tryAction(actor, pick.opening);
      if (!opened) return 'invalid-opening';
      for (const action of pick.follow ?? []) {
        if (!['moveUnit', 'reformUnit', 'arriveUnit'].includes(action.type) || state.pending ||
            state.active !== actor || state.phase !== 1 || !tryAction(actor, { action })) return 'invalid-follow-up';
      }
      if (pick.followCharge) {
        const action = pick.followCharge;
        if (!pinned || action.type !== 'reformUnit' || action.id !== pick.opening.action.id ||
            state.pending || state.active !== actor || state.phase !== 3 || !tryAction(actor, { action })) {
          return 'invalid-charge-landing';
        }
      }
      roles.afterOpening = metrics(state);
    }
    for (let index = 0; index < 270 * replyCount; index++) {
      if (state.finished || replies >= replyCount && state.active === actor && state.phase >= 1) return 'complete';
      const other = 3 - state.active;
      const seats = state.phase === 4 ? [other, state.active] : [state.active, other];
      if (!seats.some(seat => {
        rejected.clear();
        const usingGroup = (groupStudy || successionStudy || unifiedStudy) && tag === 'current' && seat === actor;
        const policy = usingGroup ? experimental : reference;
        let options = ranked(state, ledger, seat, policy, 'rollout');
        if ((groupStudy || successionStudy || unifiedStudy) && state.active === actor && seat === actor && state.phase === 1 && !state.pending) {
          const key = executionRosterKey(state, actor, policy.groupHoldPlanning || policy.holderSuccession);
          if (plannedKey !== key) {
            plan = buildRosterTurnPlan(state, understood, plan, opponent, policy.strategicLanes, policy.executionPlanning, policy.groupHoldPlanning, policy.holderSuccession);
            plannedKey = key;
            replans.push({ version: ledger.at(-1).version, round: state.round, revision: plan.revision,
              markerControllers: effectiveControl(state).map(goal => goal.controller), tasks: plan.units.map(({ unit, role, now }) => [unit, role, now.objective]) });
          }
          options = prioritizeRosterPlan(state, plan, options, action => preview(state, seat, action));
        }
        return options.some(decision => tryAction(seat, decision));
      })) return 'blocked';
    }
    return 'step-limit';
  });
  const reconciliation = [1, 2].map(player => {
    const awardsTotal = awards.filter(a => a.category === 'primary' && a.player === player).reduce((sum, a) => sum + a.delta, 0);
    const actualTotal = (state.scores?.[player]?.primary ?? 0) - (start.scores?.[player]?.primary ?? 0);
    return { player, awardsTotal, actualTotal, matched: awardsTotal === actualTotal };
  });
  simulation[tag] = { opening: pick.opening?.action ?? actions[0]?.action, decisionMs: pick.decisionMs, status, reconciliation,
    rejections: [...rejected], actions: actions.length, movementActions: actions.filter(a => a.seat === actor && a.phase === 1), firstActions: actions.slice(0, 3), awards,
    roles, timeline, replans, damageLedger, final: metrics(state), material: { ownLoss: material(start, actor) - material(state, actor),
      rivalLoss: material(start, rival) - material(state, rival) } };
  let replayDigest;
  if (status === 'complete' && replayPath) {
    const replay = JSON.stringify({ format:1, forkedAt:Number(at), seed, actions:actions.length, events:ledger });
    const data = zstdCompressSync(Buffer.from(replay));
    if (cacheKey) replayDigest = digest(data);
    writeFileSync(replayPath + '.tmp', data);
    renameSync(replayPath + '.tmp', replayPath);
  }
  if (branchPath) {
    writeFileSync(branchPath + '.tmp', JSON.stringify({ version: Number(at), seed, result: simulation[tag],
      ...(cacheKey && { key: cacheKey, tag, replayDigest, resultDigest: digest(JSON.stringify(simulation[tag])) }),
    }, null, 2));
    renameSync(branchPath + '.tmp', branchPath);
  }
  console.error(tag, status, actions.length);
}
const report = JSON.stringify({ case: filename.split('/').slice(-2).join('/'), version: Number(at),
  roster: start.armyFactions, detachments: start.rosterDetachments, missions: start.missions.players,
  seed, opening: metrics(start), simulation }, null, 2);
if (process.env.TECHLAB_AUDIT_JSON_PATH) writeFileSync(process.env.TECHLAB_AUDIT_JSON_PATH, report + '\n');
else console.log(report);
