import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import type { Command, MatchEvent, Seat, Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { codexGame } from '../apps/server/codex-game.ts';
import { Database } from '../apps/server/database.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { buildRosterTurnPlan, prioritizeRosterPlan, rankRosterPlanDeployments, rankRosterPlanMoves,
  type RosterTurnPlan } from '../apps/server/ai-roster-plan.ts';

const code = process.argv[2] ?? '4FBCBF6176';
if (!/^[A-F0-9]{10}$/.test(code)) throw Error('Use a match code');
const output = new URL('../test-results-ai-opponent/deepseek-self-play/', import.meta.url);
const db = new Database();
const events = await db.replayEvents(code).finally(() => db.pool.end());
const deployment = events.find(({ after }) => after.setup?.deployment?.next && !after.setup.deployment.completed.length);
if (!deployment) throw Error('The match has no saved deployment');

async function nextSpaceWolvesTurn() {
  if (code !== '4FBCBF6176') return;
  const path = new URL(code + '-countercharge-cavalry.json', output);
  const report = await readFile(path, 'utf8').then(raw => JSON.parse(raw) as {
    version: number; seed: number; result: { status: string; actions: { seat: Seat; action: Command['action'] }[] };
  }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!report || report.result.status !== 'complete') return;
  return withEvaluationSeed(report.seed, () => {
    const history = events.filter(event => event.version <= report.version);
    let state = history.at(-1)!.after;
    for (const { seat, action } of report.result.actions) {
      const next = applyAction(state, history, seat, action, state.layout ? [state.layout] : [], state.missions?.pack);
      state = next.state;
      history.push({ actor: seat, after: state, label: next.label, version: history.at(-1)!.version + 1, voided: false });
    }
    return history.at(-1);
  });
}

function verifyPlan(plan: RosterTurnPlan, unitIds: string[], previous?: RosterTurnPlan) {
  assert.deepEqual(plan.units.map(unit => unit.unit).sort(), [...unitIds].sort());
  for (const unit of plan.units) {
    assert.equal(unit.now.round, plan.round);
    assert.equal(unit.next.round, Math.min(5, plan.round + 1));
    if (unit.partner) assert.ok(plan.units.some(partner => partner.unit === unit.partner && partner.partner === unit.unit));
    if (unit.holdReason) assert.ok(unit.role === 'home' || unit.role === 'mission');
  }
  assert.ok((plan.cpReservation?.cost ?? 0) <= plan.cp);
  if (previous) assert.ok(plan.revision > previous.revision);
}

function previewDecisions(state: Snapshot, history: MatchEvent[], plan: RosterTurnPlan) {
  const view = playerView(state, plan.actor);
  const layouts = state.layout ? [state.layout] : [];
  const missions = state.missions?.pack;
  const opening = history.find(event => event.after.round === state.round && event.after.active === plan.actor &&
    event.after.firstPlayer && !event.after.preBattle && event.after.phase === 0)?.after ?? view;
  const game = codexGame({ code, version: history.at(-1)!.version, seats: 2, snapshot: state, events: history },
    view, layouts, missions, opening, plan.actor, true);
  const options = candidates({ state: view, turnStart: opening, actor: plan.actor, layouts, missions,
    profile: 'territory', movementSearch: 'rollout', automaticMissionScoring: true, ...decisionHistory(history, view, plan.actor) });
  const preview = (action: Command['action']) => {
    try {
      const command = game.makeCommand(action);
      return withEvaluationSeed(0, () => applyAction(state, history, plan.actor, command.action, layouts, missions).state);
    } catch (error) {
      if (error instanceof MatchError) return;
      throw error;
    }
  };
  if (!state.firstPlayer && options.some(option => option.action.type === 'declareFormation')) {
    const formation = prioritizeRosterPlan(view, plan, options, preview)
      .find(option => option.action.type === 'declareFormation' && preview(option.action));
    return formation ? [{ option: formation, score: 0, unit: String(plan.actor) }] : [];
  }
  return (state.firstPlayer ? rankRosterPlanMoves(view, plan, options, preview) :
    rankRosterPlanDeployments(plan, options, preview)).slice(0, 4);
}

const sides = [];
const simulated = await nextSpaceWolvesTurn();
for (const actor of [1, 2] as const) {
  const roster = await understandRoster(deployment.after, actor);
  const ids = roster.units.map(unit => unit.id);
  const initial = buildRosterTurnPlan(deployment.after, roster);
  verifyPlan(initial, ids);
  const declaration = events.find(({ after }) => after.setup?.defender && after.missions?.players &&
    !after.setup.formations && !after.setup.declared?.includes(actor));
  const formationOptions = declaration ? previewDecisions(declaration.after, events.filter(event => event.version <= declaration.version),
    buildRosterTurnPlan(declaration.after, roster)) : [];
  const setup = events.find(({ after }) => after.setup?.deployment?.next === actor &&
    !after.setup.deployment.drafting && !after.firstPlayer);
  const deploymentOptions = setup ? previewDecisions(setup.after, events.filter(event => event.version <= setup.version),
    buildRosterTurnPlan(setup.after, roster, initial)) : [];
  const movement = events.find(({ after }) => after.firstPlayer && after.active === actor && !after.preBattle &&
    !after.pending && after.phase === 1 && after.round === 1);
  if (!movement) throw Error('The match has no saved first movement phase for seat ' + actor);
  const first = buildRosterTurnPlan(movement.after, roster, initial);
  verifyPlan(first, ids, initial);
  const held = first.units.filter(unit => unit.holdReason).map(unit => unit.unit);
  const later = events.find(({ after }) => after.firstPlayer && after.active === actor && !after.preBattle &&
    !after.pending && after.phase === 0 && after.round === 2) ??
    (simulated?.after.active === actor && simulated.after.round === 2 ? simulated : undefined);
  const revised = later && buildRosterTurnPlan(later.after, roster, first);
  if (revised) verifyPlan(revised, ids, first);
  const shortlist = previewDecisions(movement.after, events.filter(event => event.version <= movement.version), first);
  console.log(JSON.stringify({ actor, faction: roster.faction, units: ids.length, stratagems: roster.stratagems.length,
    unavailable: roster.factionUnavailable, held, screenedMoves: shortlist.length, checkedDeployments: deploymentOptions.length,
    checkedFormation: formationOptions.length > 0,
    movementVersion: movement.version, nextCommand: later?.version, revision: revised?.revision }));
  sides.push({ roster, initial, formationOptions, deploymentOptions, first, movementVersion: movement.version, shortlist,
    revised, nextCommandVersion: later?.version });
}
await writeFile(new URL(code + '-roster-plan.json', output), JSON.stringify({ code, deploymentVersion: deployment.version, sides }, null, 2));
