// Recovery drill with archived inputs, never sent to the publisher.
import { mkdtempSync,readFileSync } from 'node:fs';
import { fork } from 'node:child_process';
import { constants,setPriority } from 'node:os';
import { verifyReleaseReplay } from '../ai-release-replay.ts';
import type { Launch } from './queue.ts';
import { applyAction } from '../../apps/server/match.ts';
import { initial } from '@techlab/protocol';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { TrainingJournal } from './journal.ts';
import { TrainingQueue } from './queue.ts';
import { monitor } from './resources.ts';
import { executor } from './executor.ts';
import { schedule } from './cycle.ts';
import { archivedExamples } from './manifest.ts';
import { trainingPack,eligiblePairs,splitCorpus } from './corpus.ts';
import { activeTacticalPolicy } from '../../apps/server/ai-tactical-policy.ts';
import { aiEvaluationVersion } from '../../apps/server/ai-evaluation-version.ts';
// A fixed replay exercises queue recovery independently of nondeterministic wall-clock searches.
const record=process.argv[2]==='--mixed'?undefined:process.argv[2];
if(record && process.argv[3]==='verify'){
  setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
  const match=JSON.parse(readFileSync(join(record,'01-result.json'),'utf8'));
  await verifyReleaseReplay(record,match);
  await delay(12000);
  process.send?.('verified');
  process.disconnect();
  process.exitCode=0;
} else {
const home=mkdtempSync(join(tmpdir(),'nadval-drill-'));
console.log(home);
const {layouts,missions}=await trainingPack();
const data=(await archivedExamples('test-results-ai-opponent')).filter(({roster})=>{
  // Archived exports can omit an entire combat profile. Use a complete fixture for the recovery test.
  if(roster.roster.some(unit=>!unit.models.some(m=>m.weapons?.some(w=>w.range===null)))) return false;
  try {applyAction(initial,[],2,roster);return true;}catch{return false;}
});
data.sort((a,b)=>a.roster.roster.length-b.roster.roster.length);
const pairs=eligiblePairs(data,layouts,missions);
const split=splitCorpus(process.argv.includes('--mixed')?pairs.filter(p=>new Set(JSON.parse(p.scenario.factions!)).size===2):pairs,[]);
const {rulesFingerprint:rules}=await aiEvaluationVersion();
let j=new TrainingJournal(home);
function launchFor(db:TrainingJournal):Launch {
return record?((_job,progress)=>{
  const child=fork('scripts/training/drill.ts',[record,'verify'],{silent:true,execArgv:[]});
  child.on('message',progress);
  return {pid:child.pid!,stop:()=>{child.kill();},result:new Promise((resolve,reject)=>{
    child.on('error',reject);
    child.on('close',code=>{
      if(code!==0) return reject(Error('Stopped'));
      resolve({data:JSON.parse(readFileSync(join(record,'01-result.json'),'utf8')),
        replay:readFileSync(join(record,'01-replay.json.gz'))});
    });
  })};
}):executor(db,home);
}
if(record){
  const match=JSON.parse(readFileSync(join(record,'01-result.json'),'utf8'));
  const {replayHash}=await verifyReleaseReplay(record,match);
  j.schedule(rules,{replayHash},[{cycle:1,stage:'replay',scenario:JSON.stringify(match.scenario),army:0,seat:1,seed:match.seed}]);
}else schedule(j,split,data,1,rules,activeTacticalPolicy,0,'movementWeights');
const id=j.jobs(1)[0].id;
let queue=new TrainingQueue(j,launchFor(j));
const sample=monitor(home);
async function start() {
  queue.tick(1,rules,await sample([],false));
  assert.ok(queue.active.has(id));
  await delay(10000);
  const current=await sample(queue.pids(),false);
  console.log(current);
  return current;
}
const reading=await start();
queue.tick(1,rules,{...reading,ram:3});
await Promise.allSettled([...queue.active.values()].map(row=>row.worker.result));
assert.equal(j.jobs(1)[0].reason,'resources');
j.close();
j=new TrainingJournal(home);
queue=new TrainingQueue(j,launchFor(j));
for(let i=0;i<12;i++) queue.gate.sample(j,{cpu:30,ram:16,disk:100,peak:reading.peak,full:false},0);
await start();
queue.pause('shutdown');
await Promise.allSettled([...queue.active.values()].map(row=>row.worker.result));
j.close();
j=new TrainingJournal(home);
queue=new TrainingQueue(j,launchFor(j));
await start();
const handle=queue.active.get(id)!;
while(queue.active.has(id)){
  await delay(5000);
  const s=await sample(queue.pids(),false);
  j.set('peak',s.peak);
  if(s.ram<4||s.disk<10||Date.now()-handle.progress>300000) queue.pause('resources');
}
const row=j.db.prepare('SELECT attempts,status FROM jobs WHERE id=?').get(id);
console.log(row,j.get('peak',0),j.db.prepare('SELECT event,details FROM history').all());
assert.equal(row?.attempts,3);
assert.equal(row?.status,'complete');
assert.equal(j.jobs(1).filter(x=>x.output).length,1);
j.close();
}
