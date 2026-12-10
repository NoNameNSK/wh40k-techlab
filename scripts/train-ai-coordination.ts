import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { replay } from '@techlab/protocol';
import type { CoordinatedPlan, OpponentResponse, simulateCoordinatedPlan } from '../apps/server/ai-plan-simulation.ts';
import { coordinatedHorizon, distinctCompleteOpponentReplies } from '../apps/server/ai-plan-simulation.ts';
import { activeTacticalPolicy, evaluateMovementWeights, fitMovementWeights, tacticalPolicySchema, type MovementExample } from
  '../apps/server/ai-tactical-policy.ts';
import { transferScenario } from './ai-transfer.ts';
import { hasAutomatedPrimaryMission } from './ai-primary-coverage.ts';

const { values } = parseArgs({ options: {
  evidence: { type: 'string', multiple: true }, 'validation-evidence': { type: 'string', multiple: true },
  output: { type: 'string' }, baseline: { type: 'string' },
  'candidate-output': { type: 'string' },
} });
if (!values.evidence?.length || !values.output) throw Error('Use --evidence TRAINING_REPORT --output FILE [--baseline POLICY]');
type Trial = { plan: string; seed: number; response: OpponentResponse; outcome: ReturnType<typeof simulateCoordinatedPlan> };
type Evidence = { replay: string; version: number; turns: number; horizon?: string; plans: CoordinatedPlan[]; trials: Trial[] };
const responses: OpponentResponse[] = ['baseline', 'contest', 'attack'];
const baseline = values.baseline ? tacticalPolicySchema.parse(JSON.parse(await readFile(values.baseline, 'utf8'))) : activeTacticalPolicy;
const examples: MovementExample[][] = [];
const validation: MovementExample[][] = [];
const rejected: { path: string; reason: string }[] = [];
const seen = new Set<string>();
const trainedOn: { path: string; replayHash: string; event: number; scenario: ReturnType<typeof transferScenario> }[] = [];
const validatedOn: typeof trainedOn = [];
const inputs = [...values.evidence.map(path => ({ path, heldOut: false })),
  ...(values['validation-evidence'] ?? []).map(path => ({ path, heldOut: true }))];
