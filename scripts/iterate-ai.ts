import { spawn } from 'node:child_process';
import { mkdir, open, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { replay, type Seat } from '@techlab/protocol';
import { z } from 'zod';
import { candidates, decisionHistory, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicyFile, tacticalPolicySchema, type TacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';

const results = new URL('../test-results-ai-opponent/', import.meta.url);
const [, , proposalPath, rosterPath, ...options] = process.argv;
if (!proposalPath || !rosterPath) throw Error('Использование: iterate-ai <предложение.json> <ростеры.json> [--promote] [--checks-only]');
if (options.includes('--promote')) throw Error('Короткая проверка не меняет активную политику. Используйте отдельный релизный аудит.');
const proposalSchema = z.strictObject({
  policy: tacticalPolicySchema,
  checks: z.array(z.strictObject({
    replay: z.string().regex(/^[a-z0-9-]+\/\d+-replay\.json\.gz$/),
    event: z.number().int().positive(),
    actor: z.union([z.literal(1), z.literal(2)]),
    type: z.enum(['rollCharge', 'proposeShot']),
    source: z.string().regex(/^[12]-\d+$/),
    target: z.string().regex(/^[12]-\d+$/),
    expected: z.enum(['legal', 'absent']),
  })),
  movementTraining: z.object({
    training: z.number().int().min(4), holdout: z.number().int().min(4),
    horizon: z.literal('turns'), seeds: z.number().int().min(3),
    baseline: z.string(), holdoutDelta: z.number().nonnegative(),
  }).optional(),
}).refine(proposal => proposal.checks.length > 0 ||
  !!proposal.movementTraining && !!proposal.policy.movementWeights,
  'Provide explicit checkpoints or a validated movement-training result');
const proposal = proposalSchema.parse(JSON.parse(await readFile(proposalPath, 'utf8')));
const previous = await readFile(activeTacticalPolicyFile, 'utf8');
const baseline = tacticalPolicySchema.parse(JSON.parse(previous));
if (proposal.movementTraining && proposal.movementTraining.baseline !== baseline.version) {
  throw Error('The active policy changed after movement training');
}
const name = 'iteration-' + Date.now();
const output = new URL(name + '/', results);
await mkdir(output, { recursive: true });
const json = (value: unknown) => JSON.stringify(value, null, 2) + '\n';
const baseFile = new URL('baseline-policy.json', output);
const candidateFile = new URL('candidate-policy.json', output);
await Promise.all([writeFile(baseFile, json(baseline)), writeFile(candidateFile, json(proposal.policy))]);
const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');

async function check(checkpoint: typeof proposal.checks[number]) {
  const data = replay.parse(JSON.parse(gunzipSync(await readFile(new URL(checkpoint.replay, results))).toString('utf8')));
  const index = data.events.findIndex(event => event.version === checkpoint.event && !event.voided);
  if (index < 0) throw Error('Снимок не найден: ' + checkpoint.replay + ' №' + checkpoint.event);
  const state = data.events[index].after;
  const events = data.events.slice(0, index + 1);
  const turnStart = events.find(event => !event.voided && event.after.active === state.active &&
    event.after.round === state.round && event.after.phase === 0 && !event.after.preBattle)?.after ?? state;
  function inspect(tacticalPolicy: TacticalPolicy) {
    const decisions = candidates({ state: playerView(state, checkpoint.actor), turnStart: playerView(turnStart, checkpoint.actor), actor: checkpoint.actor, layouts: state.layout ? [state.layout] : [],
      missions: state.missions?.pack, profile: 'territory', autoFinish: true, tacticalPolicy,
      ...decisionHistory(events, state, checkpoint.actor) });
    const matching = decisions.filter(({ action }) => {
      if (action.type === 'rollCharge' && checkpoint.type === action.type) {
        return unitOf(action.id) === checkpoint.source && (action.targets ?? []).some(id => unitOf(id) === checkpoint.target);
      }
      return action.type === 'proposeShot' && checkpoint.type === action.type &&
        unitOf(action.attacker) === checkpoint.source && unitOf(action.target) === checkpoint.target;
    });
    const legal = matching.some(({ action }) => {
      try {
        applyAction(state, events, checkpoint.actor, action, state.layout ? [state.layout] : [], state.missions?.pack);
        return true;
      } catch (error) {
        if (error instanceof MatchError) return false;
        throw error;
      }
    });
    return { offered: matching.length, legal };
  }
  const old = inspect(baseline), next = inspect(proposal.policy);
  const passed = checkpoint.expected === 'absent' ? old.offered > 0 && !next.offered : !old.legal && next.legal;
  return { ...checkpoint, old, next, passed };
}

const checkpoints = [];
for (const entry of proposal.checks) checkpoints.push(await check(entry));
await writeFile(new URL('checkpoints.json', output), json(checkpoints));
const checksPassed = checkpoints.every(entry => entry.passed);
console.log(`Снимки: ${checkpoints.filter(entry => entry.passed).length}/${checkpoints.length}. ${fileURLToPath(output)}`);

type Row = { game: number; seed: number; firstPlayer: Seat; layout: string; finished: boolean;
  testedSeat: Seat; score: [number, number] };
const compare = !options.includes('--checks-only') && checksPassed;
const sample = /^--pairs=(\d+)$/.exec(options.find(option => option.startsWith('--pairs=')) ?? '--pairs=1');
const pairs = Number(sample?.[1]);
if (!Number.isInteger(pairs) || pairs < 1 || pairs > 10) throw Error('Укажите от 1 до 10 пар через --pairs=N');
const first = /^--first-game=(\d+)$/.exec(options.find(option => option.startsWith('--first-game=')) ?? '--first-game=23');
const firstGame = Number(first?.[1]);
if (!Number.isSafeInteger(firstGame) || firstGame < 1 || firstGame % 2 === 0) throw Error('Укажите нечётный первый матч через --first-game=N');
async function run(label: string, policy: URL) {
  const runLabel = name + '-' + label;
  const code = await new Promise<number | null>((resolve, reject) => {
    const child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning',
      fileURLToPath(new URL('./evaluate-ai.ts', import.meta.url)), String(pairs * 2), String(firstGame)], {
      stdio: 'inherit', env: { ...process.env, TECHLAB_AI_RUN_LABEL: runLabel,
        TECHLAB_AI_MATCH_FILE: rosterPath, TECHLAB_AI_BASE_POLICY: fileURLToPath(baseFile),
        TECHLAB_AI_CANDIDATE_POLICY: fileURLToPath(policy) },
    });
    child.on('error', reject);
    child.on('exit', resolve);
  });
  const directory = new URL(runLabel + '/', results);
  const rows = await readFile(new URL('summary.json', directory), 'utf8').then(value => JSON.parse(value) as Row[], () => []);
  const analysis = await readFile(new URL('analysis.json', directory), 'utf8').then(value => JSON.parse(value) as {
    version?: Record<string, string>;
  }, () => undefined);
  return { code, runLabel, directory, rows, version: analysis?.version };
}

