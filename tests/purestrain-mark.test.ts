import assert from 'node:assert/strict';
import test from 'node:test';
import { boardModelProfile, initial, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

test('Mark of the Star Children follows its living bodyguard, not the merged roster row', async () => {
  const slot = (name: string, number: number, weapon: string) =>
    ({ name, models: { models: { member: { name, number, weapons: [{ name: weapon, number }] } } } });
  const [pure, patriarch] = await prepareRoster({ armyData: {
    pure: slot('Purestrain Genestealers', 5, 'Cult claws and talons'),
    patriarch: slot('Patriarch', 1, 'Patriarch’s claws'),
  } });
  const otherPure = { ...pure };
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Purestrain Broodswarm'],
    roster: [{ ...pure, enhancements: ['Mark of the Star Children (Upgrade)'] }, { ...patriarch, attachedTo: 0 }, otherPure],
  }).state;
  const leader = state.models!.find(m => m.name === 'Patriarch')!;
  const bodies = state.models!.filter(m => m.id.startsWith('1-0-0-'));
  assert.equal(bodies.length, 5);
  const stats = (s: Snapshot) => {
    const p = boardModelProfile(s, leader)!;
    return [p.toughness, p.weapons!.find(w => w.range === null)!.strength];
  };
  assert.deepEqual(stats(state), [6, 7]);
  for (const m of bodies) m.wounds = 0;
  assert.equal(state.models!.filter(m => m.id.startsWith('1-1-') && m.wounds > 0).length, 5);
  assert.deepEqual(stats(state), [5, 6]);
  bodies[0].wounds = 1;
  assert.deepEqual(stats(state), [6, 7]);
});
