import { writeFile } from 'node:fs/promises';
import { counterchargeIssue, counterchargeTargets, distanceToObjective, type Snapshot } from '@techlab/protocol';
import { codexGame } from '../apps/server/codex-game.ts';
import { Database } from '../apps/server/database.ts';
import { effectiveControl, homeObjective, playerView } from '../apps/server/ai-policy.ts';
import { decisionUnit, planCandidates, simulateCoordinatedPlan, type CoordinatedPlan } from '../apps/server/ai-plan-simulation.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

const variant = process.argv[2];
if (variant !== 'cavalry' && variant !== 'wulfen' && variant !== 'wulfen-close') throw Error('Use cavalry, wulfen or wulfen-close');
const code = '4FBCBF6176';
const version = 43;
const seed = 1717;
const db = new Database();
const events = (await db.replayEvents(code).finally(() => db.pool.end())).filter(event => event.version <= version);
const start = events.at(-1)?.after;
if (!start?.layout || start.phase !== 1 || start.active !== 1 || events.at(-1)?.version !== version) {
  throw Error('The saved Space Wolves movement opening is unavailable.');
}
const actor = start.active;
const chaplain = '1-3';
const wulfen = '1-2';
const cavalry = ['1-4', '1-5', '1-6'];
const home = homeObjective(start, actor);
const guard = effectiveControl(start)[home]?.contributing.map(id => id.split('-').slice(0, 2).join('-'))[0];
const layout = start.layout;
const centre = layout.objectives.find(objective => objective.name.startsWith('Центральная цель'));
if (!centre) throw Error('The fixture has no central objective');
const view = playerView(start, actor);
const game = codexGame({ code, version, seats: 2, events, snapshot: start }, view, [layout], start.missions?.pack, undefined, actor);
const ranked = planCandidates(start, events, actor, activeTacticalPolicy, 'rollout').filter(option => option.movement);
const gap = (state: Snapshot, unit: string) => Math.min(...(state.models ?? [])
  .filter(model => model.id.startsWith(unit + '-') && model.position && model.wounds > 0)
  .map(model => distanceToObjective(model, centre)));
const towardCentre = (units: string[]) => ranked.flatMap(option => {
  const unit = decisionUnit(option);
  if (!unit || !units.includes(unit) || (option.action.type !== 'moveUnit' && option.action.type !== 'reformUnit')) return [];
  try {
    const command = game.makeCommand(option.action);
    const projected = withEvaluationSeed(0, () => applyAction(start, events, actor, command.action, [layout], start.missions?.pack).state);
    const distance = gap(projected, unit);
    return distance < gap(start, unit) ? [{ option, unit, distance }] : [];
  } catch (error) {
    if (error instanceof MatchError) return [];
    throw error;
  }
}).sort((a, b) => a.distance - b.distance)[0];
const cavalryMove = towardCentre(cavalry);
const wulfenMove = towardCentre([wulfen]);
if (!cavalryMove || !wulfenMove) throw Error('No legal centre approach for both units from this deployment');
const selected = variant === 'cavalry' ? cavalryMove : wulfenMove;
const { option: opening, unit: lead, distance: centreGap } = selected;
const support = variant === 'cavalry' ? wulfen : cavalryMove.unit;
const plan: CoordinatedPlan = { name: variant, opening, units: [...new Set([lead, support, chaplain, ...(guard ? [guard] : [])])],
  continuation: 'assault', homeGuard: guard, missionRunner: chaplain, counterchargeSupport: support,
  closeSupport: variant === 'wulfen-close' };
console.log(JSON.stringify({ variant, lead, support, guard, opening: opening.action.type, centreGap, reason: opening.reason }));

const legalCountercharges = new Set<string>();
const defensiveCharges = new Set<string>();
let end: Snapshot = start;
const result = simulateCoordinatedPlan(start, events, plan, seed, 'baseline', activeTacticalPolicy, 1, 220,
  activeTacticalPolicy, undefined, 'rollout', activeTacticalPolicy, state => {
    end = state;
    const transition = state.pending;
    if (state.active === actor || state.phase !== 3 || transition?.type !== 'transition' || transition.endTurn ||
        transition.reaction && transition.reaction !== actor) return;
    const reaction: Snapshot = { ...state, pending: { ...transition, reaction: actor } };
    const members = (state.models ?? []).filter(model => model.id.startsWith(support + '-') && model.position && model.wounds > 0);
    for (const mode of ['fray', 'defend'] as const) {
      if (counterchargeIssue(reaction, actor, members, mode)) continue;
      for (const target of counterchargeTargets(reaction, actor, members, mode).keys()) {
        legalCountercharges.add(target);
        if (mode === 'defend') defensiveCharges.add(target);
      }
    }
  });
const report = { code, version, seed, variant, lead, support, guard, centreGap, opening: opening.action, result,
  homeHeld: effectiveControl(end)[home]?.controller === actor, legalCountercharges: [...legalCountercharges],
  defensiveCharges: [...defensiveCharges],
  performedCountercharges: result.actions.filter(({ seat, action }) => seat === actor && action.type === 'rollCountercharge').length };
await writeFile(new URL('../test-results-ai-opponent/deepseek-self-play/' + code + '-countercharge-' + variant + '.json', import.meta.url),
  JSON.stringify(report, null, 2));
const { actions, ...outcome } = result;
console.log(JSON.stringify({ ...report, result: { ...outcome, actionCount: actions.length } }));
if (result.status !== 'complete') process.exitCode = 1;
