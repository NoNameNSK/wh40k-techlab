import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { basename, dirname } from 'node:path';
import { currentFightMovement } from '@techlab/protocol';
import { candidates, decisionHistory, missionTradeForecast, playerView } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';

const [baselinePath, candidatePath, ...paths] = process.argv.slice(2);
const policies = [baselinePath, candidatePath].map(path => JSON.parse(readFileSync(path, 'utf8')));
const byMap = {};
const changes = [];
const duration = [[], []];
let frames = 0;
const latency = values => {
  const sorted = values.slice().sort((a,b)=>a-b);
  const at = q => Number(sorted[Math.ceil(q * values.length)-1]?.toFixed(3) ?? 0);
  return { n: values.length, medianMs: at(.5), p95Ms: at(.95) };
};
for (const path of paths) {
  const { events } = JSON.parse(gunzipSync(readFileSync(path)));
  for (const [i, event] of events.entries()) {
    const state = event.after;
    if (!state.layout || state.pending || state.phase !== 4 || event.voided || state.finished) continue;
    const window = currentFightMovement(state);
    if (window?.step !== 'consolidate' || !window.next) continue;
    const actor = window.next;
    const journal = events.slice(0, i + 1);
    const turnStart = journal.find(e => e.after.round === state.round && e.after.active === state.active &&
      e.after.phase === 0 && !e.after.preBattle)?.after ?? state;
    const frame = { state: playerView(state, actor), actor, turnStart: playerView(turnStart, actor),
      ...decisionHistory(journal, state, actor), autoFinish: true, layouts: [state.layout], missions: state.missions?.pack, profile: 'territory' };
    const picks = [];
    for (const order of (frames % 2 ? [1, 0] : [0, 1])) {
      const start = performance.now();
      picks[order] = candidates({ ...frame, tacticalPolicy: policies[order] })[0];
      duration[order].push(performance.now() - start);
    }
    frames++;
    const map = byMap[state.layout.id] ??= { frames: 0, changed: 0 };
    map.frames++;
    if (JSON.stringify(picks[0]?.action) === JSON.stringify(picks[1]?.action)) continue;
    map.changed++;
    const forecast = missionTradeForecast(frame);
    const awards = projected => awardMissionsAtTransition(structuredClone({ ...projected, phase: 4, pending: null }),
      'turn', journal, turnStart).map(({ player, category, delta, source }) => ({ player, category, delta, source }));
    const assess = decision => {
      if (!decision || !['passFightMovement', 'reformUnit'].includes(decision.action.type)) return null;
      try {
        const result = applyAction(state, journal, actor, decision.action, frame.layouts, frame.missions);
        return { action: decision.action.type, source: decision.action.id ?? null, label: result.label,
          delta: forecast?.(result.state)?.vp ?? null,
          endAwardsIfSettledNow: awards(result.state) };
      } catch (err) {
        return { action: decision.action.type, error: err?.message };
      }
    };
    changes.push({ map: state.layout.id, checkpoint: basename(dirname(path))+'/'+basename(path), version: event.version,
      round: state.round, active: state.active, actor, initialEndAwards: awards(state), baseline: assess(picks[0]), candidate: assess(picks[1]) });
  }
}
console.log(JSON.stringify({ frames, maps: byMap, decisionLatency: duration.map(latency),
  changes, note: 'Counterfactual actions on fixed prior states. VP delta is a projected next scoring window, not actual final score.' }, null, 2));
