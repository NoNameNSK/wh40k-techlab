import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {Seat,Snapshot} from '@techlab/protocol';
import {loadAnyPracticeModel,isTargetAwareGenerationPolicy,targetAwareGenerationSourceHashes,
 PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION,PRACTICE_TARGET_AWARE_GENERATION_FEATURE_VERSION} from '../apps/server/practice/intent-model.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';

const sha=(x:Buffer|string)=>createHash('sha256').update(x).digest('hex');
const bodyFor=(rulesVersion:string)=>({version:PRACTICE_TARGET_AWARE_GENERATION_POLICY_VERSION,
 featureVersion:PRACTICE_TARGET_AWARE_GENERATION_FEATURE_VERSION,rulesVersion,
 splitManifestSha256:'a'.repeat(64),designEvidenceSha256:'b'.repeat(64),
 ...targetAwareGenerationSourceHashes(),roleAllocation:'legacy' as const,combatGeneration:'target-aware-v1' as const});
async function write(path:string,body:unknown){const raw=JSON.stringify(body);await writeFile(path,raw);return sha(raw);}

test('target-aware generation descriptor strictly pins tested source files, format, rules and artifact checksum',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'practice-target-generation-'));const path=join(dir,'descriptor.json');
 try{
  const rulesVersion='test-rules',body=bodyFor(rulesVersion),digest=await write(path,body);
  const model=loadAnyPracticeModel(path,{rulesVersion,sha256:digest});
  assert.ok(isTargetAwareGenerationPolicy(model));assert.deepEqual(model,{...body,sha256:digest});
  assert.ok(Object.isFrozen(model));
  for(const file of ['strategy','candidates','policy'] as const){
   assert.equal(model[file+'Sha256' as 'strategySha256'|'candidatesSha256'|'policySha256'],
    sha(await readFile(new URL('../apps/server/practice/'+file+'.ts',import.meta.url))));
  }
  assert.throws(()=>loadAnyPracticeModel(path,{rulesVersion:'incompatible',sha256:digest}),/rules version/);
  assert.throws(()=>loadAnyPracticeModel(path,{rulesVersion,sha256:'0'.repeat(64)}),/checksum/);
  const negative=[
   [{...body,strategySha256:'0'.repeat(64)},/strategySha256 source/],
   [{...body,candidatesSha256:'0'.repeat(64)},/candidatesSha256 source/],
   [{...body,policySha256:'0'.repeat(64)},/policySha256 source/],
   [{...body,roleAllocation:'role-aware-candidate'},/version\/mode/],
   [{...body,combatGeneration:'legacy'},/version\/mode/],
   [{...body,featureVersion:'unknown'},/version\/mode/],
   [{...body,version:'unknown'},/unsupported practice model version/],
   [{...body,splitManifestSha256:'bad'},/split hash/],
   [{...body,designEvidenceSha256:'bad'},/design evidence hash/],
   [{...body,weights:[1]},/fields/],
   [{...body,policySha256:undefined},/fields/],
  ] as const;
  for(const [changed,expected] of negative){
   const h=await write(path,changed);
   assert.throws(()=>loadAnyPracticeModel(path,{rulesVersion,sha256:h}),expected);
  }
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('strict descriptor executes exactly the explicit generation-only experiment on a real disclosed position, with truthful actual telemetry',async()=>{
 const rows=JSON.parse(await readFile(new URL('./fixtures/practice-soft-combat-disclosed.json',import.meta.url),'utf8')).rows as
  {id:string;seat:Seat;snapshot:Snapshot;snapshotHash:string}[];
 const row=rows.find(r=>r.id==='assault-lucius');assert.ok(row);
 const s=row.snapshot,seat=row.seat;assert.equal(contentHash(s),row.snapshotHash);
 assert.equal(s.rosterSources,undefined);assert.equal(s.setup?.privateFormations,undefined);
 const dir=await mkdtemp(join(tmpdir(),'practice-target-run-')),path=join(dir,'descriptor.json'),base=await loadPracticeScenario();
 try{
  const rulesVersion=base.config.rulesVersion,body=bodyFor(rulesVersion),h=await write(path,body);
  const model=loadAnyPracticeModel(path,{rulesVersion,sha256:h});assert.ok(isTargetAwareGenerationPolicy(model));
  const opts={layouts:[s.layout!],missionPack:s.missions!.pack,budgetMs:3000,maxSimulations:64,plannerSeed:0x50524143,clock:()=>0};
  const explicit=await choosePracticeAction(s,seat,{...opts,combatGeneration:'target-aware-v1',roleAllocation:'legacy'});
  const pinned=await choosePracticeAction(s,seat,{...opts,model});
  const legacy=await choosePracticeAction(s,seat,opts);
  assert.ok(pinned&&explicit&&legacy);
  assert.deepEqual(pinned,explicit);
  assert.equal(pinned.combatGenerationUsed,'target-aware-v1');assert.equal(legacy.combatGenerationUsed,'legacy');
  assert.equal(pinned.roleAllocationUsed,'legacy');assert.equal(legacy.roleAllocationUsed,'legacy');
  assert.ok(pinned.combatIntents?.length);assert.equal(legacy.combatIntents,undefined);
  assert.deepEqual(pinned.plan,legacy.plan);assert.equal(pinned.intentScored,undefined);
  assert.equal(pinned.intentResidual,undefined);assert.equal(pinned.intentFallback,undefined);
  assert.equal(pinned.completedReplyComparisons,0);
  const after=withEvaluationSeed(opts.plannerSeed,()=>applyAction(structuredClone(s),[],seat,pinned.action,[s.layout!],s.missions!.pack)).state;
  assert.notEqual(contentHash(after),contentHash(s));assert.equal(contentHash(s),row.snapshotHash);
  const publicWindow={...s,attackRollWindow:{owner:seat,approver:seat===1?2:1,source:s.models![0].id,stage:'lethalHits',rule:'Lethal Hits',lethalCriticalHits:1,approval:{},trace:[6],choices:[]} as NonNullable<Snapshot['attackRollWindow']>};
  const publicDecision=await choosePracticeAction(publicWindow,seat,{...opts,model});
  assert.ok(publicDecision);assert.equal(publicDecision.action.type,'resolveAttackRoll');
  assert.equal(publicDecision.combatGenerationUsed,'target-aware-v1');assert.equal(publicDecision.intentScored,undefined);assert.equal(publicDecision.intentResidual,undefined);
  const early=await choosePracticeAction(s,seat,{...opts,model,maxSimulations:1});
  assert.ok(early);assert.equal(early.combatGenerationUsed,'target-aware-v1');assert.equal(early.intentScored,undefined);
  const deadline=JSON.parse(await readFile(new URL('./fixtures/practice-deadline-fight-real.json',import.meta.url),'utf8')) as {
   snapshot:Snapshot;seat:Seat;plannerSeed:number;originalAction:import('@techlab/protocol').Command['action']};
  let calls=0;
  const fallback=await choosePracticeAction(deadline.snapshot,deadline.seat,{model,layouts:[deadline.snapshot.layout!],
   missionPack:deadline.snapshot.missions!.pack,plannerSeed:deadline.plannerSeed,budgetMs:3000,maxSimulations:256,
   clock:()=>{calls++;return calls<=3?0:3005;}});
  assert.ok(fallback?.fallback);assert.deepEqual(fallback.action,deadline.originalAction);
  assert.equal(fallback.combatGenerationUsed,'target-aware-v1');assert.equal(fallback.intentResidual,undefined);
  assert.doesNotThrow(()=>withEvaluationSeed(deadline.plannerSeed,()=>applyAction(structuredClone(deadline.snapshot),[],deadline.seat,
   fallback.action,[deadline.snapshot.layout!],deadline.snapshot.missions!.pack)));
  const plan=buildTurnPlan(s,seat);
  for(const conflicting of [{search:true},{expanded:true},{plan},{roleAllocation:'role-aware-candidate' as const}]){
   await assert.rejects(choosePracticeAction(s,seat,{...opts,model,...conflicting}),/incompatible deterministic target-aware generation policy/);
  }
  await assert.rejects(choosePracticeAction(s,seat,{...opts,model,combatGeneration:'legacy' as never}),/unsupported explicit combatGeneration mode/);
  await assert.rejects(choosePracticeAction(s,seat,{...opts,model:{...model}}),/strict loader/);
 }finally{await rm(dir,{recursive:true,force:true});}
});
