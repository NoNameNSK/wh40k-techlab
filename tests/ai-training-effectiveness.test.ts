import { test } from 'node:test';
import assert from 'node:assert/strict';
import { informative } from '../scripts/training/learning.ts';
import type { Decision } from '../apps/server/ai-policy.ts';

const move=(x:number,fixed=0,mission=0):Decision=>({
  action:{type:'moveUnit',id:'1-0-0-0',position:{x,y:12}},
  movement:{fixed,features:{mission,concealment:0,territory:0,role:0,nextTurn:0,safety:0},score:fixed+mission}
});

test('a different recorded move is not evidence for tuning pressure',()=>{
  const top=move(10);
  for(const group of ['attackPressure','deploymentPressure'] as const){
    assert.equal(informative(group,top,Array.from({length:5},()=>move(10))),false);
    assert.equal(informative(group,top,[top,undefined,move(12)]),true);
  }
  assert.equal(informative('movementWeights',top,[move(11,-3,1)]),false);
  assert.equal(informative('movementWeights',top,[move(11,-1,1)]),true);
});

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beginFit, type FitProgress } from '../scripts/training/fit-cache.ts';
import { outcome } from '../scripts/training/learning.ts';

test('resume only completed identical rollouts across attempts and report progress',t=>{
  const home=mkdtempSync(join(tmpdir(),'fit-check-'));
  t.after(()=>rmSync(home,{recursive:true,force:true}));
  const rows:FitProgress[]=[];
  const open=(rules='v1')=>beginFit(home,JSON.stringify({plan:{rules}}),row=>rows.push(row));
  const point={replay:'a',event:3,actor:1 as const,action:move(2).action,seed:12};
  const first=open();
  try {
    first.run.position('train',0,2,3);
    first.run.skip();
    first.run.evaluate(point,()=>outcome(12,2,50));
    assert.equal(first.run.evaluate({...point,seed:13},()=>undefined),undefined);
  } finally {first.close();}
  const next=open();
  try {
    assert.deepEqual(next.run.evaluate(point,()=>assert.fail('duplicate')),outcome(12,2,50));
    for(const change of [{seed:13},{event:4},{action:move(4).action},{actor:2 as const},{replay:'b'},
        {horizon:'shot' as const},{horizon:'turn' as const},{horizon:'reply' as const}]){
      const p={...point,...change};
      assert.deepEqual(next.run.evaluate(p,()=>outcome(p.seed,5,10)),outcome(p.seed,5,10));
    }
    assert.equal(rows.at(-1)?.reused,1);
    assert.equal(rows.at(-1)?.computed,8);
    assert.equal(rows[1].skipped,1);
    next.run.position('validation',0,3,17);
    assert.equal(rows.at(-1)?.remainingMs,undefined);
  } finally { next.close(); }
  const other=open('v2');
  try {
    assert.equal(other.run.evaluate(point,()=>undefined),undefined);
  } finally {other.close();}
});
