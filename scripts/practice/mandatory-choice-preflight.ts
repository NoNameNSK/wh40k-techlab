/** Cheap correctness-only gate over pinned disclosed engineering stress prefixes.
 * Never reads a closed evaluation, ranks strength, or runs a full game.
 * Run from the repository root with the original .practice-artifacts present:
 *   node scripts/practice/mandatory-choice-preflight.ts
 */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import * as P from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {contentHash,canonicalJson,replayTape,PracticeSimulator,type Tape,type Action,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {generateCandidates,decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
const rawSha=(value:Buffer)=>createHash('sha256').update(value).digest('hex');
async function pinned<T>(path:string,sha:string):Promise<T>{const raw=await readFile(path);assert.equal(rawSha(raw),sha,path);return JSON.parse(raw.toString()) as T;}
const root='.practice-artifacts/fullsize-transfer-v1/';
const inputs=[
 ['baseline-game-v1','3a5324e574bc1e8a6efff61a56c2182376b420a49b7d0b29518307bb6d7efbdb',37],
 ['baseline-game-resume-v2','affc8db83386b607e63f124eeaed26d50ab8713cbf5362b5a8a382567d5561f7',38],
 ['baseline-game-resume-v3','52a65264ea8d36e7ea3e1a97acc9a06d3193ca2cecaab65e81dbb05e14069cea',207],
 ['postfix-regression-v1','65c977f4771ed885da5ade7d03f09c0194dd32757d8c3651648222344c6b024c',110],
] as const;
const base=await loadPracticeScenario();
function configFor(layout:string):PracticeConfig{const selected=base.layouts.find(l=>l.id===layout);assert.ok(selected,layout);return {...base.config,layouts:[selected]};}
const fullsize=configFor('armageddon-v1.3-p21');
const tapes=[] as Tape[];for(const [folder,sha,count] of inputs){const d=await pinned<{tape:Tape}>(root+folder+'/checkpoint.json',sha);assert.equal(d.tape.entries.length,count);tapes.push(d.tape);}
const rows=[] as Record<string,unknown>[];
async function inspect(label:string,source:Tape,prefixLength:number,config:PracticeConfig,owner:P.Seat,expected:Action[],next?:Tape['entries'][number],maskSha?:string){
 const tape={...source,entries:source.entries.slice(0,prefixLength)};
 const r=await replayTape(config,tape);assert.ok(r.ok,JSON.stringify(r));assert.equal(r.steps,prefixLength);
 const s=r.snapshot,obs=observePlayer(s,owner),obsHash=contentHash(obs),other=owner===1?2:1;
 if(maskSha)assert.equal(obsHash,maskSha,label);
 const opts={layouts:config.layouts,missionPack:config.missionPack,maxEngineProbes:256};
 assert.deepEqual(decisionOwners(observePlayer(s,owner),opts),[owner],label);
 assert.deepEqual(generateCandidates(observePlayer(s,other),other,opts),[],label);
 const cs=generateCandidates(obs,owner,opts);assert.ok(cs.length,label);
 assert.ok(cs.every(c=>c.action.type===expected[0].type&&c.validation==='engine'&&isPracticeAction(c.action)),label);
 const details=[];
 for(const a of expected){
  assert.ok(cs.some(c=>contentHash(c.action)===contentHash(a)),`${label}: ${canonicalJson(a)}`);
  const sim=new PracticeSimulator(config,s,12345);
  await assert.rejects(sim.dispatch(other,a),label);
  const e=await sim.dispatch(owner,a,next&&contentHash(next.action)===contentHash(a)?{exactRandom:next.random}:{});
  if(next&&contentHash(next.action)===contentHash(a)){assert.equal(contentHash(e.after),next.digest);assert.equal(canonicalJson(e.vp),canonicalJson(next.vp));}
  // Norn Queen detachment grants a distinct once-only Protean Purpose
  // after the initial mandatory selection; verify this is not another
  // initial candidate and the engine consumes that separate entitlement.
  const protean=a.type==='selectSingularPurpose'&&P.canUseProteanPurpose(e.after,owner,a.id);
  const nextOwners=decisionOwners(sim.observe(owner),opts);
  if(protean){assert.ok(!P.canSelectSingularPurpose(e.after,owner,a.id));assert.ok(!generateCandidates(sim.observe(owner),owner,opts).some(c=>c.action.type==='selectSingularPurpose'&&c.action.id===a.id));const p=await sim.dispatch(owner,a);assert.ok(p.after.proteanPurposeUses?.includes(a.id));await assert.rejects(sim.dispatch(owner,a),label);}
  else await assert.rejects(sim.dispatch(owner,a),label);
  details.push({action:a,random:e.random,afterSha:contentHash(e.after),nextOwners,separateProteanPurpose:protean});
 }
 assert.equal(contentHash(obs),obsHash);rows.push({label,prefixLength,tapeSha:contentHash(tape),observationSha:obsHash,owner,emitted:cs.length,details});
}
const [oath,tyrant,singular,neural]=tapes;
await inspect('Code Chivalric before formation',oath,10,fullsize,2,[oath.entries[10].action],oath.entries[10]);
await inspect('Code Chivalric Tyrant model identity',oath,37,fullsize,2,[tyrant.entries[37].action],tyrant.entries[37], '880964be4f2ef082114b2913790b9b1d0631e4ae7d4d3de14199459663543529');
for(let i=38;i<=40;i++)await inspect('Singular Purpose '+(i-37),singular,i,fullsize,1,[singular.entries[i].action],singular.entries[i],i===38?'7f937bc7cd5e905a435fc159f6ef43350346aa1ba4195728ddcf74017d53148d':undefined);
await inspect('Paroxysm safe optional decline',singular,207,fullsize,1,[{type:'markForTimedEffect',id:'1-2-0-0',rule:'Paroxysm'}],undefined,'a7b530d7853419321ab57f55469438f3a916e74498e12a6456bc5cf90a251cb9');
await inspect('Neural Disruption after mandatory morale',neural,110,fullsize,1,[{type:'useNeuralDisruption',id:'1-6-0-0',target:'2-4'}],undefined,'10c8694523b171a575fe44d5684450fdbd68b078db5be09299a451d060f17d6e');
const wf=await pinned<{rows:{source:string;sourceTapePrefixSha:string;commands:number;seat:P.Seat;observationSha:string}[]}>('tests/fixtures/practice-war-cry-real.json','831c1c01838bebb1638c15123ed2ee919b187868cc32834d8be531cd54711447');
const pool=await pinned<{cases:{id:string;layout:string}[]}>('.practice-artifacts/charge-ranker-disclosed-screen-v1-source/pool.json','35ec86afaa3c34d3b90d5a229e8de82eb0bb5eac38a2a3941c42e06a6bde3f23');
assert.equal(wf.rows.length,4);
for(const row of wf.rows){assert.match(row.source,/^charge-ranker-screen-v1-source-0[24]-first[12]-candidate1\.json$/);const d=JSON.parse(await readFile('.practice-artifacts/charge-ranker-disclosed-screen-v1/'+row.source,'utf8')) as {tape:Tape;row:{assignment:{scenarioId:string}}};assert.equal(contentHash(d.tape),row.sourceTapePrefixSha);assert.equal(d.tape.entries.length,row.commands);const c=pool.cases.find(c=>c.id===d.row.assignment.scenarioId);assert.ok(c);await inspect('War Cry '+row.source,d.tape,row.commands,configFor(c.layout),row.seat,[{type:'warCry',use:false},{type:'warCry',use:true}],undefined,row.observationSha);}
// A newly reproduced actual human-published-list opening conflict and
// the immediately following three independent hunted marks. Keep the
// exact preserved partial tapes; never resume or score a whole game.
const live='.practice-artifacts/listhammer-live-source/';
const first=await pinned<{tape:Tape}>(live+'baseline-live-game-a8901db/game.json','0451fd799be24fe8595d0971f2a15cc3f7816405eb0b7a4bbd6324d993d99903');
const afterDread=await pinned<{tape:Tape}>(live+'baseline-live-resume-dread-v2/game.json','65307b3667de93c6de42d07d709f7841a94e39c32842aad1ebdea79856c04c4a');
assert.equal(first.tape.entries.length,43);assert.equal(afterDread.tape.entries.length,45);assert.equal(contentHash(first.tape),'000fcabdd20ae1a051dac68eb50f0f53f88254fb16a8983f7aa01c27967020f5');assert.equal(contentHash(afterDread.tape),'1c9f21a056fc126994f87b5a15be1785787b96fab54de65c2b2ee8a9d216a421');
assert.equal(contentHash({ ...afterDread.tape, entries:afterDread.tape.entries.slice(0,43)}),contentHash(first.tape));
const liveConfig=configFor('armageddon-v1.4-p15');
await inspect('Harbingers before simultaneous HyperAdaptation',first.tape,43,liveConfig,2,[afterDread.tape.entries[43].action],afterDread.tape.entries[43]);
await inspect('HyperAdaptation after Harbingers',afterDread.tape,44,liveConfig,1,[afterDread.tape.entries[44].action],afterDread.tape.entries[44]);
await inspect('Required initial hunted marks',afterDread.tape,45,liveConfig,2,['2-1-0-0','2-8-0-0','2-9-0-0'].map(id=>({type:'selectHuntedUnit',id,target:'1-0'})));
// The actual no-target Merciless opening correction invalidates a
// historical false-offer decline at command 66. Do not pretend that the
// old full 82-command prefix replays on corrected protocol. Instead pin
// the independently verified historical state/history/tape and validate
// only a fresh legal next action under the current authority. No score or
// strength labels are read from this disclosed engineering checkpoint.
const resource=await pinned<{version:number;cursor:number;sourceProof:{commands:number;exactReplay:boolean;commit:string;sourceStateSha:string;sourceTapeSha:string};state:P.Snapshot;tape:Tape;history:unknown[]}>(live+'merciless-availability-v1/verified-original-checkpoint.json','4c708bdbfa443823620eb3befba1990080fe37eb55a8d1165adcf8924576c3c6');
assert.equal(resource.version,83);assert.equal(resource.history.length,82);assert.equal(resource.tape.entries.length,82);assert.ok(resource.sourceProof.exactReplay);assert.equal(resource.sourceProof.commands,82);
assert.equal(resource.sourceProof.commit,'8755a68b759d887bf9c56afeee86d90308eb465c');assert.equal(contentHash(resource.state),resource.sourceProof.sourceStateSha);assert.equal(contentHash(resource.tape),resource.sourceProof.sourceTapeSha);
const sourceState=resource.state,resourceOwner:P.Seat=2;assert.equal(contentHash(observePlayer(sourceState,resourceOwner)),'a3a8a232e20a941175de227d996cf18d67a7761fec8e4689b29761839e576c28');
assert.deepEqual(P.rosterStratagemTargets(sourceState,resourceOwner,'Merciless Fusillade',true),[]);assert.ok(!P.openingRosterStratagemOptions(sourceState,resourceOwner).some(o=>o.rule==='Merciless Fusillade'));
const resourceClone=new PracticeSimulator(liveConfig,sourceState,12345);await assert.rejects(resourceClone.dispatch(resourceOwner,{type:'declineOpeningRosterStratagem',rule:'Merciless Fusillade'}));const resourceNext=await resourceClone.dispatch(resourceOwner,{type:'request'});assert.equal(resourceNext.after.pending?.type,'transition');assert.equal(resourceNext.after.scores?.[resourceOwner]?.cp,sourceState.scores?.[resourceOwner]?.cp);
const segmentedResourceProof={historicalCommands:82,oldSourceCommit:resource.sourceProof.commit,oldTapeSha:contentHash(resource.tape),oldSnapshotSha:contentHash(sourceState),oldHomogeneousReplayNotClaimed:true,priorFalseOfferDeclineNoLongerLegal:true,currentNextAction:resourceNext.action,currentAfterSha:contentHash(resourceNext.after),currentRandom:resourceNext.random};
// Other mandatory mechanisms and resource controls were verified from native fixture-derived
// lawful states, not complete-game prefixes. Keep that provenance distinct.
const test=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','--test','--test-name-pattern=mandatory public faction windows|mandatory round opening Blessings|actual Angron Wrathful|mandatory Manifold Maladies|Experimental Augmentations preBattle|mandatory Cornucophagus|simultaneous Harbingers|simultaneous HyperAdaptation|initial compulsory hunted marks|optional hunted response|Merciless Fusillade emits|Hungry for Combat emits|registered Merciless|registered Hungry','tests/practice-candidates.test.ts','tests/merciless-fusillade-availability.test.ts'],{encoding:'utf8',timeout:60000});
assert.equal(test.status,0,test.stdout+'\n'+test.stderr);assert.match(test.stdout,/pass 16/);
const shaFiles=['apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/match.ts','packages/protocol/index.ts','tests/practice-candidates.test.ts','tests/merciless-fusillade-availability.test.ts','tests/fixtures/practice-war-cry-real.json'];
const fingerprints=Object.fromEntries(await Promise.all(shaFiles.map(async p=>[p,rawSha(await readFile(p))])));
console.log(JSON.stringify({version:'mandatory-choice-preflight-v8',rulesVersion:fullsize.rulesVersion,fingerprints,exactPrefixProofs:rows,actualPrefixCommands:rows.reduce((n,r)=>n+Number(r.prefixLength),0),segmentedResourceProof,fixtureDerivedOnly:['Acquisition objective','Combat Drugs','Harbingers of Dread','Doctrina Imperatives','Blessings of Khorne','Benedictions of the Omnissiah','Murderous Agenda','Rad-Bombardment','Wrathful Presence','Manifold Maladies','Experimental Augmentations','Pledges to the Dark Prince','Tyrannical Motivation','Experimental Augmentations preBattle engine','Cornucophagus preformation','Fated Hero','Chaos marked enemy (Vendetta / Focus of Hatred)','Optional hunted response (initial / later)','Merciless paid target and War Dog beneficiaries','Merciless no-target availability','Hungry no-partner availability','Hungry paid jointly engaged War Dogs'],additionalMirroredControls:['Harbingers / HyperAdaptation arbitration','HyperAdaptation six additional simultaneous opening guards','initial compulsory hunted marks'],fixtureTest:test.stdout,pass:true},null,2));
