import { expect, test, type Page } from '@playwright/test';
import { automaticWeaponAbilities, baseDistance, command, currentFightMovement, fightOrder, initial, rangedAttackBonuses, replay, resolveAttackPool, resolveOrderedAttackPool, snapshot as snapshotSchema, woundThreshold, type Command, type Piece, type Roster, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { connect } from './room-client';
import { mockRoomSettings } from './room-settings';

const attack = { weapons: 1, attacks: 3, hit: 3, strength: 4, ap: -2, damage: 3 };
const target = { toughness: 4, save: 3, maximumWounds: 2, remainingWounds: [2, 1, 2] };

async function openFightSettings(page: Page, attacker: string, target: string) {
  const token = (id: string) => page.locator('[data-board-model="' + id + '"]');
  await token(attacker).scrollIntoViewIfNeeded();
  const from = (await token(attacker).boundingBox())!;
  const to = (await token(target).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 12 });
  await page.mouse.up();
  await page.getByRole('button', { name: 'Добавить в атаку' }).click();
  await page.getByRole('button', { name: 'Настройки атаки' }).click();
}

test('Fight controls open after Pile In without unmounting the match', async ({ page }) => {
  const fighter: Roster = [{ name: 'Squad', models: [{ name: 'Fighter', count: 1, movement: 6, wounds: 2,
    toughness: 4, save: 4, oc: 1, keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 25.4 },
    weapons: [{ name: 'Blade', count: 1, range: null, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] }] }] }];
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: fighter }).state;
  const state = applyAction(own, [], 2, { type: 'setRoster', roster: fighter }).state;
  const [lead, foe] = state.models!;
  lead.position = { x: 20, y: 25 };
  foe.position = { x: 21, y: 25 };
  const phase = '1:1:4';
  const pileIn: Snapshot = { ...state, firstPlayer: 1, active: 1, phase: 4, fighting: { phase, used: ['2-0'] },
    fightMovement: { phase, pileIn: { passes: [2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const after = applyAction(pileIn, [], 1, { type: 'passFightMovement', step: 'pileIn' }).state;
  expect(currentFightMovement(pileIn)?.step).toBe('pileIn');
  expect(currentFightMovement(after)).toBeUndefined();

  const code = 'ABCDE12345';
  const errors: Error[] = [];
  page.on('pageerror', error => errors.push(error));
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await mockRoomSettings(page, code);
  let publish!: (snapshot: Snapshot, version: number) => void;
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    publish = (snapshot, version) => socket.send(JSON.stringify({ type: 'state',
      room: { code, version, snapshot, seats: 2, events: [] } }));
    publish(pileIn, 1);
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Завершить шаг', exact: true })).toBeVisible();
  publish(after, 2);
  await expect(page.getByRole('button', { name: 'Завершить шаг', exact: true })).toBeHidden();
  await openFightSettings(page, lead.id, foe.id);
  await expect(page.getByRole('button', { name: 'Предложить ближний бой', exact: true })).toBeVisible();
  await expect(page.getByLabel('Игровое поле')).toBeVisible();
  expect(errors).toEqual([]);
});

test('Precision applies Devastating Wounds to the selected character first', () => {
  const dice = [6, 6, 6, 6];
  const result = resolveOrderedAttackPool({ ...attack, attacks: 2, damage: 2 }, 4, [
    { save: 3, remainingWounds: 2, character: true }, { save: 4, remainingWounds: 2 },
  ], () => dice.shift()!, { precision: true, devastatingWounds: true }, { precision: true });
  expect(result.mortalDamage.map(damage => damage.model)).toEqual([0, 1]);
});

test('Feeder Tendrils awards a CP for a character destroyed by the bearer, subject to the turn cap', () => {
  const profile: Roster[number]['models'][number] = { name: 'Bearer', count: 1, movement: 5, wounds: 1, oc: 1,
    toughness: 3, save: 7, footprint: { shape: 'round', diameter: 25 }, keywords: [], rules: ['Feeder Tendrils'],
    weapons: [{ name: 'Test weapon', count: 1, range: 30, attacks: 20, hit: null, strength: 10, ap: -2, damage: 1,
      keywords: ['Torrent'] }] };
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Bearer', models: [profile] }] }).state;
  const seeded = applyAction(first, [], 2, { type: 'setRoster', roster: [{ name: 'Character', models: [{ ...profile, keywords: ['CHARACTER'] }] }] }).state;
  const state: Snapshot = { ...seeded, firstPlayer: 1, phase: 2 };
  const [source, enemy] = state.models!;
  source.position = { x: 5, y: 5 };
  enemy.position = { x: 10, y: 5 };
  const proposal = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = applyAction(proposal, [], 2, { type: 'approve' }).state;
  expect(fired.scores?.[1]?.cp ?? 0).toBe(fired.models![1].wounds === 0 ? 1 : 0);
  const capped = applyAction({ ...proposal, extraCpTurn: { 1: 3 } }, [], 2, { type: 'approve' }).state;
  expect(capped.scores?.[1]?.cp ?? 0).toBe(0);
});

test('Node Lash modifies attacks only while the attached leader is alive', () => {
  const bodyguard: Roster[number]['models'][number] = { name: 'Guard', count: 1, movement: 5, wounds: 5, oc: 1,
    toughness: 4, save: 7, footprint: { shape: 'round', diameter: 25 }, keywords: [],
    weapons: [{ name: 'Test weapon', count: 1, range: 30, attacks: 5, hit: 4, strength: 3, ap: 0, damage: 1, keywords: [] }] };
  const leader = { ...bodyguard, name: 'Neurotyrant', rules: ['Node Lash'] };
  const roster = [{ name: 'Guard', models: [bodyguard] }, { name: 'Neurotyrant', attachedTo: 0, models: [leader] }];
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const seeded = applyAction(first, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [bodyguard] }] }).state;
  const state: Snapshot = { ...seeded, firstPlayer: 1, phase: 2 };
  const [source, attached, enemy] = state.models!;
  source.position = { x: 5, y: 5 };
  attached.position = { x: 5, y: 7 };
  enemy.position = { x: 15, y: 5 };
  enemy.battleShocked = true;
  const attack = { type: 'proposeShot' as const, attacker: source.id, target: enemy.id, weapon: 0 };
  const fire = () => applyAction(applyAction(state, [], 1, attack).state, [], 2, { type: 'approve' }).state.lastShot!;
  const boosted = fire();
  expect(boosted.declarations?.[0].hitModifier).toBe(1);
  expect(boosted.saveRolls).toHaveLength(boosted.woundRolls.filter(roll => roll >= 4).length);
  attached.wounds = 0;
  expect(fire().declarations?.[0].hitModifier).toBeUndefined();
});

