/** Actual artifact dispatch identity on previously disclosed R1; not strength or admission. */
import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {loadAnyPracticeModel,isPracticeRolePolicy} from '../../apps/server/practice/intent-model.ts';
import {contentHash,replayTape} from '../../apps/server/practice/simulator.ts';
const [file,sha256,reference,out]=process.argv.slice(2);if(!file||!sha256||!reference||!out)throw Error('MODEL SHA DISCLOSED_REFERENCE NEW_PROOF required');
const scenario=await loadPracticeScenario(),model=loadAnyPracticeModel(file,{rulesVersion:scenario.config.rulesVersion,sha256});
assert.ok(isPracticeRolePolicy(model));
const expected=JSON.parse(await readFile(reference,'utf8'));
assert.equal(expected.row.id,'R1');assert.equal(expected.row.seed,52731);
const p={budgetMs:3000,maxSimulations:256,style:'balanced' as const};
const game=await runPracticeGame(scenario,{seed:52731,maxCommands:1500,maxGameMs:300000,policies:{1:{...p,model},2:p}});
assert.equal(game.finished,true,game.failure);assert.equal(game.illegal,0);
const actualRole=game.decisions.filter(d=>d.seat===1),legacy=game.decisions.filter(d=>d.seat===2);
assert.ok(actualRole.length&&legacy.length);
assert.ok(actualRole.every(d=>d.roleAllocationUsed==='role-aware-candidate'));
assert.ok(legacy.every(d=>d.roleAllocationUsed==='legacy'));
const replay=await replayTape(scenario.config,game.tape);assert.ok(replay.ok);assert.equal(contentHash(replay.snapshot),game.digest);
const proof={kind:'disclosed exact role artifact dispatch identity',artifactSha256:model.sha256,finished:true,illegal:game.illegal,
 roleDecisions:actualRole.length,legacyDecisions:legacy.length,steps:game.tape.entries.length,
 replayExact:true,referenceTapeSha256:contentHash(expected.tape),actualTapeSha256:contentHash(game.tape),
 sameTape:contentHash(expected.tape)===contentHash(game.tape),sameFinal:contentHash(expected.final)===game.digest};
await writeFile(out,JSON.stringify(proof,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(proof));
if(!proof.sameTape||!proof.sameFinal)throw Error('deterministic descriptor diverges from explicit tested allocation; investigate');
