import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash} from 'node:crypto';
import {existsSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildExercises} from '../apps/server/practice/exercises.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION,intentFeaturesFromPreview} from '../apps/server/practice/intent-features-v3.ts';
import {evaluateIntentFeaturesV3 as prototype} from '../scripts/practice/intent-features-v3.ts';
import {loadAnyPracticeModel,loadIntentModel,scoreIntentResidual,isPracticeIntentModel,PRACTICE_INTENT_MODEL_VERSION} from '../apps/server/practice/intent-model.ts';
import {PRACTICE_FEATURE_NAMES,PRACTICE_FEATURE_VERSION} from '../apps/server/practice/learning.ts';

const rules='f27bc41:ba562bb81036eab954eaecf602011a4b7b213243';
const digest=(s:string)=>createHash('sha256').update(s).digest('hex');
const nominated='.practice-artifacts/intent-residual-v3-v1/cap-2.0-l2-0.01.json';
const nominatedSha='1057809dddc6eafb01476871889b3e305449d782ebfbf5d7a412fae5554e62db';
function synthetic(){
  const n=INTENT_FEATURE_NAMES.length,features=Array(n).fill(0) as number[];features[0]=1;
  const weights=Array(n).fill(0) as number[];weights[0]=.4;
  const metric={changedVsBaseline:0,distinctParents:1,groups:1,informativeGroups:1,informativeOptimalChoiceRate:1,
    informativePairs:1,meanLossDiff:0,optimalChoiceRate:1,pairwiseAccuracy:1,shortVpRegret:0,terminalRegret:null};
  return {version:PRACTICE_INTENT_MODEL_VERSION,featureVersion:INTENT_FEATURE_VERSION,featureNames:[...INTENT_FEATURE_NAMES],
    rulesVersion:rules,datasetSha256:'a'.repeat(64),splitManifestSha256:'b'.repeat(64),cap:2,epochs:100,learningRate:.15,l2:.01,
    trainingPairs:1,mean:Array(n).fill(0),scale:Array(n).fill(1),weights,metrics:{train:metric,validation:metric},
    parity:[{actionId:'test-vector',features,heuristic:3,score:3+2*Math.tanh(.4)}]};
}
function file<T>(value:unknown,run:(path:string,sha256:string)=>T):T{
  const dir=mkdtempSync(join(tmpdir(),'practice-intent-model-')),path=join(dir,'model.json'),bytes=JSON.stringify(value);
  try{writeFileSync(path,bytes);return run(path,digest(bytes));}
  finally{rmSync(dir,{recursive:true,force:true});}
}
test('validation-nominated model actual checksum/rules and Python parity (local artifact only)',{skip:!existsSync(nominated)},()=>{
  const m=loadAnyPracticeModel(nominated,{rulesVersion:rules,sha256:nominatedSha});
  assert.ok(isPracticeIntentModel(m));assert.equal(m.sha256,nominatedSha);
  assert.equal(m.rulesVersion,rules);assert.equal(m.cap,2);assert.equal(m.trainingPairs,28);
  for(const p of m.parity)assert.ok(Math.abs(scoreIntentResidual(m,p.heuristic,p.features)-p.score)<1e-10);
  assert.throws(()=>loadAnyPracticeModel(nominated,{rulesVersion:'other:rules',sha256:nominatedSha}),/rules version/);
  assert.throws(()=>loadAnyPracticeModel(nominated,{rulesVersion:rules,sha256:'0'.repeat(64)}),/checksum/);
});
test('strict fresh-checkout synthetic loader and bounded residual keep original prior',()=>{
  file(synthetic(),(path,sha256)=>{
    const m=loadAnyPracticeModel(path,{rulesVersion:rules,sha256});
    assert.ok(isPracticeIntentModel(m));
    assert.equal(m.sha256,sha256);
    assert.equal(scoreIntentResidual(m,3,m.parity[0].features),3+2*Math.tanh(.4));
    assert.equal(scoreIntentResidual({...m,weights:m.weights.map(()=>0)},3,m.parity[0].features),3);
    const massive={...m,weights:m.weights.map(()=>100),scale:m.scale.map(()=>.00001)};
    for(const x of [-1,1]){
      const score=scoreIntentResidual(massive,3,m.weights.map(()=>x));
      assert.ok(Math.abs(score-3)<=m.cap);
      assert.equal(score,3+x*2);
    }
    assert.throws(()=>scoreIntentResidual(m,0,[NaN]),/feature shape/);
    assert.throws(()=>scoreIntentResidual(m,0,m.weights.map(()=>5)),/invalid finite/);
  });
});
test('rehashed invalid intent schema, scale, cap, and parity are refused',()=>{
  const mutations:Array<(x:ReturnType<typeof synthetic>)=>void>=[
    m=>{m.featureNames.reverse();},
    m=>{m.cap=6;},
    m=>{m.scale[0]=0;},
    m=>{m.parity[0].score+=.5;},
    m=>{m.parity[0].heuristic+=.5;},
    m=>{m.parity[0].features[0]=2;},
    m=>{Object.assign(m,{unexpected:'hidden'});},
  ];
  for(const mutate of mutations){
    const m=synthetic();mutate(m);
    file(m,(path,sha256)=>assert.throws(()=>loadIntentModel(path,{rulesVersion:rules,sha256})));
  }
});
test('legacy feature-v2 model continues through original strict loader',()=>{
  const n=PRACTICE_FEATURE_NAMES.length,features=Array(n).fill(0);
  file({version:'practice-linear-ranker-v1',featureVersion:PRACTICE_FEATURE_VERSION,featureNames:PRACTICE_FEATURE_NAMES,
    rulesVersion:rules,splitManifestSha256:'b'.repeat(64),datasetSha256:'a'.repeat(64),weights:Array(n).fill(0),
    mean:Array(n).fill(0),scale:Array(n).fill(1),limit:12,metrics:{},
    training:{algorithm:'pairwise-logistic',epochs:1,learningRate:.1,l2:.1,pairCount:1},
    parity:[{actionId:'legacy-vector',features,score:0}]},(path,sha256)=>{
      const m=loadAnyPracticeModel(path,{rulesVersion:rules,sha256});
      assert.equal(isPracticeIntentModel(m),false);assert.equal(m.sha256,sha256);assert.equal(m.rulesVersion,rules);
    });
});
test('production shared preview has exact prototype feature parity across S07/S05/S02/S08',async()=>{
  const scenarios=await buildExercises(),plannerSeed=0x50524143;
  for(const id of ['S07','S05','S02','S08']){
    const c=scenarios.find(x=>x.id===id)!;
    const source=observePlayer(c.state,c.seat),before=contentHash(source),plan=buildTurnPlan(source,c.seat);
    for(const v of c.variants){
      const action=v.steps[0].action;
      const next=withEvaluationSeed(plannerSeed,()=>applyAction(structuredClone(source),[],c.seat,action,c.config.layouts,c.config.missionPack).state);
      const nextHash=contentHash(next);
      const actual=intentFeaturesFromPreview(source,next,c.seat,action,plan);
      const expected=prototype(c.state,c.seat,action,{layouts:c.config.layouts,missionPack:c.config.missionPack,plannerSeed});
      assert.deepEqual(actual,expected,id+'/'+v.id);
      assert.equal(contentHash(next),nextHash);
    }
    assert.equal(contentHash(source),before);
  }
});
