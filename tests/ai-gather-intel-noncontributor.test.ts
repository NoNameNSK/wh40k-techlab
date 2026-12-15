import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { objectiveMissionActions, snapshot, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, playerView } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';

const f = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-gather-intel-noncontributor.json.gz', import.meta.url))).toString());
const state = snapshot.parse(f.state), turnStart = snapshot.parse(f.turnStart), actor = f.actor as Seat;
const layouts = [state.layout!], missions = state.missions!.pack;
const frame = { actor, layouts, missions, turnStart, autoFinish: true, profile: 'territory' as const };
const apply = (s: Snapshot, action: Command['action']) => applyAction(s, [], actor, action, layouts, missions).state;
const start = (unit: string) => apply(state, { type: 'beginObjectiveMissionAction', unit, objective: 1 });
const settle = (s: Snapshot) => {
  const open: Snapshot = { ...s, phase: 4, pending: { type: 'transition', endTurn: true, approvals: [], reaction: null } };
  // Decline optional end-of-turn effects, as both seats do in the browser.
  const first = apply(open, { type: 'approve' });
  return applyAction(first, [], actor === 1 ? 2 : 1, { type: 'approve' }, layouts, missions).state;
};

test('bot does not reserve Gather Intel with an OC-zero spore mine', () => {
  const choices = objectiveMissionActions(state, actor).filter(a => a.objective === 1);
  assert.deepEqual(choices.map(a => a.unit).sort(), ['2-151', '2-3', '2-4']);
  const offered = candidates({ ...frame, state: playerView(state, actor) });
  assert.equal(offered.some(({ action }) => action.type === 'beginObjectiveMissionAction' && action.unit === '2-151'), false);
});

test('same marker is blocked by the failed mine but is completable by its contributing occupant', () => {
  const mine = start('2-151');
  assert.equal(objectiveMissionActions(mine, actor).some(a => a.objective === 1), false);
  assert.equal(settle(mine).primaryObjectiveActions!.at(-1)!.completed, false);
  const mawloc = settle(start('2-3'));
  assert.equal(mawloc.primaryObjectiveActions!.at(-1)!.completed, true);
  assert(mawloc.missionObjectiveTokens!.some(x => x.kind === 'intel' && x.owner === actor && x.objective === 1));
});
