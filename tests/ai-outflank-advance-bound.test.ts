import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import { advanceFor, type Command, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { retainFeasibleOutflankAdvances } from '../apps/server/ai-outflank-advance.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const {state, turnStart} = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-outflank-advance-bound.json.gz', import.meta.url))).toString()) as {
  state: Snapshot; turnStart: Snapshot;
};
const actor = 2;
const opts = candidates({state, turnStart, actor, layouts: [state.layout!], missions: state.missions!.pack,
  profile: 'territory', autoFinish: true, automaticMissionScoring: true});
const proposal = opts.find(d => d.tacticalAdvance === 'outflank' && d.action.type === 'rollAdvance' && d.action.id === '2-2-0-0')!;
const resolve = (s: Snapshot, action: Command['action']) => withRecordedMatchRandom(Array(24).fill(6), () =>
  applyAction(s, [], actor, action, [s.layout!], s.missions!.pack).state);

test('removes the witnessed impossible Outflank roll even at the real six-inch result', () => {
  assert.ok(proposal);
  const advance = resolve(state, proposal.action);
  assert.equal(advanceFor(advance, '2-2'), 6);
  const filtered = retainFeasibleOutflankAdvances(state, actor, opts, action => resolve(state, action));
  assert.deepEqual(filtered, opts.filter(d => d !== proposal));
  assert.ok(filtered.some(d => d.action.type === 'request'));
});

test('does not ban a non-Outflank advance or make up a result when a preview requires another action', () => {
  assert.ok(proposal);
  const melee = {...proposal,tacticalAdvance:undefined};
  assert.deepEqual(retainFeasibleOutflankAdvances(state, actor, [melee], () => {throw Error('must not preview');}), [melee]);
  assert.deepEqual(retainFeasibleOutflankAdvances(state, actor, [proposal], () => undefined), [proposal]);
  const longer = structuredClone(state);
  longer.models!.find(m => m.id === '2-2-0-0')!.movement = 16;
  assert.deepEqual(retainFeasibleOutflankAdvances(longer, actor, [proposal], action => resolve(longer, action)), [proposal]);
});
