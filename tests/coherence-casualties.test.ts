import assert from 'node:assert/strict';
import { test } from 'node:test';
import { coherenceCasualtyUnits, initial, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

test('casualties can break coherence without blocking movement, then require a removal at end of turn', () => {
  const imported = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Guard', models: [{
    name: 'Guard', count: 3, movement: 6, wounds: 1, oc: 1, keywords: ['Infantry'],
    footprint: { shape: 'round', diameter: 25.4 },
  }] }] }).state;
  const [front, middle, rear] = imported.models!;
  front.position = { x: 10, y: 10 };
  middle.position = { x: 12.9, y: 10 };
  rear.position = { x: 15.8, y: 10 };
  const movement: Snapshot = { ...imported, firstPlayer: 1, active: 1, phase: 1 };
  const casualty = applyAction(movement, [], 1, { type: 'setWounds', id: middle.id, wounds: 0 }).state;
  assert.deepEqual(casualty.casualtyCoherence, ['1-0']);
  assert.throws(() => applyAction(casualty, [], 1, { type: 'removeCoherenceCasualty', id: rear.id }));

  const requested = applyAction(casualty, [], 1, { type: 'request' }).state;
  const firstApproval = applyAction(requested, [], 1, { type: 'approve' }).state;
  const shooting = applyAction(firstApproval, [], 2, { type: 'approve' }).state;
  assert.equal(shooting.phase, 2);
  const end: Snapshot = { ...shooting, phase: 4, fightMovement: { phase: '1:1:4',
    pileIn: { moved: [], passes: [1, 2] }, consolidate: { moved: [], passes: [1, 2] } } };
  assert.throws(() => applyAction(end, [], 1, { type: 'request' }), /потери за нарушение когеренции/);
  assert.throws(() => applyAction(end, [], 1, { type: 'finishCoherenceCasualties', ids: [front.id, rear.id] }));
  const batch = applyAction(end, [], 1, { type: 'finishCoherenceCasualties', ids: [rear.id] });
  assert.equal(batch.state.models!.find(model => model.id === rear.id)?.wounds, 0);
  assert.equal(coherenceCasualtyUnits(batch.state).length, 0);
  const extended: Snapshot = { ...end, models: [...end.models!,
    { ...rear, id: '1-0-0-3', position: { x: 18.7, y: 10 } },
    { ...rear, id: '1-0-0-4', position: { x: 21.6, y: 10 } },
  ] };
  assert.throws(() => applyAction(extended, [], 1, { type: 'finishCoherenceCasualties', ids: ['1-0-0-3'] }));
  assert.doesNotThrow(() => applyAction(extended, [], 1, { type: 'finishCoherenceCasualties', ids: [front.id] }));
  const corrected = applyAction(end, [], 1, { type: 'removeCoherenceCasualty', id: rear.id }).state;
  assert.equal(corrected.models!.find(model => model.id === rear.id)?.wounds, 0);
  assert.equal(coherenceCasualtyUnits(corrected).length, 0);
  assert.doesNotThrow(() => applyAction(corrected, [], 1, { type: 'request' }));

  const illegal: Snapshot = { ...movement, models: movement.models!.map(model =>
    model.id === rear.id ? { ...model, position: { x: 20, y: 10 } } : model) };
  assert.throws(() => applyAction(illegal, [], 1, { type: 'request' }), /восстановите когеренцию/);
});

