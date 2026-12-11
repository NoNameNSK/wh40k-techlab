import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { basename, dirname } from 'node:path';
import { decisionHistory, playerView } from '../apps/server/ai-policy.ts';
const [output, ...files] = process.argv.slice(2);
const samples = [];
for (const file of files) {
  const { events } = JSON.parse(gunzipSync(readFileSync(file)));
  const taken = new Set();
  for (const [i,event] of events.entries()) {
    const s = event.after;
    if (!s.layout || s.pending || s.round < 2 || ![2,3].includes(s.phase) || s.finished || event.voided) continue;
    const key = [s.active,s.phase].join(':'); // one later-round decision per seat and phase
    if (taken.has(key)) continue;
    taken.add(key);
    const history = events.slice(0,i+1), actor = s.active;
    const turnStart = history.find(e => e.after.round === s.round && e.after.active === actor && e.after.phase === 0 && !e.after.preBattle)?.after ?? s;
    samples.push({phase:s.phase,id:basename(dirname(file))+'/'+basename(file)+':'+event.version,frame:{
      state:playerView(s,actor), turnStart:playerView(turnStart,actor), actor, layouts:[s.layout],
      missions:s.missions?.pack, autoFinish:true, profile:'territory', ...decisionHistory(history,s,actor)
    }});
  }
}
writeFileSync(output,gzipSync(JSON.stringify({format:'techlab-latency-frames-v1',samples})));
console.log(samples.length);
