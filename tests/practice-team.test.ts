import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {fields,utility} from '../apps/server/practice/team-position.ts';
import {partners,coordinatedGain,TeamSession} from '../apps/server/practice/team-planner.ts';
import {training,validation} from '../scripts/practice/outcome-cases.ts';

test('a pair needs different units, not different models of the same unit',()=>{
  const a={type:'reformUnit' as const,id:'1-1-0-0',moves:[]};
  const b={...a,id:'1-1-1-0'},c={...a,id:'1-2-0-0'};
  assert.equal(partners(a,[a,b]),undefined);
  assert.deepEqual(partners(a,[a,b,c,c]),[[a],[c]]);
});
test('joint features and roster splits match the fitted model',()=>{
  const read=(file:string)=>JSON.parse(readFileSync(file,'utf8'));
  const rows=read('docs/ai/team-samples.json');
  const model=read('scripts/practice/team-model.json');
  assert.equal(model.hash,contentHash(rows));
  assert.deepEqual(fields,model.fields);
  assert.deepEqual(model.seeds,[...training,...validation].map(t=>t[0]));
  assert.equal(new Set(model.seeds).size,model.seeds.length);
  assert.equal(rows.length,model.metrics.train+model.metrics.test);
  for(const row of rows)assert.ok(Number.isFinite(utility(model.weights,row.x)));
  assert.throws(()=>utility(model.weights,[1]));
});

test('joint gain must justify changing the plan without reducing projected mission VP',()=>{
  const base=fields.map(()=>0);
  const alt=base.slice();
  alt[fields.indexOf('reserve')]=1;
  assert.equal(coordinatedGain(base,alt),false);
  alt[fields.indexOf('covered')]=.25;
  assert.equal(coordinatedGain(base,alt),true);
  alt[fields.indexOf('primary')]=-3;
  assert.equal(coordinatedGain(base,alt),false);
  alt[fields.indexOf('secondary')]=5;
  assert.equal(coordinatedGain(base,alt),true);
});
test('session state never leaks between games',()=>{
  const a=new TeamSession(true),b=new TeamSession(true);
  a.tried.add(1);
  assert.equal(b.tried.size,0);
  assert.notEqual(a.traces,b.traces);
});
