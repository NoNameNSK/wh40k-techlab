import assert from 'node:assert/strict';
import {test} from 'node:test';
import {mkdtemp,mkdir,readFile,writeFile,rm} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {loadAnyPracticeModel,isTargetAwareGenerationPolicy,targetAwareGenerationSourceHashes,type PracticeTargetAwareGenerationPolicy} from '../apps/server/practice/intent-model.ts';
import {trainingLineageFromSplit} from '../apps/server/practice/evaluation-runner.ts';
import {targetAwareDescriptor,verifyTargetAwareDesignEvidence,checkTargetAwareArtifact,captureTargetAwareDecision,checkTargetAwareDecisionAudit,makeTargetAwareDecisionAudit,replayTargetAwareDecisionTape,
  TARGET_POLICY_COPY,TARGET_DESIGN_COPY,TARGET_SPLIT_DIR,TARGET_PLAN_COPY,TARGET_SUMMARY_COPY,TARGET_SCREEN_PLAN_SHA,TARGET_SCREEN_SUMMARY_SHA,type TargetAwareDecisionRecord} from '../apps/server/practice/target-aware-evaluation.ts';
import {artifactFingerprint as sha,type EvaluationAssignment} from '../apps/server/practice/evaluation.ts';
import {loadPracticeScenario,type PracticeScenario} from '../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../apps/server/practice/runner.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';