for (const reward of ['A Worthy Skull', 'Bloody Spectacle', 'Skulls for Khorne'] as const) {
  test(reward + ' awards one CP for the correct kind of character destruction', () => {
    const profile: Roster[number]['models'][number] = { name: 'Trooper', count: 1, movement: 5, wounds: 1, oc: 1,
      toughness: 1, save: 7, footprint: { shape: 'round', diameter: 25 }, keywords: [],
      weapons: [{ name: 'Test weapon', count: 1, range: 30, attacks: 30, hit: null, strength: 10, ap: -5, damage: 1,
        keywords: ['Torrent'] }] };
    const skulltaker = reward === 'Skulls for Khorne';
    const leader = { ...profile, name: 'Leader', rules: [reward], keywords: ['CHARACTER'] };
    const force = skulltaker ? [{ name: 'Skulltaker', models: [leader] }] :
      [{ name: 'Guard', models: [profile] }, { name: 'Leader', attachedTo: 0, models: [leader] }];
    const first = applyAction(initial, [], 1, { type: 'setRoster', roster: force }).state;
    const seeded = applyAction(first, [], 2, { type: 'setRoster', roster: [{ name: 'Character group',
      models: [{ ...profile, keywords: ['CHARACTER'] }, { ...profile, keywords: ['CHARACTER'], wounds: 50 }] }] }).state;
    const state: Snapshot = { ...seeded, firstPlayer: 1, phase: 2 };
    for (const [index, model] of state.models!.entries()) model.position = { x: model.owner === 1 ? 5 : 10, y: 5 + index * 2 };
    const source = state.models!.find(model => model.owner === 1)!;
    const victim = state.models!.find(model => model.owner === 2)!;
    const tough = state.models!.at(-1)!;
    const hit = { type: 'proposeShot', attacker: source.id, target: victim.id, weapon: 0 } as const;
    const finish = (snapshot: Snapshot) => applyAction(applyAction(snapshot, [], 1, hit).state, [], 2, { type: 'approve' });
    const partial = finish(state);
    expect(partial.state.models?.find(model => model.id === victim.id)?.wounds).toBe(0);
    expect(partial.state.models?.find(model => model.id === tough.id)?.wounds).toBeGreaterThan(0);
    expect(partial.state.scores?.[1]?.cp ?? 0).toBe(skulltaker ? 0 : 1);
    tough.wounds = 1;
    const result = finish(state);
    expect(result.state.scores?.[1]?.cp).toBe(1);
    expect(result.label).toContain(reward + ': +1 CP');
    expect(finish({ ...state, extraCpTurn: { 1: 3 } }).state.scores?.[1]?.cp ?? 0).toBe(0);
  });
}

test('Psychological Saboteur changes attacks only for a nearby battle-shocked enemy', () => {
  const profile: Roster[number]['models'][number] = { name: 'Model', count: 1, movement: 5, wounds: 5, oc: 1,
    toughness: 4, save: 7, footprint: { shape: 'round', diameter: 25 }, keywords: ['TYRANIDS'],
    weapons: [{ name: 'Test weapon', count: 1, range: 30, attacks: 5, hit: 4, strength: 3, ap: 0, damage: 1, keywords: [] }] };
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Neurolictor', models: [{ ...profile, rules: ['Psychological Saboteur'] }] }] }).state;
  const ready = applyAction(first, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [{ ...profile, keywords: [] }] }] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, phase: 2 };
  const [source, enemy] = state.models!;
  source.position = { x: 5, y: 5 };
  enemy.position = { x: 13, y: 5 };
  enemy.battleShocked = true;
  const fire = (actor: Seat, attacker: string, target: string) => {
    const proposed = applyAction({ ...state, active: actor }, [], actor, { type: 'proposeShot', attacker, target, weapon: 0 }).state;
    return applyAction(proposed, [], actor === 1 ? 2 : 1, { type: 'approve' }).state.lastShot!;
  };
  const friendly = fire(1, source.id, enemy.id);
  expect(friendly.saveRolls).toHaveLength(friendly.woundRolls.filter(roll => roll >= 4).length);
  expect(fire(2, enemy.id, source.id).declarations?.[0].hitModifier).toBe(-1);
  enemy.position = { x: 20, y: 5 };
  expect(fire(2, enemy.id, source.id).declarations?.[0].hitModifier).toBeUndefined();
});

test('strength versus toughness covers every wound threshold', () => {
  expect([8, 5, 4, 3, 2].map(strength => woundThreshold(strength, 4))).toEqual([2, 3, 4, 5, 6]);
});

test('indirect shooting uses an unmodified hit floor and worsens BS for cover', () => {
  const abilities = automaticWeaponAbilities({ keywords: ['Indirect Fire', 'Heavy', 'Blast'] })!;
  expect(abilities.indirectFire).toBeTruthy();
  const rolls = [4, 5, 6, 4, 4, 4, 4];
  const result = resolveOrderedAttackPool({ ...attack, hit: 4 }, 4, [{ save: 3, remainingWounds: 8 }],
    () => rolls.shift()!, abilities, { minimumHit: 6, cover: true, hitBonus: 1 });
  expect(result.hits).toBe(1);
  const spotted = [4, 5, 6, 4, 4, 4, 4];
  const observed = resolveOrderedAttackPool({ ...attack, hit: 4 }, 4, [{ save: 3, remainingWounds: 8 }],
    () => spotted.shift()!, abilities, { minimumHit: 4, cover: true });
  expect(observed.hits).toBe(2);
});

test('indirect shooting validates the spotter and blocks starting an action after shooting', () => {
  const profile: Roster[number]['models'][number] = { name: 'Biovore', count: 1, movement: 5, wounds: 5, oc: 1,
    toughness: 6, save: 3, footprint: { shape: 'round', diameter: 80 }, keywords: ['TYRANIDS'],
    weapons: [{ name: 'Launcher', count: 1, range: 48, attacks: 1, hit: 4, strength: 6, ap: -1, damage: 2,
      keywords: ['Indirect Fire', 'Heavy', 'Blast', 'Devastating Wounds'] }] };
  const army = [{ name: 'Biovores', models: [profile] }];
  const setup = applyAction(applyAction(initial, [], 1, { type: 'setRoster', roster: army }).state,
    [], 2, { type: 'setRoster', roster: army }).state;
  const state: Snapshot = { ...setup, firstPlayer: 1, phase: 2 };
  const [source, target] = state.models!;
  source.position = { x: 5, y: 5 };
  target.position = { x: 15, y: 5 };
  const propose = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0, indirect: true as const };
  target.keywords = ['Lone Operative 6"'];
  expect(() => applyAction(state, [], 1, propose)).toThrow(/Lone Operative/);
  target.keywords = [];
  expect(() => applyAction(state, [], 1, { ...propose, spotter: target.id })).toThrow(/Наблюдатель должен видеть выбранный отряд/);
  source.movedOnTurn = 3;
  const moving = applyAction(state, [], 1, { ...propose, spotter: source.id });
  expect(applyAction(moving.state, [], 2, { type: 'approve' }).state.lastShot?.dicePools?.[0].hit.threshold).toBe(6);
  delete source.movedOnTurn;
  const proposed = applyAction(state, [], 1, { ...propose, spotter: source.id });
  expect(proposed.label).toContain('наблюдатель');
  const result = applyAction(proposed.state, [], 2, { type: 'approve' });
  expect(result.label).toContain('Непрямая стрельба');
  expect(result.state.lastShot?.dicePools?.[0].hit.threshold).toBe(4);
  expect(() => applyAction(result.state, [], 1, { type: 'setUnitAction', id: source.id, performing: true })).toThrow(/не может начать экшен/);
});

test('Ignores Cover keeps the original BS against a target in cover', () => {
  const abilities = automaticWeaponAbilities({ keywords: ['Ignores Cover'] })!;
  expect(abilities.ignoresCover).toBeTruthy();
  const rolls = [4, 4, 4];
  const result = resolveOrderedAttackPool({ ...attack, attacks: 1, hit: 4 }, 4, [{ save: 3, remainingWounds: 8 }],
    () => rolls.shift()!, abilities, { cover: true });
  expect(result.hits).toBe(1);
});

