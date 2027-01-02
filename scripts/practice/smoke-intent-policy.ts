import assert from 'node:assert/strict';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {buildExercises} from '../../apps/server/practice/exercises.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {loadAnyPracticeModel,isPracticeIntentModel} from '../../apps/server/practice/intent-model.ts';
import {PracticeSimulator,contentHash} from '../../apps/server/practice/simulator.ts';
const [file,sha256]=process.argv.slice(2);if(!file||!sha256)throw Error('MODEL SHA256 required');
const base=await loadPracticeScenario();
const model=loadAnyPracticeModel(file,{rulesVersion:base.config.rulesVersion,sha256});assert.ok(isPracticeIntentModel(model));
const rows=[];
for(const x of (await buildExercises()).filter(c=>['S02','S05','S07','S08'].includes(c.id))){
 const config={...x.config,rulesVersion:base.config.rulesVersion};
 const observationHash=contentHash(x.state),options={model,layouts:config.layouts,missionPack:config.missionPack,budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143};
 const d=await choosePracticeAction(x.state,x.seat,options);
 assert.ok(d);assert.ok(d.intentScored&&!d.intentFallback);assert.ok(Math.abs(d.intentResidual!)<=model.cap+1e-9);
 assert.equal(contentHash(x.state),observationHash);
 const sim=new PracticeSimulator(config,x.state,71);await sim.dispatch(x.seat,d.action);
 rows.push({case:x.id,action:d.action,heuristic:d.heuristic,residual:d.intentResidual,features:d.intentFeatures,probes:d.simulations,elapsedMs:d.elapsedMs,accepted:true});
}
assert.equal(rows.length,4);console.log(JSON.stringify({modelSha256:model.sha256,rows,scope:'catalogue exercise intent mechanics; not admission or full-game strength'},null,2));
