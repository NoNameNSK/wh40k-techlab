import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify,parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {estimateEffect,acceptEffect,type EffectModel} from '../../apps/server/practice/paired-value.ts';
import type {MatchReport} from './consequence-match.ts';

const {values}=parseArgs({options:{run:{type:'boolean'},json:{type:'boolean'}}});
const dev=[[2411,9],[2467,10],[2521,11]];
const final=[[2609,9],[2671,10],[2731,11],[2801,9],[2851,10],[2903,11]];
const {model,stable}:{model:EffectModel;stable:EffectModel}=JSON.parse(await readFile('scripts/practice/paired-model.json','utf8'));
const fresh=[[3001,9],[3061,10],[3121,11]];
const affected=[2521,2671,2731,2851,2903];
assert.deepEqual(model.training,stable.training);
assert.deepEqual(model.validation,stable.validation);
const jobs=[...dev,...final,...fresh].flatMap(([seed,page])=>{
  assert.ok(![...model.training,...model.validation].includes(seed));
  if(fresh.some(([n])=>n===seed)){
    return [1,1,2].map((seat,i)=>{
      const variant=i?'guarded':'control';
      return {seed,page,seat,variant,phase:'fresh',name:[variant,seed,page,seat].join('-')};
    });
  }
  const phase=dev.some(([n])=>n===seed)?'development':'final';
  return ['control',...(phase==='development'?['paired']:[]),'stable'].flatMap(variant=>
    (variant==='control'?[1]:[1,2]).map(seat=>({seed,page,seat,variant,phase,name:[variant,seed,page,seat].join('-')})));
});
for(const seed of affected){
  const page=jobs.find(job=>job.seed===seed)!.page;
  jobs.push({seed,page,seat:1,variant:'guarded',phase:'retest',name:'guarded-'+seed+'-'+page+'-1'});
}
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
  assert.ok(variant==='guarded'||variant==='paired'||variant==='stable');
  const active=variant==='paired'?model:stable;
  assert.equal(r.modelHash,contentHash(active));
  assert.equal(r.first,base.report.first);
  assert.ok(r.effects);
  for(const t of r.effects){
    const event=tape.entries[t.version-1];
    assert.equal(event.actor,seat);
    assert.deepEqual(event.action,t.changed?t.alternative:t.original);
    assert.notDeepEqual(t.original,t.alternative);
    const {gain,minimum,maximum}=estimateEffect(active,t.x);
    assert.equal(t.changed,acceptEffect(variant,t.kind,t.x,gain,minimum));
    assert.deepEqual([t.gain,t.minimum,t.maximum],[gain,minimum,maximum]);
  }
  const changes=r.effects.filter(t=>t.changed);
  const index=changes.length?changes[0].version-1:tape.entries.length;
  assert.equal(contentHash(tape.entries.slice(0,index)),contentHash(base.tape.entries.slice(0,index)),name);
  if(changes.length)assert.deepEqual(changes[0].original,base.tape.entries[index].action);
  else{
    assert.equal(tape.entries.length,base.tape.entries.length);
    assert.equal(r.digest,base.report.digest);
  }
  const margin=(p:number[])=>p[seat-1]-p[2-seat];
  rows.push({name,phase,variant,seat,seed,points:r.points,margin:margin(r.points),delta:margin(r.points)-margin(base.report.points),
    commands:r.commands,fallback:r.fallback,changes:changes.length,decisions:r.effects.map(({version,round,kind,gain,minimum,maximum,changed})=>
      ({version,round,kind,gain,minimum,maximum,changed}))});
}
const summary=[];
for(const [variant,phase] of [['paired','development'],['stable','development'],['stable','final'],['guarded','retest'],['guarded','fresh']]){
  const g=rows.filter(r=>r.phase===phase&&r.variant===variant);
  summary.push({variant,phase,games:g.length,wins:g.filter(r=>r.margin>0).length,draws:g.filter(r=>!r.margin).length,
    losses:g.filter(r=>r.margin<0).length,changed:g.filter(r=>r.changes).length,better:g.filter(r=>r.delta>0).length,
    worse:g.filter(r=>r.delta<0).length,delta:g.reduce((n,r)=>n+r.delta,0),decisions:g.reduce((n,r)=>n+r.decisions.length,0),
    replacements:g.reduce((n,r)=>n+r.changes,0)});
}
if(values.json)console.log(JSON.stringify({modelHash:contentHash(model),stableHash:contentHash(stable),summary,controls:[...controls.values()].map(r=>r.report),rows},null,2));
else console.table(summary);