test('Feel No Pain protects each wound and can use a separate mortal wound threshold', () => {
  const defence = [{ save: 3, remainingWounds: 5, feelNoPain: 5, mortalFeelNoPain: 4 }];
  const normal = [4, 4, 1, 6, 2, 4];
  const ordinary = resolveOrderedAttackPool({ ...attack, attacks: 1 }, 4, defence, () => normal.shift()!);
  expect(ordinary.remainingWounds).toEqual([3]);
  expect(ordinary.feelNoPainRolls.map(roll => roll.threshold)).toEqual([5, 5, 5]);
  const mortal = [4, 6, 6, 2, 4];
  const devastating = resolveOrderedAttackPool({ ...attack, attacks: 1 }, 4, defence,
    () => mortal.shift()!, { devastatingWounds: true });
  expect(devastating.remainingWounds).toEqual([4]);
  expect(devastating.saveRolls).toEqual([]);
  expect(devastating.feelNoPainRolls.map(roll => roll.threshold)).toEqual([4, 4, 4]);
});

test('Burning Spray chooses only a surviving enemy unit hit by Pyrovores', () => {
  const profile: Roster[number]['models'][number] = { name: 'Pyrovore', count: 1, movement: 5, wounds: 5, oc: 1,
    toughness: 6, save: 3, footprint: { shape: 'round', diameter: 80 }, keywords: ['TYRANIDS'], rules: ['Burning Spray'],
    weapons: [{ name: 'Flamespurt', count: 1, range: 12, attacks: 1, hit: null, strength: 6, ap: -1, damage: 1,
      keywords: ['Torrent', 'Twin-linked', 'Ignores Cover'] }] };
  const army = [{ name: 'Pyrovores', models: [profile] }];
  const setup = applyAction(applyAction(initial, [], 1, { type: 'setRoster', roster: army }).state,
    [], 2, { type: 'setRoster', roster: [...army, ...army] }).state;
  const state: Snapshot = { ...setup, firstPlayer: 1, phase: 2 };
  const [source, target, untouched] = state.models!;
  source.position = { x: 5, y: 5 };
  target.position = { x: 12, y: 5 };
  untouched.position = { x: 12, y: 9 };
  const proposed = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const shot = applyAction(proposed, [], 2, { type: 'approve' }).state;
  expect(shot.burningSpray).toEqual({ player: 1, targets: ['2-0'] });
  expect(() => applyAction(shot, [], 2, { type: 'resolveBurningSpray', target: '2-0' })).toThrow(/Burning Spray/);
  expect(() => applyAction(shot, [], 1, { type: 'resolveBurningSpray', target: '2-1' })).toThrow(/Burning Spray/);
  const result = applyAction(shot, [], 1, { type: 'resolveBurningSpray', target: '2-0' });
  expect(result.label).toContain('Burning Spray');
  expect(result.state.coverSuppressed?.['2-0']).toBe(3);
  expect(result.state.burningSpray).toBeUndefined();
});

test('weapon range uses the closest points of the bases in three dimensions', () => {
  const first: Piece = { id: 'a', owner: 1, name: 'A', shape: 'round', width: 25.4, length: 25.4,
    position: { x: 5, y: 5 }, wounds: 1, oc: 1 };
  const second: Piece = { ...first, id: 'b', owner: 2, position: { x: 9, y: 5, z: 4 } };
  expect(baseDistance(first, second)).toBe(5);
});

test('saves resolve in ascending order and excess damage does not spill onto the next model', () => {
  const dice = [6, 4, 1, 5, 6, 4, 1];
  const result = resolveAttackPool(attack, { ...target, invulnerable: 4 }, () => dice.shift()!);
  expect(result.hitRolls).toEqual([6, 4, 1]);
  expect(result.woundRolls).toEqual([5, 6]);
  expect(result.saveRolls).toEqual([1, 4]);
  expect(result.damage).toEqual([{ model: 1, rolled: 3, lost: 1 }]);
  expect(result.remainingWounds).toEqual([2, 0, 2]);
  expect(target.remainingWounds).toEqual([2, 1, 2]);
});

test('random attack counts are rolled per weapon and random damage per failed save applied', () => {
  const dice = [1, 3, 6, 1, 1, 6, 1, 3];
  const result = resolveAttackPool({ ...attack, weapons: 2, attacks: 'D3', damage: 'D6' }, target, () => dice.shift()!);
  expect(result.attackCounts).toEqual([1, 2]);
  expect(result.damage).toEqual([{ model: 1, rolled: 3, lost: 1 }]);
  expect(dice).toEqual([]);
});

test('identical attacks keep separate attack counts and use a single sorted save pool', () => {
  const dice = [6, 6, 6, 6, 6, 6, 6, 1, 4];
  const result = resolveOrderedAttackPool(attack, 4, [{ save: 3, invulnerable: 4, remainingWounds: 2 }],
    () => dice.shift()!, {}, {}, [{ count: 1, attacks: 1, bonus: 0 }, { count: 1, attacks: 1, bonus: 1 }]);
  expect(result.attackCounts).toEqual([1, 2]);
  expect(result.saveRolls).toEqual([1, 4, 6]);
});

test('mixed defence switches to the next model’s invulnerable save after a casualty', () => {
  const dice = [6, 6, 4, 5, 6, 1, 4, 1];
  const result = resolveOrderedAttackPool({ ...attack, damage: 2 }, 4, [
    { save: 3, remainingWounds: 1 },
    { save: 2, invulnerable: 4, remainingWounds: 3 },
  ], () => dice.shift()!);
  expect(result.saveRolls).toEqual([1, 4]);
  expect(result.remainingWounds).toEqual([0, 3]);
});

test('lethal hits do not duplicate on sustained hits and twin-linked rerolls failures once', () => {
  const abilities = automaticWeaponAbilities({ keywords: ['[Lethal Hits]', 'Sustained Hits 2'], rulesText: 'Twin‑linked; Lethal Hits' });
  expect(abilities).toEqual({ lethalHits: true, sustainedHits: 2, twinLinked: true });
  const conditional = { keywords: ['Lethal Hits: VEHICLE'] };
  expect(automaticWeaponAbilities(conditional, ['INFANTRY'])).toEqual({});
  expect(automaticWeaponAbilities(conditional, ['VEHICLE'])).toEqual({ lethalHits: true });
  const dice = [6, 1, 3, 2, 4, 1, 5, 2, 6, 1, 3];
  const result = resolveOrderedAttackPool(attack, 4, [{ save: 5, remainingWounds: 8 }], () => dice.shift()!, abilities);
  expect(result).toMatchObject({ hits: 4, extraHits: 2, automaticWounds: 1, woundRolls: [2, 4, 1],
    woundRerolls: [{ index: 0, value: 5 }, { index: 2, value: 2 }], saveRolls: [1, 3, 6] });
  expect(dice).toEqual([]);
});

test('blast counts complete groups of five and half range adds rapid-fire dice and melta damage', () => {
  const abilities = automaticWeaponAbilities({ keywords: ['Blast 2', 'Rapid Fire 1', 'Melta 2'] })!;
  expect(rangedAttackBonuses(abilities, 4, false)).toEqual({ attackBonus: 0, damageBonus: 0 });
  expect(rangedAttackBonuses(abilities, 10, false)).toEqual({ attackBonus: 4, damageBonus: 0 });
  const bonuses = rangedAttackBonuses(abilities, 12, true);
  expect(bonuses).toEqual({ attackBonus: 5, damageBonus: 2 });
  const dice = [5, 1, 1, 1, 1, 1, 5, 1, 4];
  const result = resolveOrderedAttackPool({ ...attack, attacks: 1, damage: 'D6' }, 4,
    [{ save: 5, remainingWounds: 5 }, { save: 5, remainingWounds: 5 }], () => dice.shift()!, abilities, bonuses);
  expect(result.attackCounts).toEqual([6]);
  expect(result.damage).toEqual([{ model: 0, rolled: 6, lost: 5 }]);
  expect(result.remainingWounds).toEqual([0, 5]);
});

