import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtemp, rm, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { existsSync } from 'node:fs';
import {
  predictOpeningRolls, selectOpeningSeeds, openingTapeIssue, loadEvaluationPool, createPilotPlan, trainingLineageFromSplit, createClosedPlan, readClosedExclusion, buildClosedScope, buildMultiClosedScope, makeRoleDecisionAudit, checkRoleDecisionAudit, verifyRoleDesignEvidence, readCandidate, runSealedSeries, recheckClosedRun,
} from '../apps/server/practice/evaluation-runner.ts';
import { evaluationScenarioKey, artifactFingerprint, canonicalEvaluationJSON } from '../apps/server/practice/evaluation.ts';
import { loadPracticeScenario } from '../apps/server/practice/scenarios.ts';
import { createPracticeSplitManifest, writePracticeSplitManifest } from '../apps/server/practice/learning.ts';
import { isPracticeRolePolicy, type LoadedAnyPracticeModel, type PracticeRolePolicy } from '../apps/server/practice/intent-model.ts';
import { runPracticeGame } from '../apps/server/practice/runner.ts';

// A genuine catalogued pool preflight, no invented units or points.
test('closed pool uses ten registered real scenarios, diverse fixed missions/layouts, both seat permutations', async()=>{
  const p=await loadEvaluationPool();
  assert.deepEqual(p.exclusions,[]);
  assert.equal(p.cases.length,10);
  assert.equal(p.cases.filter(c=>c.purpose==='pilot').length,2);
  assert.equal(p.cases.filter(c=>c.purpose==='closed').length,8);
  assert.equal(new Set(p.cases.map(c=>evaluationScenarioKey(c.description))).size,10);
  assert.equal(new Set(p.cases.flatMap(c=>c.description.rosters.map(r=>r.faction))).size,4);
  assert.ok(new Set(p.cases.map(c=>c.description.mission.id)).size>=5);
  for(const c of p.cases){
    assert.equal(c.runtime.layouts.length,1);
    assert.equal(c.runtime.layouts[0].id,c.description.layout.id);
    assert.equal(predictOpeningRolls(c.description.openingSeeds![1]).firstTurn.winner,1);
    assert.equal(predictOpeningRolls(c.description.openingSeeds![2]).firstTurn.winner,2);
  }
  const plan=await createPilotPlan(p,{decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000});
  for(const a of plan.assignments)assert.equal(predictOpeningRolls(a.seed).firstTurn.winner,a.firstSeat);
});

test('pre-game seed selection samples only two roll-offs; actual engine setup agrees for both first seats', async()=>{
  const p=await loadEvaluationPool(),c=p.cases.find(c=>c.description.id==='pilot-tyr-ec-a')!;
  const opening=selectOpeningSeeds(c.description.seed);
  assert.notEqual(opening.seeds[1],opening.seeds[2]);
  for(const first of [1,2] as const){
    const game=await runPracticeGame(c.runtime,{seed:opening.seeds[first],swap:first===2,maxCommands:38,maxGameMs:90000,
      policies:{1:{budgetMs:3000,maxSimulations:256,plannerSeed:111},2:{budgetMs:3000,maxSimulations:256,plannerSeed:222}}});
    assert.equal(game.illegal,0,game.failure);
    assert.equal(game.state.firstPlayer,first,game.failure);
    assert.equal(game.state.layout?.id,c.description.layout.id);
    assert.equal(openingTapeIssue(game.tape,opening.seeds[first],first),undefined);
    const altered=structuredClone(game.tape);
    altered.entries[0].random.push(1);
    assert.match(openingTapeIssue(altered,opening.seeds[first],first)??'',/entropy/);
  }
});

test('training split lineage derived from precommitted parent IDs and all eligible source layouts, not training samples',async()=>{
  const base=await loadPracticeScenario(),tmp=await mkdtemp(join(tmpdir(),'techlab-eval-lineage-'));
  try{
    const path=join(tmp,'split.json');
    writePracticeSplitManifest(path,createPracticeSplitManifest([
      {parentGameId:'synthetic-lineage-train',scenarioId:base.id,split:'train'},
      {parentGameId:'synthetic-lineage-validation',scenarioId:base.id,split:'validation'},
    ]));
    const lineage=await trainingLineageFromSplit(path);
    assert.deepEqual(lineage.training.parentGameIds,['synthetic-lineage-train']);
    assert.deepEqual(lineage.validation.parentGameIds,['synthetic-lineage-validation']);
    assert.equal(lineage.training.scenarioKeys.length,3);
    assert.deepEqual(lineage.training.scenarioKeys,lineage.validation.scenarioKeys);
    const pool=await loadEvaluationPool();
    assert.ok(pool.cases.every(c=>!lineage.training.scenarioKeys.includes(evaluationScenarioKey(c.description))));
  }finally{await rm(tmp,{recursive:true,force:true});}
});

