import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { snapshot, type Command, type Room, type Seat } from '@techlab/protocol';
import { candidates, playerView, type Decision, type DecisionFrame } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy, tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { practiceOpponent } from '../apps/server/ai-room.ts';
import type { Database } from '../apps/server/database.ts';

const fixture = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-defiler-route.json.gz', import.meta.url))).toString());
const state = snapshot.parse(fixture.state);
const actor = fixture.actor as Seat;
// Isolate the movement toggle from the new default attack and trade policy.
const policy = tacticalPolicySchema.parse(JSON.parse(
  readFileSync(new URL('../data/ai-stable-03.json', import.meta.url), 'utf8')));
const tactical = tacticalPolicySchema.parse({ ...policy, tacticalMovement: true });
const frame: DecisionFrame = {
  ...fixture.context, state: playerView(state), turnStart: snapshot.parse(fixture.turnStart),
  actor, layouts: [state.layout!], missions: state.missions?.pack, profile: 'territory', autoFinish: true,
};
const alternate = (d: Decision) => {
  const action = d.action;
  return action.type === 'moveUnit' && action.id === '2-3-0-0' &&
    Math.hypot(action.position.x - 13.184664759196444, action.position.y - 18.316335240803546) < 1e-5;
};

test('a legal Defiler route remains available despite the expanded mission samples', () => {
  const base = candidates({ ...frame, tacticalPolicy: policy });
  const plus = candidates({ ...frame, tacticalPolicy: tactical });
  assert.equal(base.some(alternate), false);
  const option = plus.find(alternate);
  assert.ok(option);
  const result = applyAction(state, [], actor, option.action, [state.layout!], state.missions?.pack);
  assert.notDeepEqual(result.state.models?.find(model => model.id === '2-3-0-0')?.position,
    state.models?.find(model => model.id === '2-3-0-0')?.position);
  assert.deepEqual(plus[0].action, base[0].action, 'the extra route is an option, not a scripted first move');
  assert.ok(plus.filter(d => d.movement).length <= 18);
});

test('the combined default has at least one legal movement choice on the Defiler fixture', () => {
  const moves = candidates({ ...frame, tacticalPolicy: activeTacticalPolicy }).filter(choice => choice.movement);
  assert.ok(moves.some(choice => {
    try {
      applyAction(state, [], actor, choice.action, [state.layout!], state.missions?.pack);
      return true;
    } catch (error) {
      if (!(error instanceof MatchError)) throw error;
      return false;
    }
  }));
});

test('legacy and fast rollout retain identical decisions with the experiment on or off', () => {
  for (const movementSearch of ['legacy', 'rollout'] as const) {
    assert.deepEqual(candidates({ ...frame, tacticalPolicy: tactical, movementSearch }),
      candidates({ ...frame, tacticalPolicy: policy, movementSearch }));
  }
});

test('standard practice-room dispatch can use the recovered fallback route', { timeout: 20000 }, async () => {
  const room: Room = { code: 'training', seats: 2, version: 102, snapshot: state, events: [], practice: 'listhammer' };
  const seen: Command['action'][] = [];
  const applied = await new Promise<Room>((resolve, reject) => {
    const db = {
      turnStartingState: async () => undefined,
      replayEvents: async () => [],
      dispatch: async (_code: string, seat: Seat, command: Command) => {
        seen.push(command.action);
        if (!alternate({ action: command.action })) throw new MatchError('Synthetic rejection of a preceding option');
        const result = applyAction(room.snapshot, [], seat, command.action, [state.layout!], state.missions?.pack);
        return { room: { ...room, version: 103, snapshot: { ...result.state, finished: 'Test complete' } } };
      },
    } as unknown as Database;
    practiceOpponent(db, [state.layout!], state.missions?.pack, resolve, reject, tactical,
      { firstRound: 1, maxSearches: 0 })(room);
  });
  assert.equal(applied.version, 103);
  assert.ok(seen.length > 1 && alternate({ action: seen.at(-1)! }));
});

test('reply risk reduces a firing-lane score without vetoing a strong mission move', () => {
  const f = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-armiger-mission.json.gz', import.meta.url))).toString());
  const before = snapshot.parse(f.state);
  const common: DecisionFrame = { ...frame, ...f.context, state: playerView(before), turnStart: snapshot.parse(f.turnStart),
    actor: f.actor, layouts: [before.layout!], missions: before.missions?.pack };
  const baseline = candidates({ ...common, tacticalPolicy: policy })[0];
  const candidate = candidates({ ...common, tacticalPolicy: tactical })[0];
  assert.ok(candidate.movement && baseline.movement);
  assert.ok((candidate.movement.replyExposure ?? 0) > 0);
  assert.ok(candidate.movement.score < baseline.movement.score);
  assert.ok(candidate.movement.features.mission > 0);
  assert.deepEqual(candidate.action, baseline.action);
  assert.doesNotThrow(() => applyAction(before, [], common.actor, candidate.action, common.layouts, common.missions));
});

test('a reserve Norn resolves Singular Purpose so the first Command phase can advance', () => {
  const original = snapshot.parse(JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-norn-reserve-opening.json.gz', import.meta.url))).toString()));
  const board = original.layout!, missions = original.missions?.pack;
  assert.throws(() => applyAction(original, [], original.active, { type: 'request' }, [board], missions), /Singular Purpose/);
  let state = original;
  let namedReserve = false;
  const choices = new Set<string>();
  for (let attempt = 0; attempt < 12; attempt++) {
    const action = ([state.active, state.active === 1 ? 2 : 1] as const).flatMap(seat =>
      candidates({ state: playerView(state), turnStart: playerView(original), actor: seat,
        layouts: [board], missions, tacticalPolicy: policy }).filter(d => d.action.type === 'selectSingularPurpose')
        .map(d => ({ seat, action: d.action }))).at(0);
    if (!action || action.action.type !== 'selectSingularPurpose') break;
    assert.ok(!choices.has(action.action.id));
    choices.add(action.action.id);
    namedReserve ||= state.models?.find(model => model.id === action.action.id)?.position === null;
    state = applyAction(state, [], action.seat, action.action, [board], missions).state;
  }
  assert.ok(namedReserve, 'the bot must assign the Norn that has no tabletop position');
  assert.doesNotThrow(() => applyAction(state, [], state.active, { type: 'request' }, [board], missions));
});