test('anti and lance improve wound rolls while an unmodified one still fails', () => {
  const abilities = automaticWeaponAbilities({ keywords: ['[ aNtI-vEhIcLe 4+ ]', 'lAnCe', 'cLeAvE 1'] })!;
  expect(abilities).toMatchObject({ anti: { keyword: 'vehicle', threshold: 4 }, lance: true, cleave: 1 });
  const dice = [6, 6, 6, 6, 1, 4, 5, 6, 4, 4, 4];
  const result = resolveOrderedAttackPool({ ...attack, strength: 2 }, 8, [{ save: 7, remainingWounds: 10 }],
    () => dice.shift()!, abilities, { attackBonus: 1, woundBonus: 1, criticalWound: 4 });
  expect(result.woundRolls).toEqual([1, 4, 5, 6]);
  expect(result.saveRolls).toHaveLength(3);
});

test('devastating wounds skip saves and excess mortal damage stays on one model', () => {
  const abilities = automaticWeaponAbilities({ keywords: ['Devastating Wounds', 'Anti-vehicle 4+'] })!;
  expect(automaticWeaponAbilities({ keywords: ['Devastating Wounds', 'Lethal Hits'] })).toEqual({
    devastatingWounds: true, lethalHits: true,
  });
  const dice = [6, 6, 6, 5, 3, 1, 6];
  const result = resolveOrderedAttackPool({ ...attack, strength: 8 }, 4, [
    { save: 2, invulnerable: 2, maximumWounds: 3, remainingWounds: 2 },
    { save: 2, maximumWounds: 3, remainingWounds: 3 },
  ], () => dice.shift()!, abilities, { criticalWound: 4 });
  expect(result.saveRolls).toEqual([6]);
  expect(result.mortalDamage).toEqual([{ model: 0, rolled: 3, lost: 2 }]);
  expect(result.remainingWounds).toEqual([0, 3]);
  expect(dice).toEqual([]);
});

function meleeSplitFixture(attacks: number | string) {
  const profile: Roster[number]['models'][number] = { name: 'Trooper', count: 1, movement: 6, wounds: 4, oc: 1,
    toughness: 4, save: 4, footprint: { shape: 'round', diameter: 25.4 }, keywords: [],
    weapons: [{ name: 'Blade', count: 1, range: null, attacks, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] }] };
  const unit = { name: 'Patrol', models: [profile] };
  const model = { id: '1-0-0-0', owner: 1 as const, name: 'Trooper', unit: 'Patrol', shape: 'round' as const,
    width: 25.4, length: 25.4, diameter: 25.4, position: { x: 5, y: 5 }, wounds: 4, maxWounds: 4, movement: 6, oc: 1 };
  const first = { ...model, owner: 2 as const, id: '2-0-0-0', position: { x: 7, y: 5 } };
  const second = { ...first, id: '2-1-0-0', position: { x: 5, y: 7 } };
  const state: Parameters<typeof applyAction>[0] = { ...initial, firstPlayer: 1, phase: 4,
    armies: { 1: [unit], 2: [unit, unit] }, models: [model, first, second],
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
  };
  const action = { type: 'proposeShot', mode: 'melee', attacker: model.id, weapon: 0, target: first.id } as const;
  return { state, action, second };
}

test('one fixed melee profile allocates all attacks across two engaged units', () => {
  const { state, action, second } = meleeSplitFixture(4);
  expect(() => applyAction(state, [], 1, { ...action, splitTargets: [{ target: second.id, attacks: 4 }] })).toThrow(/фиксированное число/);
  const proposal = applyAction(state, [], 1, { ...action, splitTargets: [{ target: second.id, attacks: 1 }] }).state;
  const result = applyAction(proposal, [], 2, { type: 'approve' }).state.lastShot!;
  expect(result.hitRolls).toHaveLength(4);
  expect(result.declarations).toMatchObject([{ targetId: '2-0', attacks: 3 }, { targetId: '2-1', attacks: 1 }]);
});

for (const expression of ['2D3+1', 'D6+2']) test('melee split uses one server roll and one bonus for ' + expression, () => {
  const { state, action, second } = meleeSplitFixture(expression);
  state.soulEaterAttacks = { [action.attacker]: 1 };
  const request = { type: 'rollMeleeAttacks', attacker: action.attacker, target: action.target, weapon: 0 } as const;
  const split = { ...action, splitTargets: [{ target: second.id, attacks: 2 }] };
  expect(() => applyAction(state, [], 1, split)).toThrow(/Сначала определите/);
  expect(() => applyAction(state, [], 2, request)).toThrow();
  const rolled = snapshotSchema.parse(applyAction(state, [], 1, request).state);
  const { rolls, base, sides } = rolled.meleeAttackRolls!.profiles[action.attacker + ':0'];
  expect(rolls).toHaveLength(expression === '2D3+1' ? 2 : 1);
  expect(rolls.every(v => v >= 1 && v <= sides)).toBe(true);
  expect(base).toBe(rolls.reduce((sum, die) => sum + die, expression === '2D3+1' ? 1 : 2));
  expect(() => applyAction(rolled, [], 1, { ...request, target: second.id })).toThrow(/уже определено/);
  expect(() => applyAction(rolled, [], 1, { ...split, splitTargets: [{ target: second.id, attacks: base + 1 }] })).toThrow();
  expect(() => applyAction(rolled, [], 1, { ...split, splitTargets: [{ target: action.target, attacks: 1 }] })).toThrow();
  const far = structuredClone(rolled);
  far.models![2].position = { x: 30, y: 30 };
  expect(() => applyAction(far, [], 1, split)).toThrow();
  const pending = applyAction(rolled, [], 1, split).state;
  const result = applyAction(pending, [], 2, { type: 'approve' }).state.lastShot!;
  expect(result.declarations).toMatchObject([{ targetId: '2-0', attacks: base - 1 }, { targetId: '2-1', attacks: 2 }]);
  expect(result.hitRolls).toHaveLength(base + 1);
  expect(result.dicePools!.flatMap(pool => pool.attackDice)).toEqual([{ rolls, sides, rerolls: [] }]);
  const unsplit = applyAction(rolled, [], 1, action).state;
  expect(applyAction(unsplit, [], 2, { type: 'approve' }).state.lastShot!.hitRolls).toHaveLength(base + 1);
});

test('melee split shows the shared roll and reserves one attack for the main target', async ({ page }) => {
  const { state, action } = meleeSplitFixture('D6+2');
  const code = 'ABCDE12346';
  await page.addInitScript(code => localStorage.setItem('techlab-session', JSON.stringify({ code, seat: 1 })), code);
  await mockRoomSettings(page, code);
  let total = 0;
  await page.routeWebSocket('**/api/rooms/' + code + '/live', socket => {
    const publish = (snapshot: Snapshot, version: number) => socket.send(JSON.stringify({ type: 'state',
      room: { code, version, snapshot, seats: 2, events: [] } }));
    socket.onMessage(data => {
      const message = JSON.parse(String(data));
      if (message.action?.type !== 'rollMeleeAttacks') return;
      const rolled = applyAction(state, [], 1, command.parse(message).action).state;
      total = rolled.meleeAttackRolls!.profiles[action.attacker + ':0'].base;
      publish(rolled, 2);
    });
    publish(state, 1);
  });
  await page.goto('/');
  await openFightSettings(page, action.attacker, action.target);
  await page.getByRole('button', { name: /Определить число атак/ }).click();
  const details = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Разделить атаки' }) }).last();
  await details.locator('summary').click();
  await expect(details).toContainText('D6+2 · кубики');
  await details.getByRole('spinbutton').fill('100');
  await expect(details).toContainText('На основную цель · 1 из ' + total);
});

