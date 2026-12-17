import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cpSync,mkdtempSync,rmSync } from 'node:fs';
import { activeTacticalPolicy as base } from '../apps/server/ai-tactical-policy.ts';
import { policyVariant } from '../scripts/training/learning.ts';
import { TrainingJournal } from '../scripts/training/journal.ts';
import { Coordinator,activeBase,latest,tournamentBlock } from '../scripts/training/coordinator.ts';
import { TrainingQueue } from '../scripts/training/queue.ts';
import { remember } from '../scripts/training/delivery.ts';
import { policyFingerprint as hash } from '../apps/server/ai-evaluation-version.ts';
import type { Status } from '../apps/server/ai-channel.ts';
import { hypothesis,schedule,type Fit,type MatchTask,type Plan } from '../scripts/training/cycle.ts';
import { type Example,type Pair } from '../scripts/training/corpus.ts';
import { candidate,rules,series } from './training-series.ts';

test('Сбой проверки сохраняет параллельный результат, смена версии и откат разделяют циклы',async t=>{
  const root=mkdtempSync(join(tmpdir(),'cycle-failure-'));
  const original=join(root,'original'), copy=join(root,'copy');
  let j=new TrainingJournal(original);
  t.after(()=>{j.close();rmSync(root,{recursive:true,force:true});});
  const sample={cpu:20,ram:12,disk:80,peak:1,full:false};
  const task={stage:'validate' as const,cycle:1,scenario:'pair',seat:1,army:0,seed:1717};
  j.schedule('v1',{rules:'v1'},[task,{...task,seat:2},{...task,seed:1718}]);
  const completed=j.claim(1,'v1')!;
  j.finish(completed.id,{score:8},Buffer.from('first'));
  const commit=j.jobs(1)[0].output;
  type Result={data:unknown;replay:Buffer};
  let complete!: (result:Result)=>void;
  const pending=new Promise<Result>(resolve=>{complete=resolve;});
  const queue=new TrainingQueue(j,({task})=>({
    pid:1,stop(){assert.fail('Запущенный матч нельзя прерывать');},
    result:task.seat===2?Promise.reject(Error('engine')):pending,
  }));
  queue.gate.limit=2;
  const trainer=new Coordinator(queue,'v1');
  // Supply a known next assignment without contacting Listhammer.
  t.mock.method(trainer,'collect',async(cycle:number)=>{
    j.schedule('v1',{rules:'v1'},[{...task,cycle,stage:'replay'}]);
  });
  await trainer.tick(sample);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(latest(j)?.stage,'failed');
  assert.equal(j.get('outbox',null),null);
  await trainer.tick(sample);
  assert.equal(latest(j)?.id,1);
  assert.equal(queue.active.size,1);
  complete({data:{score:9},replay:Buffer.from('parallel')});
  await new Promise(resolve=>setImmediate(resolve));
  await trainer.tick(sample);
  assert.equal(latest(j)?.id,2);
  assert.equal(latest(j)?.stage,'replay');
  const before=j.jobs(1);
  assert.deepEqual(before.map(x=>x.status),['complete','failed','complete']);
  assert.equal(before[0].output,commit);
  assert.equal(before[1].output,null);
  assert.equal(j.db.prepare('SELECT count(*) AS n FROM replays').get()!.n,2);
  j.finish(j.claim(2,'v1')!.id,{score:10});
  j.stage(2,'rejected');
  j.close();
  cpSync(original,copy,{recursive:true});
  j=new TrainingJournal(copy);
  for(const [cycle,version,other] of [[3,'v2','v1'],[4,'v1','v2']] as const) {
    j.schedule(version,{rules:version},[{...task,cycle}]);
    const wrong=new Coordinator(new TrainingQueue(j,()=>{throw Error('Несовместимый запуск');}),other);
    await wrong.tick(sample);
    assert.equal(j.get('wait',''),'rules-mismatch');
    assert.throws(()=>j.claim(cycle,other),/Версия правил/);
    const job=j.claim(cycle,version)!;
    assert.deepEqual(job.manifest,{rules:version});
    j.finish(job.id,{score:cycle});
    j.stage(cycle,'rejected');
  }
  assert.deepEqual(j.jobs(1),before);
  assert.deepEqual(j.db.prepare('SELECT rules FROM cycles ORDER BY id').all().map(r=>r.rules),['v1','v1','v2','v1']);
  j.close();
  j=new TrainingJournal(original);
  assert.equal(latest(j)?.id,2);
  assert.deepEqual(j.jobs(1),before);
});