async function evaluation(directory: URL, row: Row) {
  const id = String(row.game).padStart(2, '0');
  const data = JSON.parse(gunzipSync(await readFile(new URL(id + '-replay.json.gz', directory))).toString('utf8')) as
    z.infer<typeof replay>;
  const state = data.events.at(-1)?.after;
  const report = JSON.parse(await readFile(new URL(id + '-review.json', directory), 'utf8')) as {
    roles: { unit: string; role: string; actions: number[]; attacks: { matches: boolean }[] }[];
  };
  const roles = report.roles.filter(role => role.unit.startsWith(row.testedSeat + '-'));
  return {
    margin: row.score[row.testedSeat - 1] - row.score[2 - row.testedSeat],
    tactical: state?.scores?.[row.testedSeat]?.secondary ?? 0,
    actionStarts: roles.filter(role => role.role.includes('экшен')).reduce((sum, role) => sum + role.actions.length, 0),
    specialistAttacks: roles.reduce((sum, role) => sum + role.attacks.filter(attack => attack.matches).length, 0),
  };
}

type Evaluation = Awaited<ReturnType<typeof evaluation>>;
const matches: { game: number; seed: number; testedSeat: Seat; before: Evaluation; after: Evaluation;
  scores: [Row['score'], Row['score']] }[] = [];
