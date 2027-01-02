import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify,parseArgs} from 'node:util';
import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';
import type {Seat} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,replayTape,type Tape,type Action} from '../../apps/server/practice/simulator.ts';
import type {Mode} from '../../apps/server/practice/probability-policy.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';

const dir='.practice-artifacts/probability/';
const fixtures=[[601,9],[653,10],[701,11],[743,9],[797,10],[839,11],[887,9],[941,10],[997,11]];
const modes=['control','expected','probabilistic'] as const;
type Variant=typeof modes[number];
const jobs=fixtures.flatMap(([seed,page])=>modes.flatMap(variant=>
  (variant==='control'?[1] as const:[1,2] as const).map(seat=>({seed,page,seat,variant,name:[seed,page,variant,seat].join('-')}))));
type Job=typeof jobs[number];
type Trace={version:number;round:number;kind:string;original:Action;action:Action;details:unknown;changed:boolean};
const filename=(job:Job)=>dir+job.name+'.json';

async function play(job:Job){
  const {seed,page,seat,variant}=job;
  const scenario=await loadPracticeScenario();
  const board=scenario.layouts.find(l=>l.id.endsWith('-p'+page));
  assert.ok(board);
  scenario.config.layouts=scenario.layouts=[board];
  const trace:Trace[]=[];
  const policy=labPolicy();
  const result=await runPracticeGame(scenario,{seed,policies:{1:policy,2:policy},maxGameMs:900000,maxCommands:2000,
    onDecision(sim,actor,d){
      const s=sim.observe(actor);
      const {original,prediction,action}=refineDecision(s,actor,d,actor===seat?variant:'control');
      d.action=action;
      if(!prediction)return;
      const changed=contentHash(original)!==contentHash(prediction.action);
      trace.push({version:sim.version,round:s.round,original,...prediction,changed});

    }
  });
  const proof=await replayTape(scenario.config,result.tape);
  const s=result.state;
  const points=([1,2] as const).map(i=>{
    const p=s.scores?.[i];return (p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0);
  });
  const report={...job,layout:s.layout?.id,first:s.firstPlayer,points,round:s.round,finished:result.finished,
    failure:result.failure,illegal:result.illegal,replay:proof.ok,commands:result.metrics.commands,digest:result.digest,
    fallback:result.decisions.filter(d=>d.fallback).length,trace};
  await mkdir(dir,{recursive:true});
  await writeFile(filename(job),JSON.stringify({report,tape:result.tape}));
  assert.ok(result.finished&&proof.ok&&!result.illegal&&!result.failure&&s.round===5,JSON.stringify({...report,trace:undefined}));
  console.log(job.name,points,trace.length,trace.filter(r=>r.changed).length);
}
type RecordFile={report:Job&{layout:string;first:Seat;points:number[];round:number;finished:boolean;failure?:string;
  illegal:number;replay:boolean;commands:number;digest:string;fallback:number;trace:Trace[]};tape:Tape};
async function load(job:Job){
  const record=JSON.parse(await readFile(filename(job),'utf8')) as RecordFile;
  const {report:r,tape}=record;
  assert.ok(r.name===job.name&&r.seed===job.seed&&r.page===job.page&&r.variant===job.variant&&r.seat===job.seat&&
    r.layout.endsWith('-p'+job.page)&&r.round===5&&r.finished&&!r.illegal&&!r.failure&&r.replay&&r.commands===tape.entries.length&&
    r.digest===tape.entries.at(-1)?.digest,job.name);
  for(const t of r.trace){
    const entry=tape.entries[t.version-1];
    assert.equal(t.changed,contentHash(t.original)!==contentHash(t.action));
    assert.equal(entry.actor,job.seat);
    assert.deepEqual(entry.action,t.action);
  }
  return record;
}
async function compare(job:Job,base:RecordFile){
  const {report:r,tape}=await load(job);
  const changes=r.trace.filter(t=>t.changed);
  const b=base.report;
  assert.equal(r.layout,b.layout);
  assert.equal(r.first,b.first);
  if(!changes.length)assert.deepEqual(tape.entries,base.tape.entries,job.name);
  else{
    const i=changes[0].version-1;
    assert.deepEqual(tape.entries.slice(0,i),base.tape.entries.slice(0,i),job.name);
    assert.deepEqual(changes[0].original,base.tape.entries[i].action);
  }
  const margin=(points:number[])=>points[r.seat-1]-points[2-r.seat];
  return {...job,points:r.points,margin:margin(r.points),delta:margin(r.points)-margin(b.points),commands:r.commands,
    fallback:r.fallback,predictions:r.trace.length,changes:changes.map(t=>[t.version,t.kind])};
}
async function summarize(json:boolean){
  const rows:Awaited<ReturnType<typeof compare>>[]=[];
  const controls=[];
  let identicalTapes=0;
  for(const [seed,page] of fixtures){
    const [control,...games]=jobs.filter(j=>j.seed===seed);
    const base=await load(control);
    controls.push({seed,page,points:base.report.points,commands:base.report.commands,fallback:base.report.fallback});
    for(const game of games)rows.push(await compare(game,base));
    for(const seat of [1,2]){
      const [expected,probabilistic]=games.filter(g=>g.seat===seat);
      const a=await load(expected),b=await load(probabilistic);
      if(contentHash(a.tape.entries)===contentHash(b.tape.entries))identicalTapes++;
    }
  }
  function stats(variant:Mode,finalOnly:boolean){
    const games=rows.filter(r=>r.variant===variant&&(!finalOnly||r.seed>=887));
    return {variant,scope:finalOnly?'final':'all',games:games.length,wins:games.filter(g=>g.margin>0).length,
      draws:games.filter(g=>g.margin===0).length,losses:games.filter(g=>g.margin<0).length,
      changed:games.filter(g=>g.changes.length).length,better:games.filter(g=>g.delta>0).length,
      worse:games.filter(g=>g.delta<0).length,delta:games.reduce((n,g)=>n+g.delta,0)};
  }
  const summary=([false,true]).flatMap(f=>[stats('expected',f),stats('probabilistic',f)]);
  if(json)console.log(JSON.stringify({summary,identicalTapes,controls,rows},null,2));
  else{console.table(summary);console.log('Identical expected and probabilistic tapes: '+identicalTapes);console.log('Verified '+rows.length+' matches and '+controls.length+' V5 controls');}
}
// Development labels from the bot's own visible inputs. Keep final pairs out.
async function exportTraining(){
  for(const job of jobs.filter(j=>j.variant==='probabilistic'&&j.seed<887)){
    const {report,tape}=await load(job);
    for(const step of report.trace){
      const entry=tape.entries[step.version-1];
      console.log(JSON.stringify({game:job.name,seat:job.seat,round:step.round,version:step.version,
        decision:step.kind,incumbent:step.original,chosen:entry.action,forecast:step.details}));
    }
  }
}
const {values}=parseArgs({options:{run:{type:'boolean'},json:{type:'boolean'},game:{type:'string'},labels:{type:'boolean'}}});
if(values.labels)await exportTraining();else if(values.game){
  const job=jobs.find(j=>j.name===values.game);
  assert.ok(job,'Unknown game');
  await play(job);
}else{
  if(values.run){
    const queue=[...jobs];
    await Promise.all(Array.from({length:6},async()=>{
      while(queue.length){
        const job=queue.shift()!;
        const result=await promisify(execFile)(process.execPath,[fileURLToPath(import.meta.url),'--game',job.name]);
        console.error(result.stdout.trim());
      }
    }));
  }
  await summarize(!!values.json);
}