test('opponents and findings remain tied to the original decision, profile and replay',t=>{
  const home=mkdtempSync(join(tmpdir(),'cycle-'));
  const j=new TrainingJournal(home);
  t.after(()=>{j.close();rmSync(home,{force:true,recursive:true});});
  const previous=policyVariant(base,'deploymentPressure',1.85);
  const data=[1,2].map(n=>({source:{id:String(n),points:2000},roster:{roster:[],armyFaction:'army'+n}})) as unknown as Example[];
  const pairs=(offset:number):Pair[]=>series(candidate,base,offset).schedule.map(({scenario})=>({scenario,ids:['1','2']}));
  const train=pairs(200).slice(0,2),validation=pairs(300).slice(0,2);
  const plan=schedule(j,{train,validation,final:pairs(0),audit:pairs(100),ready:true,missing:[]},data,
    1,rules,base,0,'movementWeights',candidate,previous);
  assert.equal(j.jobs(1).filter(r=>r.stage==='tournament').length,100);
  const opponents=new Set();
  const game=series().matches[0];
  for(let i=0;i<6;i++){
    const job=j.claim(1,rules)!;
    const task=job.task as MatchTask;
    opponents.add(task.opponent?.version);
    assert.equal(job.manifest.base.version,base.version);
    j.finish(job.id,{match:{...game,scenario:task.pair.scenario,seed:task.seed,candidateSeat:task.seat,
      baselineVersion:task.opponent!.version}});
  }
  assert.deepEqual(opponents,new Set([base.version,previous.version,candidate.version]));
  const point={verdict:'evaluation',scenario:train[0].scenario,event:14,preferred:1,replay:game.replayHash,
    options:[2,4].map(vp=>({decision:{action:{type:'moveUnit'}},outcomes:[{vp}]}))};
  const fit={candidate:base,group:'movementWeights',accepted:false,samples:[point],evidence:{complete:true}} as unknown as Fit;
  hypothesis(j,plan,fit);
  const report=JSON.parse(String(j.db.prepare("SELECT details FROM history WHERE event='hypothesis'").get()!.details));
  assert.equal(report.base,base.version);
  assert.equal(report.current,candidate.version);
  assert.deepEqual(new Set(report.opponents),opponents);
  assert.equal(report.findings[0].replay,game.replayHash);
  assert.equal(report.findings[0].event,14);
  assert.equal(report.findings[0].measuredDeltaVP,2);
});

test('an acceptance flag cannot bypass the stock baseline or validation measurements',()=>{
  const plan={base,group:'attackPressure'} as Plan;
  const independent=[0,1,2,3].map(n=>({replay:hash(n),before:1,after:2}));
  const fit={base:base.version,group:plan.group,candidate,accepted:true,independent,
    samples:Array(4).fill({}),evidence:{train:4,changed:true,complete:true,seeds:3,independent}} as Fit;
  assert.equal(tournamentBlock(plan,fit),undefined);
  assert.equal(tournamentBlock(plan,{...fit,base:'other'}),'incompatible-base');
  assert.equal(tournamentBlock(plan,{...fit,candidate:base}),'unchanged');
  assert.equal(tournamentBlock(plan,{...fit,evidence:{...fit.evidence,seeds:1}}),'no-gain');
  assert.equal(tournamentBlock(plan,{...fit,evidence:{...fit.evidence,independent:[]}}),'invalid-validation');
  const changed={...candidate,version:'different'};
  assert.equal(tournamentBlock(plan,{...fit,candidate:changed}),'incompatible-candidate');
});

test('offline fixture of validated tournament, confirmation and reverse comparison',async t=>{
  const home=mkdtempSync(join(tmpdir(),'cycle-confirmation-'));
  const j=new TrainingJournal(home);
  t.after(()=>{j.close();rmSync(home,{force:true,recursive:true});});
  const forward=series(),reverse=series(base,candidate,100);
  const plan={rules,cycle:1,base,current:base,group:'attackPressure',generation:0,lists:{},
    training:forward.training,final:forward.schedule,audit:reverse.schedule};
  const steps=(['tournament','verify'] as const).flatMap(stage=>forward.matches.map(m=>({
    cycle:1,stage,scenario:hash(m.scenario),seat:m.candidateSeat,seed:m.seed,army:0,game:m.game})));
  j.schedule(rules,plan,[{cycle:1,stage:'fit',scenario:'fit',army:0,seat:0,seed:0},...steps]);
  let status:Status={policy:base,active:hash(base),previous:null,serial:0,generation:0,awaiting:false,rules,
    receipt:undefined,transitions:[]};
  remember(j,status);
  const transitions:string[]=[];
  const trainer=new Coordinator(new TrainingQueue(j,()=>{throw Error('unexpected job');}),rules,async(id,item)=>{
    if(!item) return {...status,receipt:status.receipt?.id===id?status.receipt:undefined};
    assert.equal(item.id,id);
    assert.equal(item.base,status.active);
    assert.equal(item.tournament.matches.length,100);
    transitions.push(item.kind);
    status={...status,policy:item.kind==='release'?candidate:base,serial:item.serial,active:item.target,
      generation:item.generation+1,receipt:{id,active:item.target}};
    return status;
  });
  const sample={cpu:30,ram:12,disk:100,full:false,peak:0.7};
  j.finish(j.claim(1,rules)!.id,{base:base.version,candidate,group:'attackPressure',accepted:true,samples:Array.from({length:4},()=>({verdict:'best'})),
    independent:[0,1,2,3].map(n=>({replay:hash(n),before:1,after:2})),
    evidence:{seeds:3,train:4,complete:true,changed:true,independent:[0,1,2,3].map(n=>({replay:hash(n),before:1,after:2}))}});
  await trainer.tick(sample);
  for(const [index,set] of [forward,reverse].entries()){
    for(const m of set.matches){
      const bytes=Buffer.from(JSON.stringify('replay'+(m.game-1+index*100)));
      j.finish(j.claim(1,rules)!.id,{match:m},bytes);
    }
    await trainer.tick(sample);
    assert.equal(latest(j)?.stage,'publish');
    j.set('manual',true);
    await trainer.tick(sample);
    assert.equal(transitions.length,index);
    j.set('manual',false);
    await trainer.tick(sample);
    assert.equal(latest(j)?.stage,index?'finished':'verify');
    assert.deepEqual(activeBase(j),{base:index?base:candidate,generation:index+1});
  }
  assert.deepEqual(transitions,['release','audit']);
  assert.equal(j.get('outbox',null),null);
});