// Synthetic plan contract using the real precommitted pool; never run a
// closed game or inspect any prior result to test scope exclusion.
test('prior closed manifest exact checksum/schema, deterministic unused groups, no overlap and no downsize',async()=>{
  const pool=await loadEvaluationPool(),tmp=await mkdtemp(join(tmpdir(),'techlab-eval-exclusion-'));
  const hash=artifactFingerprint;
  try{
    const pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),
      parentGameIds:c.description.parentGameIds,gameScores:[1,1,0,0] as const,resultsFingerprint:hash('fixture:'+c.description.id)}));
    const lineage={training:{parentGameIds:['fixture-train'],scenarioKeys:[hash('training')]},
      validation:{parentGameIds:['fixture-validation'],scenarioKeys:[hash('validation')]}};
    const artifact={candidate:{sha256:hash('candidate fixture')} as LoadedAnyPracticeModel,id:'fixture',search:false};
    const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000};
    const criterion={targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
    const create=(min:number,id:string,previous?:Awaited<ReturnType<typeof readClosedExclusion>>)=>
      createClosedPlan(pool,pilot,lineage,artifact,budget,{...criterion,minimumScenarios:min},hash('correctness fixture'),id,previous);
    const first=await create(4,'first'),path=join(tmp,'manifest.json');
    const bytes=Buffer.from(canonicalEvaluationJSON(first)+'\n');
    await writeFile(path,bytes);
    const previous=await readClosedExclusion(path,hash(bytes));
    const second=await create(4,'second',previous);
    const available=pool.cases.filter(c=>c.purpose==='closed').map(c=>evaluationScenarioKey(c.description));
    const firstKeys=first.scenarios.map(evaluationScenarioKey),secondKeys=second.scenarios.map(evaluationScenarioKey);
    assert.deepEqual(firstKeys,available.slice(0,4));
    assert.deepEqual(secondKeys,available.slice(4));
    assert.equal(second.assignments.length,16);
    assert.ok(second.assignments.every(a=>!firstKeys.includes(a.scenarioKey)));
    const scope=buildClosedScope(second,pool,previous);
    assert.equal(scope.previousManifestSha256,hash(bytes));
    assert.equal(scope.previousManifestFingerprint,first.fingerprint);
    assert.equal(scope.newManifestFingerprint,second.fingerprint);
    assert.deepEqual(scope.excludedKeys,[...firstKeys].sort());
    assert.deepEqual(scope.eligibleKeys,secondKeys);
    assert.deepEqual(scope.selectedKeys,secondKeys);
    assert.throws(()=>buildClosedScope(first,pool,previous),/first eligible/);
    await assert.rejects(create(5,'undersized',previous),/Insufficient precommitted eligible closed scenarios: 4 < 5/);
    await assert.rejects(readClosedExclusion(path,hash('wrong bytes')),/SHA256 mismatch/);
    const altered=structuredClone(first);altered.assignments[0].firstSeat=altered.assignments[0].firstSeat===1?2:1;
    const changed=Buffer.from(canonicalEvaluationJSON(altered)+'\n');
    await writeFile(path,changed);
    await assert.rejects(readClosedExclusion(path,hash(changed)),/schema\/fingerprint invalid/);
    await writeFile(path,JSON.stringify({schema:'techlab-pilot-plan/v1'}));
    await assert.rejects(readClosedExclusion(path,hash(JSON.stringify({schema:'techlab-pilot-plan/v1'}))),/schema\/fingerprint invalid/);
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('fresh-v1 eight fixed cross-pairs plus pilot pass real setup in both seat permutations, before any game',async()=>{
  const fresh=await loadEvaluationPool('fresh-v1'),original=await loadEvaluationPool();
  assert.deepEqual(fresh.exclusions,[]);
  assert.equal(fresh.poolId,'fresh-v1');
  assert.notEqual(fresh.poolFingerprint,original.poolFingerprint);
  const cases=fresh.cases.filter(c=>c.purpose==='closed'),old=original.cases.filter(c=>c.purpose==='closed').map(c=>evaluationScenarioKey(c.description));
  assert.deepEqual(cases.map(c=>c.description.id),['fresh-tyr-sm-a','fresh-ec-nec-a','fresh-tyr-sm-b','fresh-ec-nec-b','fresh-tyr-sm-c','fresh-ec-nec-c','fresh-tyr-sm-d','fresh-ec-nec-d']);
  assert.equal(new Set(cases.map(c=>c.description.layout.id)).size,8);
  assert.ok(cases.every(c=>!old.includes(evaluationScenarioKey(c.description))));
  assert.equal(new Set(cases.map(c=>evaluationScenarioKey(c.description))).size,8);
  for(const c of fresh.cases){
    assert.equal(c.preflight?.length,2);
    for(const proof of c.preflight!){
      assert.deepEqual(proof.dispositions,[c.runtime.seats[proof.swap?2:1].disposition,c.runtime.seats[proof.swap?1:2].disposition]);
      assert.equal(proof.layoutId,c.description.layout.id);
      assert.equal(proof.rolloff,true);
      assert.equal(proof.deployed,true);
      assert.equal(proof.exactReplay,true);
      assert.ok(proof.commands>=12);
    }
    assert.deepEqual(c.preflight!.map(p=>p.swap),[false,true]);
  }
  const pilot=fresh.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),parentGameIds:c.description.parentGameIds,
    gameScores:[1,1,0,0] as const,resultsFingerprint:artifactFingerprint('fixture '+c.description.id)}));
  const lineage={training:{parentGameIds:['fixture-train'],scenarioKeys:[artifactFingerprint('training')]},validation:{parentGameIds:['fixture-val'],scenarioKeys:[artifactFingerprint('validation')]}};
  const model={candidate:{sha256:artifactFingerprint('test candidate')} as LoadedAnyPracticeModel,id:'fixture',search:false};
  const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000};
  const criterion={targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
  await assert.rejects(createClosedPlan(fresh,pilot,lineage,model,budget,criterion,artifactFingerprint('test correctness'),'missing-prior'),/requires both disclosed/);
});

