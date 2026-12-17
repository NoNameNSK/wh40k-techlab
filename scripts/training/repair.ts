import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { policyFingerprint as hash } from '../../apps/server/ai-evaluation-version.ts';
import type { TrainingJournal } from './journal.ts';
import type { Pair } from './corpus.ts';
import type { MatchTask } from './cycle.ts';
import { evaluationAssignment } from '../ai-match-assignment.ts';

type Check = 'advanced' | 'blocked' | 'unavailable';
type Source = { home:string; id:string; attempt:number; rules:string; task:MatchTask };
type Retry = { pair:Pair; game:number; id:string };

// Do not open a second TrainingJournal on a live or archived trainer. In particular,
// its recovery logic would reset running jobs.
function failures(home:string):Source[] {
  const db=new DatabaseSync(join(home,'training.sqlite'),{readOnly:true});
  try {
    return db.prepare(`SELECT j.id,j.input,j.attempts,c.rules FROM jobs j
      JOIN cycles c ON j.cycle=c.id WHERE j.status='failed' AND j.stage!='fit'
      ORDER BY j.cycle DESC`).all().map(row=>({home,id:String(row.id),attempt:Number(row.attempts),
        rules:String(row.rules),task:JSON.parse(String(row.input))}));
  } finally {db.close();}
}

// A bad position, an incompatible policy or a stalled search cannot take down the trainer.
function check({home,id}:Source):Promise<Check> {
  return new Promise(resolve=>{
    const script=fileURLToPath(new URL('./diagnose.ts',import.meta.url));
    execFile(process.execPath,['--disable-warning=ExperimentalWarning',script,home,id,'--probe'],
      {windowsHide:true,timeout:60000,encoding:'utf8'},(error,stdout)=>{
        try {
          const result=JSON.parse(stdout.trim().split('\n').at(-1)!);
          if (!error && result.passed===true) return resolve('advanced');
          if (result.passed===false) return resolve('blocked');
        } catch { /* incomplete diagnostic */ }
        resolve('unavailable');
      });
  });
}

export async function checkRepairs(j:TrainingJournal,rules:string,homes:string[],probe=check) {
  for(const home of new Set(homes)) {
    let cases:Source[];
    try { cases=failures(home); }
    catch {
      const key='missing-journal:'+hash(home);
      if(!j.get(key,false)){j.log('repair',{reason:'missing-journal'});j.set(key,true);}
      continue;
    }
    for(const source of cases) {
      if(j.get('manual',false)||j.get('paused','')) return;
      const {task,id,attempt}=source;
      const key='checked:'+hash([source.rules,rules,id,attempt,task.cycle,hash(home)]);
      if(j.get(key,false)) continue;
      const result=await probe(source);
      j.transaction(()=>{
        j.set(key,result);
        j.log('repair',{id,cycle:task.cycle,game:task.game,reason:result});
        if(!task.pair) return;
        const excluded=new Set(j.get<string[]>('repair-exclude',[]));
        excluded.add(hash(task.pair.scenario));
        j.set('repair-exclude',[...excluded]);
        // Never retry a crash on the same build, or use an audit failure for fitting.
        if(result!=='advanced'||source.rules===rules||task.stage!=='replay'||![1,2].includes(task.game)) return;
        const expected=evaluationAssignment(task.game-1,true);
        if(task.seed!==expected.seed||task.seat!==expected.candidateSeat||task.army!==expected.candidateArmy) return;
        const queue=j.get<Retry[]>('repair-queue',[]);
        if(!queue.some(row=>hash(row.pair)===hash(task.pair)))
          j.set('repair-queue',[...queue,{id,pair:task.pair,game:task.game}]);
      });
    }
  }
}

// Only replay a still eligible Listhammer matchup, using the same seat and seed.
// The regular scheduler validates independence and the executor verifies the full game.
export function preferRepair(j:TrainingJournal,fresh:Pair[]) {
  const excluded=new Set(j.get<string[]>('repair-exclude',[]));
  const regular=fresh.filter(p=>!excluded.has(hash(p.scenario)));
  for(const retry of j.get<Retry[]>('repair-queue',[])) {
    const pair=fresh.find(p=>hash(p)===hash(retry.pair));
    if(!pair) continue;
    const other=regular.find(p=>p.scenario.factions!==pair.scenario.factions);
    if(!other) continue;
    const first=retry.game===1 ? [pair,other] : [other,pair];
    return {retry,regular,pairs:[...first,...regular.filter(p=>p!==other)]};
  }
  return {regular,pairs:regular};
}

export function scheduledRepair(j:TrainingJournal,retry:Retry,cycle:number) {
  j.set('repair-queue',j.get<Retry[]>('repair-queue',[]).filter(row=>row.id!==retry.id));
  j.log('repair',{cycle,id:retry.id,game:retry.game,reason:'retry-scheduled'});
}
