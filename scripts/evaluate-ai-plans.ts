import { createHash } from 'node:crypto';
import { readFile, rename, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { replay, totalPoints } from '@techlab/protocol';
import { coordinatedHorizon, generateCoordinatedPlans, simulatedMatchPoints, simulateCoordinatedPlan,
  type OpponentResponse } from '../apps/server/ai-plan-simulation.ts';
import { activeTacticalPolicy, tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';

const { values } = parseArgs({ options: {
  replay: { type: 'string' }, event: { type: 'string' }, output: { type: 'string' },
  turns: { type: 'string', default: '2' }, seed: { type: 'string', multiple: true },
  plan: { type: 'string', multiple: true },
  resume: { type: 'boolean' }, policy: { type: 'string' }, 'reference-policy': { type: 'string' },
} });
const version = Number(values.event), turns = Number(values.turns);
const seeds = (values.seed ?? ['1717', '3434', '5151']).map(Number);
if (!values.replay || !values.output || !Number.isInteger(version) || version < 1 ||
    ![1, 2].includes(turns) || seeds.some(seed => !Number.isSafeInteger(seed)) || new Set(seeds).size !== seeds.length) {
  throw Error('Use --replay FILE --event VERSION --output FILE [--turns 1|2 --seed NUMBER --plan NAME]');
}
const bytes = await readFile(values.replay);
const json = bytes[0] === 31 && bytes[1] === 139 ? gunzipSync(bytes) : bytes;
const { events } = replay.parse(JSON.parse(json.toString('utf8')));
const index = events.findIndex(event => event.version === version && !event.voided);
if (index < 0) throw Error('Replay event is absent or voided');
const history = events.slice(0, index + 1), state = events[index].after;
const startingMargin = totalPoints(state.scores?.[state.active]) - totalPoints(state.scores?.[state.active === 1 ? 2 : 1]);
const policy = values.policy ? tacticalPolicySchema.parse(JSON.parse(await readFile(values.policy, 'utf8'))) : activeTacticalPolicy;
const reference = values['reference-policy']
  ? tacticalPolicySchema.parse(JSON.parse(await readFile(values['reference-policy'], 'utf8'))) : undefined;
const fingerprints = await Promise.all(['apps/server/ai-plan-simulation.ts', 'apps/server/ai-policy.ts', 'apps/server/match.ts',
  'apps/server/ai-roles.ts', 'apps/server/ai-deployment.ts', 'apps/server/match-random.ts',
  'packages/protocol/index.ts', 'packages/protocol/geometry.ts', 'packages/protocol/sight.ts',
  'scripts/evaluate-ai-plans.ts'].map(async file =>
  createHash('sha256').update(await readFile(new URL('../' + file, import.meta.url))).digest('hex')));
const generated = generateCoordinatedPlans(state, history, policy, undefined, undefined, reference);
if (reference && !generated.length) throw Error('The reference policy has no legal opening at this checkpoint');
const requested = new Set(values.plan);
if ([...requested].some(name => !generated.some(plan => plan.name === name))) {
  throw Error('Requested plan is absent at this event. Available: ' + generated.map(plan => plan.name).join(', '));
}
const plans = requested.size ? generated.filter(plan => requested.has(plan.name)) : generated;
const auditedTarget = plans.find(plan => plan.continuation === 'assault' && plan.targetUnit)?.targetUnit;
const fingerprintInputs = [version, turns, seeds, policy, fingerprints,
  ...(reference ? [reference] : []), ...(requested.size ? [plans.map(plan => plan.name)] : [])];
const fingerprint = createHash('sha256').update(bytes).update(JSON.stringify(fingerprintInputs)).digest('hex');
const responses: OpponentResponse[] = ['baseline', 'contest', 'attack'];
type Trial = { plan: string; seed: number; response: OpponentResponse;
  outcome: ReturnType<typeof simulateCoordinatedPlan> };
const previous = values.resume ? JSON.parse(await readFile(values.output, 'utf8')) as
  { fingerprint: string; trials: Trial[] } : undefined;
if (previous && previous.fingerprint !== fingerprint) throw Error('Existing trial report belongs to different inputs');
const trials: Trial[] = previous?.trials ?? [];
const trialKey = ({ plan, seed, response }: Pick<Trial, 'plan' | 'seed' | 'response'>) => JSON.stringify([plan, seed, response]);
const saved = new Set(trials.map(trialKey));
if (saved.size !== trials.length || trials.some(trial =>
    !plans.some(plan => plan.name === trial.plan) || !seeds.includes(trial.seed) || !responses.includes(trial.response))) {
  throw Error('Existing trial report contains duplicate or unexpected trials');
}
const temporary = values.output + '.tmp';
const save = async () => {
  await writeFile(temporary, JSON.stringify({ replay: values.replay, version, turns, horizon: coordinatedHorizon, fingerprint,
    policy: policy.version, reference: reference?.version, plans, trials, ranking }, null, 2));
  await rename(temporary, values.output!);
};
const ranking: { plan: string; meanVP: number; worstResponseVP: number;
  worstTrialVP: number; worstBySeedVP: { seed: number; margin: number }[]; matchPoints?: number;
  meanTrade: number; meanAuditedWoundsRemoved?: number }[] = [];
await save();
for (const plan of plans) {
  for (const response of responses) {
    for (const seed of seeds) {
      if (saved.has(trialKey({ plan: plan.name, seed, response }))) continue;
      const ownPolicy = reference && plan.continuation === 'baseline' ? reference : policy;
      const audited = plan.continuation === 'baseline' && auditedTarget ? { ...plan, targetUnit: auditedTarget } : plan;
      const outcome = simulateCoordinatedPlan(state, history, audited, seed, response, ownPolicy, turns, 420,
        reference ?? policy, undefined, 'rollout', reference);
      trials.push({ plan: plan.name, seed, response, outcome });
      await save();
      console.log(plan.name, response, seed, outcome.status);
    }
  }
  const scores = trials.filter(trial => trial.plan === plan.name);
  if (scores.every(trial => trial.outcome.status === 'complete')) {
    const margins = scores.flatMap(({ response, seed, outcome }) => outcome.status === 'complete'
      ? [{ response, seed, margin: outcome.vp - outcome.opponentVP }] : []);
    const averages = responses.map(response => margins.filter(trial => trial.response === response)
      .reduce((sum, trial) => sum + trial.margin, 0) / seeds.length);
    const worstBySeedVP = seeds.map(seed => ({ seed,
      margin: Math.min(...margins.filter(trial => trial.seed === seed).map(trial => trial.margin)) }));
    const trades = scores.flatMap(({ outcome }) => outcome.status === 'complete' ? [outcome.opponentLosses - outcome.ownLosses] : []);
    const wounds = scores.flatMap(({ outcome }) => outcome.status === 'complete' && outcome.target &&
        outcome.target.unit === auditedTarget ? [outcome.target.startingWounds - outcome.target.survivingWounds] : []);
    ranking.push({ plan: plan.name, meanVP: averages.reduce((sum, mean) => sum + mean, 0) / averages.length,
      worstResponseVP: Math.min(...averages), worstTrialVP: Math.min(...worstBySeedVP.map(trial => trial.margin)),
      worstBySeedVP, matchPoints: simulatedMatchPoints(scores, startingMargin),
      meanTrade: trades.reduce((sum, trade) => sum + trade, 0) / trades.length,
      meanAuditedWoundsRemoved: wounds.length ? wounds.reduce((sum, removed) => sum + removed, 0) / wounds.length : undefined });
  }
}
const compareMatchPoints = ranking.every(item => item.matchPoints !== undefined);
ranking.sort((a, b) => (compareMatchPoints ? b.matchPoints! - a.matchPoints! : 0) ||
  b.worstResponseVP - a.worstResponseVP || b.meanVP - a.meanVP);
await save();