test('multi-prior scope unions all disclosed keys, binds pool+manifest and rejects duplicates or undersized series',async()=>{
  const pool=await loadEvaluationPool(),tmp=await mkdtemp(join(tmpdir(),'techlab-eval-multi-'));
  try{
    const H=artifactFingerprint,pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),
      parentGameIds:c.description.parentGameIds,gameScores:[1,1,0,0] as const,resultsFingerprint:H(c.description.id)}));
    const lineage={training:{parentGameIds:['t'],scenarioKeys:[H('t')]},validation:{parentGameIds:['v'],scenarioKeys:[H('v')]}};
    const model={candidate:{sha256:H('fixture model')} as LoadedAnyPracticeModel,id:'fixture',search:false};
    const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000},criterion={targetEffect:.30,minimumScenarios:2,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
    const create=(minimumScenarios:number,id:string,previous?:Awaited<ReturnType<typeof readClosedExclusion>>[])=>createClosedPlan(pool,pilot,lineage,model,budget,{...criterion,minimumScenarios},H('correctness'),id,previous);
    const first=await create(2,'first'),aPath=join(tmp,'a.json'),aBytes=Buffer.from(canonicalEvaluationJSON(first)+'\n');
    await writeFile(aPath,aBytes);const a=await readClosedExclusion(aPath,H(aBytes));
    const second=await create(2,'second',[a]),bPath=join(tmp,'b.json'),bBytes=Buffer.from(canonicalEvaluationJSON(second)+'\n');
    await writeFile(bPath,bBytes);const b=await readClosedExclusion(bPath,H(bBytes));
    const third=await create(4,'third',[a,b]),scope=buildMultiClosedScope(third,pool,[b,a]);
    assert.deepEqual(scope,buildMultiClosedScope(third,pool,[a,b]));
    assert.equal(scope.poolFingerprint,pool.poolFingerprint);
    assert.equal(scope.newManifestFingerprint,third.fingerprint);
    assert.equal(scope.previousManifests.length,2);
    assert.deepEqual(scope.excludedKeys,[...first.scenarios,...second.scenarios].map(evaluationScenarioKey).sort());
    assert.equal(scope.orderedPoolKeys.length,8);
    assert.equal(scope.selectedKeys.length,4);
    assert.ok(scope.selectedKeys.every(k=>!scope.excludedKeys.includes(k)));
    await assert.rejects(create(4,'duplicate',[a,a]),/Duplicate previous closed/);
    await assert.rejects(create(5,'undersized',[a,b]),/Insufficient precommitted eligible closed scenarios: 4 < 5/);
    assert.throws(()=>buildMultiClosedScope(first,pool,[a,b]),/first eligible/);
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('unknown training scenario lineage fails closed unless pinned source metadata is supplied',async()=>{
  const tmp=await mkdtemp(join(tmpdir(),'techlab-eval-unknown-'));
  try{
    const path=join(tmp,'split.json'),split=createPracticeSplitManifest([{
      parentGameId:'fixture-parent',scenarioId:'unknown-future-scenario',split:'train'}]);
    writePracticeSplitManifest(path,split);
    await assert.rejects(trainingLineageFromSplit(path),/Unknown training scenario lineage/);
    await writeFile(join(tmp,'training-lineage.json'),JSON.stringify({schema:'practice-training-lineage-v1',splitManifestSha256:artifactFingerprint('wrong split'),scenarios:[]}));
    await assert.rejects(trainingLineageFromSplit(path),/sidecar incompatible/);
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('actual archived diversity source proof verifies parent IDs/roster/layout/mission keys and blocks false provenance',async(t)=>{
  const source='.practice-artifacts/diversity-v4/';
  if(!existsSync(source+'training-lineage.json')||!existsSync(source+'split.json')){t.skip('Historical training artifacts not present');return;}
  const tmp=await mkdtemp(join(tmpdir(),'techlab-eval-diversity-proof-'));
  try{
    const verified=await trainingLineageFromSplit(source+'split.json');
    assert.equal(verified.training.scenarioKeys.length,2);
    assert.equal(verified.validation.scenarioKeys.length,2);
    assert.equal(verified.training.parentGameIds.length,3);
    assert.equal(verified.validation.parentGameIds.length,3);
    const saved=JSON.parse(await readFile(source+'training-lineage.json','utf8'));
    const path=join(tmp,'split.json');
    await writeFile(path,await readFile(source+'split.json'));
    const sidecar=join(tmp,'training-lineage.json');
    const corrupt=structuredClone(saved);corrupt.scenarios[0].sourcePreflightSha256=artifactFingerprint('tampered proof');
    await writeFile(sidecar,JSON.stringify(corrupt));
    await assert.rejects(trainingLineageFromSplit(path),/source artifact SHA256 mismatch/);
    const falseSplit=createPracticeSplitManifest([{parentGameId:'invented-parent',scenarioId:saved.scenarios[0].scenarioId,split:'train'}]);
    writePracticeSplitManifest(join(tmp,'false-split.json'),falseSplit);
    await writeFile(sidecar,JSON.stringify({...saved,splitManifestSha256:falseSplit.sha256}));
    await assert.rejects(trainingLineageFromSplit(join(tmp,'false-split.json')),/parent absent from pinned diversity source/);
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('deterministic role descriptor admits only pinned design lineage, rejects search and learned-residual scope',async()=>{
  const pool=await loadEvaluationPool();const H=artifactFingerprint,rulesVersion=pool.rulesVersion;
  const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:[H('train-scenario')]},validation:{parentGameIds:['fixture-v'],scenarioKeys:[H('valid-scenario')]}};
  const splitManifestSha256=H('fixture split'),strategySha256=H('fixture strategy');
  const evidence={schema:'techlab-role-design-evidence/v1',kind:'deterministic-role-policy-design-not-trained-model',rulesVersion,
    allocation:'role-aware-candidate',splitManifestSha256,strategySha256,lineage:{...lineage,splitManifestSha256},closedInputsRead:false,matchOutcomesRead:false,modelFittingPerformed:false};
  const bytes=Buffer.from(canonicalEvaluationJSON(evidence)+'\n');
  const role:PracticeRolePolicy={version:'practice-role-policy-v1',featureVersion:'practice-role-allocation-v1',rulesVersion,splitManifestSha256,
    designEvidenceSha256:H(bytes),strategySha256,allocation:'role-aware-candidate',sha256:H('fixture role descriptor')};
  assert.doesNotThrow(()=>verifyRoleDesignEvidence(bytes,role,lineage));
  assert.throws(()=>verifyRoleDesignEvidence(Buffer.from('changed'),role,lineage),/SHA256 mismatch/);
  assert.throws(()=>verifyRoleDesignEvidence(bytes,role,{...lineage,training:{...lineage.training,parentGameIds:['not-pinned']}}),/incompatible/);
  const leaked=Buffer.from(canonicalEvaluationJSON({...evidence,closedInputsRead:true}));
  assert.throws(()=>verifyRoleDesignEvidence(leaked,{...role,designEvidenceSha256:H(leaked)},lineage),/incompatible/);
  const pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),parentGameIds:c.description.parentGameIds,
    gameScores:[1,1,0,0] as const,resultsFingerprint:H(c.description.id)}));
  const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000},criterion={targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
  await assert.rejects(createClosedPlan(pool,pilot,lineage,{candidate:role,id:'fixture-role',search:true},budget,criterion,H('correctness'),'fixture-search'),/does not accept search/);
});

test('role mode audit binds actual disclosed setup/game decisions to accepted engine tape; rejects changed mode/residual/sequence',async()=>{
  const base=await loadPracticeScenario(),H=artifactFingerprint;
  // Disclosed training-side source only, never a fresh holdout. Stop after a
  // bounded prefix; this is not a completed game or strength evidence.
  const role:PracticeRolePolicy={version:'practice-role-policy-v1',featureVersion:'practice-role-allocation-v1',rulesVersion:base.config.rulesVersion,
    splitManifestSha256:H('fixture split'),designEvidenceSha256:H('fixture evidence'),strategySha256:H('fixture strategy'),allocation:'role-aware-candidate',sha256:H('fixture role')};
  const run=await runPracticeGame(base,{seed:52731,maxCommands:20,maxGameMs:90000,
    policies:{1:{model:role,budgetMs:3000,maxSimulations:256,plannerSeed:111},2:{budgetMs:3000,maxSimulations:256,plannerSeed:222}}});
  assert.equal(run.illegal,0,run.failure);assert.equal(run.decisions.length,20);
  const pool=await loadEvaluationPool(),pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),parentGameIds:c.description.parentGameIds,
    gameScores:[1,1,0,0] as const,resultsFingerprint:H(c.description.id)}));
  const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:[H('training')]},validation:{parentGameIds:['fixture-v'],scenarioKeys:[H('validation')]}};
  const manifest=await createClosedPlan(pool,pilot,lineage,{candidate:role,id:'fixture-role',search:false},
    {decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000},
    {targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25},H('correctness'),'fixture-audit');
  const assignment=manifest.assignments.find(x=>x.candidateSeat===1)!;
  const count={candidate:run.decisions.filter(d=>d.seat===1).length,incumbent:run.decisions.filter(d=>d.seat===2).length,illegal:0};
  assert.ok(count.candidate>0&&count.incumbent>0);
  const audit=makeRoleDecisionAudit(run,1,role.sha256);
  assert.equal(audit.candidateRoleDecisions,count.candidate);
  assert.equal(audit.incumbentLegacyDecisions,count.incumbent);
  assert.equal(checkRoleDecisionAudit(audit,assignment,run.tape,count),undefined);
  assert.throws(()=>checkRoleDecisionAudit({...audit,candidateRoleDecisions:0},assignment,run.tape,count),/fingerprint\/count mismatch/);
  const flipped=structuredClone(run.decisions);flipped.find(d=>d.seat===1)!.roleAllocationUsed='legacy';
  assert.equal(checkRoleDecisionAudit(makeRoleDecisionAudit({decisions:flipped},1,role.sha256),assignment,run.tape,count),'Role decision mode/residual mismatch');
  const residual=structuredClone(run.decisions);residual[0].intentScored=true;
  assert.equal(checkRoleDecisionAudit(makeRoleDecisionAudit({decisions:residual},1,role.sha256),assignment,run.tape,count),'Role decision mode/residual mismatch');
  const changed=structuredClone(run.decisions);changed[0].version++;
  assert.throws(()=>checkRoleDecisionAudit(makeRoleDecisionAudit({decisions:changed},1,role.sha256),assignment,run.tape,count),/command sequence mismatch/);
});

test('historical pinned role design verifies source lineage but loads only on its exact strategy source',async(t)=>{
  const path='.practice-artifacts/role-policy-v1/candidate.json',dir='.practice-artifacts/role-design-v1/';
  if(!existsSync(path)||!existsSync(dir+'split.json')){t.skip('historical role design artifacts not present');return;}
  const rules=(await loadPracticeScenario()).config.rulesVersion;
  const artifactBytes=await readFile(path),artifactSha=artifactFingerprint(artifactBytes);
  assert.equal(artifactSha,'7123e27ffa623c29e1c05f4efb7b7062b93e4a842150d2d3d994a504fb36c549');
  // This is immutable historical metadata, not a loaded/usable model.
  const historical={...JSON.parse(artifactBytes.toString('utf8')),sha256:artifactSha} as PracticeRolePolicy;
  assert.equal(historical.strategySha256,'8ebf50589f1a43707132c905ef86cd33b8aaac3cb4fa8db9d18be233e3bf5383');
  assert.equal(historical.rulesVersion,rules);
  assert.ok(isPracticeRolePolicy(historical));
  const lineage=await trainingLineageFromSplit(dir+'split.json');
  assert.equal(lineage.splitManifestSha256,historical.splitManifestSha256);
  verifyRoleDesignEvidence(await readFile(dir+'design-evidence.json'),historical,lineage);
  assert.equal(lineage.training.parentGameIds.length,11);
  assert.equal(lineage.validation.parentGameIds.length,9);
  assert.ok(!('weights' in historical));
  const currentStrategySha=artifactFingerprint(await readFile('apps/server/practice/strategy.ts'));
  if(currentStrategySha!==historical.strategySha256){
    await assert.rejects(readCandidate(path,artifactSha,rules),/incompatible role strategy source/);
    t.diagnostic('Historical role artifact correctly rejected by changed strategy source; no rebinding');
  }else{
    const loaded=await readCandidate(path,artifactSha,rules);
    assert.deepEqual(loaded,historical);
  }
});