test('a charging unit whose initial target is gone can overrun once before attacking', () => {
  const model = { id: '1-0-0-0', owner: 1 as const, name: 'A', unit: 'A', shape: 'round' as const,
    width: 25.4, length: 25.4, diameter: 25.4, position: { x: 5, y: 5 }, wounds: 1, maxWounds: 1, movement: 1, oc: 1 };
  const target = { ...model, owner: 2 as const, id: '2-1-0-0', position: { x: 9, y: 5 } };
  const state: Parameters<typeof applyAction>[0] = { ...initial, firstPlayer: 1, phase: 4, models: [model, target],
    charges: { '1-0': { phase: '1:1:3', target: '2-0', dice: [3, 3], moved: true, successful: true } },
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] }, initialEngagement: [] },
  };
  const overrun: Command['action'] = { type: 'reformUnit', id: model.id, fightMove: 'overrun',
    moves: [{ id: model.id, position: { x: 7, y: 5 } }] };
  const result = applyAction(state, [], 1, overrun).state;
  expect(result.fightMovement?.overrun).toEqual(['1-0']);
  expect(result.models?.[0].position?.x).toBe(7);
  expect(() => applyAction(result, [], 1, overrun)).toThrow(/не может выполнить/);
});

test('charge spends the rolled limit and commits only a group move into engagement', () => {
  const model = { id: '1-0-0-0', owner: 1 as const, name: 'A', unit: 'A', shape: 'round' as const,
    width: 25.4, length: 25.4, diameter: 25.4, position: { x: 5, y: 5 }, wounds: 1, maxWounds: 1, movement: 1, oc: 1 };
  const target = { ...model, owner: 2 as const, id: '2-0-0-0', position: { x: 11, y: 5 } };
  const state = { ...initial, firstPlayer: 1 as const, phase: 3, models: [model, target] };
  const rolled = applyAction(state, [], 1, { type: 'rollCharge', id: model.id, target: target.id }).state;
  expect(rolled.charges?.['1-0']?.dice).toHaveLength(2);
  rolled.charges!['1-0'] = { ...rolled.charges!['1-0'], dice: [3, 3], moved: false };
  expect(() => applyAction(rolled, [], 1, { type: 'placeModel', id: model.id, position: { x: 9, y: 5 } })).toThrow(/отряд целиком/);
  expect(() => applyAction(rolled, [], 1, { type: 'moveUnit', id: model.id, position: { x: 6, y: 5 } })).toThrow(/зону боя/);
  const moved = applyAction(rolled, [], 1, { type: 'moveUnit', id: model.id, position: { x: 9, y: 5 } }).state;
  expect(moved.models?.[0].position).toEqual({ x: 9, y: 5, z: 0 });
  expect(moved.charges?.['1-0']).toMatchObject({ moved: true, successful: true });
});

test('a charge with two selected targets must engage both and avoid a third unit', () => {
  const attacker = { id: '1-0-0-0', owner: 1 as const, name: 'A', unit: 'A', shape: 'round' as const,
    width: 25.4, length: 25.4, diameter: 25.4, position: { x: 5, y: 5 }, wounds: 1, maxWounds: 1, movement: 1, oc: 1 };
  const wing = { ...attacker, id: '1-0-0-1', position: { x: 5, y: 7 } };
  const first = { ...attacker, owner: 2 as const, unit: 'B', id: '2-0-0-0', position: { x: 10, y: 5 } };
  const second = { ...first, unit: 'C', id: '2-1-0-0', position: { x: 10, y: 10 } };
  const third = { ...first, unit: 'D', id: '2-2-0-0', position: { x: 10.6, y: 8.25 } };
  const rolled: Snapshot = { ...initial, firstPlayer: 1, phase: 3, models: [attacker, wing, first, second],
    charges: { '1-0': { phase: '1:1:3', dice: [3, 3], moved: false } } };
  const move = { type: 'reformUnit' as const, id: attacker.id, moves: [
    { id: attacker.id, position: { x: 9, y: 6 } }, { id: wing.id, position: { x: 9, y: 8.5 } },
  ] };
  expect(() => applyAction(rolled, [], 1, move)).toThrow(/подтвердите цели/);
  const chosen = applyAction(rolled, [], 1, { type: 'chooseChargeTargets', id: attacker.id, targets: ['2-0', '2-1'] }).state;
  expect(chosen.charges?.['1-0']?.targets).toEqual(['2-0', '2-1']);
  const attempt = applyAction({ ...rolled, charges: undefined, models: [attacker, wing, first,
    { ...second, position: { x: 17.5, y: 7 } }] }, [], 1, {
    type: 'rollCharge', id: attacker.id, targets: ['2-0', '2-1'],
  }).state.charges!['1-0'];
  expect(attempt.targets).toEqual(['2-0', '2-1']);
  expect(attempt.moved).toBe(attempt.dice[0] + attempt.dice[1] < 11.5);
  expect(() => applyAction(chosen, [], 1, { ...move, moves: [
    move.moves[0], { ...move.moves[1], position: { x: 8, y: 6.6 } },
  ] })).toThrow(/каждой цели.*C/);
  expect(() => applyAction({ ...chosen, models: [...chosen.models!, third] }, [], 1, move)).toThrow(/незаявленного отряда.*D/);
  expect(applyAction(chosen, [], 1, move).state.charges?.['1-0']).toMatchObject({ moved: true, successful: true });
});

test('Heroic Intervention charges during the defending player reaction and spends the selected cost', () => {
  const defender = { id: '2-0-0-0', owner: 2 as const, name: 'Defender', unit: 'Defender', shape: 'round' as const,
    position: { x: 5, y: 5 }, width: 25.4, length: 25.4, diameter: 25.4, movement: 1, wounds: 1, maxWounds: 1, oc: 1 };
  const enemy = { ...defender, id: '1-0-0-0', owner: 1 as const, position: { x: 8.5, y: 5 } };
  const state: Snapshot = { ...initial, firstPlayer: 1, phase: 3, models: [defender, enemy],
    scores: { '2': { cp: 2, primary: 0, secondary: 0 } },
    pending: { type: 'transition', approvals: [], reaction: 2 } };
  const action = { type: 'rollCountercharge' as const, id: defender.id, mode: 'defend' as const, targets: ['1-0'] };
  expect(() => applyAction(state, [], 2, action)).toThrow(/Нет подходящих целей/);
  const intoFray = applyAction(state, [], 2, { ...action, mode: 'fray' }).state;
  expect(intoFray.scores?.[2]?.cp).toBe(0);
  const able = { ...state, charges: { '1-0': { phase: '1:1:3', moved: true, successful: true as const,
    target: '2-1', dice: [3, 3] as [number, number] } } };
  const defended = applyAction(able, [], 2, action).state;
  expect(defended.scores?.[2]?.cp).toBe(1);
  expect(() => applyAction(defended, [], 2, action)).toThrow(/уже использована/);
  defended.charges!['2-0'] = { ...defended.charges!['2-0'], dice: [3, 3], moved: false, failed: undefined };
  expect(() => applyAction(defended, [], 2, { type: 'finishReaction' })).toThrow(/Сначала завершите/);
  const moved = applyAction(defended, [], 2, { type: 'reformUnit', id: defender.id,
    moves: [{ id: defender.id, position: { x: 6.5, y: 5 } }] }).state;
  expect(moved.charges?.['2-0']?.successful).toBe(true);
  expect(applyAction(moved, [], 2, { type: 'finishReaction' }).state.pending).toMatchObject({ reaction: null });
});

