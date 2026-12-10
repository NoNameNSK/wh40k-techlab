import { readFile, writeFile } from 'node:fs/promises';
import { boardMovementMode, objectiveControlForState, totalPoints,
  type Command, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, decisionHistory, directMovementOptions, playerView } from '../apps/server/ai-policy.ts';
import { missionMovementChoices } from '../apps/server/ai-opening-policy.ts';
import { codexGame, codexShouldDecide } from '../apps/server/codex-game.ts';
import { Database } from '../apps/server/database.ts';
import { applyAction, fieldUnits, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../apps/server/mission-scoring-hook.ts';
import { checkedDeployments } from '../apps/server/model-deployment.ts';

const [code, mode, seatArg = '1', seedArg = '1717'] = process.argv.slice(2);
const seed = Number(seedArg);
if (!code || !/^[A-F0-9]{10}$/.test(code) || (mode !== 'baseline' && mode !== 'tactical' && mode !== 'mission') ||
    (seatArg !== '1' && seatArg !== '2') || !Number.isSafeInteger(seed)) {
  throw Error('Usage: check-self-play-opening.ts ROOM baseline|tactical|mission [SEAT] [SEED]');
}
const seats = [1, 2] as const;
const testedSeat: Seat = seatArg === '1' ? 1 : 2;
const output = (variant: string) => new URL('../test-results-ai-opponent/deepseek-self-play/' + code + '-opening-' +
  variant + (testedSeat === 1 && seed === 1717 ? '' : '-' + testedSeat + '-' + seed) + '.json', import.meta.url);
const db = new Database();
const replay = await db.replayEvents(code).finally(() => db.pool.end());
const start = replay.findIndex(({ after }) => after.setup?.deployment?.next && !after.setup.deployment.completed.length);
if (start < 0) throw Error('Room lacks a saved position before deployment');

const result = withEvaluationSeed(seed, () => {
  const events: MatchEvent[] = replay.slice(0, start + 1);
  const initial = events.at(-1)!.after;
  let state = initial;
  const layouts = initial.layout ? [initial.layout] : [];
  const missions = initial.missions?.pack;
  const actions = { 1: {} as Record<string, number>, 2: {} as Record<string, number> };
  const checkpoints: { version: number; round: number; firstPlayer?: Seat; scores: number[]; wounds: number[]; control: number[] }[] = [];
  let blocker: string[] | undefined;
  for (let step = 0; step < 500 && state.round < 3 && !state.finished; step++) {
    const active = state.active;
    const errors: string[] = [];
    let applied = false;
    const turnStart = (round: number, actor: Seat) => events.find(event => !event.voided && event.after.firstPlayer &&
      !event.after.preBattle && event.after.round === round && event.after.active === actor && event.after.phase === 0)?.after;
    const opening = turnStart(state.round, active);
    const opponent: Seat = active === 1 ? 2 : 1;
    const previous = turnStart(state.round - Number(state.firstPlayer === active), opponent);
    const order = [active, opponent].sort((a, b) =>
      Number(codexShouldDecide(state, missions, b)) - Number(codexShouldDecide(state, missions, a)));
    for (const actor of order) {
      const view = playerView(state, actor);
      const frame = { state: view, turnStart: opening ?? state, actor, layouts, missions,
        profile: 'territory' as const, automaticMissionScoring: true, movementSearch: 'rollout' as const,
        ...decisionHistory(events, state, actor) };
      const options = () => {
        const actions = candidates(frame).map(({ action }) => action);
        if (!actions.length && state.firstPlayer && !state.preBattle) {
          if (state.pending && !state.pending.approvals.includes(actor)) actions.push({ type: 'approve' });
          if (!state.pending && actor === state.active) actions.push({ type: 'request' });
        }
        return actions;
      };
      let proposed: Iterable<Command['action']>;
      const deployment = state.setup?.deployment;
      if (mode !== 'tactical' && actor === testedSeat && !state.firstPlayer && deployment?.next === actor && !deployment.drafting) {
        const zone = state.layout?.zones?.[state.setup?.defender === actor ? 'defender' : 'attacker'];
        const remaining = fieldUnits(state, actor).filter(unit => !deployment.completed.includes(unit));
        const geometry = zone ? checkedDeployments(state, actor, remaining, zone, layouts, missions).flat() : [];
        proposed = geometry.length ? geometry.map(({ command }) => command) : options();
      } else if (mode !== 'tactical' && actor === testedSeat && state.firstPlayer && !state.preBattle && !state.pending &&
          state.phase === 1 && state.active === actor && !state.moveImpacts?.length && boardMovementMode(state, actor) === 'normal') {
        proposed = mode === 'mission' ? missionMovementChoices(frame).map(({ action }) => action) :
          [...Array.from(directMovementOptions(state, actor), ({ action }) => action), { type: 'request' }];
      } else {
        proposed = options();
      }
      let movementGame: ReturnType<typeof codexGame> | undefined;
      for (const action of proposed) {
        try {
          if (actor === testedSeat && state.firstPlayer && state.phase === 1 && !state.preBattle &&
              ['moveUnit', 'reformUnit', 'positionSelection', 'placeModel'].includes(action.type)) {
            movementGame ??= codexGame({ code, snapshot: state, version: events.at(-1)!.version, seats: 2, events },
              view, layouts, missions, opening, actor);
            movementGame.makeCommand(action);
          }
          const next = withMissionScoring((snapshot, timing) =>
            awardMissionsAtTransition(snapshot, timing, events, opening, previous).map(award => award.source),
          () => applyAction(state, events, actor, action, layouts, missions));
          const previousState = state;
          state = next.state;
          const version = events.at(-1)!.version + 1;
          events.push({ version, actor, label: next.label, after: state, voided: false });
          actions[actor][action.type] = (actions[actor][action.type] ?? 0) + 1;
          if (state.round !== previousState.round || state.firstPlayer && !state.preBattle && previousState.preBattle) {
            const scores = seats.map(seat => totalPoints(state.scores?.[seat]));
            const wounds = seats.map(seat => (state.models ?? []).filter(model => model.owner === seat)
              .reduce((sum, model) => sum + model.wounds, 0));
            const control = seats.map(seat => objectiveControlForState(state).filter(entry => entry.controller === seat).length);
            const checkpoint = { version, round: state.round, firstPlayer: state.firstPlayer, scores, wounds, control };
            checkpoints.push(checkpoint);
            console.log(JSON.stringify({ mode, checkpoint }));
          }
          applied = true;
          break;
        } catch (error) {
          if (!(error instanceof MatchError)) throw error;
          errors.push(action.type + ' · ' + error.message);
        }
      }
      if (applied) break;
    }
    if (!applied) {
      blocker = errors.length ? [...new Set(errors)] : ['No eligible action · last event: ' + events.at(-1)?.label];
      break;
    }
  }
  return { code, mode, seed, testedSeat, initialVersion: replay[start].version, reachedRound: state.round,
    firstPlayer: state.firstPlayer, phase: state.phase, actions, checkpoints, blocker };
});
const comparison = mode !== 'baseline' ? await readFile(output('baseline'), 'utf8').then(raw => {
  const baseline = JSON.parse(raw) as typeof result;
  const before = baseline.checkpoints.at(-1);
  const after = result.checkpoints.at(-1);
  if (!before || !after || baseline.code !== code || baseline.seed !== seed || (baseline.testedSeat ?? 1) !== testedSeat ||
      baseline.initialVersion !== result.initialVersion || baseline.firstPlayer !== result.firstPlayer ||
      baseline.reachedRound < 3 || result.reachedRound < 3) return undefined;
  const own = testedSeat - 1, rival = 2 - testedSeat;
  const baselineMargin = before.scores[own] - before.scores[rival];
  const candidateMargin = after.scores[own] - after.scores[rival];
  return { baselineMargin, candidateMargin, deltaVP: candidateMargin - baselineMargin,
    passesThisFixture: candidateMargin > baselineMargin, remainingWoundsDelta: after.wounds[own] - before.wounds[own] };
}).catch((error: NodeJS.ErrnoException) => {
  if (error.code !== 'ENOENT') throw error;
  return undefined;
}) : undefined;
const report = { ...result, comparison };
await writeFile(output(mode), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report));
if (result.reachedRound < 3) process.exitCode = 1;
