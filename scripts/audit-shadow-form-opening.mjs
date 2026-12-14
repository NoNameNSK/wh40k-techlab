// Regression audit against the saved match that stalled at the Command window.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {candidates, playerView} from '../apps/server/ai-policy.ts';
import {applyAction} from '../apps/server/match.ts';

const file = process.argv[2];
if (!file) throw Error('Usage: audit-shadow-form-opening.mjs <blocked-replay.json.gz>');
const {events} = JSON.parse(gunzipSync(readFileSync(file)));
const last = events.at(-1);
const state = last.after;
const actor = state.active === 1 ? 2 : 1;
const layouts = [state.layout];
const missions = state.missions.pack;
const choices = (before, seat) => {
  const view = playerView(before, seat);
  return candidates({ state: view, turnStart: view, actor: seat, layouts, missions, autoFinish: true });
};
assert.equal(state.phase, 0);
assert.throws(() => applyAction(state, events, state.active, {type:'request'}, layouts, missions), /Shadow Form Abilities/);
assert(!choices(state, state.active).some(c => c.action.type === 'selectCommanderMode'));
const choice = choices(state, actor)[0]?.action;
assert.deepEqual(choice, {type:'selectCommanderMode',id:'2-0-0-0',mode:'Wreathed in Shadows'});
const selected = applyAction(state, events, actor, choice, layouts, missions);
assert(!choices(selected.state, actor).some(c => c.action.type === 'selectCommanderMode'));
const next = applyAction(selected.state, [...events, {version:last.version + 1, actor, label:selected.label,
  after:selected.state, voided:false}], state.active, {type:'request'}, layouts, missions);
console.log(JSON.stringify({version:last.version, actor, choice, selected:selected.label, request:next.label}, null, 2));
