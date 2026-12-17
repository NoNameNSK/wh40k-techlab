import { join,resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs';
import { inventory,readObject,readTrace } from './archive.ts';
import { signals } from './signals.ts';
import { compareSignal } from './compare-signal.ts';
import { beginFit } from './fit-cache.ts';
import type { Plan,Result } from './cycle.ts';
import { digest } from './journal.ts';

const [home,prefix,version,outDir,engineFolder='.']=process.argv.slice(2);
if(!home||!prefix||!outDir||!Number.isInteger(Number(version))) throw Error('Нужны каталог, задание, событие и каталог отчёта');
const jobs=inventory(home).filter(j=>j.id.startsWith(prefix));
if(jobs.length!==1 || jobs[0].stage!=='replay') throw Error('Укажите одно учебное задание');
const job=jobs[0];
const url=(file:string)=>pathToFileURL(resolve(engineFolder,file));
const {aiEvaluationVersion}=await import(url('apps/server/ai-evaluation-version.ts').href);
const {rulesFingerprint}=await aiEvaluationVersion();
const plan:Plan=readObject(home,job.manifest,false);
const row:Result=readObject(home,job.output,false);
if([plan.rules,row.match.rulesFingerprint,job.rules].some(r=>r!==rulesFingerprint))
  throw Error('Нужна исходная версия движка '+job.rules);
const {candidates}=await import(url('apps/server/ai-policy.ts').href);
const {simulate,visibleFrame}=await import(url('scripts/training/learning.ts').href);
const trace=readTrace(home,row);
const signal=signals(trace.events,trace.applied).find(s=>s.event===Number(version));
if(!signal) throw Error('Нет диагностического события');
mkdirSync(outDir,{recursive:true});
const input=JSON.stringify({job,algorithm:digest(readFileSync(url('scripts/training/learning.ts'))),baseline:plan.base});
const cache=beginFit(outDir,input);
try {
  const result=compareSignal(trace,signal,plan.base,cache.run,{simulate,visibleFrame,candidates});
  const report={job,hash:trace.hash,base:plan.base.version,result};
  writeFileSync(join(outDir,job.id+'-'+version+'.json'),JSON.stringify(report,null,2));
  console.log(result.status,signal.kind,signal.event,result.deltaVP,result.deltaMaterial);
} finally {cache.close();}
