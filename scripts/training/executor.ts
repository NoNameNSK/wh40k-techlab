import { fork } from 'node:child_process';
import { join } from 'node:path';
import { constants,setPriority } from 'node:os';
import { existsSync,mkdirSync,mkdtempSync,readFileSync,rmSync,writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { matchesIdentity } from '../../apps/server/ai-release-policy.ts';
import { policyFingerprint as hash } from '../../apps/server/ai-evaluation-version.ts';
import { verifyReleaseReplay } from '../ai-release-replay.ts';
import { gameSchema } from '../ai-tournament.ts';
import type { TrainingJournal } from './journal.ts';
import { results,type Fit,type Plan,type Result,type MatchTask } from './cycle.ts';
import type { Example } from './corpus.ts';
import type { Launch } from './queue.ts';
import { preserveFailure } from './failure.ts';

export function matchEnvironment(dir:string,rules:string,layout:string,first:Plan['current'],second:Plan['base'],
    armies:Example['roster'][]) {
  function write(name:string,value:unknown) {
    const path=join(dir,name);
    writeFileSync(path,JSON.stringify(value));
    return path;
  }
  return {
      TECHLAB_AI_REPORT_ROOT:dir,TECHLAB_AI_LIVE:'1',TECHLAB_AI_MIRROR_POLICY:'1',TECHLAB_AI_COORDINATED:'1',
      TECHLAB_AI_ROSTER_PLANNING:'1',TECHLAB_AI_PARITY_EXECUTION:'1',TECHLAB_EVAL_ENGINE_MISSION_SCORING:'1',
      TECHLAB_AI_RULES_FINGERPRINT:rules,TECHLAB_AI_LAYOUT_PACK:'playable',TECHLAB_AI_LAYOUT:layout,
      TECHLAB_AI_BASE_POLICY:write('base.json',second),TECHLAB_AI_CANDIDATE_POLICY:write('candidate.json',first),
      TECHLAB_AI_MATCH_FILE:write('match.json',armies.map(roster=>({roster})))};
}

export function executor(j:TrainingJournal,home:string):Launch {
  const scratch=join(home,'attempts');
  mkdirSync(scratch,{recursive:true});
  return ({id,task,manifest},progress)=>{
    const plan=manifest as Plan;
    const {cycle,stage}=task;
    const dir=mkdtempSync(join(scratch,id+'-'));
    const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>
      /^(systemroot|windir|path|temp|tmp|userprofile|home|localappdata|lang)$/i.test(key)));
    const fit=stage==='fit';
    const {game,pair,opponent}=task as MatchTask;
    const tournament=stage==='tournament'||stage==='verify';
    const candidate=tournament?results<Fit>(j,cycle,'fit')[0].candidate:plan.current;
    const first=stage==='verify'?plan.base:candidate;
    const second=stage==='verify'?candidate:opponent??plan.base;
    const armies=pair?.ids.map(key=>(JSON.parse(j.read(plan.lists[key]).toString()) as Example).roster);
    if(fit) writeFileSync(join(dir,'fit.json'),JSON.stringify({plan,train:results<Result>(j,cycle,'replay'),validation:results<Result>(j,cycle,'validate')}));
    else Object.assign(env,matchEnvironment(dir,plan.rules,pair.scenario.layout!,first,second,armies));
    const child=fork(fit?'scripts/training/fit.ts':'scripts/evaluate-ai.ts',fit?[home,dir]:['1',String(game)],
      {env,silent:true,windowsHide:true,execArgv:['--disable-warning=ExperimentalWarning']});
    child.stdout!.resume();
    if(process.env.TRAINING_DIAGNOSTICS==='1') child.stderr!.pipe(process.stderr);
    else child.stderr!.resume();
    child.on('message',message=>{
      progress();
      if(fit && message && typeof message==='object' && 'fitProgress' in message)
        j.set('fit-progress:'+id,message.fitProgress);
    });
    let preserve=false, stalled=false;
    let failureReason = 'simulation';
    const result=new Promise<void>((resolve,reject)=>{
      child.once('error',reject);
      child.once('close',(code,signal)=>{
        if(code===0) return resolve();
        failureReason = 'exit-' + (signal ?? code);
        if(!stopped && !fit) {
          const path=join(dir,String(game).padStart(2,'0')+'-result.json');
          if(existsSync(path)) try {
            const row=JSON.parse(readFileSync(path,'utf8'));
            failureReason=String(row.error??failureReason).slice(0,240);
            j.log('match-refused',{cycle,stage,id,game,round:row.round,phase:row.phase,
              rejected:row.rejected,reason:failureReason});
          } catch { failureReason += '-unreadable-result'; }
        }
        reject(Error('executor exited'));
      });
    }).then(async()=>{
      if(fit) return {data:JSON.parse(readFileSync(join(dir,'fit-result.json'),'utf8'))};
      const file=(suffix:string)=>readFileSync(join(dir,String(game).padStart(2,'0')+'-'+suffix));
      const row=JSON.parse(file('result.json').toString());
      if(row.error||!row.finished||tournament&&row.rejected) {
        failureReason=String(row.error??(!row.finished?'incomplete':'illegal-command')).slice(0,240);
        j.log('match-refused',{id,cycle,stage,game,rejected:row.rejected,finished:row.finished,
          reason:failureReason});
        throw Error('Invalid simulation');
      }
      const verified=await verifyReleaseReplay(dir,row);
      if(row.error||!matchesIdentity(row,first,second,plan.rules)||row.game!==game||task.seed!==row.seed||
        task.seat!==row.candidateSeat||hash(row.scenario)!==hash(pair.scenario)||
        hash(armies[task.army])!==row.candidateRoster||hash(armies[1-task.army])!==row.baselineRoster)
        throw Error('Assignment mismatch');
      // Diagnostic self-play records rejected candidate probes. Release and audit games require zero.
      const schema=tournament?gameSchema:gameSchema.omit({rejected:true});
      const data=schema.parse(Object.fromEntries(Object.keys(schema.shape).map(k=>[k,verified[k as keyof typeof verified]])));
      const match={...data,rejected:row.rejected};
      const actions=tournament?undefined:j.save(gzipSync(file('actions.json')),'result');
      return {data:{match,actions},replay:file('replay.json.gz')};
    }).catch(e=>{
      if(!stopped || stalled) {
        preserve=process.env.TRAINING_DIAGNOSTICS==='1';
        if(preserve) console.error(e);
        if(!fit) preserveFailure(j,dir,id,game,{candidatePolicy:hash(first),baselinePolicy:hash(second)},
          stalled?'stalled':failureReason);
        else j.log('diagnosis',{id,cycle,reason:e.name,fields:e.issues?.map((i:{path:string[]})=>i.path)});
      }
      throw e;
    }).finally(()=>preserve?undefined:rmSync(dir,{recursive:true,force:true,maxRetries:3}));
    let stopped=false;
    const stop=(reason?:string)=>{stopped=true;stalled=reason==='stalled';child.kill();};
    if(child.pid) {
      try {setPriority(child.pid,constants.priority.PRIORITY_BELOW_NORMAL);} catch {stop();}
    }
    return {pid:child.pid??0,result,stop};
  };
}
