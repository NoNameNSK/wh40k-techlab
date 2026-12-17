import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { digest } from './journal.ts';
import type { Decision } from '../../apps/server/ai-policy.ts';
import type { Seat } from '@techlab/protocol';
import type { Outcome } from './learning.ts';

export type FitProgress = {
  phase:'train'|'validation'; completed:number; total:number; event:number;
  computed:number; reused:number; skipped:number; perMinute?:number; remainingMs?:number;
};
export type Point={replay:string;event:number;actor:Seat;action:Decision['action'];seed:number;horizon?:'shot'|'turn'|'reply'};
export type FitRun = {
  position:(phase:FitProgress['phase'],completed:number,total:number,event:number)=>void;
  skip:()=>void;
  evaluate:(point:Point,run:()=>Outcome|undefined)=>Outcome|undefined;
};

// A separate database survives deletion of the per-attempt scratch directory.
// A transaction commits a whole rollout or nothing. No partial match is resumable.
export function beginFit(home:string,input:string,send:(p:FitProgress)=>void=()=>{}){
  const namespace=digest(JSON.stringify([digest(input),
    ...['learning.ts','fit.ts','fit-cache.ts','shot-optimizer.ts','../../apps/server/ai-shooting-policy.ts']
      .map(file=>digest(readFileSync(new URL(file,import.meta.url))))]));
  const db=new DatabaseSync(join(home,'fit-cache.sqlite'));
  db.exec('PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS outcomes(id TEXT PRIMARY KEY, data TEXT, checksum TEXT)');
  const get=db.prepare('SELECT data,checksum FROM outcomes WHERE id=?');
  const put=db.prepare('INSERT OR REPLACE INTO outcomes(id,data,checksum) VALUES(?,?,?)');
  const started=Date.now();
  const p:FitProgress={phase:'train',completed:0,total:0,event:0,computed:0,reused:0,skipped:0};
  let phaseStart=started;
  function report(){
    const now=Date.now();
    p.perMinute=p.computed && now>started?p.computed*60000/(now-started):undefined;
    p.remainingMs=p.completed>0 && p.completed<p.total && now>phaseStart?
      Math.round((now-phaseStart)*(p.total-p.completed)/p.completed):undefined;
    send({...p});
  }
  const run:FitRun={
    position(phase,completed,total,event){
      if(p.phase!==phase) phaseStart=Date.now();
      Object.assign(p,{phase,completed,total,event});
      report();
    },
    skip(){p.skipped++;report();},
    evaluate(point,calculate){
      const id=digest(JSON.stringify([namespace,point]));
      const row=get.get(id);
      if(row && typeof row.data==='string' && row.checksum===digest(id+row.data)){
        const result:Outcome=JSON.parse(row.data);
        if(result.seed===point.seed && [result.vp,result.materialDelta,result.reward].every(Number.isFinite)){
          p.reused++;report();
          return result;
        }
      }
      const result=calculate();
      if(result){
        const data=JSON.stringify(result);
        put.run(id,data,digest(id+data));
        p.computed++;report();
      }
      return result;
    },
  };
  return {run,close:()=>db.close()};
}