test('Pile In preserves existing engagement and brings a moving model into reach if possible', () => {
  const anchor = { id: '1-0-0-0', owner: 1 as const, name: 'Anchor', unit: 'Squad', shape: 'round' as const,
    position: { x: 5, y: 5 }, width: 25.4, length: 25.4, diameter: 25.4, movement: 1, wounds: 1, maxWounds: 1, oc: 1 };
  const wing = { ...anchor, id: '1-0-0-1', name: 'Wing', position: { x: 4, y: 6.8 } };
  const enemy = { ...anchor, id: '2-0-0-0', owner: 2 as const, position: { x: 7, y: 5 } };
  const state: Snapshot = { ...initial, firstPlayer: 1, phase: 4, models: [anchor, wing, enemy] };
  const pile = { type: 'reformUnit' as const, id: anchor.id, fightMove: 'pileIn' as const, pileInTargets: ['2-0'] };
  expect(() => applyAction(state, [], 1, { ...pile, moves: [{ id: wing.id, position: { x: 4.2, y: 6.8 } }] }))
    .toThrow(/Wing.*может и должна/);
  const moved = applyAction(state, [], 1, { ...pile, moves: [{ id: wing.id, position: { x: 5.1, y: 6.5 } }] }).state;
  expect(moved.fightMovement?.pileIn.moved).toContain('1-0');
  const touching = { ...state, models: [{ ...anchor, position: { x: 6, y: 5 } }, wing, enemy] };
  expect(() => applyAction(touching, [], 1, { ...pile, moves: [{ id: anchor.id, position: { x: 6, y: 5.1 } }] }))
    .toThrow(/в контакте подставок/);
});

test('new engagement during consolidation preserves the opponent’s movement step before new fights', () => {
  const actor = { id: '1-0-0-0', owner: 1 as const, name: 'A', unit: 'A', shape: 'round' as const,
    position: { x: 5, y: 5 }, width: 25.4, length: 25.4, diameter: 25.4, movement: 1, wounds: 1, maxWounds: 1, oc: 1 };
  const opponent = { ...actor, id: '2-0-0-0', owner: 2 as const, name: 'B', unit: 'B', position: { x: 8.5, y: 5 } };
  const state: Snapshot = { ...initial, firstPlayer: 1, phase: 4, models: [actor, opponent],
    fighting: { phase: '1:1:4', eligible: ['1-0'], used: ['1-0'] },
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const step = { type: 'consolidate' as const };
  const moved = applyAction(state, [], 1, { type: 'reformUnit', fightMove: step.type, id: actor.id, pileInTargets: ['2-0'],
    moves: [{ id: actor.id, position: { x: 6, y: 5 } }] }).state;
  expect(fightOrder(moved).next).toBe(2);
  const pass = { type: 'passFightMovement' as const, step: step.type };
  const handed = applyAction(moved, [], 1, pass).state;
  expect(currentFightMovement(handed)).toMatchObject({ next: 2, step: 'consolidate' });
  const finished = applyAction(handed, [], 2, pass).state;
  expect(currentFightMovement(finished)).toBeUndefined();
  expect(fightOrder(finished).next).toBe(2);
});

test('either player can resolve melee with opponent approval and only once per unit', () => {
  const profile: Roster[number]['models'][number] = { name: 'Trooper', count: 1, movement: 6, wounds: 2, oc: 1, toughness: 4, save: 4,
    footprint: { shape: 'round', diameter: 25.4 },
    keywords: [], weapons: [{ name: 'Blade', count: 1, range: null, attacks: 3, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] }] };
  const army = [{ name: 'Patrol', models: [profile, { ...profile, name: 'Veteran', save: 3 }] }];
  const model = { id: '1-0-0-0', owner: 1 as const, name: 'Trooper', unit: 'Patrol', shape: 'round' as const,
    width: 25.4, length: 25.4, diameter: 25.4, position: { x: 5, y: 5 }, wounds: 2, maxWounds: 2, movement: 6, oc: 1 };
  const target = { ...model, owner: 2 as const, id: '2-0-0-0', position: { x: 7, y: 5 } };
  const veteran = { ...model, id: '1-0-1-0', position: { x: 5, y: 7.75 } };
  let state = { ...initial, firstPlayer: 1 as const, phase: 4, armies: { 1: army, 2: army }, models: [model, target, veteran] } as
    Parameters<typeof applyAction>[0];
  const fight = { type: 'proposeShot', mode: 'melee', attacker: target.id, weapon: 0, target: model.id } as const;
  expect(() => applyAction({ ...state, phase: 2 }, [], 2, fight)).toThrow(/фазе «Бой»/);
  const pileIn = { type: 'reformUnit', fightMove: 'pileIn', id: model.id,
    moves: [{ id: model.id, position: { x: 5.5, y: 5 } }] } as const;
  expect(() => applyAction(state, [], 2, { type: 'passFightMovement', step: 'pileIn' })).toThrow(/очередь другого/);
  const step = { ...pileIn, moves: [...pileIn.moves] };
  state = applyAction(state, [], 1, step).state;
  expect(state.models?.[0].position?.x).toBe(5.5);
  expect(() => applyAction(state, [], 1, step)).toThrow(/не может выполнить/);
  state = applyAction(state, [], 1, { type: 'passFightMovement', step: 'pileIn' }).state;
  state = applyAction(state, [], 2, { type: 'passFightMovement', step: 'pileIn' }).state;
  expect(() => applyAction(state, [], 2, fight)).toThrow(/очередь другого отряда/);
  expect(() => applyAction(state, [], 1, { type: 'request' })).toThrow(/Игрок 1 должен разыграть бой/);
  expect(fightOrder({ ...state, charges: { '2-0': { phase: '1:1:3', target: '1-0', dice: [4, 4], moved: true, successful: true } } }).next).toBe(2);
  const afterFirst = applyAction(state, [], 1, { type: 'recordFight', id: model.id, note: 'Бой разыгран вручную' }).state;
  const proposed = applyAction(afterFirst, [], 2, fight).state;
  expect(proposed.models?.[0].wounds).toBe(2);
  expect(() => applyAction(proposed, [], 1, { type: 'approve', allocationOrder: [veteran.id, veteran.id] })).toThrow(/порядок групп/i);
  const allocationOrder = [veteran.id, model.id];
  const resolved = applyAction(proposed, [], 1, { type: 'approve', allocationOrder }).state;
  expect(resolved.lastShot?.hitRolls).toHaveLength(3);
  expect(resolved.lastShot?.allocationOrder).toEqual(allocationOrder);
  expect(resolved.fighting?.used).toEqual(['1-0', '2-0']);
  expect(() => applyAction(resolved, [], 2, fight)).toThrow(/завершите текущий шаг|уже сражался/);
  const consolidate = applyAction(resolved, [], 1, { type: 'passFightMovement', step: 'consolidate' }).state;
  expect(applyAction(consolidate, [], 2, { type: 'passFightMovement', step: 'consolidate' }).state.fightMovement?.consolidate.passes)
    .toEqual([1, 2]);
});

test('browser resolves a pool and displays the final wounds', async ({ page }) => {
  await page.goto('/#combat');
  await page.getByRole('button', { name: 'Бросить кубики атаки' }).click();
  await expect(page.getByRole('heading', { name: 'Результат атаки' })).toBeVisible();
  await expect(page.getByText(/^Оставшиеся раны ·/)).toBeVisible();
});

