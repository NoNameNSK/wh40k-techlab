import assert from 'node:assert/strict';
import { test } from 'node:test';
import { automaticWeaponAbilities, boardModelProfile, freeChargeRerollRule, hasInfiltrators, hasModelRule,
  initial, modelScreenCover, movementCharacteristic, rileMovementOptions, visibleToShooter,
  type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];
const gun = { name: 'Shoota', count: 1, range: 24, attacks: 1, hit: 4, strength: 7, ap: -1, damage: 1, keywords: [] as string[] };
const choppa = { ...gun, name: 'Choppa', range: null };
const ork: ModelProfile = { name: 'Ork', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 5, save: 5,
  wounds: 4, keywords: ['ORKS', 'INFANTRY'], rules: [], weapons: [gun, choppa], footprint: { shape: 'round', diameter: 32 } };

function unit(name: string, keywords: string[], enhancement?: string, modifiers: Partial<ModelProfile> = {}): Unit {
  return { name, models: [{ ...ork, name, keywords: ['ORKS', ...keywords], ...modifiers }],
    enhancements: enhancement ? [enhancement] : undefined };
}

function setup(detachment: string, units: Unit[], targets = ['INFANTRY']): Snapshot {
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Orks', detachments: [detachment], roster: units }).state;
  const other = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [
    { ...ork, name: 'Target', keywords: targets, weapons: [{ ...gun, damage: 8 }] },
  ] }] }).state;
  return { ...other, firstPlayer: 1, active: 1, models: other.models?.map((model, index) =>
    ({ ...model, position: { x: model.owner === 1 ? 20 + index * 2 : 30, y: 20 } })) };
}

function embark(state: Snapshot, passenger = 1) {
  state.models!.find(model => model.id === '1-' + passenger + '-0-0')!.position = null;
  state.setup = { sideWinner: 1, ready: [], formations: {
    1: { reserves: [], passengers: [{ unit: passenger, transport: '1-0-0-0' }] },
    2: { reserves: [], passengers: [] },
  } };
}

function attack(state: Snapshot, melee = false, actor: 1 | 2 = 1, dice = [6, 6, 1, 1, 1]) {
  const source = state.models!.find(model => model.owner === actor)!;
  const target = state.models!.find(model => model.owner !== actor)!;
  const pending = applyAction(state, [], actor, { type: 'proposeShot', attacker: source.id, target: target.id,
    mode: melee ? 'melee' : undefined, weapon: melee ? 1 : 0 }).state;
  return withRecordedMatchRandom(dice, () => applyAction(pending, [], actor === 1 ? 2 : 1, { type: 'approve' })).state;
}

test('Boss Boomer borrows the embarked Warboss rule and can rile a neighbouring unit', () => {
  for (const rule of ['Intimidating Motivation', 'Keep Huntin’!']) {
    const state = setup('Blitz Brigade', [
      unit('Battlewagon', ['VEHICLE', 'WAGON', 'TRANSPORT'], 'Boss Boomer (Upgrade)'),
      unit('Warboss', ['INFANTRY', 'CHARACTER', 'WARBOSS'], undefined, { rules: [rule] }),
      unit('Beast Snagga Boyz', ['INFANTRY', 'BEAST SNAGGA']),
    ]);
    state.phase = 1;
    const [wagon, boss] = state.models!;
    assert.equal(rileMovementOptions(state, 1, wagon.id), undefined);
    embark(state);
    assert.equal(rileMovementOptions(state, 1, wagon.id)?.rule, rule);
    assert.ok(applyAction(state, [], 1, { type: 'rileDuringMove', id: wagon.id, target: '1-2' }).state.riledUp?.includes('1-2'));
    boss.wounds = 0;
    assert.equal(rileMovementOptions(state, 1, wagon.id), undefined);
  }
});