let sameSetup = false, promoted = false;
let promotionError: string | undefined;
let runs: string[] = [];
if (compare) {
  const [old, next] = await Promise.all([run('baseline', baseFile), run('candidate', candidateFile)]);
  runs = [old.runLabel, next.runLabel];
  sameSetup = old.code === 0 && next.code === 0 && !!old.version && JSON.stringify(old.version) === JSON.stringify(next.version) &&
    old.rows.length === pairs * 2 && old.rows.length === next.rows.length &&
    old.rows.every((row, index) => {
      const other = next.rows[index];
      return row.finished && other.finished && row.game === other.game && row.seed === other.seed &&
        row.layout === other.layout && row.testedSeat === other.testedSeat && row.firstPlayer === other.firstPlayer;
    });
  if (sameSetup) for (const [index, row] of old.rows.entries()) {
    const [before, after] = await Promise.all([evaluation(old.directory, row), evaluation(next.directory, next.rows[index])]);
    matches.push({ game: row.game, seed: row.seed, testedSeat: row.testedSeat, before, after,
      scores: [row.score, next.rows[index].score] });
  }
}
const metrics = ['margin', 'tactical', 'actionStarts', 'specialistAttacks'] as const;
const deltas = Object.fromEntries(metrics.map(metric => [metric,
  matches.reduce((sum, match) => sum + match.after[metric] - match.before[metric], 0)]));
const eligible = sameSetup && Object.values(deltas).every(delta => delta >= 0) &&
  (!proposal.movementTraining || pairs >= 2 && deltas.margin > 0);
if (eligible && options.includes('--promote')) {
  const lockPath = new URL('ai-policy.lock', activeTacticalPolicyFile);
  try {
    const lock = await open(lockPath, 'wx');
    try {
      if (await readFile(activeTacticalPolicyFile, 'utf8') !== previous) throw Error('Активная политика изменилась во время сравнения');
      const next = new URL('ai-policy.' + name + '.pending.json', activeTacticalPolicyFile);
      await writeFile(next, json(proposal.policy), { flag: 'wx' });
      await rename(next, activeTacticalPolicyFile);
      promoted = true;
    } finally {
      await lock.close();
      await unlink(lockPath);
    }
  } catch (error) {
    promotionError = error instanceof Error ? error.message : String(error);
  }
}
await writeFile(new URL('result.json', output), json({ baseline: baseline.version, candidate: proposal.policy.version,
  checksPassed, sameSetup, matches, deltas, eligible, promoted, promotionError, runs }));
await writeFile(new URL('report.md', output), [
  '# Проверка версии ИИ', '',
  `Политика ${baseline.version} → ${proposal.policy.version}.`, '',
  ...checkpoints.map(row => `- ${row.replay}, после №${row.event}. ${row.passed ? 'Пройдено' : 'Не пройдено'}.`),
  '', ...matches.map(row => `- Партия ${row.game}, seed ${row.seed}, игрок ${row.testedSeat}. Счёт ${row.scores[0].join(':')} → ${row.scores[1].join(':')}.`),
  '', ...runs.map(runLabel => `- [Результаты ${runLabel}](../${runLabel}/summary.json)`), '',
  compare ? `Изменение по обеим сторонам: разница счёта ${deltas.margin}, Tactical VP ${deltas.tactical}, экшены профильных отрядов ${deltas.actionStarts}, атаки по приоритетным целям ${deltas.specialistAttacks}.` : '',
  '', promotionError ?? (promoted ? 'Политика принята.' : eligible ?
    'Политика прошла проверки и готова к применению.' : 'Действует предыдущая политика.'), '',
].join('\n'));
console.log(fileURLToPath(new URL('report.md', output)));
if (!checksPassed || compare && !sameSetup || promotionError) process.exitCode = 1;