test('approved shooting changes the shared target and rolls back with the match replay', async ({ playwright, browser, baseURL }) => {
  const first = await playwright.request.newContext({ baseURL });
  const second = await playwright.request.newContext({ baseURL });
  const created = await first.post('/api/create');
  const { code } = await created.json();
  expect((await second.post('/api/join', { data: { code } })).ok()).toBeTruthy();
  const players = [await connect(first, baseURL!, code), await connect(second, baseURL!, code)];
  const state = () => players[0].current().snapshot;
  async function send(seat: Seat, action: Command['action'], error?: RegExp) {
    const v = players[seat - 1].current().version;
    await players[seat - 1].send(action, v, error);
    if (!error) await expect.poll(() => Math.min(...players.map(player => player.current().version))).toBe(v + 1);
  }

  async function resolveTwinLinked() {
    const roll=state().attackRollWindow;
    if (roll?.rule !== 'Twin-linked') return;
    const rerollIndices=roll.rerollDice?.filter(d=>d.failed).map(d=>d.index) ?? [];
    await send(roll.owner,{type:'resolveAttackRoll',choice:rerollIndices.length ? {rerollIndices} : 'keep'});
  }
  const roster: Roster = [{ name: 'Patrol', models: [{ name: 'Trooper', count: 1, movement: 6, wounds: 2,
    oc: 1, toughness: 4, save: 7, footprint: { shape: 'round', diameter: 32 }, keywords: ['INFANTRY', 'TYRANIDS'],
    weapons: [
      { name: 'Short', count: 1, range: 2, attacks: 1, hit: 2, strength: 8, ap: 0, damage: 2, keywords: [] },
      { name: 'Long', count: 1, range: 60, attacks: 12, hit: 3, strength: 8, ap: 0, damage: 2,
        keywords: ['Lethal Hits', 'Sustained Hits 1', 'Twin-linked', 'Heavy', 'One Shot'] },
      { name: 'Blade', count: 1, range: null, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] },
      { name: 'Torrent', count: 1, range: 120, attacks: 3, hit: null, strength: 8, ap: 0, damage: 2,
        keywords: ['Torrent', 'Rapid Fire 2', 'Melta 1'] },
    ],
  }] }];
  roster.push({ ...roster[0], name: 'Second Patrol' });
  try {
    const configured = process.env.TECHLAB_CONFIGURED_TEST === '1';
    for (const seat of [1, 2] as const) await send(seat, { type: 'setRoster', roster, detachments: ['Talons of the Norn Queen'] });
    if (configured) {
      for (const seat of [1, 2] as const) await send(seat, { type: 'chooseDisposition', disposition: 'Take and Hold' });
      await send(1, { type: 'chooseLayout', id: 'test-board' });
    }
    await send(1, { type: 'rollSides' });
    const winner = state().setup!.sideWinner;
    await send(winner, { type: 'chooseRole', role: winner === 1 ? 'defender' : 'attacker' });
    if (configured) {
      for (const seat of [1, 2] as const) await send(seat, { type: 'chooseMissions',
        choice: { disposition: 'Take and Hold', mode: 'tactical', fixed: [] } });
    }
    for (const seat of [1, 2] as const) await send(seat, { type: 'declareFormation', formation: { reserves: [], passengers: [] } });
    for (const unit of [0, 1]) {
      for (const seat of [1, 2] as const) {
        const id = seat + '-' + unit + '-0-0';
        const x = seat === 1 ? 5 : !configured && unit === 1 ? 9 : 54;
        await send(seat, { type: 'placeModel', id, position: { x, y: 10 + unit * 12 } });
        await send(seat, { type: 'completeDeployment', id });
      }
    }
    while (state().setup?.redeployment?.next) await send(state().setup!.redeployment!.next!, { type: 'passRedeploy' });
    for (const seat of [1, 2] as const) await send(seat, { type: 'readyForFirstTurn' });
    while (state().preBattle) await send(state().preBattle!.next, { type: 'passPreBattle' });
    const actor = state().active;
    const opponent = actor === 1 ? 2 : 1;
    const attacker = actor + '-0-0-0';
    const target = opponent + '-0-0-0';
    const shot = { type: 'proposeShot' as const, attacker, target, weapon: 1 };
    await send(actor, shot, /фазе стрельбы/);
    while (state().phase < 2) {
      await send(actor, { type: 'request' });
      await send(actor, { type: 'approve' });
      await send(opponent, { type: 'approve' });
    }
    const context = await browser.newContext({ baseURL, storageState: await (actor === 1 ? first : second).storageState() });
    try {
      await context.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), { code, seat: actor });
      const page = await context.newPage();
      await page.goto('/');
      const board = page.getByLabel('Игровое поле');
      const token = board.getByRole('button', { name: 'Trooper ' + attacker, exact: true });
      page.setDefaultTimeout(5000);
      await token.click();
      const ranges = board.getByLabel('Дальность оружия');
      const legend = page.locator('.weapon-range-legend');
      await expect(legend).toContainText('2″ Short');
      await expect(legend).toContainText('60″ Long');
      await expect(legend).not.toContainText('Blade');
      const short = ranges.locator('circle[data-weapon-range="2"]');
      await expect(short).toHaveCount(1);
      expect(Number(await short.getAttribute('r'))).toBeCloseTo(2 + 32 / 50.8);
      await token.press('Enter');
      await expect(ranges).toHaveCount(0);
      await page.locator('.strategy-options > summary').click();
      await page.locator('.map-action-panel > summary').click();
      await page.getByLabel('Оружие модели').selectOption(attacker + ':0');
      const distant = page.getByLabel('Целевой отряд').locator('option[value="' + target + '"]');
      await expect(distant).toBeDisabled();
      await expect(distant).toContainText(/вне дальности/);
      await expect(page.getByRole('button', { name: 'Предложить стрельбу' })).toBeDisabled();
      await page.getByLabel('Оружие модели').selectOption(attacker + ':3');
      await expect(distant).toBeEnabled();
      await page.getByLabel('Целевой отряд').selectOption(target);
      await page.getByLabel('Предлагать Command Re-roll для бросков атаки').uncheck();
      await page.getByRole('button', { name: 'Предложить стрельбу' }).click();
      await expect.poll(() => state().pending?.type).toBe('shot');
      const torrentProposal = players[0].current().version;
      await send(opponent, { type: 'approve' });
      expect(state().lastShot).toMatchObject({ automaticHits: 5, bonusAttacks: 2, hitRolls: [] });
      expect(state().lastShot?.woundRolls).toHaveLength(5);
      const report = page.getByRole('dialog', { name: 'Результат атаки' });
      await expect(report.locator('.attack-modifiers')).toContainText('Автоматические попадания · 5');
      await expect(report.locator('.attack-modifiers')).toContainText('Дополнительные атаки · 2');
      await page.screenshot({ path: 'test-results/strategy-fire-result.png' });
      await report.getByRole('button', { name: 'Закрыть', exact: true }).click();
      await send(actor, { type: 'rollback', target: torrentProposal });
      await page.getByLabel('Оружие модели').selectOption(attacker + ':3');
      await page.getByLabel('Целевой отряд').selectOption(target);
      await page.getByLabel('Предлагать Command Re-roll для бросков атаки').uncheck();
      await page.getByText('Другое оружие этого отряда', { exact: true }).click();
      await page.getByRole('checkbox', { name: /· Long$/ }).check();
      const secondTarget = opponent + '-1-0-0';
      await page.getByLabel(/Цель для .* · Long/).selectOption(secondTarget);
      await page.getByRole('button', { name: 'Предложить стрельбу' }).click();
      const order = page.getByRole('dialog', { name: 'Порядок розыгрыша атак' });
      await expect(order).toContainText('Second Patrol');
      await page.screenshot({ path: 'test-results/strategy-attack-order.png' });
      await order.getByRole('button', { name: 'Рассчитать в этом порядке' }).click();
      await expect.poll(() => state().pending).toMatchObject({
        type: 'shot', additionalWeapons: [{ attacker, weapon: 1, target: secondTarget }],
      });
      const volleyProposal = players[0].current().version;
      await send(opponent, { type: 'approve' });
      if (state().attackRollWindow?.stage === 'lethalHits') {
        await page.getByRole('button', { name: 'Применить ко всем', exact: true }).click();
        await expect.poll(() => state().attackRollWindow?.stage).not.toBe('lethalHits');
      }
      await resolveTwinLinked();
      expect(state().lastShot?.weapon).toBe('Torrent, Long');
      expect(state().lastShot?.declarations?.map(entry => entry.targetId)).toEqual([opponent + '-0', opponent + '-1']);
      expect(players[1].current().snapshot.lastShot).toEqual(state().lastShot);
      expect(state().shooting?.used).toEqual([attacker + ':3', attacker + ':1']);
      await send(actor, { type: 'rollback', target: volleyProposal });
      expect(state().shooting?.used ?? []).toEqual([]);
    } finally {
      await context.close();
    }
    await send(actor, { ...shot, weapon: 0 }, /вне дальности/);
    await send(actor, shot);
    await send(opponent, { type: 'cancel' });
    expect(state().lastShot).toBeUndefined();
    expect(state().models?.find(model => model.id === target)?.wounds).toBe(2);
    await send(actor, shot);
    const proposal = players[0].current().version;
    expect(state().models?.find(model => model.id === target)?.wounds).toBe(2);
    await send(opponent, { type: 'approve' });
    const roll = state().attackRollWindow;
    if (roll?.stage === 'lethalHits') {
      await send(roll.owner, { type: 'resolveAttackRoll', choice: { lethalAutoWounds: roll.lethalCriticalHits ?? 0 } });
    }
    await resolveTwinLinked();
    const resolved = players[0].current().version;
    const result = state().lastShot!;
    expect(result.hitRolls).toHaveLength(12);
    expect(result.declarations).toMatchObject([{ hitModifier: 1 }]);
    expect(state().spentWeapons).toEqual([attacker + ':1']);
    expect(() => applyAction({ ...state(), round: 2 }, [], actor, { ...shot, target: opponent + '-1-0-0' }))
      .toThrow(/One Shot · недостаточно неиспользованных экземпляров/);
    const criticals = result.hitRolls.filter(die => die === 6).length;
    expect(result.automaticWounds ?? 0).toBe(criticals);
    expect(result.extraHits ?? 0).toBe(criticals);
    expect(result.woundRolls.length).toBe(result.hitRolls.filter(die => die > 1).length);
    expect(result.woundRerolls?.map(roll => roll.index) ?? []).toEqual(
      result.woundRolls.flatMap((die, index) => die === 1 ? [index] : []));
    expect(players[1].current().snapshot.lastShot).toEqual(result);
    expect(state().models?.find(model => model.id === target)?.wounds).toBe(result.saveRolls.length ? 0 : 2);
    await send(actor, shot, /One Shot · недостаточно неиспользованных экземпляров/);
    await send(actor, { ...shot, weapon: 3 }, /отряд уже стрелял/);
    await send(actor, { type: 'rollback', target: proposal });
    expect(state().lastShot).toBeUndefined();
    expect(state().spentWeapons ?? []).toEqual([]);
    expect(state().models?.find(model => model.id === target)?.wounds).toBe(2);
    const file = replay.parse(await (await first.get('/api/rooms/' + code + '/replay')).json());
    expect(file.events.find(event => event.version === resolved)).toMatchObject({
      voided: true, after: { lastShot: result },
    });
    if (!configured) {
      const fightStartX = actor === 1 ? 6.7 : 7.3;
      while (state().phase < 4) {
        if (state().phase === 3) await send(actor, { type: 'placeModel', id: actor + '-1-0-0',
          position: { x: fightStartX, y: 22 }, override: 'Подготовка позиций для проверки фазы боя' });
        await send(actor, { type: 'request' });
        await send(actor, { type: 'approve' });
        await send(opponent, { type: 'approve' });
      }
      const clients = await Promise.all([first, second].map(async (request, index) => {
        const client = await browser.newContext({ baseURL, storageState: await request.storageState() });
        await client.addInitScript(session => localStorage.setItem('techlab-session', JSON.stringify(session)), { code, seat: index + 1 });
        return client;
      }));
      try {
        const [active, defending] = await Promise.all([clients[actor - 1].newPage(), clients[opponent - 1].newPage()]);
        await Promise.all([active.goto('/'), defending.goto('/')]);
        await expect(active.getByText('Pile In', { exact: true })).toBeVisible();
        const token = active.getByLabel('Игровое поле').locator('[data-board-model="' + actor + '-1-0-0"]');
        await token.click();
        await active.getByRole('button', { name: 'Pile In', exact: true }).click();
        await expect(active.getByRole('button', { name: 'Применить перестроение' })).toBeDisabled();
        const board = active.getByLabel('Игровое поле');
        const box = (await board.boundingBox())!;
        const point = { x: (fightStartX + (actor === 1 ? .8 : -.8)) / 60 * box.width, y: 22 / 44 * box.height };
        await board.click({ position: point });
        await active.getByRole('button', { name: 'Применить перестроение' }).click();
        await expect.poll(() => state().fightMovement?.pileIn.moved).toContain(actor + '-1');
        await active.getByRole('button', { name: 'Завершить шаг', exact: true }).click();
        await defending.getByRole('button', { name: 'Завершить шаг', exact: true }).click();
        const expandOptions = async (page: Page) => {
          const closed = page.locator('.strategy-options:not([open]) > summary');
          if (await closed.isVisible()) await closed.click();
          const panel=page.locator('.map-action-panel:not([open]) > summary');
          if (await panel.isVisible()) await panel.click();
        };
        await expandOptions(active);
        await active.getByLabel('Оружие модели').selectOption(actor + '-1-0-0:2');
        await active.getByLabel('Целевой отряд').selectOption(opponent + '-1-0-0');
        await active.getByLabel('Предлагать Command Re-roll для бросков атаки').uncheck();
        await active.getByRole('button', { name: 'Предложить ближний бой' }).click();
        await expect(defending.getByRole('dialog',{name:'Ближний бой'})).toBeVisible();
        const saveReroll=defending.getByLabel('Предлагать Command Re-roll спасбросков');
        if (await saveReroll.isVisible()) await saveReroll.uncheck();
        await defending.getByRole('dialog', { name: 'Ближний бой' }).getByRole('button', { name: 'Подтвердить' }).click();
        await expect.poll(() => state().fighting?.used).toContain(actor + '-1');
        for (const client of [active,defending]) {
          const report=client.getByRole('dialog',{name:'Результат атаки'});
          if (await report.isVisible()) await report.getByRole('button',{name:'Закрыть',exact:true}).click();
        }
        if (fightOrder(state()).next === opponent) {
          await expandOptions(defending);
          await defending.getByText('Записать бой вручную', { exact: true }).click();
          await defending.getByLabel('Результат или причина отсутствия атак').fill('Ответный бой разыгран');
          await defending.getByRole('button', { name: 'Записать бой' }).click();
        }
        await active.getByRole('heading', { name: 'Консолидация', exact: true }).waitFor();
        await active.getByRole('button', { name: 'Завершить шаг', exact: true }).click();
        await defending.getByRole('button', { name: 'Завершить шаг', exact: true }).click();
        await expect.poll(() => state().fightMovement?.consolidate.passes).toEqual([actor, opponent]);
      } finally {
        await Promise.all(clients.map(client => client.close()));
      }
    }
  } finally {
    players.forEach(player => player.close());
    await Promise.all([first.dispose(), second.dispose()]);
  }
});