test('Targetin’ Gizmos applies to ranged weapons with a Big Mek aboard and adds Sustained only while riled', () => {
  const state = setup('Blitz Brigade', [
    unit('Battlewagon', ['VEHICLE', 'WAGON', 'TRANSPORT'], 'Targetin’ Gizmos (Upgrade)'),
    unit('Big Mek', ['INFANTRY', 'CHARACTER', 'BIG MEK']),
  ]);
  const [wagon, mek] = state.models!;
  const abilities = (index: number) => automaticWeaponAbilities(boardModelProfile(state, wagon)!.weapons![index]);
  assert.equal(abilities(0)?.ignoresCover, undefined);
  embark(state);
  assert.equal(abilities(0)?.ignoresCover, true);
  assert.equal(abilities(0)?.sustainedHits, undefined);
  state.riledUp = ['1-0'];
  assert.equal(abilities(0)?.sustainedHits, 1);
  assert.equal(abilities(1)?.ignoresCover, undefined);
  assert.equal(abilities(1)?.sustainedHits, undefined);
  mek.position = { x: 22, y: 21 };
  assert.equal(abilities(0)?.ignoresCover, undefined);
});

test('Proper Killy provides a reported hit reroll of 1 and leaves other rolls alone', () => {
  const state = setup('Brute Bosses', [unit('Warboss', ['INFANTRY', 'CHARACTER', 'WARBOSS'], 'Proper Killy')]);
  state.phase = 2;
  const reroll = attack(state, false, 1, [1, 6, 6, 1]).lastShot?.dicePools?.[0]?.hitRerolls;
  assert.equal(reroll?.[0]?.source, 'Proper Killy');
  assert.equal(attack(state, false, 1, [2]).lastShot?.dicePools?.[0]?.hitRerolls.length, 0);
});

test('Blitzboss improves Movement and the invulnerable save only on the non-Walker transport carrying him', () => {
  const state = setup('Brute Bosses', [
    unit('Battlewagon', ['VEHICLE', 'WAGON', 'TRANSPORT']),
    unit('Warboss', ['INFANTRY', 'CHARACTER', 'WARBOSS'], 'Blitzboss'),
  ]);
  const [wagon, boss] = state.models!;
  assert.equal(movementCharacteristic(state, wagon), 6);
  embark(state);
  assert.equal(movementCharacteristic(state, wagon), 8);
  assert.equal(boardModelProfile(state, wagon)?.invulnerable, 5);
  state.armies![1]![0].models[0].invulnerable = 4;
  assert.equal(boardModelProfile(state, wagon)?.invulnerable, 4);
  state.armies![1]![0].models[0].keywords.push('WALKER');
  assert.equal(movementCharacteristic(state, wagon), 6);
  state.armies![1]![0].models[0].keywords.pop();
  boss.position = { x: 22, y: 21 };
  assert.equal(movementCharacteristic(state, wagon), 6);
});

test('Surly as a Squiggoth rolls at phase end and restores a slain bearer once for the army', () => {
  const state = setup('Brute Bosses', [unit('Warboss', ['INFANTRY', 'CHARACTER', 'WARBOSS'], 'Surly as a Squiggoth')]);
  state.phase = 2;
  state.active = 2;
  const [boss] = state.models!;
  const casualties = attack(state, false, 2);
  assert.deepEqual(casualties.willOfIron?.map(({ id, rule }) => [id, rule]), [[boss.id, 'Surly as a Squiggoth']]);
  const pending = applyAction(casualties, [], 2, { type: 'request' }).state;
  const approved = applyAction(pending, [], 2, { type: 'approve' }).state;
  assert.equal(withRecordedMatchRandom([1], () => applyAction(approved, [], 1, { type: 'approve' })).state.willOfIron, undefined);
  const option = withRecordedMatchRandom([2], () => applyAction(approved, [], 1, { type: 'approve' })).state;
  const placement = option.willOfIron?.[0]?.nearest;
  assert.ok(placement);
  const revived = applyAction(option, [], 1, { type: 'placeWillOfIron', id: boss.id, position: placement }).state;
  assert.equal(revived.models![0].wounds, 3);
  assert.ok(revived.willOfIronUsed?.includes('1:Surly as a Squiggoth'));
});

