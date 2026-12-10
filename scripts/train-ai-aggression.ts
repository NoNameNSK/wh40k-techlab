import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { missionPack } from '@techlab/protocol';
import { activeTacticalPolicy, type TacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { aiEvaluationVersion } from '../apps/server/ai-evaluation-version.ts';
import { hasAutomatedPrimaryMission } from './ai-primary-coverage.ts';

const { values } = parseArgs({ options: {
  manifest: { type: 'string' }, output: { type: 'string' }, train: { type: 'string' }, holdout: { type: 'string' },
  opening: { type: 'boolean' }, coordinated: { type: 'boolean' }, 'train-only': { type: 'boolean' },
  'deployment-pressure': { type: 'string' }, 'from-round': { type: 'string', default: '1' },
} });
if (!values.manifest || !values.output || !values.train || !values.holdout) {
  throw Error('Use --manifest FILE --output DIRECTORY --train 1,4 --holdout 5,10,27');
}
const manifestPath = resolve(values.manifest);
const fromRound = Number(values['from-round']);
if (!Number.isInteger(fromRound) || fromRound < 1 || fromRound > 5) throw Error('Expected --from-round 1 through 5');
const deploymentPressure = values['deployment-pressure'] === undefined ? undefined : Number(values['deployment-pressure']);
if (deploymentPressure !== undefined && (!Number.isFinite(deploymentPressure) || deploymentPressure < 0 || deploymentPressure > 2)) {
  throw Error('Expected --deployment-pressure between 0 and 2');
}
const root = resolve(fileURLToPath(new URL('../test-results-ai-opponent/', import.meta.url)));
const output = resolve(values.output);
const manifest = z.array(z.object({ file: z.string(), layout: z.string(), sources: z.tuple([
  z.object({ id: z.string(), faction: z.string(), disposition: z.string(), points: z.literal(2000) }),
  z.object({ id: z.string(), faction: z.string(), disposition: z.string(), points: z.literal(2000) }),
]) })).parse(JSON.parse(await readFile(manifestPath, 'utf8')));
const load = (selection: string) => selection.split(',').map(value => {
  const index = Number(value);
  const entry = manifest[index - 1];
  if (!Number.isSafeInteger(index) || !entry) throw Error('Invalid manifest row ' + value);
  return { ...entry, index };
});
const train = load(values.train);
const holdout = load(values.holdout);
const pack = missionPack.parse(JSON.parse(await readFile('data/armageddon-mission-pack-2026-27.json', 'utf8')));
const missionPair = (row: typeof train[number]) => {
  const [a, b] = row.sources.map(source => source.disposition);
  const missions = [pack.primary[a]?.[b], pack.primary[b]?.[a]];
  if (!missions.every(hasAutomatedPrimaryMission)) throw Error('Primary scoring lacks verified automation in row ' + row.index);
  return missions.sort().join('/');
};
for (const scenario of holdout) {
  if (train.some(row => row.layout === scenario.layout || missionPair(row) === missionPair(scenario) ||
      row.sources.some(source => scenario.sources.some(target => target.id === source.id || target.faction === source.faction)))) {
    throw Error('Holdout overlaps training in row ' + scenario.index);
  }
}
if (new Set([...train, ...holdout].map(row => row.index)).size !== train.length + holdout.length) throw Error('Repeated scenario');
await mkdir(output, { recursive: true });
const json = (file: string, value: unknown) => writeFile(file, JSON.stringify(value, null, 2) + '\n');
const baseline = resolve(output, 'baseline.json');
await json(baseline, activeTacticalPolicy);
await json(resolve(output, 'scenarios.json'), { train, holdout });
const { rulesFingerprint } = await aiEvaluationVersion();

let child: ReturnType<typeof spawn> | undefined;
function stop(signal: NodeJS.Signals) {
  child?.kill(signal);
  process.exitCode = signal === 'SIGINT' ? 130 : 143;
}
const stopInt = () => stop('SIGINT');
const stopTerm = () => stop('SIGTERM');
process.on('SIGINT', stopInt);
process.on('SIGTERM', stopTerm);
async function run(script: string, args: string[], env: NodeJS.ProcessEnv = process.env) {
  if (process.exitCode) throw Error('Training interrupted');
  await new Promise<void>((done, reject) => {
    child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL(script, import.meta.url)), ...args],
      { env, stdio: 'inherit' });
    child.once('error', reject);
    child.once('exit', code => code === 0 ? done() : reject(Error(script + ' exited with code ' + code)));
  }).finally(() => { child = undefined; });
}
async function evaluate(scenario: typeof train[number], policy: string, directory: string) {
  const coordinated = !!values.coordinated && policy !== baseline;
  await run('./evaluate-ai.ts', ['2', String(2 * scenario.index - 1)], {
    ...process.env, TECHLAB_AI_MATCH_FILE: resolve(root, scenario.file), TECHLAB_AI_LAYOUT: scenario.layout,
    TECHLAB_AI_BASE_POLICY: baseline, TECHLAB_AI_CANDIDATE_POLICY: policy,
    TECHLAB_AI_REPORT_ROOT: dirname(directory), TECHLAB_AI_RUN_LABEL: basename(directory),
    TECHLAB_AI_RULES_FINGERPRINT: rulesFingerprint,
    TECHLAB_AI_WORKERS_PER_SCENARIO: '1', TECHLAB_AI_RESUME: '1', TECHLAB_AI_SETUP_ONLY: '0',
    TECHLAB_AI_MIRROR_POLICY: '0', TECHLAB_AI_COORDINATED: coordinated ? '1' : '0', TECHLAB_AI_SELF_PLAY: '0',
    TECHLAB_AI_COORDINATED_LIMIT: '1', TECHLAB_AI_COORDINATED_FROM_ROUND: String(fromRound),
    TECHLAB_AI_OPPONENT_COORDINATED_LIMIT: '0', TECHLAB_AI_DEPLOYMENT_VARIANT: '',
  });
}
type Comparison = {
  matches: number; meanVPMarginChange: number; meanTradeChange: number;
  baselineWins: number; candidateWins: number;
  cases: { before: MatchMetrics; after: MatchMetrics }[];
};
type MatchMetrics = {
  replay: string; margin: number; result: number;
  firstDamage: { round: number; event: number } | null; earlyPriorityKills: unknown[];
};
async function compare(scenario: typeof train[number], policy: string, version: string) {
  const control = resolve(output, 'case-' + scenario.index, 'baseline');
  const trial = resolve(output, 'case-' + scenario.index, version);
  await evaluate(scenario, baseline, control);
  await evaluate(scenario, policy, trial);
  const report = resolve(trial, 'comparison.json');
  await run('./compare-aggression-training.ts', [control, trial, report]);
  return JSON.parse(await readFile(report, 'utf8')) as Comparison;
}
function aggregate(reports: Comparison[]) {
  const matches = reports.reduce((sum, report) => sum + report.matches, 0);
  const mean = (score: (report: Comparison) => number) => reports.reduce((sum, report) => sum + report.matches * score(report), 0) / matches;
  const cases = reports.flatMap(report => report.cases);
  return { matches, vp: mean(report => report.meanVPMarginChange), trade: mean(report => report.meanTradeChange),
    wins: reports.reduce((sum, report) => sum + report.candidateWins - report.baselineWins, 0),
    earlier: cases.reduce((sum, { before, after }) =>
      sum + (before.firstDamage?.round ?? 6) - (after.firstDamage?.round ?? 6), 0) / matches,
    priority: cases.reduce((sum, { before, after }) =>
      sum + after.earlyPriorityKills.length - before.earlyPriorityKills.length, 0) / matches };
}
try {
  const variants: { file: string; policy: TacticalPolicy; training: ReturnType<typeof aggregate> }[] = [];
  for (const attackPressure of values.opening ? [.9] : [.6, 1.2, 1.8]) {
    const version = (values.opening ? 'opening-' : 'pressure-') + Math.round(attackPressure * 10);
    const policy = { ...activeTacticalPolicy, version, attackPressure, deploymentPressure, prepareAttacks: values.opening || undefined };
    const file = resolve(output, version + '.json');
    await json(file, policy);
    const reports = [];
    for (const scenario of train) reports.push(await compare(scenario, file, version));
    variants.push({ file, policy, training: aggregate(reports) });
    await json(resolve(output, 'training.json'), variants);
  }
  const selected = variants.filter(({ training }) => training.vp >= 0 && training.wins >= 0 &&
    training.trade >= 0 && (training.earlier > 0 || training.priority > 0))
    .sort((a, b) => b.training.earlier - a.training.earlier || b.training.priority - a.training.priority ||
      b.training.vp - a.training.vp)[0];
  if (!selected) await json(resolve(output, 'result.json'), { confirmed: false, reason: 'no training candidate passed', variants });
  else if (values['train-only']) await json(resolve(output, 'result.json'), {
    confirmed: false, reason: 'holdout evaluation was deferred', selected,
  });
  else {
    const reports = [];
    for (const scenario of holdout) reports.push(await compare(scenario, selected.file, selected.policy.version));
    const validation = aggregate(reports);
    const confirmed = validation.vp >= 0 && validation.wins >= 0 && validation.trade >= 0 &&
      (validation.earlier > 0 || validation.priority > 0);
    const showcase = reports.flatMap(report => report.cases)
      .filter(({ before, after }) => after.result === 1 && after.margin >= before.margin &&
        ((after.firstDamage?.round ?? 6) < (before.firstDamage?.round ?? 6) ||
          after.earlyPriorityKills.length > before.earlyPriorityKills.length))
      .sort((a, b) => (b.after.margin - b.before.margin) - (a.after.margin - a.before.margin))[0];
    await json(resolve(output, 'result.json'), { confirmed, selected, validation, showcase });
  }
} finally {
  process.off('SIGINT', stopInt);
  process.off('SIGTERM', stopTerm);
}
