import { spawn } from 'node:child_process';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { z } from 'zod';
import { command, initial, matchesMissionPair } from '@techlab/protocol';
import { loadConfiguration } from '../apps/server/configuration.ts';
import { tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';
import { auditAiRelease, type ReleaseMatch } from './ai-release-gate.ts';
import { verifyReleaseReplay, type RecordedReleaseMatch } from './ai-release-replay.ts';
import { hasAutomatedPrimaryMission } from './ai-primary-coverage.ts';
import { transferNovelty, transferScenario } from './ai-transfer.ts';
import { evaluationAssignment } from './ai-match-assignment.ts';
import { validTrainingPoints } from '../apps/server/listhammer.ts';

const { values } = parseArgs({ options: { manifest: { type: 'string' }, run: { type: 'string' },
  'check-only': { type: 'boolean' }, 'snapshot-only': { type: 'boolean' }, resume: { type: 'boolean' },
  parallel: { type: 'string', default: '1' } } });
const parallel = Number(values.parallel);
if (!values.manifest || !values.run || !/^[a-z0-9-]{1,38}$/.test(values.run) ||
    !Number.isSafeInteger(parallel) || parallel < 1 || parallel > 6) {
  throw Error('Use --manifest FILE --run LABEL [--parallel 1..6]');
}
const file = z.string().min(1);
const manifest = z.strictObject({
  baseline: file, candidate: file, training: z.array(file).min(1),
  scenarios: z.array(z.strictObject({ roster: file, layout: file })).min(6).max(32),
}).parse(JSON.parse((await readFile(values.manifest, 'utf8')).replace(/^\uFEFF/, '')));
const defaults = parseEnv(await readFile('data/armageddon.env', 'utf8'));
const layoutPack = process.env.TECHLAB_AI_LAYOUT_PACK ?? 'auto';
if (!['auto', 'playable', 'legacy'].includes(layoutPack)) throw Error('Expected TECHLAB_AI_LAYOUT_PACK=auto, playable, or legacy');
const loadPack = (legacy: boolean) => loadConfiguration(legacy ? 'data/armageddon-layout-provisional-v1.3.json' :
  defaults.TECHLAB_LAYOUTS_FILE, defaults.TECHLAB_MISSIONS_FILE);
const packs = new Map<boolean, ReturnType<typeof loadPack>>();
const keys = new Set<string>();
const scenarioIdentities = new Map<string, ReturnType<typeof transferScenario>>();
for (const scenario of manifest.scenarios) {
  const pair = z.tuple([z.object({ roster: command.shape.action }), z.object({ roster: command.shape.action })])
    .parse(JSON.parse(await readFile(scenario.roster, 'utf8'))).map(entry => entry.roster);
  if (pair.some(roster => roster.type !== 'setRoster' || roster.dispositions?.length !== 1 || !roster.detachments?.length ||
      !validTrainingPoints(roster.roster.reduce((sum, unit) => sum + (unit.points ?? 0), 0)))) {
    throw Error('Expected two 1900–2000 point armies with locked dispositions');
  }
  const [left, right] = pair.map(roster => roster.type === 'setRoster' ? roster.dispositions![0] : '');
  const legacy = layoutPack === 'legacy' || layoutPack === 'auto' && scenario.layout.startsWith('armageddon-v1.3-');
  if (!packs.has(legacy)) packs.set(legacy, loadPack(legacy));
  const configuration = await packs.get(legacy)!;
  const map = configuration.layouts.find(layout => layout.id === scenario.layout);
  const primary = configuration.missions?.primary;
  if (!map || !primary?.[left]?.[right] || !primary[right]?.[left] ||
      !matchesMissionPair(map.missionPair, [primary[left][right], primary[right][left]])) {
    throw Error('Layout and primary missions do not match ' + scenario.layout);
  }
  if (![primary[left][right], primary[right][left]].every(hasAutomatedPrimaryMission)) {
    throw Error('Comparison requires automated scoring for both primary missions: ' + scenario.layout);
  }
  const key = JSON.stringify([pair.map(roster => JSON.stringify(roster)).sort(), scenario.layout]);
  if (keys.has(key)) throw Error('Duplicate comparison scenario ' + scenario.layout);
  keys.add(key);
  const [first, second] = pair;
  if (first.type !== 'setRoster' || second.type !== 'setRoster') throw Error('Invalid comparison roster command');
  scenarioIdentities.set(key, transferScenario({ ...initial, layout: map,
    armies: { 1: first.roster, 2: second.roster },
    armyFactions: { 1: first.armyFaction, 2: second.armyFaction },
    rosterDetachments: { 1: first.detachments, 2: second.detachments },
  }));
}
const training = (await Promise.all(manifest.training.map(async path => {
  type Row = { scenario?: ReturnType<typeof transferScenario> };
  const data = JSON.parse(await readFile(path, 'utf8')) as Row[] | { trainedOn?: Row[] };
  const rows = Array.isArray(data) ? data : data.trainedOn;
  if (!rows?.length || rows.some(row => !row.scenario)) throw Error('Missing scenario metadata in ' + path);
  return rows.flatMap(row => row.scenario ? [row.scenario] : []);
}))).flat();
for (const scenario of scenarioIdentities.values()) {
  const { independent, ...novelty } = transferNovelty(scenario, training);
  if (!independent) throw Error('Held-out scenario ' + scenario.layout + ' overlaps training or lacks metadata: ' +
    Object.entries(novelty).filter(([, novel]) => !novel).map(([key]) => key).join(', '));
}
if (values['check-only']) {
  const schedule = manifest.scenarios.map(({ layout }, index) => ({
    layout, games: Array.from({ length: 4 }, (_, i) => evaluationAssignment(index * 4 + i, true)),
  }));
  console.log(JSON.stringify({ scenarios: manifest.scenarios.length, games: manifest.scenarios.length * 4,
    training: training.length, schedule }));
  process.exit(0);
}
const root = resolve('test-results-ai-opponent', values.run);
await mkdir(root, { recursive: true });
const worktree = fileURLToPath(new URL('../', import.meta.url));
const snapshot = resolve(root, 'sources');
const snapshotManifest = resolve(snapshot, 'comparison-inputs.json');
const inputs = JSON.stringify({ manifest, training, layoutPack });
if (values.resume) {
  if (await readFile(snapshotManifest, 'utf8') !== inputs) throw Error('Comparison manifest changed since snapshot creation');
} else {
  await mkdir(snapshot);
  for (const folder of ['apps/server', 'packages/protocol', 'scripts', 'data/gdc-11th']) {
    await cp(resolve(worktree, folder), resolve(snapshot, folder), { recursive: true, errorOnExist: true, force: false });
  }
  for (const file of ['ai-policy.json', 'hull-inventory.json', 'armageddon.env', 'armageddon-layout-v1.4.json',
    'armageddon-layout-provisional-v1.3.json', 'armageddon-mission-pack-2026-27.json']) {
    await cp(resolve(worktree, 'data', file), resolve(snapshot, 'data', file));
  }
  await cp(resolve(worktree, 'package.json'), resolve(snapshot, 'package.json'));
  await cp(resolve(manifest.baseline), resolve(snapshot, 'baseline-policy.json'));
  await cp(resolve(manifest.candidate), resolve(snapshot, 'candidate-policy.json'));
  for (const [index, scenario] of manifest.scenarios.entries()) {
    await cp(resolve(scenario.roster), resolve(snapshot, 'roster-' + index + '.json'));
  }
  await writeFile(snapshotManifest, inputs);
}
if (values['snapshot-only']) {
  console.log(snapshot);
  process.exit(0);
}
const evaluator = resolve(snapshot, 'scripts/evaluate-ai.ts');
const resolver = resolve(snapshot, 'scripts/evaluation-resolver.mjs');
const readPolicy = async (file: string) => tacticalPolicySchema.parse(JSON.parse(await readFile(resolve(snapshot, file), 'utf8')));
const [candidatePolicy, baselinePolicy] = await Promise.all([readPolicy('candidate-policy.json'), readPolicy('baseline-policy.json')]);
const fingerprintModule = await import(pathToFileURL(resolve(snapshot, 'apps/server/ai-evaluation-version.ts')).href) as
  typeof import('../apps/server/ai-evaluation-version.ts');
const { rulesFingerprint } = await fingerprintModule.aiEvaluationVersion();
const candidateHash = fingerprintModule.policyFingerprint(candidatePolicy);
const baselineHash = fingerprintModule.policyFingerprint(baselinePolicy);
const matches: ReleaseMatch[] = [];
const batches: { name: string; roster: string; layout: string; status: number }[] = [];
async function playScenario(scenario: (typeof manifest.scenarios)[number], index: number) {
  const name = values.run + '-' + (index + 1);
  const batchSummary = resolve('test-results-ai-opponent', name, 'summary.json');
  const readSummary = () => readFile(batchSummary, 'utf8').then(text => JSON.parse(text) as RecordedReleaseMatch[])
    .catch(error => {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    });
  const previous = values.resume ? await readSummary() : undefined;
  if (previous && previous.length > 4) throw Error('Comparison summary contains more than four games: ' + name);
  const cached = previous?.length === 4 ? previous : undefined;
  const status = cached ? Number(cached.some(match => !match.finished || match.error)) :
    await new Promise<number>((done, reject) => {
    const worker = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import', pathToFileURL(resolver).href,
      evaluator, '4', String(index * 4 + 1)], {
      stdio: 'inherit',
      cwd: snapshot,
      env: { ...process.env, TECHLAB_AI_RUN_LABEL: name, TECHLAB_AI_REPORT_ROOT: resolve(worktree, 'test-results-ai-opponent'),
        TECHLAB_AI_MATCH_FILE: resolve(snapshot, 'roster-' + index + '.json'),
        TECHLAB_AI_LAYOUT: scenario.layout, TECHLAB_AI_BASE_POLICY: resolve(snapshot, 'baseline-policy.json'),
        TECHLAB_AI_CANDIDATE_POLICY: resolve(snapshot, 'candidate-policy.json'), TECHLAB_AI_COORDINATED: '1',
        TECHLAB_AI_COORDINATED_LIMIT: undefined, TECHLAB_AI_COORDINATED_FROM_ROUND: undefined,
        TECHLAB_AI_ROSTER_PLANNING:'1', TECHLAB_EVAL_ENGINE_MISSION_SCORING:'1', TECHLAB_AI_PARITY_EXECUTION:'1',
        TECHLAB_AI_SETUP_ONLY:undefined, TECHLAB_AI_LAYOUT_PACK:layoutPack,
        TECHLAB_AI_OPPONENT_COORDINATED_LIMIT: undefined, TECHLAB_AI_SELF_PLAY: undefined, TECHLAB_AI_DEPLOYMENT_VARIANT: undefined,
        TECHLAB_AI_MIRROR_POLICY: '1', TECHLAB_AI_WORKERS_PER_SCENARIO: '1', TECHLAB_AI_RULES_FINGERPRINT: rulesFingerprint,
        TECHLAB_AI_RESUME: values.resume ? '1' : undefined },
    });
    worker.once('error', reject);
    worker.once('exit', code => done(code ?? 1));
  });
  const summary = cached ?? await readSummary() ?? [];
  if (!status && summary.length !== 4) throw Error('Comparison worker did not write four games: ' + name);
  if (summary.some(match => match.rulesFingerprint !== rulesFingerprint)) throw Error('Comparison rules are not the frozen rules: ' + name);
  if (summary.some(match => match.candidatePolicyFingerprint !== candidateHash || match.baselinePolicyFingerprint !== baselineHash)) {
    throw Error('Comparison policies are not the frozen policies: ' + name);
  }
  const seenGames = new Set<number>();
  for (const match of summary) {
    const game = match.game - 1;
    if (!Number.isSafeInteger(game) || game < index * 4 || game >= (index + 1) * 4 || seenGames.has(game)) {
      throw Error('Unexpected comparison game number: ' + name);
    }
    seenGames.add(game);
    const scheduled = evaluationAssignment(game, true);
    if (match.seed !== scheduled.seed || match.candidateSeat !== scheduled.candidateSeat || match.scenario?.layout !== scenario.layout) {
      throw Error('Comparison game differs from scheduled seed, side or map: ' + name);
    }
  }
  const verified = await Promise.all(summary.map(match => verifyReleaseReplay(dirname(batchSummary), match)));
  return { batch: { name, ...scenario, status }, summary: verified };
}

for (let offset = 0; offset < manifest.scenarios.length; offset += parallel) {
  const running = manifest.scenarios.slice(offset, offset + parallel).map((scenario, index) => playScenario(scenario, offset + index));
  let failure = 0;
  for (const { batch, summary } of await Promise.all(running)) {
    batches.push(batch);
    matches.push(...summary);
    failure ||= batch.status;
  }
  const audit = auditAiRelease(matches, training);
  const complete = batches.length === manifest.scenarios.length && batches.every(batch => batch.status === 0);
  await writeFile(resolve(root, 'release.json'), JSON.stringify({ complete, batches, audit, matches, training, candidatePolicy }, null, 2));
  if (failure) {
    process.exitCode = failure;
    break;
  }
  if (complete && !audit.passed) process.exitCode = 1;
}
