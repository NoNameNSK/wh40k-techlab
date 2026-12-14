import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { candidates, playerView } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
const [file, input] = process.argv.slice(2);
if (!file || !input) throw Error('Usage: audit-exact-guide-formation.mjs <replay.json.gz> <match.json>');
const {events} = JSON.parse(gunzipSync(readFileSync(file)));
const expected = JSON.parse(readFileSync(input));
const i = events.findIndex(e=>e.label.includes('подтвердил скрытое формирование'));
assert(i>0);
let state = events[i-1].after;
const layouts = [state.layout], missions = state.missions.pack, receipts = [];
for (const actor of [events[i].actor,3-events[i].actor]) {
  const formation = expected[actor - 1].formation;
  const view = playerView(state, actor);
  const frame = {state:view, turnStart:view, actor, layouts, missions, formation};
  const choices = candidates({...frame, exactFormation:true});
  const action = choices.find(c=>c.action.type==='declareFormation')?.action;
  assert(action, 'AI did not offer exact declaration');
  for(const key of ['reserves','deepStrike','passengers']) assert.deepEqual(action.formation[key],formation[key]);
  const receipt = applyAction(state, events.slice(0,i), actor, action, layouts, missions);
  receipts.push({actor,action,label:receipt.label});
  state=receipt.state;
}
for(const actor of [1,2]) {
  for(const key of ['reserves','deepStrike','passengers']) assert.deepEqual(state.setup.formations[actor][key],expected[actor-1].formation[key]);
}
console.log(JSON.stringify({firstEvent:events[i].version,receipts},null,2));
