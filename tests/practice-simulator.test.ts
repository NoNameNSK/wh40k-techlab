import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,type Snapshot} from '@techlab/protocol';
import {PracticeSimulator,replayTape,contentHash,automatedActionAllowed} from '../apps/server/practice/simulator.ts';
import {withExactMatchRandom,matchRandomInt,withCommandMatchRandom,withRecordedMatchRandom,withEvaluationSeed} from '../apps/server/match-random.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {loadPracticeScenario,bootstrapPractice} from '../apps/server/practice/scenarios.ts';
import {verifyRoomTape} from '../scripts/practice/verify-room.ts';
import {Database} from '../apps/server/database.ts';
import pg from 'pg';
import {randomUUID} from 'node:crypto';

test('strict random tape denies missing, extra and incompatible rolls',async()=>{
 assert.equal(await withExactMatchRandom([2],()=>matchRandomInt(1,7)),2);
 await assert.rejects(withExactMatchRandom([],()=>matchRandomInt(1,7)),/Missing recorded/);
 await assert.rejects(withExactMatchRandom([2,3],()=>matchRandomInt(1,7)),/Unused recorded/);
 await assert.rejects(withExactMatchRandom([99],()=>matchRandomInt(1,7)),/out of range/);
});
test('real roster registration and hidden decisions reproduce, forks isolated',async()=>{
 const s=await loadPracticeScenario(),base=await bootstrapPractice(s,19);
 const publicBefore=contentHash(base.observe(2)),original=contentHash(base.snapshot());
 const a=base.fork(91),b=base.fork(91);
 const warlords=await import('@techlab/protocol');
 for(const f of [a,b]){
   for(const seat of [1,2] as const){const m=warlords.factionWarlordOptions(f.observe(seat),seat)[0];if(m)await f.dispatch(seat,{type:'selectFactionWarlord',id:m.id});}
   await f.dispatch(1,{type:'chooseDisposition',disposition:s.seats[1].disposition});
 }
 assert.equal(contentHash(a.snapshot()),contentHash(b.snapshot()));
 assert.equal(contentHash(base.snapshot()),original);
 assert.equal(contentHash(base.observe(2)),publicBefore);
 const tape=a.tape(); const replay=await replayTape(s.config,tape);assert.equal(replay.ok,true,JSON.stringify(replay));
 const broken=structuredClone(tape);broken.entries[1].digest='wrong';const failure=await replayTape(s.config,broken);assert.equal(failure.ok,false);if(!failure.ok)assert.equal(failure.step,2);
 assert.equal(automatedActionAllowed({type:'setCP',value:99} as never),false);
 await assert.rejects(base.dispatch(1,{type:'endMatch',reason:'Завершено пять раундов'}),/finish|prohibited/);
});
test('hidden formation and mission choices cannot leak into opponent observation',()=>{
 const base=structuredClone(initial) as Snapshot;
 base.missions={pack:{name:'test',dispositions:[],primary:{},secondary:[]} as never,queued:[2],privateChoices:{2:{mode:'fixed',fixed:['one','two'],disposition:'x'}}};
 base.setup={sideWinner:1,defender:1,ready:[],privateFormations:{2:{reserves:[0],deepStrike:[],passengers:[]}}};
 const other=structuredClone(base);other.missions!.privateChoices![2]!.fixed=['different','choice'];other.setup!.privateFormations![2]!.reserves=[1];
 assert.deepEqual(observePlayer(base,1),observePlayer(other,1));
 assert.notDeepEqual(observePlayer(base,2),observePlayer(other,2));
 const visible=observePlayer(base,1);visible.round=4;assert.equal(base.round,1);
});
test('real room command dispatch and in-memory registration match all recorded fields',{skip:!process.env.PRACTICE_TEST_DATABASE},async(t)=>{
 const connectionString=process.env.PRACTICE_TEST_DATABASE!;
 assert.match(connectionString,/127\.0\.0\.1:56673\//);
 const schema='practice_'+randomUUID().replaceAll('-',''),pool=new pg.Pool({connectionString,options:'-c search_path='+schema});
 await pool.query('CREATE SCHEMA '+schema);t.after(async()=>{await pool.query('DROP SCHEMA '+schema+' CASCADE');await pool.end();});
 const config=await loadPracticeScenario(),db=new Database(config.config.withMovementTraits,pool);await db.migrate();
 const sim=await bootstrapPractice(config,19);
 const P=await import('@techlab/protocol');
 for(const seat of [1,2] as const){const m=P.factionWarlordOptions(sim.observe(seat),seat)[0];if(m)await sim.dispatch(seat,{type:'selectFactionWarlord',id:m.id});}
 for(const seat of [1,2] as const)await sim.dispatch(seat,{type:'chooseDisposition',disposition:config.seats[seat].disposition});
 const layouts=config.layouts;
 // Choose one matching layout using the current engine (never invent a field).
 let chosen=false;
 for(const l of layouts){try{await sim.dispatch(1,{type:'chooseLayout',id:l.id});chosen=true;break;}catch{}}
 assert.ok(chosen);
 await sim.dispatch(1,{type:'rollSides'});
 const proof=await verifyRoomTape(db,config.config,sim.tape());assert.equal(proof.ok,true,JSON.stringify(proof));
});

test('whole command tape survives nested attack trace replay and preview',async()=>{
 const tape:number[]=[],trace=[3];
 const attempt=()=>withRecordedMatchRandom(trace,()=>{
   const known=matchRandomInt(1,7),fresh=matchRandomInt(1,7);
   assert.equal(known,3);return fresh;
 });
 const first=withEvaluationSeed(123,()=>withCommandMatchRandom(tape,attempt));
 assert.equal(tape.length,1);assert.equal(trace[1],first);
 trace.splice(1);assert.equal(await withExactMatchRandom(tape,attempt),first);
 // A preview whose trace runs out cannot consume new command entropy.
 const next:number[]=[];
 assert.throws(()=>withCommandMatchRandom(next,()=>withRecordedMatchRandom([3],()=>{
   matchRandomInt(1,7);matchRandomInt(1,7);
 },true)),/Missing recorded/);
 assert.equal(next.length,0);
});


test('real Sensor Sweep permits automatic owned mission selection but denies illegal marker and administrative edits',async()=>{
 const {readFile}=await import('node:fs/promises');
 const {sensorSweepRemovalOptions}=await import('@techlab/protocol');
 const {generateCandidates,decisionOwners,isPracticeAction}=await import('../apps/server/practice/candidates.ts');
 type Row={id:string;seat:1|2;version:number;action:{type:'resolveSensorSweep';owner:1|2;area:number};
  sourceTapePrefixSha:string;observationSha:string;priorSha:string;observation:Snapshot;prior:Snapshot};
 const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-sensor-sweep-real.json',import.meta.url),'utf8')) as {version:string;rows:Row[]};
 assert.equal(fixture.version,'sensor-sweep-automated-selection-regression-v1');assert.equal(fixture.rows.length,3);
 const base=await loadPracticeScenario();
 for(const row of fixture.rows){
  const {seat,action,observation:s,prior}=row,opponent=seat===1?2:1;
  assert.equal(contentHash(s),row.observationSha);assert.equal(contentHash(prior),row.priorSha);
  assert.match(row.sourceTapePrefixSha,/^[a-f0-9]{64}$/);
  for(const snapshot of [s,prior]){
   assert.equal(snapshot.rosterSources,undefined);
   assert.equal(snapshot.missions?.privateChoices,undefined);
   assert.equal(snapshot.missions?.privateDispositions,undefined);
   assert.equal(snapshot.setup?.privateFormations,undefined);
  }
  const config={...base.config,layouts:[s.layout!]};
  const sim=new PracticeSimulator(config,s,123,row.version);
  const options=sensorSweepRemovalOptions(s,seat);
  assert.ok(options.some(m=>m.owner===action.owner&&m.area===action.area));
  assert.deepEqual(decisionOwners(s),[seat]);
  assert.ok(generateCandidates(s,seat).some(c=>contentHash(c.action)===contentHash(action)));
  assert.ok(isPracticeAction(action));assert.ok(automatedActionAllowed(action));
  assert.deepEqual(generateCandidates(observePlayer(s,opponent),opponent),[]);
  await assert.rejects(sim.dispatch(opponent,action),/Sensor Sweep|Дождитесь|активн/i);
  const invalidArea=Math.max(...options.map(m=>m.area))+1;
  await assert.rejects(sim.dispatch(seat,{...action,area:invalidArea}),/Sensor Sweep/);
  const wrongOwner=options.find(m=>!options.some(n=>n.area===m.area&&n.owner!==m.owner));
  assert.ok(wrongOwner);
  await assert.rejects(sim.dispatch(seat,{type:'resolveSensorSweep',area:wrongOwner.area,owner:wrongOwner.owner===1?2:1}),/Sensor Sweep/);
  assert.equal(sensorSweepRemovalOptions(prior,seat).length,0);
  await assert.rejects(new PracticeSimulator(config,prior).dispatch(seat,action));
  assert.equal(contentHash(sim.snapshot()),row.observationSha);
  assert.equal(sim.version,row.version);
  const event=await sim.dispatch(seat,action);
  assert.ok(event.after.primaryObjectiveActions?.some(a=>a.removal?.owner===action.owner&&a.removal.area===action.area));
  assert.deepEqual(event.after.scores,event.before.scores);
  assert.deepEqual(event.after.sensorOperationMarkers,event.before.sensorOperationMarkers);
  assert.equal(sensorSweepRemovalOptions(event.after,seat).length,0);
  await assert.rejects(sim.dispatch(seat,action),/Sensor Sweep/);
  assert.equal(automatedActionAllowed({type:'setMissionObjectiveToken',objective:0,kind:'trap',owner:seat} as never),false);
  assert.equal(automatedActionAllowed({type:'adjustMissionVP',delta:5} as never),false);
  assert.equal(automatedActionAllowed({type:'setCP',value:99} as never),false);
 }
});