test('role execution seal copies exact policy/design evidence and recheck rejects changed bytes before any game',async()=>{
  const pool=await loadEvaluationPool(),tmp=await mkdtemp(join(tmpdir(),'techlab-eval-role-seal-'));
  try{
    const H=artifactFingerprint,rulesVersion=pool.rulesVersion,splitManifestSha256=H('fixture split');
    const strategySha256=H(await readFile('apps/server/practice/strategy.ts'));
    const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:[H('train')]},validation:{parentGameIds:['fixture-v'],scenarioKeys:[H('valid')]}};
    const evidenceBytes=Buffer.from(canonicalEvaluationJSON({schema:'techlab-role-design-evidence/v1',kind:'deterministic-role-policy-design-not-trained-model',
      rulesVersion,allocation:'role-aware-candidate',splitManifestSha256,strategySha256,lineage:{...lineage,splitManifestSha256},
      closedInputsRead:false,matchOutcomesRead:false,modelFittingPerformed:false})+'\n');
    const roleBytes=Buffer.from(canonicalEvaluationJSON({version:'practice-role-policy-v1',featureVersion:'practice-role-allocation-v1',rulesVersion,allocation:'role-aware-candidate',
      splitManifestSha256,designEvidenceSha256:H(evidenceBytes),strategySha256})+'\n');
    const roleFile=join(tmp,'input-role.json');await writeFile(roleFile,roleBytes);
    const role=await readCandidate(roleFile,H(roleBytes),rulesVersion);
    assert.ok(isPracticeRolePolicy(role));
    const pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),parentGameIds:c.description.parentGameIds,
      gameScores:[1,1,0,0] as const,resultsFingerprint:H(c.description.id)}));
    const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000};
    const manifest=await createClosedPlan(pool,pilot,lineage,{candidate:role,id:'role-fixture',search:false},budget,
      {targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25},H('fixture correctness'),'fixture-no-game');
    // Deliberately absent runtime cases permit the sealing contract to run
    // while guaranteeing no game or decision is executed.
    const unavailable={...pool,cases:[]},out=join(tmp,'sealed');
    await assert.rejects(runSealedSeries(manifest,unavailable,{outDir:out,budget,candidateModel:role,candidateArtifactBytes:roleBytes,roleDesignEvidenceBytes:evidenceBytes}),/Precommitted scenario missing/);
    const execution=JSON.parse(await readFile(join(out,'execution.json'),'utf8'));
    assert.equal(execution.candidatePolicy,'role-aware-heuristic');
    assert.equal(execution.rolePolicyArtifactSha256,H(roleBytes));
    assert.equal(execution.roleDesignEvidenceSha256,H(evidenceBytes));
    assert.ok((await readFile(join(out,'role-policy.json'))).equals(roleBytes));
    assert.ok((await readFile(join(out,'role-design-evidence.json'))).equals(evidenceBytes));
    assert.ok(!existsSync(join(out,'games')));
    await writeFile(join(out,'role-policy.json'),Buffer.from('altered descriptor'));
    await assert.rejects(recheckClosedRun(out,unavailable),/model checksum mismatch/);
    await writeFile(join(out,'role-policy.json'),roleBytes);
    await writeFile(join(out,'role-design-evidence.json'),Buffer.from('altered evidence'));
    await assert.rejects(recheckClosedRun(out,unavailable),/Role design evidence SHA256 mismatch/);
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('fresh-v2 preserves frozen eight-case pool but requires all three prior manifests and only untouched four keys',async(t)=>{
  const pool=await loadEvaluationPool('fresh-v2');
  assert.equal(pool.poolId,'fresh-v2');
  assert.deepEqual(pool.exclusions,[]);
  assert.equal(pool.cases.filter(c=>c.purpose==='closed').length,8);
  assert.equal(pool.cases.flatMap(c=>c.preflight??[]).length,20);
  assert.ok(pool.cases.every(c=>c.preflight?.every(p=>p.exactReplay&&p.deployed)));
  const H=artifactFingerprint,pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),
    parentGameIds:c.description.parentGameIds,gameScores:[1,1,0,0] as const,resultsFingerprint:H('synthetic plan only '+c.description.id)}));
  const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:[H('train')]},validation:{parentGameIds:['fixture-v'],scenarioKeys:[H('valid')]}};
  const artifact={candidate:{sha256:H('synthetic candidate')} as LoadedAnyPracticeModel,id:'fixture',search:false};
  const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000},criterion={targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
  const create=(selectedPool:typeof pool,min:number,previous?:Awaited<ReturnType<typeof readClosedExclusion>>[])=>createClosedPlan(selectedPool,pilot,lineage,artifact,budget,{...criterion,minimumScenarios:min},H('fixture correctness'),'fixture-not-a-run',previous);
  await assert.rejects(create(pool,4),/requires all three disclosed/);
  // Historical manifests are source-only metadata. Test optional on a
  // checkout where the independent evidence library is not installed.
  const sources=[
    ['.practice-artifacts/closed-v1/manifest.json','830192d25362f6f78828a833ec5d02ad8f420a7e30e82b664913fa87a9eca999'],
    ['.practice-artifacts/closed-v3/manifest.json','87eb8c7a5a0a9609ddfd20166eaa1146db5f8cf6052cd895e99186febb3b9850'],
    ['.practice-artifacts/closed-role-v1/manifest.json','3b18f7db8638ec2e819c49976c5e2f6eb7f69f692ecde055d72968799912cb1c'],
  ];
  if(!sources.every(([path])=>existsSync(path))){t.diagnostic('Historical manifests not present; mandatory absence/preflight assertions passed');return;}
  const priors=await Promise.all(sources.map(([path,sha])=>readClosedExclusion(path,sha)));
  await assert.rejects(create(pool,4,priors.slice(0,2)),/requires all three disclosed/);
  await assert.rejects(create(pool,4,[priors[0],priors[1],priors[1]]),/Duplicate previous closed/);
  const manifest=await create(pool,4,priors),scope=buildMultiClosedScope(manifest,pool,[...priors].reverse());
  assert.deepEqual(scope,buildMultiClosedScope(manifest,pool,priors));
  assert.equal(scope.poolId,'fresh-v2');
  assert.equal(scope.previousManifests.length,3);
  assert.equal(scope.excludedKeys.length,12);
  assert.equal(scope.orderedPoolKeys.length,8);
  assert.equal(scope.eligibleKeys.length,4);
  assert.equal(scope.selectedKeys.length,4);
  assert.ok(scope.selectedKeys.every(k=>!scope.excludedKeys.includes(k)));
  assert.deepEqual(manifest.scenarios.map(s=>s.id),['fresh-tyr-sm-c','fresh-ec-nec-c','fresh-tyr-sm-d','fresh-ec-nec-d']);
  assert.equal(manifest.assignments.length,16);
  await assert.rejects(create(pool,5,priors),/Insufficient precommitted eligible closed scenarios: 4 < 5/);
  const drift={...pool,cases:pool.cases.map(c=>c.description.id==='fresh-tyr-sm-a'?{...c,description:{...c.description,layout:{...c.description.layout,fingerprint:H('changed disclosed geometry')}}}:c)};
  await assert.rejects(create(drift,4,priors),/eligible identities drift/);
  // The previous frozen version still requires precisely its original two
  // manifests. Nothing in fresh-v2 changes historical fresh-v1 admission.
  const v1=await loadEvaluationPool('fresh-v1');
  await assert.rejects(create(v1,4,priors),/fresh-v1 requires both disclosed/);
  const v1Plan=await create(v1,4,priors.slice(0,2));
  assert.deepEqual(v1Plan.scenarios.map(s=>s.id),['fresh-tyr-sm-a','fresh-ec-nec-a','fresh-tyr-sm-b','fresh-ec-nec-b']);
  assert.notEqual(v1.poolFingerprint,pool.poolFingerprint);
});

