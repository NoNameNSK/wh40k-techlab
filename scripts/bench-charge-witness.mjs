import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { candidates } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

const path = process.argv[2];
if (!path) {
  console.error('Usage: node scripts/bench-charge-witness.mjs latency-positions.json.gz');
  process.exit(2);
}
const input = JSON.parse(gunzipSync(readFileSync(path)));
if (input.format !== 'techlab-latency-frames-v1') throw Error('Use a NadvalCyberFly latency frame fixture');
const samples = input.samples.filter(({ phase }) => phase === 3);
const stats = [{ times: [], starts: 0, rerolls: 0, proposals: 0 }, { times: [], starts: 0, rerolls: 0, proposals: 0 }];
const changed = [];
for (let repeat = 0; repeat < 3; repeat++) {
  for (const [index, { id, frame }] of samples.entries()) {
    const picked = [];
    for (const i of ((index + repeat) % 2 ? [1, 0] : [0, 1])) {
      const started = performance.now();
      const results = candidates({ ...frame, tacticalPolicy: { ...activeTacticalPolicy, verifiedCharges: !!i } });
      const elapsed = performance.now() - started;
      if (repeat > 0) stats[i].times.push(elapsed);
      else {
        const first = results[0];
        picked[i] = first?.action;
        stats[i].starts += Number(first?.action.type === 'rollCharge');
        stats[i].rerolls += Number(first?.action.type === 'rerollCharge');
        stats[i].proposals += results.filter(({ action }) => action.type === 'rollCharge').length;
      }
    }
    if (repeat === 0 && JSON.stringify(picked[0]) !== JSON.stringify(picked[1])) changed.push({ id, previous: picked[0], verified: picked[1] });
  }
}
const finish = ({ times, ...rest }) => {
  times.sort((a, b) => a - b);
  const percentile = p => times.length ? +times[Math.ceil(times.length * p) - 1].toFixed(2) : null;
  return { ...rest, n: times.length, p50ms: percentile(.5), p95ms: percentile(.95) };
};
console.log(JSON.stringify({ snapshots: samples.length, previous: finish(stats[0]), verified: finish(stats[1]), changed }, null, 2));
