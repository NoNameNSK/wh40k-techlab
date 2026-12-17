import { readFileSync,writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { aiEvaluationVersion } from '../../apps/server/ai-evaluation-version.ts';
import { beginFit } from './fit-cache.ts';
import { learn,type Trace } from './learning.ts';
import { digest } from './journal.ts';
import type { Plan,Result } from './cycle.ts';
const [home,dir]=process.argv.slice(2);
const input=readFileSync(join(dir,'fit.json'),'utf8');
const {plan,train,validation}:{plan:Plan;train:Result[];validation:Result[]}=
  JSON.parse(input);
if(plan.rules!==(await aiEvaluationVersion()).rulesFingerprint)
  throw Error('Версия правил задания отличается от текущего движка');
function load(hash:string) {
  if(!/^[a-f0-9]{64}$/.test(hash)) throw Error('Invalid hash');
  const bytes=readFileSync(join(home,'objects',hash));
  if(digest(bytes)!==hash) throw Error('Corrupt input');
  return JSON.parse(gunzipSync(bytes).toString());
}
function trace({match,actions}:Result):Trace {
  if(!match.finished || match.rulesFingerprint!==plan.rules) throw Error('Incomplete or incompatible game');
  const {events}=load(match.replayHash);
  const applied=load(actions!);
  if(applied.length!==events.length) throw Error('Action trace mismatch');
  return {events,applied,scenario:match.scenario,hash:match.replayHash};
}
const cache=beginFit(home,input,stats=>process.send?.({fitProgress:stats}));
try {
  const fit=learn(plan.group,plan.base,train.map(trace),validation.map(trace),event=>process.send?.(event),cache.run);
  writeFileSync(join(dir,'fit-result.json'),JSON.stringify(fit));
} finally { cache.close(); }