test('source-only lineage binds newly disclosed role-onpolicy parents to exact original scenario and setup proofs',async(t)=>{
  const source='.practice-artifacts/diversity-v4/',onpolicy='.practice-artifacts/role-onpolicy-v1-run/';
  if(!existsSync(source+'training-lineage.json')||!existsSync(onpolicy+'plan.json')||!existsSync(onpolicy+'preflight.json')){t.skip('Archived source proofs not present');return;}
  const tmp=await mkdtemp(join(tmpdir(),'techlab-eval-role-onpolicy-proof-'));
  try{
    const former=JSON.parse(await readFile(source+'training-lineage.json','utf8')),
      originalPlan=JSON.parse(await readFile(source+'plan.json','utf8')),
      addedPlan=JSON.parse(await readFile(onpolicy+'plan.json','utf8'));
    const H=artifactFingerprint;
    const ref={sourcePlanPath:onpolicy+'plan.json',sourcePlanSha256:H(await readFile(onpolicy+'plan.json')),
      sourcePreflightPath:onpolicy+'preflight.json',sourcePreflightSha256:H(await readFile(onpolicy+'preflight.json'))};
    const entries=[...originalPlan.assignments,...addedPlan.assignments].map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split}));
    const split=createPracticeSplitManifest(entries);const p=join(tmp,'split.json'),sidecar=join(tmp,'training-lineage.json');
    writePracticeSplitManifest(p,split);
    const lineage={...former,splitManifestSha256:split.sha256,scenarios:former.scenarios.map(x=>({...x,roleOnpolicy:ref}))};
    await writeFile(sidecar,JSON.stringify(lineage));
    const verified=await trainingLineageFromSplit(p);
    assert.equal(verified.training.parentGameIds.length,6);assert.equal(verified.validation.parentGameIds.length,6);
    assert.equal(verified.training.scenarioKeys.length,2);assert.equal(verified.validation.scenarioKeys.length,2);
    await writeFile(sidecar,JSON.stringify({...former,splitManifestSha256:split.sha256}));
    await assert.rejects(trainingLineageFromSplit(p),/parent absent from pinned diversity source/);
    await writeFile(sidecar,JSON.stringify({...lineage,scenarios:lineage.scenarios.map(x=>({...x,roleOnpolicy:{...ref,sourcePreflightSha256:H('tamper')}}))}));
    await assert.rejects(trainingLineageFromSplit(p),/source artifact SHA256 mismatch/);
    const invented=createPracticeSplitManifest([...entries,{parentGameId:'invented-onpolicy',scenarioId:entries[0].scenarioId,split:'train'}]);
    const inventedPath=join(tmp,'invented-split.json');
    writePracticeSplitManifest(inventedPath,invented);
    await writeFile(sidecar,JSON.stringify({...lineage,splitManifestSha256:invented.sha256}));
    await assert.rejects(trainingLineageFromSplit(inventedPath),/parent absent from pinned diversity source/);
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('fresh-v3 seals eight new pregame-only keys across six faction pairs, exact four prior manifests, fixed capacity and no lineage overlap',async(t)=>{
  const pool=await loadEvaluationPool('fresh-v3');
  assert.equal(pool.poolId,'fresh-v3');assert.deepEqual(pool.exclusions,[]);
  const closed=pool.cases.filter(c=>c.purpose==='closed'),keys=closed.map(c=>evaluationScenarioKey(c.description));
  assert.equal(closed.length,8);assert.equal(new Set(keys).size,8);
  assert.equal(new Set(closed.map(c=>c.description.rosters.map(r=>r.faction).sort().join('/'))).size,6);
  assert.equal(new Set(closed.map(c=>c.description.layout.id)).size,8);
  assert.equal(pool.cases.flatMap(c=>c.preflight??[]).length,20);
  assert.ok(pool.cases.every(c=>c.preflight?.every(p=>p.exactReplay&&p.deployed&&p.rolloff&&p.commands===14)));
  const H=artifactFingerprint,pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),
    parentGameIds:c.description.parentGameIds,gameScores:[1,1,0,0] as const,resultsFingerprint:H('synthetic plan only '+c.description.id)}));
  const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:[H('train')]},validation:{parentGameIds:['fixture-v'],scenarioKeys:[H('valid')]}};
  const artifact={candidate:{sha256:H('synthetic candidate')} as LoadedAnyPracticeModel,id:'fixture',search:false};
  const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000};
  const criterion={targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
  const create=(selectedPool:typeof pool,min:number,previous?:Awaited<ReturnType<typeof readClosedExclusion>>[],l=lineage)=>createClosedPlan(selectedPool,pilot,l,artifact,budget,{...criterion,minimumScenarios:min},H('fixture correctness'),'fixture-not-a-run',previous);
  await assert.rejects(create(pool,4),/fresh-v3 requires all four/);
  const sources=[
    ['.practice-artifacts/closed-v1/manifest.json','830192d25362f6f78828a833ec5d02ad8f420a7e30e82b664913fa87a9eca999'],
    ['.practice-artifacts/closed-v3/manifest.json','87eb8c7a5a0a9609ddfd20166eaa1146db5f8cf6052cd895e99186febb3b9850'],
    ['.practice-artifacts/closed-role-v1/manifest.json','3b18f7db8638ec2e819c49976c5e2f6eb7f69f692ecde055d72968799912cb1c'],
    ['.practice-artifacts/closed-legacy-v4-v1/manifest.json','e982d34fae2e4597bb6914c18d0897673dfa28e92f8c208a3ac616ea49505f76'],
  ];
  if(!sources.every(([path])=>existsSync(path))){t.diagnostic('Historical manifests not installed; independent source setup and required-absence control passed');return;}
  const priors=await Promise.all(sources.map(([path,sha])=>readClosedExclusion(path,sha)));
  await assert.rejects(create(pool,4,priors.slice(0,3)),/fresh-v3 requires all four/);
  await assert.rejects(create(pool,4,[priors[0],priors[1],priors[2],priors[2]]),/Duplicate previous closed/);
  const manifest=await create(pool,4,priors),scope=buildMultiClosedScope(manifest,pool,[...priors].reverse());
  assert.deepEqual(scope,buildMultiClosedScope(manifest,pool,priors));
  assert.equal(scope.excludedKeys.length,16);assert.deepEqual(scope.eligibleKeys,keys);
  assert.deepEqual(scope.selectedKeys,keys.slice(0,4));assert.equal(manifest.assignments.length,16);
  assert.ok(keys.every(k=>!scope.excludedKeys.includes(k)&&!pilot.some(p=>p.scenarioKey===k)));
  assert.equal((await create(pool,8,priors)).assignments.length,32);
  await assert.rejects(create(pool,9,priors),/Insufficient precommitted eligible closed scenarios: 8 < 9/);
  await assert.rejects(create(pool,4,priors,{...lineage,training:{...lineage.training,scenarioKeys:[keys[7]]}}),/actual training\/validation lineage/);
  const drift={...pool,cases:pool.cases.map(c=>c.description.id===closed[7].description.id?{...c,description:{...c.description,layout:{...c.description.layout,fingerprint:H('changed geometry')}}}:c)};
  await assert.rejects(create(drift,4,priors),/source identities\/setup drift/);
  const missing={...pool,cases:pool.cases.filter(c=>c.description.id!==closed[7].description.id)};
  await assert.rejects(create(missing,4,priors),/source identities\/setup drift/);
  for(const split of ['.practice-artifacts/legacy-intent-v4/split.json','.practice-artifacts/legacy-intent-v4-onpolicy/split.json']){
    if(!existsSync(split))continue;
    const actual=await trainingLineageFromSplit(split);
    assert.ok(keys.every(k=>![...actual.training.scenarioKeys,...actual.validation.scenarioKeys].includes(k)));
    assert.equal(new Set([...actual.training.scenarioKeys,...actual.validation.scenarioKeys]).size,5);
  }
  const prospective=['79c679af8eff5e5b9797b534477b8ca4779604fb38c65c7870ced45d10b9b21a','51628a92e218f1e4760b2272ce682d996b8fd3f51d401aaa8287c2af4ce6a9b1','84ff802a275172aa24871bfc3ff2dbdaee480f742faef07cb1001320242a49df','fcdeb319b4edd9ad7394dfa15bf4479e0e7477f815dda6b5cda617c55e211487'];
  assert.ok(keys.every(k=>!prospective.includes(k)));
});

