import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { tacticalPolicySchema } from '../../apps/server/ai-tactical-policy.ts';
import { auditTournament } from '../ai-tournament.ts';
import { digest } from './journal.ts';
import { eligible,simulate,type learn } from './learning.ts';

const [file,home,position='0']=process.argv.slice(2);
const report=JSON.parse(readFileSync(file,'utf8'));
const base=tacticalPolicySchema.parse(report.baseline);
if(report.tournament){
  const result=auditTournament(report.tournament,tacticalPolicySchema.parse(report.candidate),base,report.rules,report.initial);
  console.log(JSON.stringify(result,null,2));
  if(!result.passed) process.exitCode=2;
} else {
  const fit=report.fit as ReturnType<typeof learn>;
  const row=fit.samples.concat(fit.independent)[Number(position)];
  if(!row || !/^[a-f0-9]{64}$/.test(row.replay)) throw Error('Нет позиции');
  const bytes=readFileSync(join(home,'objects',row.replay));
  if(digest(bytes)!==row.replay) throw Error('Неверный хеш повтора');
  const events=JSON.parse(gunzipSync(bytes).toString()).events;
  const index=events.findIndex((e:{version:number})=>e.version===row.event);
  if(index<0) throw Error('Нет события');
  for(const option of row.options) for(const sample of option.outcomes){
    const actual=simulate(events.slice(0,index+1),row.actor,option.decision,sample.seed,base);
    if(!isDeepStrictEqual(actual,sample)) throw Error('Изменился результат');
  }
  console.log({event:row.event,verdict:row.verdict,preferred:row.options[row.preferred].decision.action.type,
    evidence:fit.evidence,accepted:eligible(fit.evidence)});
}
