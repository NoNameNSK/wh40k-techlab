import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { gunzipSync } from 'node:zlib';
import { hasKeyword, isHidden, objectiveControlForState, replay, touchesZone } from '@techlab/protocol';
import { deploymentTrainingVariants } from '../apps/server/ai-deployment.ts';
import { aiEvaluationVersion } from '../apps/server/ai-evaluation-version.ts';

const { values } = parseArgs({ options: { run: { type: 'string' }, cycles: { type: 'string', default: '2' },
  manifest: { type: 'string' }, showcase: { type: 'boolean' } } });
const label = values.run ?? 'deploy-' + Date.now();
const cycles = Number(values.cycles);
if (!/^[a-z0-9-]{1,20}$/.test(label) || !Number.isInteger(cycles) || cycles < 1 || cycles > (values.manifest ? 50 : 6)) {
  throw Error('Use --run LABEL [--cycles 1..6] or --manifest FILE --cycles 1..50');
}

const root = resolve('test-results-ai-opponent');
const { rulesFingerprint } = await aiEvaluationVersion();
const reportDir = join(root, label);
const training = { file: 'user-new-recruit-2000/rosters.json', layout: 'armageddon-v1.3-p51' };
const validation = [
  { file: 'listhammer-c8ecabba38ed2b0bcb-a886db156e90e383d1/rosters.json', layout: 'armageddon-v1.3-p48' },
  { file: 'listhammer-995a68824bf0f9239c-d04fb8364fc6ca741b/rosters.json', layout: 'armageddon-v1.3-p24' },
];

type Result = { game: number; setupReached: boolean; error?: string; rulesFingerprint: string; seed: number };

async function measure(directory: string, row: Result, seat?: 1 | 2) {
  const name = String(row.game).padStart(2, '0');
  const replayPath = join(directory, name + '-replay.json.gz');
  const { events } = replay.parse(JSON.parse(gunzipSync(await readFile(replayPath)).toString('utf8')));
  const final = events.at(-1)?.after;
  const complete = row.setupReached && !row.error && !!final?.firstPlayer && final.phase === 1;
  const log = await readFile(join(directory, name + '-decisions.txt'), 'utf8');
  const models = final?.models?.filter(model => model.position && model.wounds > 0 && (!seat || model.owner === seat)) ?? [];
  const infantry = models.filter(model => hasKeyword(model.keywords, 'INFANTRY', 'BEAST', 'BEASTS', 'SWARM'));
  const hidden = final ? infantry.filter(model => isHidden(final, model)).length : 0;
  const exposedLarge = models.filter(model => !infantry.includes(model) && hasKeyword(model.keywords, 'VEHICLE', 'MONSTER') &&
    final?.layout?.terrainAreas?.some(area => touchesZone(model, model.position!, model.angle ?? 0, area))).length;
  const placedLarge = models.filter(model => !infantry.includes(model) && hasKeyword(model.keywords, 'VEHICLE', 'MONSTER')).length;
  let threats = 0, chargeThreats = 0, unverified = 0, duplicatedTasks = 0, deployments = 0;
  for (const line of log.split(/\r?\n/)) {
    if (!/\bdeployGrid\b/.test(line) || seat && !line.split(' | ')[0].endsWith(`игрок ${seat}`)) continue;
    const decision = line.split(' | ')[2] ?? '';
    threats += Number(/угрозы первого хода: (\d+)/.exec(decision)?.[1] ?? 0);
    chargeThreats += Number(/угрозы чарджа: (\d+)/.exec(decision)?.[1] ?? 0);
    unverified += Number(decision.includes('безопасная расстановка не подтверждена'));
    duplicatedTasks += Number(decision.includes('задача уже занята другим отрядом'));
    deployments++;
  }
  const goals = final ? objectiveControlForState(final).filter(goal => goal.controller && (!seat || goal.controller === seat)).length : 0;
  const score = complete ? 100 * hidden / Math.max(1, infantry.length) -
    60 * exposedLarge / Math.max(1, placedLarge) - 12 * threats / Math.max(1, deployments) -
    8 * chargeThreats / Math.max(1, deployments) - 3 * unverified - 6 * duplicatedTasks + 2 * goals : null;
  return { game: row.game, seed: row.seed, complete, error: row.error, rules: row.rulesFingerprint, replay: replayPath,
    hidden, eligible: infantry.length, exposedLarge, placedLarge, threats, chargeThreats, unverified, deployments, duplicatedTasks, goals, score };
}