test('fresh-v4 requires exact fifth closed manifest and permits only four still-untouched ordered keys',async(t)=>{
  const pool=await loadEvaluationPool('fresh-v4');
  assert.equal(pool.poolId,'fresh-v4');assert.deepEqual(pool.exclusions,[]);
  const closed=pool.cases.filter(c=>c.purpose==='closed'),keys=closed.map(c=>evaluationScenarioKey(c.description));
  assert.equal(closed.length,8);assert.equal(pool.cases.flatMap(c=>c.preflight??[]).length,20);
  assert.ok(pool.cases.every(c=>c.preflight?.every(p=>p.exactReplay&&p.deployed&&p.rolloff&&p.commands===14)));
  const H=artifactFingerprint,pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),
    parentGameIds:c.description.parentGameIds,gameScores:[1,1,0,0] as const,resultsFingerprint:H('synthetic plan only '+c.description.id)}));
  const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:['79c679af8eff5e5b9797b534477b8ca4779604fb38c65c7870ced45d10b9b21a','51628a92e218f1e4760b2272ce682d996b8fd3f51d401aaa8287c2af4ce6a9b1']},validation:{parentGameIds:['fixture-v'],scenarioKeys:['84ff802a275172aa24871bfc3ff2dbdaee480f742faef07cb1001320242a49df','fcdeb319b4edd9ad7394dfa15bf4479e0e7477f815dda6b5cda617c55e211487']}};
  const artifact={candidate:{sha256:H('synthetic candidate')} as LoadedAnyPracticeModel,id:'fixture',search:false};
  const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000};
  const criterion={targetEffect:.30,minimumScenarios:4,bootstrapSamples:4000,bootstrapSeed:1,p95DecisionMs:2700,maxFallbackRate:.25};
  const create=(selectedPool:typeof pool,min:number,previous?:Awaited<ReturnType<typeof readClosedExclusion>>[],l=lineage)=>createClosedPlan(selectedPool,pilot,l,artifact,budget,{...criterion,minimumScenarios:min},H('fixture correctness'),'fixture-not-a-run',previous);
  await assert.rejects(create(pool,4),/fresh-v4 requires all five/);
  const sources=[
    ['.practice-artifacts/closed-v1/manifest.json','830192d25362f6f78828a833ec5d02ad8f420a7e30e82b664913fa87a9eca999'],
    ['.practice-artifacts/closed-v3/manifest.json','87eb8c7a5a0a9609ddfd20166eaa1146db5f8cf6052cd895e99186febb3b9850'],
    ['.practice-artifacts/closed-role-v1/manifest.json','3b18f7db8638ec2e819c49976c5e2f6eb7f69f692ecde055d72968799912cb1c'],
    ['.practice-artifacts/closed-legacy-v4-v1/manifest.json','e982d34fae2e4597bb6914c18d0897673dfa28e92f8c208a3ac616ea49505f76'],
    ['.practice-artifacts/closed-legacy-v4-fresh-v3/manifest.json','76df9de23f15a28295f456ef39043ea726d54c492323803698817d8f8ac6844a'],
  ];
  if(!sources.every(([path])=>existsSync(path))){t.diagnostic('Historical manifests not installed; independent source setup and required-absence control passed');return;}
  const priors=await Promise.all(sources.map(([path,sha])=>readClosedExclusion(path,sha)));
  await assert.rejects(create(pool,4,priors.slice(0,4)),/fresh-v4 requires all five/);
  await assert.rejects(create(pool,4,[...priors.slice(0,4),priors[3]]),/Duplicate previous closed/);
  const plan=await create(pool,4,priors),scope=buildMultiClosedScope(plan,pool,[...priors].reverse());
  assert.deepEqual(scope,buildMultiClosedScope(plan,pool,priors));
  assert.equal(scope.excludedKeys.length,20);assert.equal(scope.orderedPoolKeys.length,8);
  assert.deepEqual(scope.eligibleKeys,keys.slice(4));assert.deepEqual(scope.selectedKeys,keys.slice(4));
  assert.equal(plan.assignments.length,16);assert.ok(keys.slice(0,4).every(k=>scope.excludedKeys.includes(k)));
  assert.ok(keys.slice(4).every(k=>![...scope.excludedKeys,...lineage.training.scenarioKeys,...lineage.validation.scenarioKeys,...pilot.map(p=>p.scenarioKey)].includes(k)));
  await assert.rejects(create(pool,5,priors),/Insufficient precommitted eligible closed scenarios: 4 < 5/);
  await assert.rejects(create(pool,4,priors,{...lineage,training:{...lineage.training,scenarioKeys:[keys[7]]}}),/actual training\/validation lineage/);
  const drift={...pool,cases:pool.cases.map(c=>c.description.id===closed[0].description.id?{...c,description:{...c.description,layout:{...c.description.layout,fingerprint:H('changed disclosed geometry')}}}:c)};
  await assert.rejects(create(drift,4,priors),/source identities\/setup drift/);
  const missing={...pool,cases:pool.cases.filter(c=>c.description.id!==closed[7].description.id)};
  await assert.rejects(create(missing,4,priors),/source identities\/setup drift/);
  // Legacy fresh-v3 semantics remain exact and require precisely four.
  const v3={...pool,poolId:'fresh-v3' as const};
  await assert.rejects(create(v3,4,priors),/fresh-v3 requires all four/);
  assert.deepEqual((await create(v3,4,priors.slice(0,4))).scenarios.map(evaluationScenarioKey),keys.slice(0,4));
});

