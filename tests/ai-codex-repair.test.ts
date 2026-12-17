import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TrainingJournal } from '../scripts/training/journal.ts';
import { scan, promote, readCandidate } from '../scripts/training/codex-repair.ts';

function setup(t:TestContext) {
  const base=mkdtempSync(join(tmpdir(),'ncf-codex-'));
  const home=join(base,'trainer');
  const journal=new TrainingJournal(home);
  t.after(()=>{journal.close();rmSync(base,{recursive:true,force:true});});
  const config={enabled:true,cli:'unused',homes:[home],dailyLimit:1};
  const publish=(value:boolean)=>writeFileSync(join(home,'config.json'),JSON.stringify({publish:value}));
  publish(false);
  function fail(cycle:number,reason:string,partial=false){
    journal.schedule('rules',{rules:'rules'},[{cycle,stage:'replay',seed:1717,army:0,seat:1,scenario:'match'}]);
    const {id}=journal.claim(cycle,'rules')!;
    journal.log('diagnosis',{cycle,id,reason,attempt:1,partial,hash:'case',game:1,phase:3});
    journal.interrupt(id,'engine');
  }
  return {base,config,journal,publish,fail};
}

test('only distinct reproduced local failures spend a model call, including after restart',t=>{
  const {base,config,journal,publish,fail}=setup(t);
  fail(1,'blocked 1-2-3');
  fail(2,'blocked 1-3-9');
  fail(3,'other');
  fail(4,'preview',true);
  let probes=0,calls=0;
  function run(enabled=true,ram=9) {
    scan(base,config,()=>enabled,(_home,_id,file)=>{
      probes++;
      writeFileSync(file,'{}');
      return 'reproduced';
    },()=>{calls++;throw Error('unsafe patch');},()=>ram*1024**3);
  }
  publish(true);run();
  publish(false);run(false);run(true,2);
  journal.set('manual',true);run();journal.set('manual',false);
  assert.equal(probes,0);
  run();run();run();
  assert.equal(probes,2);
  assert.equal(calls,1);
  assert.match(readFileSync(join(base,'events.jsonl'),'utf8'),/review/);
  assert.ok(journal.jobs(1).every(job=>job.status==='failed'&&!job.output));
});

test('fixed and incomplete positions never invoke Codex',t=>{
  const {base,config,fail}=setup(t);
  fail(1,'already resolved');fail(2,'partial',true);fail(3,'missing');
  let probes=0;
  for(let i=0;i<2;i++)scan(base,config,()=>true,()=>++probes===1?'already-fixed':'unavailable',
    ()=>assert.fail('unexpected call'),()=>10*1024**3);
  assert.equal(probes,2);
});

test('the candidate is confined to AI decisions and a new test, and local edits win',t=>{
  const {base}=setup(t);
  const file='apps/server/ai-policy.ts',other='apps/server/ai-shooting-policy.ts',test='tests/new.test.ts';
  mkdirSync(join(base,'apps/server'),{recursive:true});mkdirSync(join(base,'tests'));
  const original=new Map([[file,'original'],[other,'same']]);
  const put=(path:string,data:string)=>writeFileSync(join(base,path),data);
  put(file,'updated');put(other,'same');put(test,"test.skip('bad',()=>{})");
  assert.throws(()=>readCandidate(base,test,original),/regression/);
  put(test,"test('good',()=>{})");put(file,"import fs from 'node:fs'");
  assert.throws(()=>readCandidate(base,test,original),/review/);
  put(file,'updated');
  const candidate=readCandidate(base,test,original);
  assert.deepEqual([...candidate.keys()],[file,test]);
  put(file,'user edit');
  assert.throws(()=>promote(base,base,test,original,candidate),/local edits/);
  assert.equal(readFileSync(join(base,file),'utf8'),'user edit');
});
