import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { gunzipSync, zstdCompressSync, zstdDecompressSync } from 'node:zlib';
import { candidates, decisionHistory, effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy as current } from '../apps/server/ai-tactical-policy.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { assessOpponent } from '../apps/server/ai-opponent-understanding.ts';
import { buildRosterTurnPlan, executionRosterKey, prioritizeRosterPlan, rosterPlanMissionKey } from '../apps/server/ai-roster-plan.ts';
import { material } from '../apps/server/ai-plan-simulation.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../apps/server/mission-scoring-hook.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withEvaluationSeed, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [filename, at] = process.argv.slice(2);
const replyCount = Number(process.env.TECHLAB_AUDIT_REPLY_COUNT ?? 1);
if (!Number.isInteger(replyCount) || replyCount < 1 || replyCount > 3) throw Error('Invalid reply count');
const seed = Number(process.env.TECHLAB_AUDIT_SEED ?? 1717);
if (!Number.isSafeInteger(seed) || seed < 0 || seed > 0xffffffff) throw Error('Invalid seed');
const history = JSON.parse((filename.endsWith('.zst') ? zstdDecompressSync : gunzipSync)(readFileSync(filename))).events.filter(e => !e.voided && e.version <= Number(at));
const start = history.at(-1)?.after;
if (history.at(-1)?.version !== Number(at) || !start || start.pending || start.preBattle ||
    start.phase !== 1) throw Error('Invalid decision fixture');
const actor = start.active, rival = 3 - actor;
// Only the evaluated actor's roster plan/cache semantics changes. Every
// tactical candidate and opponent reply uses the same policy in both forks.
const policy = { ...current, exactPrimaryMovement: true, objectiveHoldReply: true };
const understood = await understandRoster(start, actor);
const opponent = assessOpponent(start, actor, await understandRoster(start, rival));
const rolePlan = buildRosterTurnPlan(start, understood, undefined, opponent, false, true);
const assigned = rolePlan.units.filter(task => task.now.objective !== undefined);
const metrics = state => {
  const control = effectiveControl(state);
  const survivors = new Set((state.models ?? []).filter(m => m.wounds > 0).map(m => m.id.split('-').slice(0, 2).join('-')));
  return { round: state.round, active: state.active, phase: state.phase, controlled: control.map(goal => goal.controller),
    markerLedger: control.map((goal, index) => ({ index, name: state.layout?.objectives[index]?.name,
      controller: goal.controller, oc: goal.oc,
      holders: [...new Set(goal.contributing.map(id => id.split('-').slice(0, 2).join('-')))],
    })),
    tasks: assigned.map(({ unit, role, now }) => ({ unit, role, target: now.objective, alive: survivors.has(unit),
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
const simulation = {};
for (const [tag, execution] of [['legacy', false], ['execution', true]]) {
  const awards = [], actions = [], ledger = [...history], roles = {};
  const damageLedger = [];
  let state = start;
  let replies = 0;
  const timeline = [];
  const replans = [];
  let plannedKey = '';
  let plan;
  let firstAction;
  let reordered = 0;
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
    roles.afterOpening = metrics(state);
    for (let index = 0; index < 270 * replyCount; index++) {
      if (state.finished || replies >= replyCount && state.active === actor && state.phase >= 1) return 'complete';
      const other = 3 - state.active;
      const seats = state.phase === 4 ? [other, state.active] : [state.active, other];
      if (!seats.some(seat => {
        rejected.clear();
        let options = ranked(state, ledger, seat, policy, 'rollout');
        if (state.active === actor && seat === actor && state.phase === 1 && !state.pending) {
          const key = execution ? executionRosterKey(state, actor, false) : rosterPlanMissionKey(state, actor);
          const turnKey = state.round + ':' + key;
          if (plannedKey !== turnKey) {
            plan = buildRosterTurnPlan(state, understood, plan, opponent, false, execution, false);
            plannedKey = turnKey;
            replans.push({ version: ledger.at(-1).version, round: state.round, revision: plan.revision,
              markerControllers: effectiveControl(state).map(goal => goal.controller),
              tasks: plan.units.map(({ unit, name, role, now }) => [unit, name, role, now.objective]) });
          }
          const old = JSON.stringify(options[0]?.action);
          options = prioritizeRosterPlan(state, plan, options, action => preview(state, actor, action));
          reordered += Number(old !== JSON.stringify(options[0]?.action));
        }
        return options.some(decision => {
          if (!tryAction(seat, decision)) return false;
          if (!firstAction) firstAction = decision.action;
          return true;
        });
      })) return 'blocked';
    }
    return 'step-limit';
  });
  const reconciliation = [1, 2].map(player => {
    const awardsTotal = awards.filter(a => a.category === 'primary' && a.player === player).reduce((sum, a) => sum + a.delta, 0);
    const actualTotal = (state.scores?.[player]?.primary ?? 0) - (start.scores?.[player]?.primary ?? 0);
    return { player, awardsTotal, actualTotal, matched: awardsTotal === actualTotal };
  });
  simulation[tag] = { opening: firstAction, status, reconciliation, reordered,
    rejections: [...rejected], actions: actions.length, firstActions: actions.slice(0, 3), awards,
    roles, timeline, replans, damageLedger, final: metrics(state), material: { ownLoss: material(start, actor) - material(state, actor),
      rivalLoss: material(start, rival) - material(state, rival) } };
  if (process.env.TECHLAB_AUDIT_REPLAY_PREFIX && status === 'complete') {
    const dest = process.env.TECHLAB_AUDIT_REPLAY_PREFIX + '-' + tag + '.json.zst';
    const trace = JSON.stringify({format:1,forkedAt:Number(at),seed,actions:actions.length,events:ledger});
    writeFileSync(dest + '.tmp',zstdCompressSync(Buffer.from(trace)));
    renameSync(dest + '.tmp',dest);
  }
  console.error(tag, status, actions.length);
}
const report = JSON.stringify({ case: filename.split('/').slice(-2).join('/'), version: Number(at),
  roster: start.armyFactions, detachments: start.rosterDetachments, missions: start.missions.players,
  seed, opening: metrics(start), scope: 'Independent roster plan and replan during evaluated actor Movement, shared tactics and opponent response', simulation }, null, 2);
if (process.env.TECHLAB_AUDIT_JSON_PATH) writeFileSync(process.env.TECHLAB_AUDIT_JSON_PATH, report + '\n');
else console.log(report);
