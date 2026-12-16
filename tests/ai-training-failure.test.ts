import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { initial } from '@techlab/protocol';
import { TrainingJournal, digest } from '../scripts/training/journal.ts';
import { preserveFailure, writeFailure, type Refusal } from '../scripts/training/failure.ts';
import { TrainingQueue } from '../scripts/training/queue.ts';

const policies = { candidatePolicy:'candidate', baselinePolicy:'base' };
const reason = 'Сначала завершите Suboptimal Facade';
const refused: Refusal[] = [
  { actor:2, action:{type:'declineChargeDeclarationStratagem'}, reason },
  { actor:1, action:{type:'useRosterStratagem',rule:'Suboptimal Facade',units:['1-0']}, reason },
];
const task = { cycle:1, stage:'validate' as const, game:2, seed:1717, seat:2, army:0, scenario:'case' };
const state = { ...initial, round:3, phase:3, active:2 as const,
  pendingChargeDeclaration:{type:'rollCharge' as const,id:'2-0-0-0',target:'1-0-0-0'},
  reanimation:{owner:1 as const,commandEnd:false,queue:[{rule:'Suboptimal Facade' as const,unit:'1-0',remaining:2}]} };

function setup(t: TestContext) {
  const home = mkdtempSync(join(tmpdir(),'facade-'));
  let j = new TrainingJournal(home);
  t.after(()=>{j.close();rmSync(home,{recursive:true,force:true});});
  const dir = join(home,'attempt');
  mkdirSync(dir);
  j.schedule('rules',{rules:'rules'},[task]);
  const id = j.claim(1,'rules')!.id;
  const log = () => JSON.parse(String(j.db.prepare("SELECT details FROM history WHERE event='diagnosis' ORDER BY seq DESC").get()!.details));
  return {dir,home,j,id,log,reopen() {
    rmSync(dir,{recursive:true});
    j.close();
    j = new TrainingJournal(home);
    return j;
  }};
}

for (const rejected of [refused, []]) test('Точный снимок после очистки, отказов ' + rejected.length, t => {
  const f = setup(t);
  const input = { ...policies, game:2, seed:1717, candidateSeat:2 as const, event:230, state,
    runFingerprint:'run', rulesFingerprint:'rules', firstRoster:'left', secondRoster:'right',
    reason:rejected.length ? reason : 'Нет кандидатов', refused:rejected, environment:'SECRET_SENTINEL' };
  writeFailure(pathToFileURL(f.dir + sep),input);
  const file = readFileSync(join(f.dir,'02-failure.json'),'utf8');
  assert.ok(!file.includes('SECRET_SENTINEL'));
  preserveFailure(f.j,f.dir,f.id,2,policies,'exit-1');
  f.j.interrupt(f.id,'engine');
  const j = f.reopen();
  const row = f.log();
  assert.equal(row.reason,input.reason);
  assert.equal(row.id,f.id);
  assert.equal(row.attempt,1);
  assert.equal(row.partial,false);
  const bytes = j.read(row.hash);
  assert.equal(digest(bytes),row.hash);
  const saved = JSON.parse(bytes.toString());
  assert.deepEqual(saved.task,task);
  assert.equal(saved.frame.event,230);
  assert.equal(saved.frame.state.phase,3);
  assert.deepEqual(saved.frame.state.reanimation,state.reanimation);
  assert.deepEqual(saved.frame.state.pendingChargeDeclaration,state.pendingChargeDeclaration);
  assert.deepEqual(saved.frame.refused,rejected);
  if (rejected.length) {
    const output = execFileSync(process.execPath, ['--disable-warning=ExperimentalWarning',
      'scripts/training/diagnose.ts', f.home, f.id.slice(0,12)], {encoding:'utf8'});
    const {dir,sameVersion} = JSON.parse(output);
    assert.equal(sameVersion,false);
    assert.equal(join(dir,'..'),tmpdir());
    t.after(()=>rmSync(dir,{recursive:true,force:true}));
    assert.deepEqual(JSON.parse(readFileSync(join(dir,'position.json'),'utf8')),saved);
    assert.equal(j.jobs(1)[0].status,'failed');
  }
  assert.equal(j.jobs(1)[0].output,null);
  assert.equal(j.jobs(1)[0].status,'failed');
  assert.equal(j.clean(1).used,0);
  assert.throws(()=>j.read(row.hash));
  assert.ok(j.read(saved.manifest).length);
  const cleanup = j.db.prepare("SELECT details FROM history WHERE event='cleanup'").get()!;
  assert.equal(JSON.parse(String(cleanup.details)).hash,row.hash);
});

test('При аварийном выходе отмечается последний читаемый кадр', t=>{
  const f=setup(t);
  writeFileSync(join(f.dir,'02-failure.json'),'{');
  writeFileSync(join(f.dir,'live.json'),JSON.stringify({state,event:9,labels:['private-label']}));
  preserveFailure(f.j,f.dir,f.id,2,policies,'exit-1');
  const next=f.reopen();
  const row=f.log();
  assert.equal(row.partial,true);
  assert.equal(row.exactError,'json');
  assert.equal(row.reason,'exit-1');
  const data=JSON.parse(next.read(row.hash).toString());
  assert.equal(data.frame.event,9);
  assert.equal(data.frame.labels,undefined);
  assert.equal(data.partial,true);
});

test('Повреждённый, отсутствующий и незаписанный снимки сохраняют причину сбоя', t=>{
  const f=setup(t);
  const save=()=>preserveFailure(f.j,f.dir,f.id,2,policies,'stalled');
  save();
  assert.equal(f.log().missing,'ENOENT');
  writeFileSync(join(f.dir,'live.json'),'{}');
  save();
  assert.equal(f.log().missing,'invalid');
  writeFileSync(join(f.dir,'live.json'),JSON.stringify({state,event:5}));
  t.mock.method(f.j,'save',()=>{throw Object.assign(Error('disk'),{code:'ENOSPC'});});
  save();
  assert.equal(f.log().missing,'storage-ENOSPC');
  assert.equal(f.log().reason,'stalled');
  assert.equal(f.log().hash,undefined);
});

test('Пауза и зависание передают исполнителю разные причины', async t=>{
  const {j,id}=setup(t);
  j.interrupt(id,'manual');
  const reasons:string[]=[];
  const queue=new TrainingQueue(j,()=> {
    let rejectAttempt!: (error:Error)=>void;
    const result=new Promise<{data:unknown}>((_,reject)=>{rejectAttempt=reject;});
    return {pid:1,result,stop(reason){reasons.push(reason);rejectAttempt(Error(reason));}};
  });
  const sample={cpu:20,ram:10,disk:100,peak:1,full:false};
  queue.tick(1,'rules',sample,0);
  queue.pause('manual');
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(j.jobs(1)[0].status,'pending');
  j.set('manual',false);
  queue.tick(1,'rules',sample,1);
  queue.tick(1,'rules',sample,300002);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(reasons,['manual','stalled']);
  assert.equal(j.jobs(1)[0].status,'failed');
});