for (const { path, heldOut } of inputs) {
  const evidence = JSON.parse(await readFile(path, 'utf8')) as Evidence;
  if (evidence.turns !== 2) { rejected.push({ path, reason: 'short-horizon' }); continue; }
  if (evidence.horizon !== coordinatedHorizon) { rejected.push({ path, reason: 'missing-final-opponent-reply' }); continue; }
  const seeds = [...new Set(evidence.trials.map(trial => trial.seed))];
  if (seeds.length < 2) { rejected.push({ path, reason: 'fewer-than-two-seeds' }); continue; }
  const trialKey = (plan: string, response: OpponentResponse, seed: number) => JSON.stringify([plan, response, seed]);
  const trialIndex = new Map(evidence.trials.map(trial => [trialKey(trial.plan, trial.response, trial.seed), trial]));
  const expectedTrials = evidence.plans.length * responses.length * seeds.length;
  if (trialIndex.size !== expectedTrials || evidence.trials.length !== expectedTrials ||
      evidence.plans.some(plan => responses.some(response => seeds.some(seed => !trialIndex.has(trialKey(plan.name, response, seed)))))) {
    rejected.push({ path, reason: 'incomplete-trial-grid' });
    continue;
  }
  const raw = await readFile(evidence.replay);
  const bytes = raw[0] === 31 && raw[1] === 139 ? gunzipSync(raw) : raw;
  const record = replay.parse(JSON.parse(bytes.toString('utf8')));
  const replayHash = createHash('sha256').update(JSON.stringify(record)).digest('hex');
  const event = record.events.find(entry => entry.version === evidence.version && !entry.voided);
  if (!event) { rejected.push({ path, reason: 'missing-replay-event' }); continue; }
  const scenario = transferScenario(event.after);
  if (!([1, 2] as const).every(seat => hasAutomatedPrimaryMission(event.after.missions?.players?.[seat]?.primary))) {
    rejected.push({ path, reason: 'primary-scoring-not-automated' });
    continue;
  }
  if (!scenario.rosters || !scenario.factions || !scenario.layout || !scenario.missions) {
    rejected.push({ path, reason: 'missing-scenario-identity' }); continue;
  }
  if (heldOut && trainedOn.some(entry => entry.scenario.rosters === scenario.rosters ||
      entry.scenario.factions === scenario.factions || entry.scenario.layout === scenario.layout ||
      entry.scenario.missions === scenario.missions)) {
    rejected.push({ path, reason: 'validation-overlaps-training' });
    continue;
  }
  const checkpoint = JSON.stringify([replayHash, evidence.version]);
  if (seen.has(checkpoint)) { rejected.push({ path, reason: 'duplicate-checkpoint' }); continue; }
  const openings = new Map<string, MovementExample>();
  const opponent = event.after.active === 1 ? 2 : 1;
  for (const plan of evidence.plans) {
    const movement = plan.opening.movement;
    if (!movement) continue;
    const means = responses.map(response => seeds.map(seed => {
      const outcome = trialIndex.get(trialKey(plan.name, response, seed))?.outcome;
      return outcome?.status === 'complete' ? outcome.vp - outcome.opponentVP : null;
    }));
    if (means.some(group => group.some(reward => reward === null))) continue;
    if (!seeds.some(seed => distinctCompleteOpponentReplies(responses.flatMap(response => {
      const trial = trialIndex.get(trialKey(plan.name, response, seed));
      return trial ? [trial] : [];
    }), opponent) >= 2)) continue;
    const minimax = Math.min(...means.map(group => group.reduce<number>((sum, reward) => sum + (reward ?? 0), 0) / seeds.length));
    const action = JSON.stringify(plan.opening.action);
    if (!openings.has(action) || minimax > openings.get(action)!.reward) {
      openings.set(action, { movement, reward: minimax });
    }
  }
  const sample = [...openings.values()];
  if (sample.length < 2) { rejected.push({ path, reason: 'fewer-than-two-complete-openings' }); continue; }
  seen.add(checkpoint);
  (heldOut ? validatedOn : trainedOn).push({ path, replayHash, event: evidence.version, scenario });
  (heldOut ? validation : examples).push(sample);
}
const previous = baseline.movementWeights ?? {};
const weights = fitMovementWeights(examples, previous);
const trainingBefore = evaluateMovementWeights(examples, previous);
const trainingAfter = evaluateMovementWeights(examples, weights);
const before = evaluateMovementWeights(validation, previous);
const after = evaluateMovementWeights(validation, weights);
const candidate = before !== null && after !== null && after > before ?
  tacticalPolicySchema.parse({ ...baseline, version: 'coordination-' + Date.now(), movementWeights: weights }) : undefined;
const perEpisode = (matches: typeof trainedOn, samples: MovementExample[][]) => matches.map((match, index) => ({
  path: match.path, event: match.event,
  before: evaluateMovementWeights([samples[index]], previous),
  after: evaluateMovementWeights([samples[index]], weights),
  bestSimulated: Math.max(...samples[index].map(option => option.reward)),
}));
await writeFile(values.output, JSON.stringify({ samples: examples.length, trainedOn, validationSamples: validation.length,
  validatedOn, rejected, trainingBefore, trainingAfter, before, after,
  trainingEpisodes: perEpisode(trainedOn, examples), validationEpisodes: perEpisode(validatedOn, validation), candidate }, null, 2));
if (candidate && values['candidate-output']) {
  await writeFile(values['candidate-output'], JSON.stringify(candidate, null, 2), { flag: 'wx' });
}
console.log(JSON.stringify({ samples: examples.length, rejected, before, after, candidate: candidate?.version }));
