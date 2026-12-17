import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtempSync, rmSync } from 'node:fs';
import { activeTacticalPolicy as base } from '../apps/server/ai-tactical-policy.ts';
import { TrainingJournal } from '../scripts/training/journal.ts';
import { checkRepairs, preferRepair, scheduledRepair } from '../scripts/training/repair.ts';
import type { Pair } from '../scripts/training/corpus.ts';
import { candidate, series } from './training-series.ts';

const [failed,other]=series(candidate,base,200).schedule.map(({scenario},i):Pair=>({
  scenario:{...scenario,factions:'match-'+i},ids:['a','b'],
}));

for(const mode of ['fixed','same-version','validation','blocked','unavailable','different-seed'] as const) {
  test('training repair gate · '+mode,async t=>{
    const dir=mkdtempSync(join(tmpdir(),'repair-'));
    const archive=join(dir,'old');
    const old=new TrainingJournal(archive), j=new TrainingJournal(join(dir,'new'));
    t.after(()=>{old.close(); j.close(); rmSync(dir,{recursive:true,force:true});});
    const task={cycle:1,stage:mode==='validation'?'validate' as const:'replay' as const,
      game:2,seat:2,army:0,seed:mode==='different-seed'?1999:1717,scenario:'failed',pair:failed};
    old.schedule('old',{rules:'old'},[task]);
    old.interrupt(old.claim(1,'old')!.id,'engine');
    const before=old.jobs(1);
    let calls=0;
    const run=()=>checkRepairs(j,mode==='same-version'?'old':'new',[archive],async()=>{
      calls++;
      return mode==='blocked'||mode==='unavailable'?mode:'advanced';
    });
    j.set('manual',true);
    await run();
    assert.equal(calls,0);
    j.set('manual',false);
    await run();
    await run();
    assert.equal(calls,1);
    assert.deepEqual(old.jobs(1),before);
    assert.equal(before[0].status,'failed');
    assert.equal(before[0].output,null);
    const selection=preferRepair(j,[failed,other]);
    assert.deepEqual(selection.regular,[other]);
    if(mode==='fixed') {
      assert.deepEqual(selection.pairs,[other,failed]);
      assert.ok(selection.retry);
      assert.equal(preferRepair(j,[other]).retry,undefined);
      scheduledRepair(j,selection.retry,1);
      await run();
      assert.equal(calls,1);
    }
    assert.deepEqual(preferRepair(j,[failed,other]).pairs,[other]);
  });
}
