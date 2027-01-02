import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {parseArgs,promisify} from 'node:util';
import type {MatchReport} from './consequence-match.ts';
import {needsMorePairs,gainThreshold} from '../../apps/server/practice/consequences.ts';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';

const {values}=parseArgs({options:{run:{type:'boolean'},json:{type:'boolean'},learned:{type:'boolean'},adaptive:{type:'boolean'}}});
assert.ok(!(values.adaptive&&values.learned));
const adaptive=values.adaptive||values.learned;
const learned=values.learned?JSON.parse(await readFile('scripts/practice/v5-model.json','utf8')):undefined;
const dev=values.learned?[[2027,9],[2081,10],[2131,11]]:values.adaptive?[[1423,9],[1481,10],[1531,11]]:[[701,11],[797,10],[887,9],[997,11]];
const final=values.learned?[[2213,9],[2267,10],[2311,11]]:values.adaptive?[[1601,9],[1663,10],[1723,11],[1789,9],[1823,10],[1877,11]]:
  [[1103,9],[1151,10],[1201,11],[1259,9],[1301,10],[1361,11]];
const [pilot,revised]=values.learned?['modeled','calibrated']:values.adaptive?['adaptive','tuned']:['pilot','revised'];
const jobs=[...dev,...final].flatMap(([seed,page])=>[
  ['control',seed,page,1],
  ...(dev.some(([n])=>n===seed)?[[pilot,seed,page,1],[pilot,seed,page,2]]:[]),
  [revised,seed,page,1],[revised,seed,page,2]
]);
const fresh=[[1931,9],[1993,11]];
if(values.adaptive){
  // Only three previous games stopped early on a favourable mean. Keep
  // targeted retests separate from the two new paired fixtures.
  for(const [seed,page] of [[1663,10],[1723,11],[1823,10]])jobs.push(['confirmed',seed,page,2]);
  for(const [seed,page] of fresh)jobs.push(['control',seed,page,1],['confirmed',seed,page,1],['confirmed',seed,page,2]);
}
if(values.run){
  const queue=jobs.slice();
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const job=queue.shift()!;
      const r=await promisify(execFile)(process.execPath,['scripts/practice/consequence-match.ts',...job.map(String)]);
      console.error(r.stdout.trim());
    }
  }));
}
type RecordFile={report:MatchReport;tape:Tape};
const controls=new Map<number,RecordFile>();
const rows=[];
for(const job of jobs){
  const name=job.join('-');
  const record=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as RecordFile;
  const {report:r,tape}=record;
  assert.ok(r.name===name&&r.variant===job[0]&&r.seed===job[1]&&Number(r.page)===job[2]&&r.seat===job[3]&&
    r.layout?.endsWith('-p'+r.page)&&r.finished&&!r.failure&&!r.illegal&&r.round===5&&r.replay&&
    r.commands===tape.entries.length&&r.digest===tape.entries.at(-1)?.digest,name);
  if(r.variant==='control'){controls.set(r.seed,record);continue;}
  if(learned){
    const model=r.variant==='modeled'?learned.model:learned.calibrated;
    assert.equal(r.modelHash,contentHash(model));
    assert.ok(![...model.training,...model.validation].includes(r.seed));
  }
  const base=controls.get(r.seed)!;
  assert.equal(r.first,base.report.first);
  const changes=r.trace.filter(t=>t.changed);
  for(const t of r.trace){
    const entry=tape.entries[t.version-1];
    assert.equal(entry.actor,r.seat);
    assert.deepEqual(entry.action,t.action);
    if(!t.failure){
      assert.ok(t.samples.length>=2&&t.samples.length<=(adaptive?5:2));
      assert.equal(new Set(t.samples.map(x=>x.seed)).size,t.samples.length);
      if(adaptive){
        const gains=t.samples.map(x=>x.gain);
        for(let n=2;n<=gains.length;n++)
          assert.equal(needsMorePairs(gains.slice(0,n),r.variant==='confirmed'||values.learned),n<gains.length,name+' decision '+t.version);
      }
    }
    if(t.changed){
      assert.notDeepEqual(t.action,t.original);
      assert.deepEqual(t.action,t.alternative);
      assert.ok(!t.failure);
    }else assert.deepEqual(t.action,t.original);
  }
  if(!changes.length)assert.deepEqual(tape.entries,base.tape.entries,name);
  else{
    const i=changes[0].version-1;
    assert.deepEqual(tape.entries.slice(0,i),base.tape.entries.slice(0,i),name);
    assert.deepEqual(changes[0].original,base.tape.entries[i].action);
  }
  const margin=(p:number[])=>p[r.seat-1]-p[2-r.seat];
  const phase=r.variant==='confirmed'?(fresh.some(([n])=>n===r.seed)?'fresh':'retest'):
    dev.some(([n])=>n===r.seed)?'development':'final';
  rows.push({name,phase,variant:r.variant,
    seed:r.seed,seat:r.seat,points:r.points,margin:margin(r.points),delta:margin(r.points)-margin(base.report.points),
    commands:r.commands,fallback:r.fallback,comparisons:r.trace.length,incomplete:r.trace.filter(t=>t.failure).length,
    ...(learned?{modelHash:r.modelHash}:{}),
    ...(adaptive?{decisions:r.trace.map(t=>({version:t.version,source:t.source,kind:t.kind,reason:t.reason,
      ...(learned?{modeled:t.samples.reduce((n,x)=>n+(x.base.modeled??0)+(x.candidate.modeled??0),0),
        overrides:t.samples.reduce((n,x)=>n+(x.base.overrides??0)+(x.candidate.overrides??0),0)}:{}),
      pairs:t.samples.length,
      crossed:!t.failure&&((t.samples[0].gain+t.samples[1].gain)/2>gainThreshold)!==((t.gain??0)>gainThreshold),
      gains:t.samples.map(x=>Number(x.gain.toFixed(3))),changed:t.changed}))}:{}),
    changes:changes.map(t=>[t.version,t.kind])});
}
const summary=[];
const groups=[[pilot,'development'],[revised,'development'],[revised,'final']];
if(values.adaptive)groups.push(['confirmed','retest'],['confirmed','fresh']);
for(const [variant,phase] of groups){
  const games=rows.filter(x=>x.phase===phase&&x.variant===variant);
  const decisions=games.flatMap(x=>x.decisions??[]);
  summary.push({variant,phase,games:games.length,wins:games.filter(r=>r.margin>0).length,draws:games.filter(r=>!r.margin).length,
    losses:games.filter(r=>r.margin<0).length,changed:games.filter(r=>r.changes.length).length,
    better:games.filter(r=>r.delta>0).length,worse:games.filter(r=>r.delta<0).length,delta:games.reduce((a,r)=>a+r.delta,0),
    comparisons:games.reduce((n,r)=>n+r.comparisons,0),incomplete:games.reduce((n,r)=>n+r.incomplete,0),
    ...(learned?{modeled:decisions.reduce((n,d)=>n+(d.modeled??0),0),
      overrides:decisions.reduce((n,d)=>n+(d.overrides??0),0)}:{}),
    ...(adaptive?{ranked:decisions.filter(t=>t.source==='ranked').length,
      crossed:decisions.filter(t=>t.crossed).length,extended:decisions.filter(t=>t.pairs>2).length,pairs:decisions.reduce((n,t)=>n+t.pairs,0)}:{})});
}
if(values.json)console.log(JSON.stringify({summary,controls:[...controls.values()].map(({report})=>report),rows},null,2));
else{console.table(summary);console.log('Verified '+rows.length+' matches and '+controls.size+' V5 controls');}