async function evaluate(scenario: typeof training, variant: string, stamp: string, start: number, count = 2, seat?: 1 | 2) {
  const batch = `${label}-${stamp}-${variant}`;
  const directory = join(root, batch);
  const status = await new Promise<number>((done, reject) => {
    const child = spawn(process.execPath, ['--env-file=data/armageddon.env', '--disable-warning=ExperimentalWarning',
      'scripts/evaluate-ai.ts', String(count), String(start)], {
      stdio: ['ignore', 'ignore', 'inherit'],
      env: { ...process.env, TECHLAB_AI_MATCH_FILE: join(root, scenario.file), TECHLAB_AI_RUN_LABEL: batch,
        TECHLAB_AI_LAYOUT: scenario.layout, TECHLAB_AI_DEPLOYMENT_VARIANT: variant, TECHLAB_AI_SETUP_ONLY: '1',
        TECHLAB_AI_DEPLOYMENT_VARIANT_SEAT: seat ? String(seat) : undefined,
        TECHLAB_AI_MIRROR_POLICY: '1', TECHLAB_AI_COORDINATED: undefined, TECHLAB_AI_TRACE: undefined,
        TECHLAB_AI_REPORT_ROOT: root, TECHLAB_AI_RESUME: undefined, TECHLAB_AI_HOLDOUT: undefined,
        TECHLAB_AI_WORKERS_PER_SCENARIO: '1', TECHLAB_AI_RULES_FINGERPRINT: rulesFingerprint },
    });
    child.once('error', reject);
    child.once('exit', code => done(code ?? 1));
  });
  const rows = await readFile(join(directory, 'summary.json'), 'utf8').then(data => JSON.parse(data) as Result[], () => []);
  const games = await Promise.all(rows.map(row => measure(directory, row, seat)));
  const complete = status === 0 && games.length === count && games.every(game => game.complete);
  const result = { variant, layout: scenario.layout, complete, games,
    score: complete ? games.reduce((sum, game) => sum + game.score!, 0) / games.length : null };
  console.log(JSON.stringify({ batch, complete, score: result.score, games: games.map(game => game.game) }));
  return result;
}