test('Throat-slittas grants lethal hits in melee against Infantry without affecting Vehicle or Monster targets', () => {
  for (const name of ['Kommandos', 'Stormboyz', 'Boyz']) {
    for (const type of ['INFANTRY', 'VEHICLE', 'MONSTER']) {
      const state = setup('Taktikal Brigade', [unit(name, ['INFANTRY'], 'Throat-slittas (Upgrade)')], [type]);
      state.phase = 4;
      state.models![1].position = { x: 21.5, y: 20 };
      state.fightMovement = { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
      assert.equal(attack(state, true).lastShot?.dicePools?.[0]?.automaticWounds ?? 0, Number(name !== 'Boyz' && type === 'INFANTRY'));
    }
  }
});

test('Kill Kommanda grants Infiltrators and Stealth only to an attached infantry bearer', () => {
  const squad = unit('Kommandos', ['INFANTRY'], 'Kill Kommanda', { rules: ['Infiltrators', 'Stealth'] });
  squad.models.push(unit('Warboss', ['INFANTRY', 'CHARACTER', 'WARBOSS'], undefined, { sourceUnit: 'Warboss' }).models[0]);
  const state = setup('Taktikal Brigade', [squad]);
  const [bodyguard, boss] = state.models!;
  assert.ok(hasModelRule(boardModelProfile(state, boss)!, 'Stealth'));
  assert.equal(hasInfiltrators(state, [bodyguard, boss]), true);
  bodyguard.wounds = 0;
  assert.equal(hasModelRule(boardModelProfile(state, boss)!, 'Stealth'), false);
  assert.equal(hasInfiltrators(state, [boss]), false);
});

test('Smoky Gubbinz grants the targeted unit cover while the upgraded non-Aircraft screen masks part of it', () => {
  const state = setup('Kult of Speed', [
    unit('Warbikers', ['MOUNTED', 'SPEED FREEKS'], 'Smoky Gubbinz (Upgrade)'),
    unit('Boyz', ['INFANTRY'], undefined, { count: 2, footprint: { shape: 'round', diameter: 50.8 } }),
  ]);
  state.phase = 2;
  state.active = 2;
  const [screen, masked, clear, attacker] = state.models!;
  screen.position = { x: 25, y: 20 };
  masked.position = { x: 20, y: 20 };
  clear.position = { x: 20, y: 25 };
  assert.equal(visibleToShooter(state, attacker, masked), true);
  assert.equal(modelScreenCover(state, attacker, masked), true);
  assert.equal(modelScreenCover(state, attacker, clear), true);
  assert.equal(modelScreenCover(state, attacker, screen), false);
  screen.keywords!.push('AIRCRAFT');
  assert.equal(modelScreenCover(state, attacker, masked), false);
});

test('Competitive Streak permits the Wartrike unit to reroll a charge without paying CP', () => {
  const state = setup('Kult of Speed', [unit('Deffkilla Wartrike', ['MOUNTED', 'CHARACTER', 'DEFFKILLA WARTRIKE'], 'Competitive Streak')]);
  const [trike, target] = state.models!;
  state.phase = 3;
  state.charges = { '1-0': { phase: '1:1:3', target: '2-0', moved: true, failed: true, dice: [1, 1] } };
  state.chargeRerollWindow = '1-0';
  assert.equal(freeChargeRerollRule(state, 1, trike.id), 'Competitive Streak');
  assert.ok(target.position);
  const reroll = withRecordedMatchRandom([5, 5], () => applyAction(state, [], 1, { type: 'rerollCharge', id: trike.id }));
  assert.match(reroll.label, /Competitive Streak/);
  assert.deepEqual(reroll.state.charges?.['1-0']?.dice, [5, 5]);
  assert.equal(reroll.state.scores?.[1]?.cp ?? 0, 0);
});
