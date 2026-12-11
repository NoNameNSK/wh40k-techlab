import { readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { chargeFor, fightOrder, currentFightMovement } from '@techlab/protocol';
import { decisionHistory, playerView } from '../apps/server/ai-policy.ts';

const [output, ...paths] = process.argv.slice(2);
if (!output || !paths.length) throw Error('Use: node scripts/capture-mission-execution-frames.mjs OUT.gz REPLAY.gz …');
const samples = [];
for (const path of paths) {
  const { events } = JSON.parse(gunzipSync(readFileSync(path)));
  const recorded = new Set();
  for (const [index, event] of events.entries()) {
    const state = event.after;
    if (event.voided || !state.layout || state.pending || ![3, 4].includes(state.phase)) continue;
    const charged = state.models?.filter(m => m.owner === state.active && m.wounds > 0 && m.position)
      .find(m => chargeFor(state, m.id)?.moved === false);
    const order = state.phase === 4 && !currentFightMovement(state) ? fightOrder(state) : undefined;
    const actor = state.phase === 3 && charged ? state.active : order?.next;
    if (!actor) continue;
    const key = [state.round, state.active, state.phase, charged?.id ?? '-', order?.selectable[0]?.id ?? '-'].join(':');
    if (recorded.has(key)) continue;
    recorded.add(key);
    const history = events.slice(0, index + 1);
    const turnStart = history.find(e => e.after.round === state.round && e.after.active === state.active &&
      e.after.phase === 0 && !e.after.preBattle)?.after ?? state;
    samples.push({ id: basename(dirname(path)) + '/' + basename(path) + ':' + event.version,
      phase: state.phase, frame: { state: playerView(state, actor), turnStart: playerView(turnStart, actor), actor,
        layouts: [state.layout], missions: state.missions?.pack, autoFinish: true, ...decisionHistory(history, state, actor) } });
  }
}
writeFileSync(output, gzipSync(JSON.stringify({ format: 'techlab-latency-frames-v1', samples })));
console.log(JSON.stringify([3, 4].map(phase => ({ phase, frames: samples.filter(entry => entry.phase === phase).length }))));
