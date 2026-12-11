#!/usr/bin/env node
// Freeze policies and schedule before any counted game. Do not tune on these seeds.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, open, readFile, rename, stat, writeFile } from 'node:fs/promises';
import { resolve, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs, parseEnv } from 'node:util';
import { aiEvaluationVersion } from '../apps/server/ai-evaluation-version.ts';

const repo = fileURLToPath(new URL('../', import.meta.url));
const self = fileURLToPath(import.meta.url);
const { values: opts } = parseArgs({ options: {
  out: { type: 'string' }, baseline: { type: 'string' }, candidate: { type: 'string' },
  jobs: { type: 'string', default: '1' }, 'dry-run': { type: 'boolean' }, 'setup-only': { type: 'boolean' },
  freeze: { type: 'boolean' }, resume: { type: 'boolean' }, help: { type: 'boolean', short: 'h' },
} });
if (opts.help) {
  console.log('node scripts/strategy100-benchmark.mjs --out <dir> --baseline <json> --candidate <json> --freeze | --resume [--jobs 1..6]\n' +
    'Use --dry-run to print the locked schedule without running games; --setup-only uses an excluded seed and isolated directory.\n' +
    'Freeze writes immutable inputs only. Resume runs missing games; never replace failed seeds.');
  process.exit(0);
}
const jobs = Number(opts.jobs);
if (!Number.isInteger(jobs) || jobs < 1 || jobs > 6) throw Error('--jobs must be 1..6');
const hash = data => createHash('sha256').update(data).digest('hex');
const readJSON = async path => JSON.parse(await readFile(path, 'utf8'));
const tryJSON = async path => {
  try { return await readJSON(path); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
};
const writeJSON = (path, contents, mode = 'w') => writeFile(path, JSON.stringify(contents, null, 2) + '\n', { flag: mode });
const atomicJSON = async (path, contents) => {
  const temporary = path + '.' + process.pid + '.tmp';
  await writeJSON(temporary, contents);
  await rename(temporary, path);
};

const shipped = parseEnv(await readFile(join(repo, 'data/armageddon.env'), 'utf8'));
const layouts = await readJSON(join(repo, shipped.TECHLAB_LAYOUTS_FILE));
const { primary } = await readJSON(join(repo, shipped.TECHLAB_MISSIONS_FILE));
const small = ['incursion-tyranids', 'incursion-emperors-children'];
const full = ['d2537efeae366d59b7', '7a64cb97dbe0b1e660'];
const rosterName = Object.fromEntries([...small, ...full].map((id, i) => [id, ['Tyranids', "Emperor’s Children", 'Tyranids', 'Knights'][i]]));
const rosterData = Object.fromEntries(await Promise.all([...small, ...full].map(async id =>
  [id, await readJSON(join(repo, 'playtest/league', id + '.json'))])));
// Ten distinct v1.4 layouts, ten primary matchups, six Incursion and four full-roster pairs.
const specification = [
  [11, small, 'Take and Hold', 'Take and Hold'],
  [12, full, 'Take and Hold', 'Purge the Foe'],
  [15, small, 'Take and Hold', 'Disruption'],
  [19, small, 'Take and Hold', 'Reconnaissance'],
  [23, full, 'Take and Hold', 'Priority Assets'],
  [26, small, 'Purge the Foe', 'Purge the Foe'],
  [31, small, 'Purge the Foe', 'Reconnaissance'],
  [35, full, 'Purge the Foe', 'Priority Assets'],
  [40, small, 'Disruption', 'Reconnaissance'],
  [51, full, 'Priority Assets', 'Priority Assets'],
];
const shape = ([map, rosters, left, right], pairIndex) => {
  const layout = 'armageddon-v1.4-p' + map;
  const missions = [primary[left]?.[right], primary[right]?.[left]];
  const configured = layouts.find(item => item.id === layout)?.missionPair;
  if (!configured || [...configured].sort().join('|') !== [...missions].sort().join('|')) throw Error('Incompatible layout ' + layout);
  const gameIndex = pairIndex * 2;
  const alphaSeat = pairIndex % 2 === 0 ? 1 : 2;
  return { pair: pairIndex >= 19200 ? pairIndex - 19199 : 0, seed: 1717 + pairIndex, layout, missions,
    rosters, dispositions: [left, right], armies: rosters.map(id => rosterName[id]),
    gameNumbers: [gameIndex + 1, gameIndex + 2], candidateSeats: [alphaSeat, 3 - alphaSeat] };
};
const countedSchedule = Array.from({ length: 5 }, (_, pass) =>
  specification.map((spec, i) => shape(spec, 19200 + pass * specification.length + i))).flat();
// Disjoint seed and map; only setup is checked, never played to result.
const schedule = opts['setup-only'] ? [shape([32, small, 'Purge the Foe', 'Reconnaissance'], 7700)] : countedSchedule;
if (opts['dry-run']) {
  console.log(JSON.stringify({ mode: opts['setup-only'] ? 'excluded-setup-only' : 'counted-holdout', schedule }, null, 2));
  process.exit(0);
}
if (opts.freeze && opts.resume || !opts.out || !opts.baseline || !opts.candidate ||
    (!opts.freeze && !opts.resume && !opts['setup-only'])) throw Error('Run with --help; counted games require --freeze then --resume');
const output = resolve(opts.out, opts['setup-only'] ? 'unscored-setup' : '.');
await mkdir(output, { recursive: true });
const { rulesFingerprint } = await aiEvaluationVersion();
const extraSources = await Promise.all(['scripts/ai-match-assignment.ts', 'scripts/evaluation-resolver.mjs',
  'scripts/ai-transfer.ts', 'package-lock.json'].map(async key => [key, hash(await readFile(join(repo, key)))]));
const baselineBytes = await readFile(resolve(opts.baseline));
const candidateBytes = await readFile(resolve(opts.candidate));
if (!opts['setup-only'] && JSON.stringify(JSON.parse(baselineBytes)) === JSON.stringify(JSON.parse(candidateBytes)))
  throw Error('Counted A/B needs distinct policy inputs; A/A does not count');
const manifest = { schema: 1, mode: opts['setup-only'] ? 'excluded-setup-only' : 'counted-holdout', node: process.version,
  harnessSha256: hash(await readFile(self)), rulesFingerprint, extraSources: Object.fromEntries(extraSources),
  rosterDataSha256: hash(JSON.stringify(rosterData)), baselineSha256: hash(baselineBytes), candidateSha256: hash(candidateBytes),
  coordinatedSearchLimitPerBot: 0, commonRosterPlanning: 'live-roster-rerank', commonProfile: 'territory', layoutPack: 'playable', schedule };
const manifestPath = join(output, 'frozen-manifest.json');
const existing = await tryJSON(manifestPath);
if (existing && JSON.stringify(existing) !== JSON.stringify(manifest))
  throw Error('Frozen inputs have changed; cannot resume with different policies or evaluator');
if (!existing && opts.resume && !opts['setup-only']) throw Error('No frozen inputs; first pass --freeze');

const legs = schedule.flatMap(pair => pair.gameNumbers.map((game, index) => ({
  ...pair, game, leg: index + 1, candidateSeat: pair.candidateSeats[index],
  label: 'p' + String(pair.pair).padStart(2, '0') + '-leg' + (index + 1),
})));
const inputs = join(output, 'inputs');
await mkdir(inputs, { recursive: true });
const immutable = async (path, bytes) => {
  try { await writeFile(path, bytes, { flag: 'wx' }); }
  catch (error) {
    if (error.code !== 'EEXIST' || !bytes.equals(await readFile(path))) throw error;
  }
};
const baseline = join(inputs, 'baseline.json'), candidate = join(inputs, 'candidate.json');
await immutable(baseline, baselineBytes);
await immutable(candidate, candidateBytes);
for (const leg of legs) {
  const match = leg.rosters.map((id, i) => ({ roster: { type: 'setRoster', roster: rosterData[id].roster,
    detachments: rosterData[id].detachments, dispositions: [leg.dispositions[i]] } }));
  // The evaluator reverses roster seats itself on odd indices; cancel that reversal so only the policies flip.
  if (leg.leg === 2) match.reverse();
  leg.match = join(inputs, leg.label + '.json');
  await immutable(leg.match, Buffer.from(JSON.stringify(match) + '\n'));
}
await immutable(manifestPath, Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
if (opts.freeze) {
  console.log('Frozen ' + legs.length + ' games; no games run. Manifest: ' + manifestPath);
  process.exit(0);
}

const resultDir = join(output, 'games');
const resultStem = leg => join(resultDir, leg.label, String(leg.game).padStart(2, '0'));
const resultPath = leg => resultStem(leg) + '-result.json';
const validate = async (row, leg) => {
  if (!row || row.game !== leg.game || row.seed !== leg.seed || row.layout !== leg.layout ||
      row.rulesFingerprint !== rulesFingerprint || row.candidateSeat !== leg.candidateSeat ||
      ![1, 2].includes(row.firstPlayer) || row.score?.length !== 2 || !row.score.every(Number.isFinite) ||
      !row.runFingerprint || !row.configuration?.layoutSha256)
    throw Error('Checkpoint does not match frozen leg: ' + leg.label);
  if (row.error || (opts['setup-only'] ? !row.setupReached || row.finished : !row.finished || row.setupReached))
    throw Error('Invalid/unfinished ' + leg.label + '; retained evidence: ' + (row.error ?? 'no completed game'));
  if (!(await stat(resultStem(leg) + '-replay.json.gz')).size)
    throw Error('Missing replay for ' + leg.label);
  if (!row.candidateRoster || !row.baselineRoster || !row.candidatePolicyFingerprint || !row.baselinePolicyFingerprint ||
      (!opts['setup-only'] && row.candidatePolicyFingerprint === row.baselinePolicyFingerprint))
    throw Error('Policy or roster evidence is missing or degenerate: ' + leg.label);
  return row;
};

async function execute(leg) {
  const checkpoint = resultPath(leg);
  const saved = await tryJSON(checkpoint);
  if (saved) return validate(saved, leg);
  await mkdir(dirname(checkpoint), { recursive: true });
  const log = await open(join(dirname(checkpoint), 'evaluator.log'), 'a');
  // Strip inherited settings to prevent inadvertent tuning/warmup parameters from contaminating holdout.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('TECHLAB_AI_') && key !== 'NODE_OPTIONS'));
  Object.assign(env, {
    TECHLAB_AI_REPORT_ROOT: resultDir, TECHLAB_AI_RUN_LABEL: leg.label, TECHLAB_AI_LAYOUT: leg.layout, TECHLAB_AI_LAYOUT_PACK: 'playable',
    TECHLAB_AI_MATCH_FILE: leg.match, TECHLAB_AI_RULES_FINGERPRINT: rulesFingerprint,
    TECHLAB_AI_BASE_POLICY: baseline, TECHLAB_AI_CANDIDATE_POLICY: candidate, TECHLAB_AI_MIRROR_POLICY: '1',
    TECHLAB_AI_ROSTER_PLANNING: '1', TECHLAB_AI_COORDINATED: '0', TECHLAB_AI_OPPONENT_COORDINATED_LIMIT: '0',
    TECHLAB_AI_WORKERS_PER_SCENARIO: '1', TECHLAB_AI_SETUP_ONLY: opts['setup-only'] ? '1' : '0',
  });
  try {
    await new Promise((done, reject) => {
      const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', '--import',
        './scripts/evaluation-resolver.mjs', './scripts/evaluate-ai.ts', '1', String(leg.game)], {
        cwd: repo, env, stdio: ['ignore', log.fd, log.fd],
      });
      child.on('error', reject);
      child.on('exit', (code, signal) => code === 0 ? done() :
        reject(Error('Evaluator failed (' + (signal ?? code) + '): ' + leg.label + '; see evaluator.log')));
    });
  } finally { await log.close(); }
  const row = await validate(await tryJSON(checkpoint), leg);
  console.log(leg.label + ': ' + (opts['setup-only'] ? 'setup only' : row.score.join('–')));
  return row;
}