await mkdir(reportDir);
const report: unknown[] = [];
const save = () => writeFile(join(reportDir, 'training.json'), JSON.stringify(report, null, 2) + '\n');
if (values.manifest) {
  const scenarios = JSON.parse(await readFile(values.manifest, 'utf8')) as (typeof training & { focal: string; opponent: string })[];
  const holdout = values.showcase ? scenarios.pop() : undefined;
  if (scenarios.length < cycles || values.showcase && !holdout ||
      new Set(scenarios.map(scenario => scenario.focal)).size !== scenarios.length) {
    throw Error('Each training cycle requires a distinct focal roster');
  }
  const challengers = deploymentTrainingVariants.filter(variant => variant !== 'current');
  const margins = new Map<string, number[]>(challengers.map(variant => [variant, []]));
  let example: { margin: number; baseline: string; replay: string; cycle: number } | undefined;
  let complete = 0;
  let incumbent = 'current';
  for (const [index, scenario] of scenarios.entries()) {
    if (complete >= cycles) break;
    const alternatives = deploymentTrainingVariants.filter(variant => variant !== incumbent);
    const variant = values.showcase ? alternatives[complete % alternatives.length] : challengers[complete % challengers.length];
    const start = 1 + index * 2;
    const baseline = await evaluate(scenario, incumbent, `${index + 1}b`, start, 1, 1);
    const challenger = await evaluate(scenario, variant, `${index + 1}c`, start, 1, 1);
    const pair = baseline.complete && challenger.complete && baseline.games[0].seed === challenger.games[0].seed &&
      baseline.games[0].rules === challenger.games[0].rules;
    const margin = pair ? challenger.score! - baseline.score! : null;
    if (margin !== null) {
      complete++;
      if (!margins.has(variant)) margins.set(variant, []);
      margins.get(variant)!.push(margin);
      if (values.showcase && margin > 0) incumbent = variant;
      if (!example || margin > example.margin) {
        example = { margin, cycle: index + 1, baseline: baseline.games[0].replay, replay: challenger.games[0].replay };
        await writeFile(join(reportDir, 'showcase-replay.json'), gunzipSync(await readFile(example.replay)));
        await writeFile(join(reportDir, 'showcase-baseline.json'), gunzipSync(await readFile(example.baseline)));
      }
    }
    report.push({ cycle: index + 1, scenario, baseline, challenger, margin });
    await save();
    const scores = [...margins].map(([variant, samples]) => ({ variant, samples: samples.length,
      mean: samples.length ? samples.reduce((sum, sample) => sum + sample, 0) / samples.length : null,
      wins: samples.filter(sample => sample > 0).length }));
    await writeFile(join(reportDir, 'progress.json'), JSON.stringify({ attempted: index + 1,
      complete, requested: cycles, incumbent, example, scores }, null, 2));
  }
  if (holdout && complete === cycles) {
    const final = await evaluate(holdout, incumbent, '11-demo', 1 + scenarios.length * 2, 1);
    await writeFile(join(reportDir, 'demonstration.json'), JSON.stringify(final, null, 2));
    if (!final.complete) process.exit(1);
    await writeFile(join(reportDir, 'demonstration-replay.json'), gunzipSync(await readFile(final.games[0].replay)));
  }
  process.exit(complete === cycles ? 0 : 1);
}
let incumbent = 'current';
for (let cycle = 0; cycle < cycles; cycle++) {
  const start = 1 + cycle * 4;
  const trained = [];
  for (const variant of [incumbent, ...deploymentTrainingVariants.filter(entry => entry !== incumbent)]) {
    trained.push(await evaluate(training, variant, `${cycle + 1}t`, start));
    await saveProgress(trained);
  }
  const reference = trained[0];
  const best = trained.filter(result => result.complete && result.score! > (reference.score ?? Infinity))
    .sort((a, b) => b.score! - a.score!)[0];
  const comparisons = [];
  if (best) {
    for (const [index, scenario] of validation.entries()) {
      const keep = await evaluate(scenario, incumbent, `${cycle + 1}v${index + 1}`, start + 2);
      const challenger = await evaluate(scenario, best.variant, `${cycle + 1}v${index + 1}`, start + 2);
      const comparable = keep.complete && challenger.complete &&
        keep.games.every((game, i) => game.rules === challenger.games[i].rules && game.seed === challenger.games[i].seed);
      const margin = comparable ? challenger.score! - keep.score! : null;
      comparisons.push({ keep, challenger, margin });
    }
    if (comparisons.every(entry => entry.margin !== null && entry.margin >= 0) &&
        comparisons.some(entry => entry.margin! > 0)) incumbent = best.variant;
  }
  report.push({ cycle: cycle + 1, trained, comparisons, selected: incumbent });
  await save();

  async function saveProgress(trained: Awaited<ReturnType<typeof evaluate>>[]) {
    await writeFile(join(reportDir, 'progress.json'), JSON.stringify({ cycle: cycle + 1, incumbent, trained }, null, 2));
  }
}
