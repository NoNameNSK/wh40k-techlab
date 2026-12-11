import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { candidates as cached } from '../apps/server/ai-policy.ts';
const [originalWorktree, corpusFile] = process.argv.slice(2);
const { candidates: original } = await import(pathToFileURL(resolve(originalWorktree, 'apps/server/ai-policy.ts')));
const { samples } = JSON.parse(gunzipSync(readFileSync(corpusFile)));
const tacticalPolicy = JSON.parse(readFileSync('data/ai-aow20-baseline.json','utf8'));
const methods = [original, cached];
const all = {};
for (const phase of [2, 3]) {
  const positions = samples.filter(sample => sample.phase === phase);
  const durations = [[], []], mismatches = [];
  for (let pass = 0; pass < 4; pass++) for (const [idx,{ id,frame }] of positions.entries()) {
    const picks = [];
    for (const k of ((pass+idx)%2 ? [0,1] : [1,0])) {
      const start = performance.now();
      picks[k] = methods[k]({ ...frame,tacticalPolicy });
      if (pass) durations[k].push(performance.now()-start);
    }
    if (JSON.stringify(picks[0]) !== JSON.stringify(picks[1])) mismatches.push({ id,pass });
  }
  const stats = a => {a.sort((x,y)=>x-y); const q=n=>+a[Math.ceil(a.length*n)-1]?.toFixed(3);return { n:a.length, p50:q(.5), p95:q(.95), total:+a.reduce((s,v)=>s+v,0).toFixed(1) };};
  all[phase]={ positions:positions.length, mismatch:mismatches, previous:stats(durations[0]), cache:stats(durations[1]) };
}
console.log(JSON.stringify(all,null,2));
if (Object.values(all).some(o=>o.mismatch.length)) process.exitCode=1;
