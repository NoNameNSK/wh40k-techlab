import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { candidates } from '../apps/server/ai-policy.ts';
import { tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';

const [path, ...policyPaths] = process.argv.slice(2);
if (!path || policyPaths.length !== 2) throw Error('Use: node scripts/bench-aow20.mjs FRAMES.gz BASELINE.json CANDIDATE.json');
const corpus = JSON.parse(gunzipSync(readFileSync(path)));
if (corpus.format !== 'techlab-latency-frames-v1') throw Error('Expected NadvalCyberFly latency frames');
const policies = policyPaths.map(file => tacticalPolicySchema.parse(JSON.parse(readFileSync(file, 'utf8'))));
const seen = new Set();
const sample = corpus.samples.filter(({ phase, id }) => {
  if (![3, 4].includes(phase) || seen.has(id)) return false;
  seen.add(id);
  return true;
});
const timed = [];
for (let pass = 0; pass < 3; pass++) for (const [index, { id, phase, frame }] of sample.entries()) {
  const elapsed = [], first = [];
  for (const order of ((pass + index) % 2 ? [1, 0] : [0, 1])) {
    const start = performance.now();
    first[order] = candidates({ ...frame, tacticalPolicy: policies[order] })[0]?.action;
    elapsed[order] = performance.now() - start;
  }
  if (pass) timed.push({ id, phase, elapsed, changed: JSON.stringify(first[0]) !== JSON.stringify(first[1]) });
}
const summary = [3, 4].map(phase => {
  const rows = timed.filter(row => row.phase === phase);
  const stats = [0, 1].map(i => {
    const values = rows.map(row => row.elapsed[i]).sort((a, b) => a - b);
    const percentile = p => values.length ? +values[Math.ceil(values.length * p) - 1].toFixed(2) : null;
    return { p50ms: percentile(.5), p95ms: percentile(.95) };
  });
  return { phase, frames: rows.length / 2, baseline: stats[0], candidate: stats[1],
    changedFirstMoves: [...new Set(rows.filter(row => row.changed).map(row => row.id))] };
});
console.log(JSON.stringify({ summary, method: 'One warm-up, two alternating timed passes. Candidate selection only.' }, null, 2));
