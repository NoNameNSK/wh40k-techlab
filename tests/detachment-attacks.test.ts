import assert from 'node:assert/strict';
import { test } from 'node:test';
import { boardModelProfile, command, initial, movementPhaseKey, snapshot, supportsAutomaticMelee,
  supportsAutomaticShooting, type Command, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { practiceRoster } from '../apps/server/ai-presets.ts';
import { detachmentAttackOptions } from '../apps/server/detachment-attacks.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

type Shot = Extract<Command['action'], { type: 'proposeShot' }>;
type Model = NonNullable<Snapshot['models']>[number];

async function fixture(detachment: string, setup: 'tyranids' | 'knights' | 'emperors-children', attackerName: string, melee: boolean) {
  let player = await practiceRoster(setup);
  if (setup === 'emperors-children') {
    const template = player.roster.find(unit => unit.name === 'Lord Exultant')!;
    player = { ...player, roster: [{ ...template, name: 'Chaos Terminators', models: template.models.slice(0, 1).map(model =>
      ({ ...model, name: 'Chaos Terminator', count: 1, movement: 6, toughness: 6, save: 2, wounds: 3, leadership: 6, oc: 1,
        footprint: { shape: 'round', diameter: 40 / 25.4 }, keywords: ['Terminator', 'Infantry', "Emperor's Children"],
        weapons: [{ name: 'Power fist', range: null, attacks: 3, hit: 3, strength: 8, ap: -2, damage: 2, count: 1, keywords: [] }],
        rules: [],
      })) }] };
  }
  const rival = await practiceRoster('knights');
  const imported = applyAction(applyAction(initial, [], 1, player).state, [], 2, rival).state;
  const source = imported.models!.find(model => model.owner === 1 && model.name === attackerName)!;
  const target = imported.models!.find(model => model.owner === 2 &&
    model.name === (setup === 'emperors-children' ? 'Armiger Warglaive' : 'Canis Rex'))!;
  const phase = melee ? 4 : 2;
  const state = snapshot.parse({ ...imported, phase, firstPlayer: 1, active: 1, round: 2, pending: null,
    scores: { 1: { primary: 0, secondary: 0, cp: 2 } }, rosterDetachments: { 1: [detachment] },
    models: [{ ...source, position: { x: 20, y: 20 } },
      { ...target, position: { x: 20 + (melee ? 3.5 : 12), y: 20 } }],
    ...(melee ? { fightMovement: { phase: '2:1:4', pileIn: { moved: [], passes: [1, 2] },
      consolidate: { moved: [], passes: [] } } } : {}),
  });
  const weapons = boardModelProfile(state, source)!.weapons!;
  const weapon = weapons.findIndex(weapon => melee ? supportsAutomaticMelee(weapon) :
    supportsAutomaticShooting(weapon) && weapon.range !== null && weapon.range >= 18);
  return { state, source, target, weapons, weapon };
}

function resolve(state: Snapshot, action: Shot, seed = 123) {
  const proposed = applyAction(state, [], 1, action);
  return withEvaluationSeed(seed, () => applyAction(snapshot.parse(proposed.state), [], 2, { type: 'approve' }));
}

const rules = [
  ['Crusher Stampede', 'tyranids', 'Norn Emissary', true, 'rampagingMonstrosities', 'Rampaging Monstrosities'],
  ['Talons of the Norn Queen', 'tyranids', 'Norn Emissary', true, 'lesserPrey', 'Lesser Prey'],
  ['Elegant Brutes', 'emperors-children', 'Chaos Terminator', true, 'psychedelicSoulflame', 'Psychedelic Soulflame'],
  ['Valourstrike Lance', 'knights', 'Knight Castellan', false, 'vowOfRetribution', 'Vow of Retribution'],
] as const;

for (const [detachment, preset, name, melee, stratagem, title] of rules) {
  test(title + ' checks detachment and spends once when the target confirms', async () => {
    const { state, source, target, weapon, weapons } = await fixture(detachment, preset, name, melee);
    if (stratagem === 'lesserPrey') {
      const [, rosterIndex, profileIndex] = target.id.split('-').map(Number);
      state.armies![2]![rosterIndex].models[profileIndex].toughness = weapons[weapon].strength! + 1;
    }
    const action: Shot = { type: 'proposeShot', mode: melee ? 'melee' : undefined, attacker: source.id,
      target: target.id, weapon, detachmentStratagem: stratagem };
    assert.deepEqual(command.parse({ id: 'ecd9fc5e-bb20-4d73-bacc-c02339a58118', version: 1, action }).action, action);
    assert.throws(() => applyAction({ ...state, rosterDetachments: { 1: ['Other detachment'] } }, [], 1, action), MatchError);
    assert.throws(() => applyAction({ ...state, scores: {} }, [], 1, action), MatchError);
    assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, action), MatchError);
    assert.throws(() => applyAction({ ...state, detachmentStratagemUses: {
      ['1:' + stratagem]: movementPhaseKey(state),
    } }, [], 1, action), MatchError);
    const proposed = applyAction(state, [], 1, action).state;
    assert.equal(proposed.scores?.[1]?.cp, 2);
    assert.throws(() => applyAction({ ...proposed, scores: {} }, [], 2, { type: 'approve' }), MatchError);
    const result = resolve(state, action);
    assert.equal(result.state.scores?.[1]?.cp, 1);
    assert.equal(result.state.detachmentStratagemUses?.['1:' + stratagem], movementPhaseKey(state));
    assert.ok(result.label.includes(title));
    assert.equal(applyAction(result.state, [{ version: 3, actor: 2, label: result.label, after: result.state, voided: false }],
      1, { type: 'rollback', target: 3 }).voidFrom, 3);
    assert.equal(detachmentAttackOptions({ ...state, models: state.models!.map((model): Model =>
      model.id === source.id ? { ...model, battleShocked: true } : model) }, 1, source.id, melee).length, 0);
    assert.ok(Array.from({ length: 30 }, (_, seed) => seed + 1).some(seed => {
      const boosted = resolve(state, action, seed);
      const bare = resolve(state, { ...action, detachmentStratagem: undefined }, seed);
      return boosted.state.diceStats?.[1]?.d6?.count !== bare.state.diceStats?.[1]?.d6?.count ||
        boosted.state.models?.find(model => model.id === target.id)?.wounds !==
          bare.state.models?.find(model => model.id === target.id)?.wounds;
    }), 'the stratagem changes combat, rather than only charging CP');
  });
}

