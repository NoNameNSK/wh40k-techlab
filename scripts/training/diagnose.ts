import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { aiEvaluationVersion, policyFingerprint, searchBudget } from '../../apps/server/ai-evaluation-version.ts';
import { evaluationAssignment } from '../ai-match-assignment.ts';
import { digest } from './journal.ts';
import { matchEnvironment } from './executor.ts';
import type { Fit, MatchTask, Plan } from './cycle.ts';
import type { Example } from './corpus.ts';

const [, , directory, prefix, mode, depth, fixture] = process.argv;
if (!directory || (prefix && !/^[a-f0-9]{8,64}$/.test(prefix)) ||
    (mode && (!prefix || !['--probe','--rerun'].includes(mode))))
  throw Error('Укажите каталог тренера, префикс задания и при необходимости --probe или --rerun');
const home = resolve(directory);
const db = new DatabaseSync(join(home,'training.sqlite'), { readOnly:true });
function read<T>(hash:string): T {
  if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Некорректный ключ объекта');
  const bytes = readFileSync(join(home,'objects',hash));
  if (digest(bytes) !== hash) throw Error('Повреждён объект ' + hash);
  return JSON.parse(bytes.toString());
}
const rows = db.prepare(`SELECT j.id,j.input,j.cycle,j.stage,j.attempts,c.rules,c.manifest
  FROM jobs j JOIN cycles c ON c.id=j.cycle WHERE j.status='failed' AND j.stage!='fit'
  AND j.id LIKE ? ORDER BY j.cycle DESC`).all((prefix ?? '')+'%');
if (!prefix) {
  console.table(rows.map(({cycle,id,stage,attempts})=>({cycle,id,stage,attempts})));
  db.close();
} else {
  if (rows.length !== 1) throw Error('Укажите уникальный префикс ошибочной партии');
  const {id,input,cycle,rules,manifest,attempts} = rows[0];
  const task:MatchTask = JSON.parse(String(input));
  const entry = db.prepare(`SELECT details FROM history WHERE event='diagnosis'
    AND json_extract(details,'$.id')=? AND json_extract(details,'$.attempt')=? ORDER BY seq DESC LIMIT 1`).get(id,attempts);
  const detail = entry && JSON.parse(String(entry.details));
  const fit = db.prepare("SELECT output FROM jobs WHERE cycle=? AND stage='fit'").get(cycle);
  const removed = detail?.hash && db.prepare("SELECT 1 FROM history WHERE event='cleanup' AND json_extract(details,'$.hash')=?").get(detail.hash);
  db.close();
  const {rulesFingerprint} = await aiEvaluationVersion();
  const dir = mode === '--probe' ? undefined : mkdtempSync(join(tmpdir(),'ncf-diagnosis-'));
  console.log(JSON.stringify({dir,id,cycle,game:task.game,seed:task.seed,rules,rulesFingerprint,
    sameVersion:rules===rulesFingerprint,diagnostic:removed?'quota':detail ?? 'missing'}));
  if (detail?.hash && !removed) {
    const saved = read<{id:string;attempt:number;rules:string;manifest:string;partial:boolean;
      frame:{seed:number;game:number;candidateSeat:number;rulesFingerprint:string}}>(detail.hash);
    if (saved.id!==id || saved.attempt!==attempts || saved.rules!==rules || saved.manifest!==manifest)
      throw Error('Снимок относится к другой попытке');
    if (mode === '--probe') {
      if (saved.partial || saved.frame.seed!==task.seed || saved.frame.game!==task.game ||
          saved.frame.candidateSeat!==task.seat || saved.frame.rulesFingerprint!==rules)
        throw Error('Нет точного снимка для данного задания');
      const plan = read<Plan>(String(manifest));
      const {probeFailure} = await import('./probe.ts');
      const [first,second]=policies(plan);
      const result = probeFailure(saved, first, second, Number(depth ?? 1));
      if (fixture && !result.passed) writeFileSync(fixture,JSON.stringify({
        saved:{partial:false,frame:saved.frame},first,second,
      }),{flag:'wx',mode:0o600});
      console.log(JSON.stringify(result));
      if (!result.passed) process.exitCode=1;
    } else if (dir) writeFileSync(join(dir,'position.json'),JSON.stringify(saved));
  } else if (mode === '--probe') throw Error('Снимок недоступен');
  function policies(plan:Plan) {
    const candidate = task.stage==='tournament'||task.stage==='verify' ? read<Fit>(String(fit?.output)).candidate : plan.current;
    return task.stage==='verify' ? [plan.base,candidate] as const : [candidate,task.opponent ?? plan.base] as const;
  }
  if (mode === '--rerun' && dir) {
    const plan = read<Plan>(String(manifest));
    const {seed,candidateSeat,candidateArmy} = evaluationAssignment(task.game-1,true);
    if (seed!==task.seed || candidateSeat!==task.seat || candidateArmy!==task.army ||
        plan.rules!==rules || !task.pair.scenario.layout || policyFingerprint(plan.budget)!==policyFingerprint(searchBudget()))
      throw Error('Несовместимые параметры задания');
    const armies = task.pair.ids.map(k=>read<Example>(plan.lists[k]).roster);
    const [first,second] = policies(plan);
    const env = Object.fromEntries(Object.entries(process.env).filter(([key])=>
      /^(systemroot|windir|path|temp|tmp|userprofile|home|localappdata|lang)$/i.test(key)));
    Object.assign(env,matchEnvironment(dir,rulesFingerprint,task.pair.scenario.layout,first,second,armies));
    writeFileSync(join(dir,'assignment.json'),JSON.stringify({id,task,manifest,rules,rulesFingerprint}));
    const run = spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','scripts/evaluate-ai.ts','1',String(task.game)],
      {env,stdio:'inherit',windowsHide:true});
    if (run.error) throw run.error;
    if (run.status!==0) throw Error('Диагностическая партия завершилась ошибкой');
    const row = JSON.parse(readFileSync(join(dir,String(task.game).padStart(2,'0')+'-result.json'),'utf8'));
    if (!row.finished || row.error || row.rejected || row.seed!==task.seed || row.candidateSeat!==task.seat ||
        row.rulesFingerprint!==rulesFingerprint || row.candidateRoster!==policyFingerprint(armies[task.army]) ||
        row.baselineRoster!==policyFingerprint(armies[1-task.army]) || policyFingerprint(row.scenario)!==policyFingerprint(task.pair.scenario))
      throw Error('Диагностическая партия не прошла проверку');
  }
}
