import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, basename, dirname } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
const [baseline, candidate, ...files] = process.argv.slice(2);
if (!candidate || !files.length) {
  console.error('node scripts/bench-ai-latency.mjs BASELINE_CHECKOUT CANDIDATE_CHECKOUT REPLAY.json.gz ...');
  process.exit(2);
}
const load = root => import(pathToFileURL(resolve(root, 'apps/server/ai-policy.ts')));
const implementations = await Promise.all([load(baseline), load(candidate)]);
const samples = [];
function add(id, phase, frames) {
  samples.push({ id, phase, frames });
}
for (const file of files) {
  const payload = JSON.parse(gunzipSync(readFileSync(file)));
  if (payload.format === 'techlab-latency-frames-v1') {
    for (const { id, phase, frame } of payload.samples) add(id, phase, [frame, frame]);
    continue;
  }
  const { events } = payload;
  for (const round of [1, 2, 3, 4, 5]) for (const actor of [1, 2]) for (const phase of [1, 2, 3]) {
    const matches = events.flatMap((event, i) => !event.voided && event.after.firstPlayer && event.after.layout &&
      !event.after.pending && !event.after.preBattle && event.after.active === actor && event.after.round === round &&
      event.after.phase === phase ? [i] : []);
    const index = matches[Math.floor(matches.length / 3)];
    if (index === undefined) continue;
    const raw = events[index].after;
    const turnStart = events.find(event => !event.voided && event.after.firstPlayer && event.after.round === round &&
      event.after.active === actor && event.after.phase === 0)?.after;
    const frames = implementations.map(({ playerView, decisionHistory }) => {
      const state = playerView(raw, actor);
      return { ...decisionHistory(events.slice(0, index + 1), state, actor), state,
        turnStart: playerView(turnStart ?? raw, actor), actor, layouts: [state.layout], missions: state.missions?.pack,
        profile: 'territory', autoFinish: true, automaticMissionScoring: true };
    });
    add(basename(dirname(file)) + '/' + basename(file) + ':' + events[index].version, phase, frames);
  }
}
if (process.env.TECHLAB_LATENCY_FIXTURE_OUT) {
  writeFileSync(process.env.TECHLAB_LATENCY_FIXTURE_OUT, gzipSync(JSON.stringify({ format: 'techlab-latency-frames-v1',
    samples: samples.map(({ id, phase, frames }) => ({ id, phase, frame: frames[0] })) }), { level: 9 }));
  console.log('Wrote ' + samples.length + ' frames');
  process.exit(0);
}
const results = implementations.map(() => ({ sha: createHash('sha256'), times: [] }));
const differences = [];
for (let repeat = 0; repeat < 3; repeat++) {
  for (const [index, { id, phase, frames }] of samples.entries()) {
    const signatures = [];
    for (const side of (repeat + index) % 2 ? [1, 0] : [0, 1]) {
      const started = performance.now();
      const options = implementations[side].candidates(frames[side]);
      const ms = performance.now() - started;
      if (repeat === 0) {
        signatures[side] = JSON.stringify(options);
        results[side].sha.update(id + ':' + signatures[side]);
      } else results[side].times.push({ phase, ms });
    }
    if (repeat === 0 && signatures[0] !== signatures[1]) differences.push(id);
  }
}
const stats = (times, phase) => {
  const values = times.filter(row => !phase || row.phase === phase).map(row => row.ms).sort((a, b) => a - b);
  const quantile = p => values.length ? +values[Math.min(values.length - 1, Math.ceil(values.length * p) - 1)].toFixed(2) : null;
  return { count: values.length, sum: +values.reduce((sum, ms) => sum + ms, 0).toFixed(2), p50: quantile(.5), p95: quantile(.95) };
};
const [base, next] = results.map(({ sha, times }) => ({ hash: sha.digest('hex'), all: stats(times, 0),
  movement: stats(times, 1), shooting: stats(times, 2), charge: stats(times, 3) }));
console.log(JSON.stringify({ snapshots: samples.length, differences, base, next }, null, 2));
if (differences.length) process.exitCode = 1;
