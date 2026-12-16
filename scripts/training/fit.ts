import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { learn,type Trace } from './learning.ts';
import { digest } from './journal.ts';
import type { Plan,Result } from './cycle.ts';
const [home,dir]=process.argv.slice(2);
const {plan,train,validation}:{plan:Plan;train:Result[];validation:Result[]}=
  JSON.parse(readFileSync(join(dir,'fit.json'),'utf8'));
function load(hash:string) {
  if(!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid hash');
  const bytes=readFileSync(join(home,'objects',hash));
  if(digest(bytes)!==hash) throw Error('Corrupt input');
  return JSON.parse(gunzipSync(bytes).toString());
}
function trace({match,actions}:Result):Trace {
  const {events}=load(match.replayHash);
  const applied=load(actions!);
  if(applied.length!==events.length) throw Error('Action trace mismatch');
  return {events,applied,scenario:match.scenario,hash:match.replayHash};
}
const fit=learn(plan.group,plan.base,train.map(trace),validation.map(trace),event=>process.send?.(event));
writeFileSync(join(dir,'fit-result.json'),JSON.stringify(fit));
