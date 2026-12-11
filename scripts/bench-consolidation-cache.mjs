import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { currentFightMovement } from '@techlab/protocol';
import * as optimized from '../apps/server/ai-policy.ts';
const [originalWorktree, ...replays] = process.argv.slice(2);
const original = await import(pathToFileURL(resolve(originalWorktree, 'apps/server/ai-policy.ts')));
const profiles = ['data/ai-aow20-baseline.json', 'data/ai-aow-consolidation.json'].map(p => JSON.parse(readFileSync(p)));
let frames = 0, same = 0;
const timing = [[[], []], [[], []]], mismatch = [];
const methods = [original.candidates, optimized.candidates];
for (const file of replays) {
  const { events } = JSON.parse(gunzipSync(readFileSync(file)));
  for (const [i, event] of events.entries()) {
    const state = event.after;
    if (!state.layout || state.pending || state.phase !== 4 || event.voided || state.finished) continue;
    const window = currentFightMovement(state);
    if (window?.step !== 'consolidate' || !window.next) continue;
    const actor = window.next;
    const journal = events.slice(0, i + 1);
    const turnStart = journal.find(e => e.after.round === state.round && e.after.active === state.active &&
      e.after.phase === 0 && !e.after.preBattle)?.after ?? state;
    const frame = { state: optimized.playerView(state, actor), actor, turnStart: optimized.playerView(turnStart, actor),
      ...optimized.decisionHistory(journal, state, actor), autoFinish: true, layouts: [state.layout], missions: state.missions?.pack, profile: 'territory' };
    for (const [idx, tacticalPolicy] of profiles.entries()) {
      const choices = [];
      const calls = frames % 2 ? [1, 0] : [0, 1];
      // Warm both codepaths for this state before recording.
      for (const which of calls) methods[which]({ ...frame, tacticalPolicy });
      for (const which of calls) {
        const start = performance.now();
        choices[which] = methods[which]({ ...frame, tacticalPolicy });
        timing[idx][which].push(performance.now() - start);
      }
      if (JSON.stringify(choices[0]) === JSON.stringify(choices[1])) same++;
      else mismatch.push({ file, version: event.version, profile: tacticalPolicy.version });
    }
    frames++;
  }
}
const stats = a => {
  a.sort((x,y)=>x-y);
  return { n:a.length, medianMs:+a[Math.ceil(a.length*.50)-1]?.toFixed(3), p95Ms:+a[Math.ceil(a.length*.95)-1]?.toFixed(3) };
};
console.log(JSON.stringify({ frames, comparisons: frames * profiles.length, same, mismatch,
  timings: timing.map((pair,i)=>({ profile: profiles[i].version, original:stats(pair[0]), sharedControl:stats(pair[1]) })) },null,2));
if (mismatch.length) process.exitCode = 1;
