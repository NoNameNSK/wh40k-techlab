import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { canUseInsaneBravery, command, commandBattleShockTest, initial, movementPhaseKey, snapshot } from '@techlab/protocol';
import { rosterFixture } from './fixture-roster.ts';
import { Database } from '../apps/server/database.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';

async function commandPhase() {
  const roster = await rosterFixture('tyranids');
  const armies = applyAction(applyAction(initial, [], 1, roster).state, [], 2, roster).state;
  const state = snapshot.parse({ ...armies, firstPlayer: 1, scores: {
    1: { primary: 0, secondary: 0, cp: 2 }, 2: { primary: 0, secondary: 0, cp: 2 },
  } });
  const models = state.models!.filter(model => ['Norn Emissary', 'Norn Assimilator'].includes(model.name));
  for (const model of models) {
    model.position = { x: 10, y: 10 };
    model.wounds = Math.floor(model.maxWounds / 2);
  }
  const norn = models.find(model => model.owner === 1 && model.name === 'Norn Emissary')!;
  const assimilator = models.find(model => model.owner === 1 && model.name === 'Norn Assimilator')!;
  const rival = models.find(model => model.owner === 2 && model.name === 'Norn Emissary')!;
  return { state, norn, assimilator, rival };
}

test('Insane Bravery automatically passes the pending test, spends 1 CP and journals the result', async () => {
  const { state, norn, assimilator, rival } = await commandPhase();
  const { action } = command.parse({ id: '452d77de-ae94-4f89-b4de-39d893a8d697', version: 1,
    action: { type: 'useInsaneBravery', id: norn.id },
  });
  assert.equal(canUseInsaneBravery(state, 1, norn.id), true);
  const result = applyAction(state, [], 1, action);
  assert.equal(result.state.scores?.[1]?.cp, 1);
  assert.equal(result.state.scores?.[2]?.cp, 2);
  assert.deepEqual(result.state.diceStats, state.diceStats);
  assert.deepEqual(snapshot.parse(result.state).insaneBraveryUsed, [1]);
  assert.match(result.label, /Norn Emissary.*Insane Bravery.*1 CP/);
  assert.equal(commandBattleShockTest(result.state, 1, norn.id), undefined);
  assert.equal(canUseInsaneBravery({ ...state, round: 2 }, 1, assimilator.id), true);
  assert.equal(canUseInsaneBravery({ ...result.state, round: 2 }, 1, assimilator.id), false);
  assert.equal(canUseInsaneBravery({ ...result.state, active: 2 }, 2, rival.id), true);
  assert.throws(() => applyAction(result.state, [], 1, { type: 'rollBattleShock', id: norn.id }), MatchError);
  const rollback = applyAction(result.state, [
    { version: 2, actor: 1, label: result.label, after: result.state, voided: false },
  ], 1, { type: 'rollback', target: 2 });
  assert.equal(rollback.voidFrom, 2);
  // The persistence layer restores the before_state of the event identified by voidFrom.
  assert.deepEqual(applyAction(snapshot.parse(state), [], 1, action), result);
});

test('ending Command queues every required test and preserves each result', async () => {
  const { state, norn, assimilator } = await commandPhase();
  assimilator.position = null;
  const turn = { ...state, round: 2, models: [norn, assimilator] };
  const opened = applyAction(turn, [], 1, { type: 'request' }).state;
  assert.equal(opened.commandBattleShockStep, movementPhaseKey(turn));
  assert.equal(opened.pending, null);
  assert.throws(() => applyAction(opened, [], 1, { type: 'request' }), MatchError);
  const first = applyAction(opened, [], 1, { type: 'useInsaneBravery', id: norn.id }).state;
  assert.throws(() => applyAction(first, [], 1, { type: 'request' }), MatchError);
  const second = applyAction(first, [], 1, { type: 'rollBattleShock', id: assimilator.id, dice: [1, 1, 1] }).state;
  const results = snapshot.parse(second).battleShockResults!;
  assert.deepEqual(results.map(({ sequence, dice, passed }) => ({ sequence, dice, passed })),
    [{ sequence: 1, dice: [], passed: true }, { sequence: 2, dice: [1, 1, 1], passed: false }]);
  assert.equal(applyAction(second, [], 1, { type: 'request' }).state.pending?.type, 'transition');
});

test('Insane Bravery requires an eligible friendly unit before rolling in its own Command phase', async () => {
  const { state, norn, rival } = await commandPhase();
  const action = { type: 'useInsaneBravery' as const, id: norn.id };
  assert.throws(() => applyAction(state, [], 2, action), MatchError);
  assert.throws(() => applyAction(state, [], 1, { ...action, id: rival.id }), MatchError);
  assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, action), MatchError);
  assert.throws(() => applyAction({ ...state, scores: {} }, [], 1, action), MatchError);
  const replace = (changes: Partial<typeof norn>) => ({ ...state,
    models: state.models!.map(model => model.id === norn.id ? { ...model, ...changes } : model),
  });
  assert.throws(() => applyAction(replace({ wounds: norn.maxWounds }), [], 1, action), MatchError);
  assert.equal(canUseInsaneBravery(replace({ position: null }), 1, norn.id), true);
  const shocked = replace({ battleShocked: true });
  assert.ok(commandBattleShockTest(shocked, 1, norn.id));
  assert.throws(() => applyAction(shocked, [], 1, action), MatchError);
});

test('Insane Bravery rollback restores CP and availability, and voids its replay event',
  { skip: !process.env.WH40K_TEST_DATABASE }, async () => {
    const { state, norn } = await commandPhase();
    const database = new Database();
    let code: string | undefined;
    try {
      code = (await database.create()).code;
      await database.join(code);
      await database.pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1', [code, state]);
      const action = { type: 'useInsaneBravery' as const, id: norn.id };
      const spent = await database.dispatch(code, 1, { id: randomUUID(), version: 1, action }, []);
      assert.equal(spent.room.snapshot.scores?.[1]?.cp, 1);
      const undone = await database.dispatch(code, 1, { id: randomUUID(), version: spent.version,
        action: { type: 'rollback', target: spent.version },
      }, []);
      assert.equal(undone.room.snapshot.scores?.[1]?.cp, 2);
      assert.equal(canUseInsaneBravery(undone.room.snapshot, 1, norn.id), true);
      const replay = await database.replayEvents(code);
      assert.equal(replay.find(event => event.version === spent.version)?.voided, true);
      const repeated = await database.dispatch(code, 1, { id: randomUUID(), version: undone.version, action }, []);
      assert.equal(repeated.room.snapshot.scores?.[1]?.cp, 1);
    } finally {
      try {
        if (code) {
          await database.pool.query(`WITH removed_sessions AS (DELETE FROM sessions WHERE code=$1),
            removed_index AS (DELETE FROM replay_index WHERE source=$1),
            removed_events AS (DELETE FROM match_events WHERE code=$1),
            removed_commands AS (DELETE FROM match_commands WHERE code=$1),
            removed_seats AS (DELETE FROM seats WHERE code=$1)
            DELETE FROM rooms WHERE code=$1`, [code]);
        }
      } finally {
        await database.pool.end();
      }
    }
  });