test('the AI generates different attack choices when the selected detachment changes', async () => {
  const { state } = await fixture('Crusher Stampede', 'tyranids', 'Norn Emissary', true);
  const bankedCp = { ...state, scores: { 1: { primary: 0, secondary: 0, cp: 6 } } };
  const choices = (frame: Snapshot) => candidates({ state: frame, turnStart: frame, actor: 1, layouts: [] })
    .map(decision => decision.action).filter((action): action is Shot =>
      action.type === 'proposeShot' && action.detachmentStratagem !== undefined);
  const crusher = choices(state)[0];
  assert.equal(crusher.detachmentStratagem, 'rampagingMonstrosities');
  assert.equal(resolve(state, crusher).state.scores?.[1]?.cp, 1);
  const priority = candidates({ state: bankedCp, turnStart: bankedCp, actor: 1, layouts: [] })
    .map(decision => decision.action).find(action => action.type === 'proposeShot');
  assert.equal(priority?.detachmentStratagem, 'rampagingMonstrosities');
  const talonsState = { ...state, rosterDetachments: { 1: ['Talons of the Norn Queen'] } };
  const talons = choices(talonsState)[0];
  assert.equal(talons.detachmentStratagem, 'lesserPrey');
  assert.equal(resolve(talonsState, talons).state.scores?.[1]?.cp, 1);
  assert.deepEqual(choices({ ...state, rosterDetachments: {} }), []);
});
