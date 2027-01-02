import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify,parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {acceptTactic,predict,type Specialists} from '../../apps/server/practice/specialists.ts';
import type {MatchReport} from './consequence-match.ts';

const {values}=parseArgs({options:{run:{type:'boolean'},json:{type:'boolean'}}});
const pilot=[[3803,9],[3863,10],[3911,11]];
const test=[[4001,9],[4051,10],[4357,11],[4409,9],[4231,10],[4283,11]];
const fresh=[[4451,9],[4513,10],[4567,11],[4621,9],[4673,10],[4721,11]];
const {model}:{model:Specialists}=JSON.parse(await readFile('scripts/practice/tactical-model.json','utf8'));
const jobs=[...pilot,...test,...fresh].flatMap(([seed,page])=>{
  assert.ok(![...model.training,...model.validation].includes(seed));
  const phase=pilot.some(([n])=>n===seed)?'development':fresh.some(([n])=>n===seed)?'fresh':'final';
  return ['control',...(phase==='development'?['specialists']:[]),phase==='fresh'?'evidence':'adjusted'].flatMap(variant=>
    (variant==='control'?[1]:[1,2]).map(seat=>({seed,page,seat,variant,phase,name:[variant,seed,page,seat].join('-')})));
});
if(values.run){
  const queue=jobs.slice();
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const job=queue.shift()!;
      await promisify(execFile)(process.execPath,['scripts/practice/consequence-match.ts',...job.name.split('-')]);
    }
  }));
}
type RecordFile={report:MatchReport;tape:Tape};
const controls=new Map<number,RecordFile>();
const rows=[];
for(const {seed,page,seat,name,phase,variant} of jobs){
  const record:RecordFile=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8'));
  const {report:r,tape}=record;
  assert.ok(r.name===name&&r.seed===seed&&r.variant===variant&&r.seat===seat&&Number(r.page)===page&&
    r.layout?.endsWith('-p'+page)&&r.finished&&r.round===5&&!r.illegal&&!r.failure&&r.replay&&
    r.commands===tape.entries.length&&r.digest===tape.entries.at(-1)?.digest,name);
  if(variant==='control'){controls.set(seed,record);continue;}
  const base=controls.get(seed)!;
  assert.equal(r.modelHash,contentHash(model));
  assert.equal(r.first,base.report.first);
  assert.ok(r.tactical);
  for(const t of r.tactical){
    const event=tape.entries[t.version-1];
    assert.equal(event.actor,seat);
    assert.equal(event.action.type,t.kind);
    assert.equal(t.gain,predict(model.weights[t.kind],t.x));
    assert.equal(t.changed,acceptTactic(t.kind,t.x,t.gain,variant!=='specialists',variant==='evidence'));
  }
  const changes=r.tactical.filter(t=>t.changed);
  assert.equal(new Set(changes.map(t=>t.kind)).size,changes.length);
  const index=changes.length?changes[0].version-1:tape.entries.length;
  assert.equal(contentHash(tape.entries.slice(0,index)),contentHash(base.tape.entries.slice(0,index)),name);
  if(changes.length)assert.notDeepEqual(tape.entries[index].action,base.tape.entries[index].action);
  else{
    assert.equal(tape.entries.length,base.tape.entries.length);
    assert.equal(r.digest,base.report.digest);
  }
  const margin=(p:number[])=>p[seat-1]-p[2-seat];
  rows.push({name,phase,variant,seat,seed,points:r.points,control:base.report.points,margin:margin(r.points),
    delta:margin(r.points)-margin(base.report.points),commands:r.commands,fallback:r.fallback,
    changes:changes.length,decisions:r.tactical});
}
const summary=[];
for(const [variant,phase] of [['specialists','development'],['adjusted','development'],['adjusted','final'],['evidence','fresh']]){
  const g=rows.filter(r=>r.phase===phase&&r.variant===variant);
  summary.push({variant,phase,games:g.length,wins:g.filter(r=>r.margin>0).length,draws:g.filter(r=>!r.margin).length,
    losses:g.filter(r=>r.margin<0).length,changed:g.filter(r=>r.changes).length,better:g.filter(r=>r.delta>0).length,
    worse:g.filter(r=>r.delta<0).length,delta:g.reduce((n,r)=>n+r.delta,0),decisions:g.reduce((n,r)=>n+r.decisions.length,0),
    replacements:g.reduce((n,r)=>n+r.changes,0)});
}
if(values.json)console.log(JSON.stringify({summary,rows},null,2));
else console.table(summary);