function summarize(rows, failures) {
  const completed = [];
  const pairs = [];
  let policyEvidence = null;
  for (const leg of legs) {
    const row = rows.get(leg.label);
    if (!row) continue;
    const evidence = JSON.stringify([row.baselinePolicyFingerprint, row.candidatePolicyFingerprint,
      row.baselineVersion, row.candidateVersion, row.configuration.layoutFileSha256, row.configuration.missionFileSha256]);
    if (policyEvidence && evidence !== policyEvidence) throw Error('Runner used inconsistent policy or pack inputs');
    policyEvidence = evidence;
    const [candidateVP, baselineVP] = [row.score[row.candidateSeat - 1], row.score[2 - row.candidateSeat]];
    completed.push({
      label: leg.label, pair: leg.pair, leg: leg.leg, seed: leg.seed, layout: leg.layout,
      candidateSeat: row.candidateSeat, firstPlayer: row.firstPlayer, candidateFirst: row.firstPlayer === row.candidateSeat,
      candidateArmy: leg.armies[row.candidateSeat - 1], baselineArmy: leg.armies[2 - row.candidateSeat],
      candidateRoster: row.candidateRoster, baselineRoster: row.baselineRoster, layoutSha256: row.configuration.layoutSha256,
      candidateVP, baselineVP, deltaVP: candidateVP - baselineVP, rounds: row.round, eventCount: row.eventCount,
      strategyTelemetry: row.strategyTelemetry, movementSamplesMs: row.movementSamplesMs,
      replay: 'games/' + leg.label + '/' + String(leg.game).padStart(2, '0') + '-replay.json.gz',
    });
  }
  for (const pair of schedule) {
    const [first, second] = completed.filter(row => row.pair === pair.pair);
    if (!first || !second) continue;
    if (first.firstPlayer !== second.firstPlayer || first.layoutSha256 !== second.layoutSha256 || first.candidateRoster !== second.baselineRoster ||
        first.baselineRoster !== second.candidateRoster || first.candidateSeat === second.candidateSeat)
      throw Error('Pair was not balanced: ' + pair.pair);
    const netVP = first.deltaVP + second.deltaVP;
    pairs.push({ pair: pair.pair, layout: pair.layout, seed: pair.seed, vp: [first.deltaVP, second.deltaVP],
      netVP, meanVP: netVP / 2, candidateFirstGames: Number(first.candidateFirst) + Number(second.candidateFirst) });
  }
  const values = completed.map(row => row.deltaVP);
  const sum = a => a.reduce((acc, x) => acc + x, 0);
  const counts = a => ({ candidateWins: a.filter(x => x > 0).length, ties: a.filter(x => x === 0).length,
    baselineWins: a.filter(x => x < 0).length });
  const pairCounts = counts(pairs.map(row => row.netVP));
  // Two-sided exact sign test on non-tied complete pairs, not 20 correlated individual legs.
  const n = pairCounts.candidateWins + pairCounts.baselineWins;
  const k = Math.min(pairCounts.candidateWins, pairCounts.baselineWins);
  let terms = 1, choose = 1;
  for (let i = 1; i <= k; i++) { choose *= (n - i + 1) / i; terms += choose; }
  return { schema: 1, mode: manifest.mode, expected: legs.length,
    verified: opts['setup-only'] ? 0 : completed.length, setupChecks: opts['setup-only'] ? completed.length : 0,
    complete: !opts['setup-only'] && completed.length === legs.length, failures,
    outcomes: opts['setup-only'] ? null : counts(values),
    meanCandidateMinusBaselineVP: opts['setup-only'] || !values.length ? null : sum(values) / values.length,
    candidateFirstGames: completed.filter(row => row.candidateFirst).length,
    baselineFirstGames: completed.filter(row => !row.candidateFirst).length,
    mirroredPairs: opts['setup-only'] ? null : { complete: pairs.length, outcomesBySumVP: pairCounts,
      nonTied: n, exactTwoSidedSignP: pairs.length === schedule.length && n ? Math.min(1, 2 * terms / 2 ** n) : null },
    pairs: opts['setup-only'] ? [] : pairs, matches: completed,
    caveat: 'Results pertain to frozen simulations only. Legs in a pair are not independent; the sign test treats pairs as units and assumes sign exchangeability. Repeated factions, shared engine and map-specific matchups limit generalization. An incomplete suite cannot certify an improvement.',
  };
}

const rows = new Map();
const failures = [];
let cursor = 0;
const worker = async () => {
  for (;;) {
    const leg = legs[cursor++];
    if (!leg) return;
    try { rows.set(leg.label, await execute(leg)); }
    catch (error) {
      // Stop assigning new games after a failed leg, retain attempted evidence, resume via the exact same manifest.
      failures.push({ label: leg.label, error: error.message });
      cursor = legs.length;
      console.error(error.message);
    }
  }
};
await Promise.all(Array.from({ length: jobs }, worker));
await atomicJSON(join(output, 'summary.json'), summarize(rows, failures));
if (failures.length) process.exitCode = 1;