const designDir='.practice-artifacts/structural-design-lineage-v2/',screenDir='.practice-artifacts/soft-combat-generation-screen-v1/';
async function fixture(dir:string){
  const lineage=await trainingLineageFromSplit(designDir+'split.json'),base=await loadPracticeScenario(),rulesVersion=base.config.rulesVersion;
  const plan=await readFile(screenDir+'plan.json'),summary=await readFile(screenDir+'summary.json'),split=await readFile(designDir+'split.json'),sidecar=await readFile(designDir+'training-lineage.json');
  const body={version:'practice-target-aware-generation-policy-v1',featureVersion:'practice-target-aware-generation-v1',roleAllocation:'legacy',combatGeneration:'target-aware-v1',
    rulesVersion,splitManifestSha256:lineage.splitManifestSha256,...targetAwareGenerationSourceHashes()};
  const evidence={schema:'techlab-target-aware-design-evidence/v1',kind:'deterministic-target-aware-generation-policy-design-not-trained-model',
    rulesVersion,splitManifestSha256:lineage.splitManifestSha256,...targetAwareGenerationSourceHashes(),roleAllocation:'legacy',combatGeneration:'target-aware-v1',
    lineage,nominationPlanSha256:TARGET_SCREEN_PLAN_SHA,nominationSummarySha256:TARGET_SCREEN_SUMMARY_SHA,closedInputsRead:false,disclosedOutcomesRead:true,modelFittingPerformed:false};
  const design=Buffer.from(JSON.stringify(evidence)),modelBytes=Buffer.from(JSON.stringify({...body,designEvidenceSha256:sha(design)})),policyPath=join(dir,TARGET_POLICY_COPY);
  await writeFile(policyPath,modelBytes);
  const m=loadAnyPracticeModel(policyPath,{rulesVersion,sha256:sha(modelBytes)});assert.ok(isTargetAwareGenerationPolicy(m));
  const manifest={rulesVersion,candidate:{id:'fixture-not-nominated',fingerprint:m.sha256,rulesVersion,targetAwareGeneration:targetAwareDescriptor(m)},trainingLineage:lineage.training,validationLineage:lineage.validation};
  const execution={kind:'closed',candidatePolicy:'target-aware-heuristic',targetAwareGeneration:targetAwareDescriptor(m),targetAwareArtifactSha256:m.sha256,targetAwareDesignEvidenceSha256:m.designEvidenceSha256};
  await mkdir(join(dir,TARGET_SPLIT_DIR));
  for(const [path,bytes] of [[TARGET_DESIGN_COPY,design],[TARGET_PLAN_COPY,plan],[TARGET_SUMMARY_COPY,summary],[join(TARGET_SPLIT_DIR,'split.json'),split],[join(TARGET_SPLIT_DIR,'training-lineage.json'),sidecar]] as const)await writeFile(join(dir,path),bytes);
  return {m,manifest,execution,lineage,base,design,plan,summary,split,sidecar};
}
test('historical target-aware nomination binds its original source; current-mode artifact controls reject rebinding after source drift',async(t)=>{
  if(!existsSync(designDir+'split.json')||!existsSync(screenDir+'summary.json')){t.skip('Exact disclosed nomination artifacts not installed');return;}
  const dir=await mkdtemp(join(tmpdir(),'target-aware-eval-test-'));
  try{
    const f=await fixture(dir);
    const historicalPath='.practice-artifacts/target-aware-generation-nomination/target-aware-policy.json';
    const historicalDesignPath='.practice-artifacts/target-aware-generation-nomination/target-aware-design-evidence.json';
    const expectedHistorical={strategySha256:'238b6756f1608bef1dde6e3f8d4fe6d1f0a0b70c37cfb0cdc93ddc53a7e620fd',
      candidatesSha256:'36c087fb4b2973520cfe6cc51e67889503b3bb9ed018c72c15cbf5fca06a2165',
      policySha256:'d42c46ffded4418b6255d1057a057bc19d3aa136ee95a8cdded81859c2fcad35'};
    const compatible=Object.entries(expectedHistorical).every(([field,value])=>f.m[field as keyof typeof expectedHistorical]===value);
    if(existsSync(historicalPath)&&existsSync(historicalDesignPath)){
      const bytes=await readFile(historicalPath),evidence=await readFile(historicalDesignPath);
      const digest=sha(bytes);assert.equal(digest,'ec89f33d6cb4c9de3ea8776ad184960fbbcb6e6ee6fd6a2812dfc7ff08ed7d37');
      assert.equal(sha(evidence),'dc41ad603ec83acc23eae51c197dcbfa6bad2913ba1a6f96323895196d9904f5');
      const historical={...JSON.parse(bytes.toString('utf8')),sha256:digest} as PracticeTargetAwareGenerationPolicy;
      assert.ok(isTargetAwareGenerationPolicy(historical));
      for(const [key,value] of Object.entries(expectedHistorical))assert.equal(historical[key as keyof typeof expectedHistorical],value);
      // Metadata evidence stays verifiable, but does not make it a loaded or
      // admitted policy on a changed runtime. No old closed score is consulted.
      verifyTargetAwareDesignEvidence(evidence,historical,f.lineage,f.plan,f.summary,f.split,f.sidecar);
      if(compatible)assert.deepEqual(loadAnyPracticeModel(historicalPath,{rulesVersion:f.m.rulesVersion,sha256:digest}),historical);
      else assert.throws(()=>loadAnyPracticeModel(historicalPath,{rulesVersion:f.m.rulesVersion,sha256:digest}),/incompatible target-aware generation .* source/);
    }
    if(compatible){
      verifyTargetAwareDesignEvidence(f.design,f.m,f.lineage,f.plan,f.summary,f.split,f.sidecar);
      assert.deepEqual(checkTargetAwareArtifact(dir,f.manifest,f.execution),f.m);
    }else{
      // This fresh descriptor was built only for current-mode diagnostics.
      // It may legally dispatch the deterministic policy, but it did not
      // earn the old disclosed nomination and cannot be independently sealed.
      assert.throws(()=>verifyTargetAwareDesignEvidence(f.design,f.m,f.lineage,f.plan,f.summary,f.split,f.sidecar),/incompatible with deterministic policy/);
      assert.throws(()=>checkTargetAwareArtifact(dir,f.manifest,f.execution),/incompatible with deterministic policy/);
      t.diagnostic('Historical nomination source drift: strict loader and rebound current artifact rejected');
    }
    assert.throws(()=>checkTargetAwareArtifact(dir,f.manifest,{...f.execution,candidatePolicy:'model'}),/mode mismatch/);
    assert.throws(()=>checkTargetAwareArtifact(dir,f.manifest,{...f.execution,targetAwareGeneration:undefined}),/mode mismatch/);
    assert.throws(()=>checkTargetAwareArtifact(dir,{...f.manifest,candidate:{...f.manifest.candidate,targetAwareGeneration:undefined}},f.execution),/Unbound/);
    assert.throws(()=>verifyTargetAwareDesignEvidence(Buffer.from('{}'),f.m,f.lineage,f.plan,f.summary,f.split,f.sidecar),/SHA256 mismatch/);
    assert.throws(()=>verifyTargetAwareDesignEvidence(f.design,f.m,f.lineage,f.plan,Buffer.from('{}'),f.split,f.sidecar),/artifact SHA256 mismatch/);
    assert.throws(()=>verifyTargetAwareDesignEvidence(f.design,f.m,f.lineage,f.plan,f.summary,Buffer.from('{}'),f.sidecar),/artifact SHA256 mismatch/);
    await rm(join(dir,TARGET_POLICY_COPY));assert.throws(()=>checkTargetAwareArtifact(dir,f.manifest,f.execution),/ENOENT/);
  }finally{await rm(dir,{recursive:true,force:true});}
});
test('actual pinned policy and legacy setup prefix audited against exact masked observations; reject altered action/mode/residual/marker/hash',async(t)=>{
  if(!existsSync(designDir+'split.json')||!existsSync(screenDir+'plan.json')){t.skip('Exact disclosed source artifacts not installed');return;}
  const dir=await mkdtemp(join(tmpdir(),'target-aware-prefix-test-'));
  try{
    const f=await fixture(dir),p=JSON.parse(f.plan.toString()),r=p.scenarioRows[0],layout=f.base.layouts.find(l=>l.id===r.layout)!;
    const scenario:PracticeScenario={id:r.id,seats:r.rosters,layouts:[layout],missionPack:f.base.missionPack,config:{...f.base.config,layouts:[layout]}};
    const records:TargetAwareDecisionRecord[]=[];
    const run=await runPracticeGame(scenario,{seed:1820001,swap:false,maxCommands:14,maxGameMs:30000,policies:{1:{model:f.m,budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143},2:{budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143}},
      onDecision:(sim,seat,d)=>{records.push(captureTargetAwareDecision(sim,seat,d));}});
    assert.equal(run.illegal,0);assert.equal(run.finished,false);assert.ok(records.length>=10);
    const assignment={candidateSeat:1,candidate:f.manifest.candidate} as EvaluationAssignment;
    const timing=(seat:1|2)=>run.decisions.filter(d=>d.seat===seat).map(d=>({durationMs:d.elapsedMs,fallback:d.fallback,simulations:d.simulations}));
    const expected={candidate:timing(1),incumbent:timing(2),illegal:0};
    const audit=makeTargetAwareDecisionAudit(records,1,f.m);
    assert.equal(checkTargetAwareDecisionAudit(audit,assignment,run.tape,f.m,expected),undefined);
    const exact=await replayTargetAwareDecisionTape(scenario.config,run.tape,audit);assert.ok(exact.ok);assert.equal(contentHash(exact.snapshot),run.digest);
    assert.throws(()=>checkTargetAwareDecisionAudit(undefined,assignment,run.tape,f.m,expected),/Missing/);
    const mutate=(patch:Partial<TargetAwareDecisionRecord>)=>makeTargetAwareDecisionAudit(records.map((d,i)=>i===0?{...d,...patch}:d),1,f.m);
    assert.match(checkTargetAwareDecisionAudit(mutate({mode:records[0].mode==='legacy'?'target-aware-v1':'legacy'}),assignment,run.tape,f.m,expected)!,/mode/);
    assert.match(checkTargetAwareDecisionAudit(mutate({residual:true}),assignment,run.tape,f.m,expected)!,/residual/);
    assert.match(checkTargetAwareDecisionAudit(mutate({selectedTargetAware:true}),assignment,run.tape,f.m,expected)!,/marker/);
    assert.throws(()=>checkTargetAwareDecisionAudit(mutate({action:{type:'request'} as any}),assignment,run.tape,f.m,expected),/command sequence/);
    const wrongHash=mutate({observationSha256:'0'.repeat(64)});assert.equal((await replayTargetAwareDecisionTape(scenario.config,run.tape,wrongHash)).ok,false);
    // Real disclosed target-specific decision checkpoint, not a closed game.
    const file=screenDir+'soft-combat-v1-0-0-2.json',source=JSON.parse(await readFile(file,'utf8')),op=source.opportunities[0];
    const sim=new PracticeSimulator(scenario.config,source.tape.initial);
    for(const e of source.tape.entries.slice(0,op.version-1))await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    assert.equal(sim.version,op.version);
    const d=await choosePracticeAction(sim.observe(op.seat),op.seat,{model:f.m,style:'balanced',layouts:[layout],missionPack:scenario.missionPack,budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143,clock:()=>0});
    assert.ok(d);const rec=captureTargetAwareDecision(sim,op.seat,d);assert.equal(rec.mode,'target-aware-v1');assert.equal(rec.allocation,'legacy');assert.equal(rec.residual,false);
    assert.equal(rec.selectedTargetAware,true);assert.equal(rec.action.type,'reformUnit');await sim.dispatch(op.seat,d.action);
  }finally{await rm(dir,{recursive:true,force:true});}
});