test('live attack waits for the defender to assign wounds and removes the chosen model', () => {
  const guard = { name: 'Guard', count: 3, movement: 6, wounds: 1, toughness: 3, save: 6, oc: 1,
    keywords: ['Infantry'], footprint: { shape: 'round' as const, diameter: 25.4 } };
  const attacker = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Shooter', models: [{
    ...guard, name: 'Shooter', count: 1, weapons: [{
      name: 'Gun', range: 24, attacks: 1, hit: 2, strength: 10, ap: -4, damage: 2, count: 1, keywords: ['Torrent'],
    }],
  }] }] }).state;
  const state = applyAction(attacker, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
  Object.assign(state, { firstPlayer: 1, round: 1, active: 1, phase: 2 });
  const [shooter, first, second, third] = state.models!;
  state.models!.forEach((model, index) => { model.position = { x: index ? 17 + index * 2 : 10, y: 10 }; });
  const act = (snapshot: Snapshot, actor: 1 | 2, action: Parameters<typeof applyAction>[3], players: (1 | 2)[] = [1, 2]) =>
    withEvaluationSeed(200000, () => applyAction(snapshot, [], actor, action, [], undefined,
      false, false, false, undefined, undefined, undefined, players).state);
  const declared = act(state, 1, { type: 'proposeShot', attacker: shooter.id, target: first.id, weapon: 0 });
  const awaiting = act(declared, 2, { type: 'approve' });
  assert.equal(awaiting.attackRollWindow?.stage, 'casualty');
  assert.equal(awaiting.attackRollWindow?.remainingCasualties, 1);
  assert.deepEqual(awaiting.attackRollWindow?.casualtyTargets, [first.id, second.id, third.id]);
  assert.throws(() => act(awaiting, 1, { type: 'resolveAttackRoll', choice: { casualtyTarget: third.id } }));
  const result = act(awaiting, 2, { type: 'resolveAttackRoll', choice: { casualtyTarget: third.id } });
  assert.deepEqual(result.models?.map(model => model.wounds), [1, 1, 1, 0]);
  const bot = act(declared, 2, { type: 'approve' }, [1]);
  assert.equal(bot.attackRollWindow, undefined);
  assert.equal(bot.models?.find(model => model.id === second.id)?.wounds, 1);
  assert.equal(bot.models?.filter(model => model.owner === 2 && model.wounds === 0).length, 1);
  const volley = structuredClone(state);
  volley.armies![1]![0].models[0].weapons![0].attacks = 6;
  const volleyDeclared = act(volley, 1, { type: 'proposeShot', attacker: shooter.id, target: first.id, weapon: 0 });
  const volleyAwaiting = act(volleyDeclared, 2, { type: 'approve' });
  assert.equal(volleyAwaiting.attackRollWindow?.remainingCasualties, 3);
  const afterFirst = act(volleyAwaiting, 2, { type: 'resolveAttackRoll', choice: { casualtyTarget: third.id } });
  assert.equal(afterFirst.attackRollWindow?.remainingCasualties, 2);
});

test('manual wound allocation follows the ordered defence groups before offering the next group', () => {
  const infantry = { name: 'Guard', count: 2, movement: 6, wounds: 1, toughness: 3, save: 6, oc: 1,
    keywords: ['Infantry'], footprint: { shape: 'round' as const, diameter: 25.4 } };
  const attacker = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Shooter', models: [{
    ...infantry, name: 'Shooter', count: 1, weapons: [{
      name: 'Gun', range: 24, attacks: 8, hit: 2, strength: 10, ap: -6, damage: 2, count: 1, keywords: ['Torrent'],
    }],
  }] }] }).state;
  const state = applyAction(attacker, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [
    infantry, { ...infantry, name: 'Veteran', save: 4 },
  ] }] }).state;
  Object.assign(state, { firstPlayer: 1, round: 1, active: 1, phase: 2 });
  const [shooter, first, second, veteran, otherVeteran] = state.models!;
  state.models!.forEach((model, index) => { model.position = { x: index ? 16 + index : 10, y: 10 }; });
  const act = (snapshot: Snapshot, actor: 1 | 2, command: Parameters<typeof applyAction>[3]) =>
    withEvaluationSeed(200000, () => applyAction(snapshot, [], actor, command, [], undefined,
      false, false, false, undefined, undefined, undefined, [1, 2]).state);
  const declared = act(state, 1, { type: 'proposeShot', attacker: shooter.id, target: first.id, weapon: 0 });
  const waiting = act(declared, 2, { type: 'approve', allocationOrder: [veteran.id, first.id] });
  assert.deepEqual(waiting.attackRollWindow?.casualtyTargets, [veteran.id, otherVeteran.id]);
  assert.throws(() => act(waiting, 2, { type: 'resolveAttackRoll', choice: { casualtyTarget: first.id } }));
  const next = act(waiting, 2, { type: 'resolveAttackRoll', choice: { casualtyTarget: otherVeteran.id } });
  assert.deepEqual(next.attackRollWindow?.casualtyTargets, [first.id, second.id]);
  assert.deepEqual(new Set(next.attackRollWindow?.casualtiesResolved), new Set([veteran.id, otherVeteran.id]));
});
