import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadAnyPracticeModel,isPracticeRolePolicy,PRACTICE_ROLE_POLICY_VERSION,PRACTICE_ROLE_FEATURE_VERSION} from '../apps/server/practice/intent-model.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
import {buildExercises} from '../apps/server/practice/exercises.ts';
const sha=(x:Buffer|string)=>createHash('sha256').update(x).digest('hex');

test('role policy descriptor is pinned to the actual strategy, not learned weights, and rejects mismatch',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'practice-role-policy-'));const p=join(dir,'policy.json');
 try{
  const strategySha256=sha(await readFile(new URL('../apps/server/practice/strategy.ts',import.meta.url)));
  const body={version:PRACTICE_ROLE_POLICY_VERSION,featureVersion:PRACTICE_ROLE_FEATURE_VERSION,rulesVersion:'test-rules',
   allocation:'role-aware-candidate',strategySha256,splitManifestSha256:'a'.repeat(64),designEvidenceSha256:'b'.repeat(64)};
  async function write(x:unknown){const raw=JSON.stringify(x);await writeFile(p,raw);return sha(raw);}
  const h=await write(body),m=loadAnyPracticeModel(p,{rulesVersion:body.rulesVersion,sha256:h});
  assert.ok(isPracticeRolePolicy(m));assert.equal(m.sha256,h);assert.equal(m.allocation,'role-aware-candidate');
  assert.throws(()=>loadAnyPracticeModel(p,{rulesVersion:'incompatible',sha256:h}),/rules version/);
  assert.throws(()=>loadAnyPracticeModel(p,{rulesVersion:body.rulesVersion,sha256:'0'.repeat(64)}),/checksum/);
  for(const changed of [{...body,strategySha256:'0'.repeat(64)},{...body,allocation:'legacy'},{...body,weights:[0]}]){
   const h=await write(changed);assert.throws(()=>loadAnyPracticeModel(p,{rulesVersion:body.rulesVersion,sha256:h}),/strategy source|allocation|fields/);
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('pinned deterministic descriptor chooses actual role allocator without learned ranking and forbids conflicting modes',async()=>{
 const x=(await buildExercises()).find(c=>c.id==='S05')!,dir=await mkdtemp(join(tmpdir(),'practice-role-run-'));const p=join(dir,'policy.json');
 try{
  const body={version:PRACTICE_ROLE_POLICY_VERSION,featureVersion:PRACTICE_ROLE_FEATURE_VERSION,rulesVersion:x.config.rulesVersion,
   allocation:'role-aware-candidate',strategySha256:sha(await readFile(new URL('../apps/server/practice/strategy.ts',import.meta.url))),
   splitManifestSha256:'a'.repeat(64),designEvidenceSha256:'b'.repeat(64)};
  const raw=JSON.stringify(body);await writeFile(p,raw);
  const model=loadAnyPracticeModel(p,{rulesVersion:body.rulesVersion,sha256:sha(raw)});assert.ok(isPracticeRolePolicy(model));
  const opts={layouts:x.config.layouts,missionPack:x.config.missionPack,budgetMs:10000,maxSimulations:64,plannerSeed:0x50524143};
  const explicit=await choosePracticeAction(x.state,x.seat,{...opts,roleAllocation:'role-aware-candidate'});
  const pinned=await choosePracticeAction(x.state,x.seat,{...opts,model});
  assert.ok(explicit&&pinned);assert.equal(pinned.roleAllocationUsed,'role-aware-candidate');assert.deepEqual(pinned.action,explicit.action);
  assert.deepEqual(pinned.plan,explicit.plan);assert.equal(pinned.intentScored,undefined);
  const baseline=await choosePracticeAction(x.state,x.seat,opts);assert.ok(baseline);assert.equal(baseline.roleAllocationUsed,'legacy');
  await assert.rejects(choosePracticeAction(x.state,x.seat,{...opts,model,search:true}),/incompatible deterministic role policy/);
  await assert.rejects(choosePracticeAction(x.state,x.seat,{...opts,model,roleAllocation:'legacy'}),/incompatible deterministic role policy/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
