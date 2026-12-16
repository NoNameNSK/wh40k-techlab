import { test, type TestContext } from 'node:test';
import { TrainingQueue } from '../scripts/training/queue.ts';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TrainingJournal, taskId, type Task } from '../scripts/training/journal.ts';
import { ResourceGate, memoryByWorker, monitor, stalled } from '../scripts/training/resources.ts';

const task: Task = {cycle:1,stage:'tournament',scenario:'a',army:1,seat:1,seed:99};
const schedule = [task,{...task,seat:2}];
function fixture(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(),'ncf-'));
  let db = new TrainingJournal(home);
  const start = () => db.schedule('rules',{base:1},schedule);
  start();
  t.after(() => { db.close(); rmSync(home,{recursive:true,force:true}); });
  return {home,db,start,restart(){ db.close(); return db = new TrainingJournal(home); }};
}

test('one coordinator and immutable schedule survive restart', t => {
  const f = fixture(t);
  assert.throws(()=>new TrainingJournal(f.home),/работает/);
  f.start();
  const db = f.restart();
  assert.deepEqual(db.jobs(1).map(j=>j.id),schedule.map(taskId));
  assert.throws(()=>db.schedule('rules',{base:1},[task]));
  assert.throws(()=>db.claim(1,'old'));
});

test('interruption before commit repeats same seed, after commit never duplicates', t => {
  const f = fixture(t);
  const {id} = f.db.claim(1,'rules')!;
  f.db.save('uncommitted','result');
  const next = f.restart();
  assert.equal(next.jobs(1)[0].reason,'shutdown');
  assert.equal(next.claim(1,'rules')!.id,id);
  next.finish(id,{score:5});
  const db = f.restart();
  assert.throws(()=>db.finish(id,{score:2}));
  assert.equal(db.claim(1,'rules')!.task.seat,2);
  assert.equal(db.jobs(1).filter(j=>j.status==='complete').length,1);
});

test('corrupt input is never trusted', t => {
  const f = fixture(t);
  const hash = f.db.save(JSON.stringify({base:1}),'input');
  writeFileSync(join(f.home,'objects',hash),'bad');
  assert.throws(()=>f.db.claim(1,'rules'),/Повреждён/);
});

test('pause and completed planner timeout differ from engine stalls', t => {
  const f = fixture(t);
  const id = f.db.claim(1,'rules')!.id;
  f.db.interrupt(id,'manual');
  assert.equal(f.db.claim(1,'rules')!.id,id);
  assert.equal(stalled(0,30000,false),false);
  assert.equal(stalled(0,500000,true),false);
  assert.equal(stalled(0,500000,false),true);
  f.db.interrupt(id,'stalled');
  const db = f.restart();
  assert.equal(db.jobs(1)[0].status,'failed');
  assert.equal(db.claim(1,'rules'),undefined);
});

test('bounds tree memory, scale-up, resource pauses and manual pause across restart', async t => {
  const f = fixture(t);
  assert.equal(memoryByWorker([{id:2,parent:1,bytes:8},{id:3,parent:2,bytes:4},{id:4,parent:0,bytes:10}],[1]),12);
  const sample = await monitor(f.home)([process.pid],false);
  assert.ok(sample.ram>0 && sample.disk>0);
  if (process.platform==='win32') assert.ok(sample.peak>0);
  const gate = new ResourceGate();
  const good = {cpu:20,ram:12,disk:100,peak:2,full:false};
  assert.equal(gate.limit,1);
  for (let i=0;i<48;i++) gate.sample(f.db,good,gate.limit);
  assert.equal(gate.limit,4);
  for (let i=0;i<6;i++) gate.sample(f.db,{...good,cpu:95},4);
  assert.equal(gate.limit,1);
  assert.equal(f.db.get('paused',''),'cpu');
  assert.equal(gate.sample(f.db,{...good,ram:3},1).reason,'memory');
  assert.equal(gate.sample(f.db,{...good,disk:8},1).reason,'disk');
  f.db.set('manual',true);
  const db = f.restart();
  for(let i=0;i<12;i++) assert.equal(gate.sample(db,good,0).slots,0);
  assert.equal(db.claim(1,'rules'),undefined);
  db.set('manual',false);
  assert.equal(gate.sample(db,good,0).slots,1);
});

test('quota protects evidence and never accepts paths', t => {
  const {db}=fixture(t);
  const id = db.claim(1,'rules')!.id;
  db.finish(id,{},Buffer.from('replay'));
  assert.equal(db.clean(2).full,true);
  assert.throws(()=>db.read('../outside'));
  db.stage(1,'rejected');
  assert.equal(db.clean(2).used,0);
  assert.equal(db.db.prepare('SELECT removed FROM replays').get()?.removed,'quota');
  assert.equal(db.db.prepare("SELECT count(*) AS n FROM history WHERE event='cleanup'").get()?.n,1);
});

test('late worker results cannot overwrite cancelled jobs and failures survive restart',async t => {
  const {db,restart}=fixture(t);
  const sample = {cpu:15,ram:8,disk:100,peak:2,full:false};
  const queue = new TrainingQueue(db,()=>({pid:1,result:Promise.resolve({data:42}),stop(){}}));
  queue.tick(1,'rules',sample);
  queue.tick(1,'rules',{...sample,ram:2});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(db.jobs(1)[0].status,'pending');
  assert.equal(db.jobs(1)[0].reason,'resources');
  db.set('paused','');
  queue.tick(1,'rules',sample,0);
  queue.tick(1,'rules',sample,301000);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(restart().jobs(1)[0].reason,'stalled');
});
