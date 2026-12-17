import { DatabaseSync } from 'node:sqlite';
import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import type { MatchEvent } from '@techlab/protocol';
import { aiEvaluationVersion } from '../../apps/server/ai-evaluation-version.ts';
import { digest } from './journal.ts';
import { kinds,signals, type Signal } from './signals.ts';
import type { Result } from './cycle.ts';
import type { Trace } from './learning.ts';

export function readObject(home:string,hash:string,compressed:boolean) {
  if(!/^[a-f0-9]{64}$/.test(hash)) throw Error('Некорректный ключ объекта');
  const data=readFileSync(join(home,'objects',hash));
  if(digest(data)!==hash) throw Error('Повреждён объект '+hash);
  return JSON.parse((compressed?gunzipSync(data):data).toString());
}
export function readTrace(home:string,{match,actions}:Result):Trace {
  if(!actions || !match.finished) throw Error('Нет завершённой записи');
  const events:MatchEvent[]=readObject(home,match.replayHash,true).events;
  const applied=readObject(home,actions,true);
  if(events.length!==applied.length || !events.at(-1)?.after.finished ||
    events.some((e,i)=>!e.after || !applied[i]?.action || (i>0 && e.version<=events[i-1].version)))
    throw Error('Неполная запись');
  return {events,applied,hash:match.replayHash,scenario:match.scenario};
}

export function inventory(home:string) {
  const db=new DatabaseSync(join(home,'training.sqlite'),{readOnly:true});
  try{
    return db.prepare(`SELECT j.id,j.stage,j.cycle,j.output,c.rules,c.manifest
      FROM jobs j JOIN cycles c ON c.id=j.cycle
      WHERE j.status='complete' AND j.stage IN ('replay','validate') ORDER BY j.rowid`).all()
      .map(j=>({id:String(j.id),stage:String(j.stage),cycle:Number(j.cycle),output:String(j.output),
        rules:String(j.rules),manifest:String(j.manifest)}));
  } finally {db.close();}
}
export async function audit(home:string,file:string) {
  const {rulesFingerprint}=await aiEvaluationVersion();
  const seen=new Map<string,string>();
  const totals=Object.fromEntries(kinds.map(k=>[k,0]));
  const rows=inventory(home).map(job=>{
    try{
      const result:Result=readObject(home,job.output,false);
      const hash=result.match.replayHash;
      if(job.rules!==result.match.rulesFingerprint) throw Error('Несогласованная версия');
      const trace=readTrace(home,result);
      const duplicate=seen.get(hash);
      const observations:Signal[]=duplicate?[]:signals(trace.events,trace.applied);
      for(const s of observations) totals[s.kind]++;
      if(!duplicate) seen.set(hash,job.id);
      return {...job,hash,duplicate,compatible:job.rules===rulesFingerprint,observations};
    }catch(e){return {...job,error:String(e)};}
  });
  const summary={jobs:rows.length,unique:seen.size,errors:rows.filter(r=>'error' in r).length,
    compatible:rows.filter(r=>'compatible' in r && r.compatible && !r.duplicate).length,totals};
  writeFileSync(file,JSON.stringify({rulesFingerprint,summary,rows},null,2));
  console.log(summary);
  if(summary.errors) process.exitCode=1;
}
