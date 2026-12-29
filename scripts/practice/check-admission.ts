/** Verify the actual closed result and registry effect. This never trains or replaces any user's registry. */
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { loadEvaluationPool, recheckClosedRun } from '../../apps/server/practice/evaluation-runner.ts';
import { initializeModelRegistry, promoteEvaluatedModel, rollbackEvaluatedModel, pinPracticeSessionModel, canonicalEvaluationJSON, type EvaluationManifest, type EvaluationGameResult } from '../../apps/server/practice/evaluation.ts';

const dir=process.argv[2];
if(!dir)throw Error('Usage: check-admission.ts CLOSED_DIRECTORY');
const read=async<T>(name:string)=>JSON.parse(await readFile(join(dir,name),'utf8')) as T;
const manifest=await read<EvaluationManifest>('manifest.json');
const results=await read<EvaluationGameResult[]>('raw-results.json');
const execution=await read<{poolId?:string}>('execution.json');
const poolId=execution.poolId??'original-v1';
if(poolId!=='original-v1'&&poolId!=='fresh-v1'&&poolId!=='fresh-v2'&&poolId!=='fresh-v3'&&poolId!=='fresh-v4'&&poolId!=='fresh-v5')throw Error('Unknown recorded evaluation pool');
const report=await recheckClosedRun(dir,await loadEvaluationPool(poolId));
const registry=initializeModelRegistry(manifest.incumbent,manifest.correctnessEvidenceFingerprint);
const originalPin=pinPracticeSessionModel(registry,'proof-before-admission');
const updated=promoteEvaluatedModel(registry,manifest,results,report);
const newPin=pinPracticeSessionModel(updated,'proof-after-admission');
assert.deepEqual(originalPin.model,manifest.incumbent);
if(report.verdict==='promote'){
 assert.deepEqual(updated.active,manifest.candidate);
 assert.deepEqual(newPin.model,manifest.candidate);
 assert.deepEqual(rollbackEvaluatedModel(updated,manifest.incumbent.id).active,manifest.incumbent);
}else{
 assert.deepEqual(updated,registry);
 assert.deepEqual(newPin.model,manifest.incumbent);
 assert.throws(()=>rollbackEvaluatedModel(updated,manifest.candidate.id),/Unknown or incompatible/);
}
const proof={version:'practice-actual-admission-proof-v1',manifestFingerprint:manifest.fingerprint,
 reportFingerprint:report.fingerprint,verdict:report.verdict,exactIndependentRecheck:true,
 prior:registry,after:updated,originalPin,newPin,unchanged:canonicalEvaluationJSON(registry)===canonicalEvaluationJSON(updated),
 deployment:'none; isolated registry proof'};
const file=join(dir,'admission-proof.json');
const body=canonicalEvaluationJSON(proof)+'\n';
try{await writeFile(file,body,{flag:'wx'});}catch(error){if((error as NodeJS.ErrnoException).code!=='EEXIST'||await readFile(file,'utf8')!==body)throw error;}
console.log(body);
