/** Separate local-only listener. No room migrations, DB or public replay
 * endpoints. Launch with node apps/server/practice/local-server.ts. */
import Fastify from 'fastify';
import staticFiles from '@fastify/static';
import { readFile } from 'node:fs/promises';
import { dirname,resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadPracticeScenario } from './scenarios.ts';
import { choosePracticeAction } from './policy.ts';
import { loadAnyPracticeModel, isPracticeRolePolicy, isTargetAwareGenerationPolicy } from './intent-model.ts';
import { baselineFingerprint,loadEvaluationPool,recheckClosedRun,type EvaluationPoolId } from './evaluation-runner.ts';
import type { EvaluationManifest } from './evaluation.ts';
import { registerLocalPracticeApi,type LocalPracticeVersion,type PracticePreset } from './local-api.ts';

/** The baseline fingerprint must change when its implementation changes.
 * It is a compatibility identifier, never a claim of demonstrated strength. */
const scenario=await loadPracticeScenario();
const versions:LocalPracticeVersion[]=[{id:'baseline-v1',fingerprint:await baselineFingerprint(),rulesVersion:scenario.config.rulesVersion,admission:'baseline'}];
let activeVersion=versions[0].id;
const admissions=process.env.TECHLAB_PRACTICE_ADMISSIONS;
if(admissions){
  const folder=dirname(resolve(admissions));
  const data=JSON.parse(await readFile(admissions,'utf8')) as {
    activeVersion:string;verified:{artifact:string;directory:string}[];
  };
  if(!Array.isArray(data.verified)||typeof data.activeVersion!=='string')throw Error('Invalid admissions index');
  // Use the same independently checked evaluator runtime, rather than
  // trusting a copied 'promoted' flag or model file by itself.
  const pools=new Map<EvaluationPoolId,Awaited<ReturnType<typeof loadEvaluationPool>>>();
  for(const item of data.verified){
    const directory=resolve(folder,item.directory);
    const read=async<T>(name:string):Promise<T>=>JSON.parse(await readFile(resolve(directory,name),'utf8')) as T;
    const manifest=await read<EvaluationManifest>('manifest.json');
    const execution=await read<{candidatePolicy:string;kind:string;poolId?:unknown}>('execution.json');
    if(manifest.rulesVersion!==scenario.config.rulesVersion||execution.kind!=='closed'||
      !['model','model-search','role-aware-heuristic','target-aware-heuristic'].includes(execution.candidatePolicy))
      throw Error('Rejected or incompatible practice model context: '+manifest.candidate.id);
    // The holdout pool is part of the sealed execution context. Older
    // envelopes without an ID refer to original-v1; never silently recheck a
    // fresh execution against the original pool or an unrecognized pool.
    const poolId=execution.poolId??'original-v1';
    if(poolId!=='original-v1'&&poolId!=='fresh-v1'&&poolId!=='fresh-v2'&&poolId!=='fresh-v3'&&poolId!=='fresh-v4'&&poolId!=='fresh-v5')throw Error('Unknown practice evaluation pool: '+manifest.candidate.id);
    let pool=pools.get(poolId);
    if(!pool){pool=await loadEvaluationPool(poolId);pools.set(poolId,pool);}
    // Verifies the sealed manifest, execution fingerprint, every recorded
    // replay's digest, terminal state and independent report from raw results.
    const report=await recheckClosedRun(directory,pool);
    if(report.verdict!=='promote')throw Error('Candidate did not pass independent admission: '+manifest.candidate.id);
    const model=loadAnyPracticeModel(resolve(folder,item.artifact),{rulesVersion:scenario.config.rulesVersion,sha256:manifest.candidate.fingerprint});
    // The descriptor changes role allocation, not learned scoring; only the
    // exact independently evaluated mode is eligible for a pinned local session.
    if(isPracticeRolePolicy(model)!==(execution.candidatePolicy==='role-aware-heuristic')||isTargetAwareGenerationPolicy(model)!==(execution.candidatePolicy==='target-aware-heuristic'))
      throw Error('Practice candidate artifact/independent execution mode mismatch: '+manifest.candidate.id);
    versions.push({id:manifest.candidate.id,fingerprint:manifest.candidate.fingerprint,admission:'verified',
      rulesVersion:scenario.config.rulesVersion,model,search:execution.candidatePolicy==='model-search',budget:manifest.budget});
  }
  activeVersion=data.activeVersion;
}
const presets:PracticePreset[]=([1,2] as const).map(seat=>({
  ...scenario.seats[seat],id:'catalogue-'+seat,name:scenario.seats[seat].faction+' · '+scenario.seats[seat].detachment,
}));
const app=Fastify({logger:true,bodyLimit:1_000_000});
await registerLocalPracticeApi(app,{config:scenario.config,presets,versions,activeVersion,choose:choosePracticeAction,
  decisionBudgetMs:Number(process.env.TECHLAB_PRACTICE_BUDGET_MS??1000)});
await app.register(staticFiles,{root:fileURLToPath(new URL('../../web/dist/',import.meta.url)),index:false});
app.get('/',(_request,reply)=>reply.redirect('/practice'));
app.get('/practice',(_request,reply)=>reply.sendFile('index.html'));
app.get('/practice/',(_request,reply)=>reply.sendFile('index.html'));
await app.listen({host:'127.0.0.1',port:Number(process.env.TECHLAB_PRACTICE_PORT??4234)});
