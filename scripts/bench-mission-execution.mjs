import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { candidates } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

const path = process.argv[2];
if (!path) throw Error('Use: node scripts/bench-mission-execution.mjs latency-positions.json.gz');
const fixture = JSON.parse(gunzipSync(readFileSync(path)));
if (fixture.format !== 'techlab-latency-frames-v1') throw Error('Expected NadvalCyberFly latency frames');
const samples = fixture.samples.filter(({ phase }) => phase === 3 || phase === 4);
const rows = [];
for (let repeat = 0; repeat < 4; repeat++) {
  for (const [index, { id, phase, frame }] of samples.entries()) {
    const times = [], picks = [];
    for (const policy of ((index + repeat) % 2 ? [1, 0] : [0, 1])) {
      const start = performance.now();
      picks[policy] = candidates({ ...frame, tacticalPolicy: { ...activeTacticalPolicy, missionExecution: !!policy } })[0]?.action;
      times[policy] = performance.now() - start;
    }
    if (repeat) rows.push({ id, phase, times, changed: JSON.stringify(picks[0]) !== JSON.stringify(picks[1]) });
  }
}
const summary = [3, 4].map(phase => {
  const kept = rows.filter(row => row.phase === phase);
  const latency = [0, 1].map(i => {
    const values = kept.map(row => row.times[i]).sort((a, b) => a - b);
    const q = p => values.length ? +values[Math.ceil(values.length * p) - 1].toFixed(2) : null;
    return { p50ms: q(.5), p95ms: q(.95) };
  });
  const frames = [...new Set(kept.map(row => row.id))];
  const changed = [...new Set(kept.filter(row => row.changed).map(row => row.id))];
  return { phase, frames: frames.length, observationsPerPolicy: kept.length, baseline: latency[0], candidate: latency[1], changed };
});
console.log(JSON.stringify({ timeScope: 'Synchronous candidate selection; fixed snapshots; 1 warmup, 3 alternating timed passes', summary }, null, 2));
