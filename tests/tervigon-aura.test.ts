import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, snapshot, type ModelProfile } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

test('Brood Progenitor gives a distant shooter Lethal Hits when its unit touches the aura', () => {
  const termagant: ModelProfile = {
    name: 'Termagant', count: 2, movement: 6, wounds: 1, toughness: 3, save: 5, oc: 1,
    keywords: ['TYRANIDS', 'TERMAGANTS'], footprint: { shape: 'round', diameter: 25.4 },
    weapons: [{ name: 'Fleshborer', range: 18, attacks: 1, hit: 4, strength: 5, ap: 0, damage: 1, count: 1, keywords: [] }],
  };
  const tervigon: ModelProfile = { ...termagant, name: 'Tervigon', count: 1, wounds: 16, weapons: [],
    keywords: ['TYRANIDS', 'TERVIGON'], rules: ['Brood Progenitor (Aura, Psychic)'] };
  const mine = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: 'Termagants', models: [termagant] }, { name: 'Tervigon', models: [tervigon] },
  ] }).state;
  const both = applyAction(mine, [], 2, { type: 'setRoster', roster: [{ name: 'Target',
    models: [{ ...termagant, count: 1, keywords: [] }] }] }).state;
  const positions = [10, 13, 19, 5];
  const state = snapshot.parse({ ...both, firstPlayer: 1, active: 1, round: 2, phase: 2,
    models: both.models?.map((model, index) => ({ ...model, position: { x: positions[index], y: 20 } })) });
  const fire = { type: 'proposeShot', attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0 } as const;
  const approve = (proposal: typeof state) => withRecordedMatchRandom([6, 1, 1], () =>
    applyAction(proposal, [], 2, { type: 'approve' }).state).lastShot?.dicePools?.[0];

  const inAura = applyAction(state, [], 1, fire);
  assert.match(inAura.label, /Brood Progenitor/);
  assert.equal(approve(inAura.state)?.automaticWounds, 1);

  const outside = { ...state, models: state.models?.map(model => model.id === '1-0-0-1'
    ? { ...model, position: { x: 11.5, y: 20 } } : model) };
  assert.equal(approve(applyAction(outside, [], 1, fire).state)?.automaticWounds, 0);

  const dead = { ...state, models: state.models?.map(model => model.name === 'Tervigon' ? { ...model, wounds: 0 } : model) };
  assert.equal(approve(applyAction(dead, [], 1, fire).state)?.automaticWounds, 0);
});