test('v2 attack-staging source-only lineage verifies real 8/8 parent split and eight exact setup orientations, rejects forged/reassigned provenance',async(t)=>{
  const input='.practice-artifacts/attack-staging-lineage-v2/',actualSource='.practice-artifacts/attack-staging-parents-v1/';
  if(!existsSync(input+'training-lineage.json')||!existsSync(actualSource+'preflight.json')){t.skip('Pinned attack-staging source artifacts not installed');return;}
  const sidecar=JSON.parse(await readFile(input+'training-lineage.json','utf8')),source=JSON.parse(await readFile(actualSource+'split.json','utf8'));
  const real=await trainingLineageFromSplit(input+'split.json');
  assert.equal(real.training.parentGameIds.length,8);assert.equal(real.validation.parentGameIds.length,8);
  assert.equal(new Set(real.training.scenarioKeys).size,4);assert.deepEqual([...real.training.scenarioKeys].sort(),[...real.validation.scenarioKeys].sort());
  assert.equal(real.splitManifestSha256,'01b9d05f7d2d85399303a1cdcbd8e4fc90c98078567aafe0524851abc406502a');
  const reserved=JSON.parse(await readFile('.practice-artifacts/reserved-scenario-keys-only-v3.json','utf8'));
  assert.ok(real.training.scenarioKeys.every(k=>!reserved.keys.includes(k)));
  const tmp=await mkdtemp(join(tmpdir(),'techlab-eval-attack-lineage-')),p=join(tmp,'split.json'),sc=join(tmp,'training-lineage.json');
  const write=async(parents:typeof source.parents,references=sidecar)=>{
    const split=createPracticeSplitManifest(parents);await rm(p,{force:true});writePracticeSplitManifest(p,split);
    await writeFile(sc,JSON.stringify({...references,splitManifestSha256:split.sha256}));
  };
  try{
    writePracticeSplitManifest(p,createPracticeSplitManifest(source.parents));
    await assert.rejects(trainingLineageFromSplit(p),/pinned training-lineage.json required/);
    await write(source.parents,{...sidecar,attackStaging:{...sidecar.attackStaging,sourcePlanSha256:artifactFingerprint('false')}});
    await assert.rejects(trainingLineageFromSplit(p),/exact pinned provenance/);
    const fakePlan=join(tmp,'plan.json');await writeFile(fakePlan,'{}');
    await write(source.parents,{...sidecar,attackStaging:{...sidecar.attackStaging,sourcePlanPath:fakePlan}});
    await assert.rejects(trainingLineageFromSplit(p),/artifact SHA256 mismatch/);
    await write(source.parents,{...sidecar,schema:'practice-training-lineage-v1'});
    await assert.rejects(trainingLineageFromSplit(p),/requires v2/);
    await write(source.parents.map((x:any,i:number)=>i===0?{...x,split:'validation'}:x));
    await assert.rejects(trainingLineageFromSplit(p),/exact pinned attack-staging source assignment/);
    await write(source.parents.map((x:any,i:number)=>i===0?{...x,scenarioId:'armageddon-small-catalogue-v1'}:x));
    await assert.rejects(trainingLineageFromSplit(p),/exact pinned attack-staging source assignment/);
    await write([{...source.parents[0],scenarioId:'armageddon-small-catalogue-v1'}]);
    await assert.rejects(trainingLineageFromSplit(p),/exact pinned attack-staging source assignment/);
    await write([...source.parents,{parentGameId:'attack-staging-v1-parent-999',scenarioId:source.parents[0].scenarioId,split:'train'}]);
    await assert.rejects(trainingLineageFromSplit(p),/exact pinned attack-staging source assignment/);
    await write(source.parents.filter((x:any,i:number)=>i===0||x.scenarioId!==source.parents[0].scenarioId).map((x:any,i:number)=>i===0?{...x,split:'closed'}:x));
    await assert.rejects(trainingLineageFromSplit(p),/may not contain closed parents/);
    // Keep the exact signed preflight bytes, but supply a corrupt first tape.
    // Self-asserting exactReplay is never sufficient.
    const preflight=join(tmp,'preflight.json');await writeFile(preflight,await readFile(actualSource+'preflight.json'));
    await writeFile(join(tmp,'setup-0-normal.json'),'{}');
    await write(source.parents,{...sidecar,attackStaging:{...sidecar.attackStaging,sourcePreflightPath:preflight}});
    await assert.rejects(trainingLineageFromSplit(p),/setup tape fingerprint mismatch/);
    // A combined candidate can preserve original V1 lineage and add exact
    // attack parents; the new source cannot introduce arbitrary parent IDs.
    const older='.practice-artifacts/legacy-intent-v4/split.json',olderSidecar='.practice-artifacts/legacy-intent-v4/training-lineage.json';
    if(existsSync(older)&&existsSync(olderSidecar)){
      const old=JSON.parse(await readFile(older,'utf8')),oldReference=JSON.parse(await readFile(olderSidecar,'utf8'));
      await write([...source.parents,...old.parents],{...sidecar,scenarios:oldReference.scenarios});
      const combined=await trainingLineageFromSplit(p);
      assert.equal(combined.training.parentGameIds.length,8+old.parents.filter((x:any)=>x.split==='train').length);
      assert.equal(combined.validation.parentGameIds.length,8+old.parents.filter((x:any)=>x.split==='validation').length);
      assert.equal(new Set([...combined.training.scenarioKeys,...combined.validation.scenarioKeys]).size,7);
    }
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('v2 deterministic design lineage combines exact historical24, attack16 and validation-only structural16 without score reads',async(t)=>{
  const path='.practice-artifacts/structural-design-lineage-v2/';
  if(!existsSync(path+'split.json')||!existsSync(path+'training-lineage.json')){t.skip('Pinned structural design source artifacts not installed');return;}
  const split=JSON.parse(await readFile(path+'split.json','utf8')),sidecar=JSON.parse(await readFile(path+'training-lineage.json','utf8'));
  const actual=await trainingLineageFromSplit(path+'split.json');
  assert.equal(actual.training.parentGameIds.length,20);assert.equal(actual.validation.parentGameIds.length,36);
  assert.equal(actual.splitManifestSha256,'7ee4b06cdf49140e5bae14e26130dd65d0b15894c7264d01008cbaa12fc6135c');
  assert.equal(actual.validation.parentGameIds.filter(p=>p.startsWith('soft-combat-v1-')).length,16);
  assert.ok(actual.training.parentGameIds.every(p=>!p.startsWith('soft-combat-v1-')));
  assert.equal(new Set([...actual.training.scenarioKeys,...actual.validation.scenarioKeys]).size,7);
  const reserved=JSON.parse(await readFile('.practice-artifacts/reserved-scenario-keys-only-v3.json','utf8'));
  assert.ok([...actual.training.scenarioKeys,...actual.validation.scenarioKeys].every(k=>!reserved.keys.includes(k)));
  const tmp=await mkdtemp(join(tmpdir(),'techlab-eval-structural-lineage-')),p=join(tmp,'split.json'),sc=join(tmp,'training-lineage.json');
  const write=async(parents:typeof split.parents,ref=sidecar)=>{
    const next=createPracticeSplitManifest(parents);await rm(p,{force:true});writePracticeSplitManifest(p,next);
    await writeFile(sc,JSON.stringify({...ref,splitManifestSha256:next.sha256}));
  };
  try{
    await write(split.parents,{...sidecar,structuralScreen:{...sidecar.structuralScreen,sourcePlanSha256:artifactFingerprint('false')}});
    await assert.rejects(trainingLineageFromSplit(p),/Structural-screen source reference missing exact pinned provenance/);
    await write(split.parents.filter((x:any)=>x.parentGameId!=='soft-combat-v1-0-0-1'));
    await assert.rejects(trainingLineageFromSplit(p),/requires all sixteen validation-only/);
    await write(split.parents.map((x:any)=>x.parentGameId==='soft-combat-v1-0-0-1'?{...x,split:'train'}:x));
    await assert.rejects(trainingLineageFromSplit(p),/requires all sixteen validation-only/);
    await write(split.parents.map((x:any)=>x.parentGameId==='soft-combat-v1-0-0-1'?{...x,scenarioId:'armageddon-small-catalogue-v1'}:x));
    await assert.rejects(trainingLineageFromSplit(p),/requires all sixteen validation-only/);
    const {structuralScreen,...noScreen}=sidecar;
    await write(split.parents,noScreen);
    await assert.rejects(trainingLineageFromSplit(p),/exact pinned attack-staging source assignment/);
    // Historical v1 behavior remains untouched and independently validated.
    const old=await trainingLineageFromSplit('.practice-artifacts/legacy-intent-v4-onpolicy/split.json');
    assert.equal(old.training.parentGameIds.length,12);assert.equal(old.validation.parentGameIds.length,12);
    assert.equal(old.splitManifestSha256,'1a38b1b92eb475121fb287f5984909073bf09ac67bcea45f0e25d15dd4e2cae9');
  }finally{await rm(tmp,{recursive:true,force:true});}
});

test('fresh-v5 exact all-15 source-only registry, 60 opening proofs, six prior manifests, full fixed admission size',async(t)=>{
  if(!existsSync('.practice-artifacts/fresh-v5-final-eligibility.json')){t.skip('Pinned future source artifacts not installed');return;}
  const pool=await loadEvaluationPool('fresh-v5'),closed=pool.cases.filter(c=>c.purpose==='closed'),keys=closed.map(c=>evaluationScenarioKey(c.description));
  assert.equal(closed.length,15);assert.equal(pool.cases.length,17);assert.deepEqual(pool.exclusions,[]);
  assert.equal(new Set(keys).size,15);assert.equal(new Set(closed.flatMap(c=>c.description.rosters.map(r=>r.faction))).size,6);
  assert.equal(new Set(closed.map(c=>c.description.mission.id)).size,9);
  assert.equal(closed.flatMap(c=>c.preflight??[]).length,60);
  assert.equal(closed.flatMap(c=>c.preflight??[]).reduce((n,p)=>n+p.commands,0),1504);
  assert.ok(closed.every(c=>c.preflight?.every(p=>p.first&&p.seed===c.description.openingSeeds?.[p.first]&&p.stoppedBeforeGameplay&&p.exactReplay)));
  const H=artifactFingerprint,pilot=pool.cases.filter(c=>c.purpose==='pilot').map(c=>({scenarioKey:evaluationScenarioKey(c.description),parentGameIds:c.description.parentGameIds,
    gameScores:[1,1,0,0] as const,resultsFingerprint:H('synthetic plan only '+c.description.id)}));
  const history=JSON.parse(await readFile('.practice-artifacts/forbidden-scenario-keys-only-v4.json','utf8')),
    curriculum=JSON.parse(await readFile('.practice-artifacts/contrast-curriculum-v1/plan.json','utf8'));
  const forbidden=new Set<string>([...history.keys,...curriculum.scenarioRows.map((r:any)=>r.scenarioKey)]);
  assert.equal(forbidden.size,41);assert.ok(keys.every(k=>!forbidden.has(k)));
  const lineage={training:{parentGameIds:['fixture-t'],scenarioKeys:curriculum.scenarioRows.slice(0,4).map((r:any)=>r.scenarioKey) as string[]},
    validation:{parentGameIds:['fixture-v'],scenarioKeys:curriculum.scenarioRows.slice(4).map((r:any)=>r.scenarioKey) as string[]}};
  const artifact={candidate:{sha256:H('synthetic candidate')} as LoadedAnyPracticeModel,id:'fixture',search:false};
  const budget={decisionMs:3000,maxSimulationsPerDecision:256,maxDecisionsPerGame:600,maxGameMs:180000};
  const criterion={targetEffect:.30,minimumScenarios:15,bootstrapSamples:10000,bootstrapSeed:72431,p95DecisionMs:2700,maxFallbackRate:.25};
  const create=(selectedPool:typeof pool,previous?:Awaited<ReturnType<typeof readClosedExclusion>>[],l=lineage,c=criterion,b=budget)=>
    createClosedPlan(selectedPool,pilot,l,artifact,b,c,H('fixture correctness'),'fixture-not-a-run',previous);
  const sources=[
    ['.practice-artifacts/closed-v1/manifest.json','830192d25362f6f78828a833ec5d02ad8f420a7e30e82b664913fa87a9eca999'],
    ['.practice-artifacts/closed-v3/manifest.json','87eb8c7a5a0a9609ddfd20166eaa1146db5f8cf6052cd895e99186febb3b9850'],
    ['.practice-artifacts/closed-role-v1/manifest.json','3b18f7db8638ec2e819c49976c5e2f6eb7f69f692ecde055d72968799912cb1c'],
    ['.practice-artifacts/closed-legacy-v4-v1/manifest.json','e982d34fae2e4597bb6914c18d0897673dfa28e92f8c208a3ac616ea49505f76'],
    ['.practice-artifacts/closed-legacy-v4-fresh-v3/manifest.json','76df9de23f15a28295f456ef39043ea726d54c492323803698817d8f8ac6844a'],
    ['.practice-artifacts/closed-target-aware-fresh-v4/manifest.json','7fdcb4821e3d86d8ebb7e663af98571713751935b18572954a5228a7d7bc3da5'],
  ];
  await assert.rejects(create(pool),/all six disclosed/);
  const priors=await Promise.all(sources.map(([path,sha])=>readClosedExclusion(path,sha)));
  await assert.rejects(create(pool,priors.slice(0,5)),/all six disclosed/);
  await assert.rejects(create(pool,[...priors.slice(0,5),priors[4]]),/Duplicate previous/);
  await assert.rejects(create(pool,priors,lineage,{...criterion,minimumScenarios:14}),/criterion\/budget pinned/);
  await assert.rejects(create(pool,priors,lineage,{...criterion,minimumScenarios:16}),/criterion\/budget pinned/);
  await assert.rejects(create(pool,priors,lineage,{...criterion,bootstrapSeed:1}),/criterion\/budget pinned/);
  await assert.rejects(create(pool,priors,lineage,criterion,{...budget,decisionMs:1000}),/criterion\/budget pinned/);
  await assert.rejects(createPilotPlan(pool,budget,'fixture-pilot',{targetEffect:.30,minimumScenarios:4}),/criterion\/budget pinned/);
  const pilotPlan=await createPilotPlan(pool,budget,'fixture-pilot',{targetEffect:.30,minimumScenarios:15});
  assert.equal(pilotPlan.assignments.length,8);
  const m=await create(pool,priors),scope=buildMultiClosedScope(m,pool,priors);
  assert.equal(m.assignments.length,60);assert.equal(m.sizing.requiredScenarios,15);
  assert.equal(scope.previousManifests.length,6);assert.equal(scope.excludedKeys.length,24);
  assert.deepEqual(scope.selectedKeys,keys);assert.deepEqual(scope.eligibleKeys,keys);
  assert.equal(scope.freshV5Source?.setupProofs,60);
  assert.deepEqual(scope,buildMultiClosedScope(m,pool,[...priors].reverse()));
  await assert.rejects(create(pool,priors,{...lineage,training:{...lineage.training,scenarioKeys:[keys[14]]}}),/actual training\/validation lineage/);
  await assert.rejects(create({...pool,cases:pool.cases.slice(0,-1)},priors),/source identities\/setup drift/);
  const drift={...pool,cases:pool.cases.map(c=>c.description.id===closed[0].description.id?{...c,description:{...c.description,seed:c.description.seed+1}}:c)};
  await assert.rejects(create(drift,priors),/source identities\/setup drift/);
  const proofDrift={...pool,cases:pool.cases.map(c=>c.description.id===closed[0].description.id?{...c,preflight:c.preflight?.slice(0,3)}:c)};
  await assert.rejects(create(proofDrift,priors),/source identities\/setup drift/);
});
