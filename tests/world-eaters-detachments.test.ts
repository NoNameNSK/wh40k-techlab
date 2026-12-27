import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  activePostShotEffects, adamantineAvalancheWindow, boardModelProfile, commanderMoraleReroll, datasheetRedeployOptions, detachmentChargeRollBonus,
  feelNoPainThreshold, freeChargeRerollRule, hasDeepStrike, hasInfiltrators, hasModelRule, initial, khorneBlessingApplies,
  khorneBlessingRerollOptions, khorneIdolAura, layout, moraleAbilityOptions, movementPhaseKey, objectiveControlForState,
  overwatchTargetProtection, rushToTheFray, scoutRange, snapshot, worldEatersEnhancementOptions, wrathOfKhorneOptions,
  type ModelProfile, type Snapshot,
} from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const rifle = { name: 'Boltgun', count: 1, range: 24, attacks: 1, hit: 3, strength: 5, ap: 0, damage: 3, keywords: [] as string[] };
const axe = { ...rifle, name: 'Chainaxe', range: null };
const warrior: ModelProfile = { name: 'Warrior', count: 1, movement: 6, leadership: 7, oc: 1, toughness: 4, save: 4,
  wounds: 5, keywords: ['WORLD EATERS', 'INFANTRY'], rules: ['Blessings of Khorne'],
  footprint: { shape: 'round', diameter: 40 }, weapons: [rifle, axe] };
const rival: ModelProfile = { ...warrior, name: 'Rival', keywords: ['INFANTRY'], rules: [] };
type Unit = NonNullable<NonNullable<Snapshot['armies']>[1]>[number];

function battlefield(detachment: string, units: Unit[], enemies: Unit[] = [{ name: rival.name, models: [rival] }]): Snapshot {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'World Eaters', detachments: [detachment], roster: units }).state;
  const state = applyAction(roster, [], 2, { type: 'setRoster', roster: enemies }).state;
  state.models?.forEach((model, index) => { model.position = { x: model.owner === 1 ? 10 : 16, y: 10 + index * 2 }; });
  return { ...state, firstPlayer: 1, active: 1 };
}

test('Berzerker Warband projects melee profiles, caps Favoured rerolls and adds the Battle-lust charge benefit', () => {
  const dual = { ...warrior, weapons: [rifle, axe, { ...axe, name: 'Bite', keywords: ['Extra Attacks'] }] };
  const state = battlefield('Berzerker Warband', [
    { name: 'Glaive bearer', models: [dual], enhancements: ['Berzerker Glaive'] },
    { name: 'Favoured bearer', models: [warrior], enhancements: ['Favoured of Khorne'] },
    { name: 'Charging bearer', models: [warrior], enhancements: ['Battle-lust'] },
    { name: 'Armoured bearer', models: [warrior], enhancements: ['Helm of Brazen Ire'] },
  ]);
  const [glaive, favoured, charger, helmet, enemy] = state.models!;
  const profiles = boardModelProfile(state, glaive)?.weapons;
  assert.deepEqual(profiles?.map(weapon => [weapon.attacks, weapon.damage]), [[1, 3], [3, 4], [1, 3]]);
  assert.equal(boardModelProfile(state, favoured)?.weapons?.[1].attacks, 2);
  assert.equal(freeChargeRerollRule(state, 1, charger.id), 'Battle-lust');
  const opening: Snapshot = { ...state, phase: 0, phaseOpening: '1:1:0' };
  const started = withRecordedMatchRandom([1, 2, 3, 4, 5, 6, 1, 2], () => applyAction(opening, [], 1, { type: 'rollKhorneBlessings' })).state;
  assert.equal(khorneBlessingRerollOptions(started, 1)[0]?.limit, 2);
  assert.throws(() => applyAction(started, [], 1, { type: 'rerollKhorneBlessings', indices: [0, 1, 2], source: 'Favoured of Khorne' }));
  const rerolled = withRecordedMatchRandom([6, 6], () => applyAction(started, [], 1,
    { type: 'rerollKhorneBlessings', indices: [0, 1], source: 'Favoured of Khorne' })).state;
  assert.deepEqual(rerolled.khorneBlessings?.[1]?.dice.slice(0, 2), [6, 6]);
  assert.equal(khorneBlessingRerollOptions(rerolled, 1).length, 0);
  const chosen = applyAction(rerolled, [], 1, { type: 'chooseKhorneBlessing', choice: { name: 'Unbridled Bloodlust', value: 6, count: 2 } }).state;
  assert.equal(detachmentChargeRollBonus(chosen, charger), 1);
  assert.equal(detachmentChargeRollBonus(chosen, glaive), 0);
  const incoming = applyAction({ ...state, phase: 2, active: 2 }, [], 2,
    { type: 'proposeShot', attacker: enemy.id, target: helmet.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([6, 6, 1], () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(fired.models?.find(model => model.id === helmet.id)?.wounds, 3);
});

test('Possessed Slaughterband reacts only after a loss and uses the bearer’s six-inch surge, critical hits and Deadly Demise upgrades', () => {
  const possessed = { ...warrior, name: 'Eightbound', count: 2, wounds: 1, keywords: ['WORLD EATERS', 'DAEMON', 'POSSESSED', 'INFANTRY'] };
  const slaughterbound = { ...warrior, name: 'Slaughterbound', keywords: ['WORLD EATERS', 'DAEMON', 'POSSESSED', 'SLAUGHTERBOUND', 'CHARACTER'] };
  const state = battlefield('Possessed Slaughterband', [
    { name: possessed.name, models: [possessed] },
    { name: slaughterbound.name, models: [slaughterbound], attachedTo: 0, enhancements: ['Malicious Vigour'] },
    { name: slaughterbound.name, models: [slaughterbound], enhancements: ['Frenzied Focus'] },
    { name: slaughterbound.name, models: [slaughterbound], enhancements: ['Violent Demise'] },
  ]);
  const [bodyguard, , , focus, violent, enemy] = state.models!;
  assert.ok(hasModelRule(boardModelProfile(state, bodyguard)!, 'Brazen Fury'));
  assert.ok(hasModelRule(boardModelProfile(state, violent)!, 'Deadly Demise D3+1'));
  const ready = { ...state, phase: 2, active: 2 as const };
  const draft = applyAction(ready, [], 2, { type: 'proposeShot', attacker: enemy.id, target: bodyguard.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([6, 6, 1], () => applyAction(draft, [], 1, { type: 'approve' })).state;
  assert.ok(shot.proximityMove?.options.some(option => option.rule === 'Brazen Fury'));
  const surge = applyAction(shot, [], 1, { type: 'acceptProximityMove', unit: '1-0', surgeTarget: '2-0', reactionRule: 'Brazen Fury' }).state;
  assert.equal(surge.proximityMove?.options[0].limit, 6);
  const attack = applyAction({ ...state, phase: 2 }, [], 1, { type: 'proposeShot', attacker: focus.id, target: enemy.id, weapon: 0 }).state;
  const critical = withRecordedMatchRandom([5, 6, 6], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(critical.lastShot?.dicePools?.[0].hit.critical, 5);
  const destroyed = applyAction({ ...state, phase: 2 }, [], 1, { type: 'setWounds', id: violent.id, wounds: 0 }).state;
  const blast = withRecordedMatchRandom([2, 4, 4, 4, 4, 4, 4], () => applyAction(destroyed, [], 1, { type: 'resolveDeadlyDemise', id: violent.id }));
  assert.match(blast.label, /Violent Demise · 2+/);
});

test('Killing Clarity adds a Command point on a successful kill roll and respects the turn cap', () => {
  const daemon = { ...warrior, name: 'Slaughterbound', keywords: ['WORLD EATERS', 'DAEMON', 'CHARACTER'] };
  const state = battlefield('Possessed Slaughterband', [{ name: daemon.name, models: [daemon], enhancements: ['Killing Clarity'] }]);
  const [source, enemy] = state.models!;
  enemy.wounds = 1;
  const draft = applyAction({ ...state, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const boardRoll = () => [6, 6, 1, 4];
  const killed = withRecordedMatchRandom(boardRoll(), () => applyAction(draft, [], 2, { type: 'approve' }));
  assert.equal(killed.state.scores?.[1]?.cp, 1);
  assert.match(killed.label, /Killing Clarity/);
  const capped = withRecordedMatchRandom(boardRoll(), () => applyAction({ ...draft, extraCpTurn: { 1: 3 },
    scores: { 1: { cp: 0, primary: 0, secondary: 0 } } }, [], 2, { type: 'approve' })).state;
  assert.equal(capped.scores?.[1]?.cp, 0);
});

test('Butchers of Khorne requires the Fight-opening roll and grants its additional Blessing only to Terminators', () => {
  const terminator = { ...warrior, name: 'Chaos Terminator', keywords: ['WORLD EATERS', 'INFANTRY', 'TERMINATOR SQUAD'] };
  const create = (enhancement: string) => battlefield('Butchers of Khorne', [
    { name: 'Chaos Terminators', models: [terminator], enhancements: [enhancement] },
    { name: 'Berzerker', models: [warrior] },
  ]);
  const state = create('Sanctified in Slaughter (Upgrade)'), gore = create('Gore-stained Veterans (Upgrade)');
  const [unit, other, enemy] = state.models!;
  enemy.position = { x: 12, y: 10 };
  other.position = { x: 24, y: 16 };
  const opening: Snapshot = { ...state, phase: 4, phaseOpening: '1:1:4',
    layout: layout.parse({ id: 'objective', name: 'Objective', terrain: [], objectives: [{ name: 'Centre', marker: { x: 9, y: 10 } }] }) };
  assert.ok(adamantineAvalancheWindow(opening, 1));
  assert.throws(() => applyAction(opening, [], 1, { type: 'request' }), /Adamantine Avalanche/);
  const goreOpening = { ...opening, armies: gore.armies };
  assert.equal(boardModelProfile(goreOpening, unit)?.weapons?.[1].hit, 2);
  assert.equal(objectiveControlForState(opening)[0].oc[1], 2);
  const roll = withRecordedMatchRandom(Array(8).fill(6), () => applyAction(opening, [], 1, { type: 'resolveAdamantineAvalanche' })).state;
  const chosen = applyAction(roll, [], 1, { type: 'resolveAdamantineAvalanche', choice: { name: 'Warp Blades', value: 6, count: 2 } }).state;
  assert.ok(khorneBlessingApplies(chosen, unit, 'Warp Blades'));
  assert.equal(khorneBlessingApplies(chosen, other, 'Warp Blades'), false);
  assert.equal(khorneBlessingApplies({ ...chosen, phase: 5 }, unit, 'Warp Blades'), false);
  assert.ok(snapshot.safeParse(chosen).success);
});

test('Khorne Daemonkin supports Blood Legions imports, their Icon aura and automatic Tithe from both enhancements', () => {
  const demon = { ...warrior, name: 'Bloodthirster', keywords: ['LEGIONES DAEMONICA', 'KHORNE', 'DAEMON', 'MONSTER', 'CHARACTER'], rules: [] };
  const lord = { ...warrior, name: 'Lord on Juggernaut', keywords: ['WORLD EATERS', 'MOUNTED', 'CHARACTER'] };
  const state = battlefield('Khorne Daemonkin', [
    { name: 'Icon', models: [warrior], enhancements: ['Icon of War'] },
    { name: demon.name, models: [demon], points: 280, enhancements: ['Blood-Forged Armour'] },
    { name: lord.name, models: [lord], enhancements: ['Disciple of Khorne'] },
    { name: 'Blade', models: [warrior], enhancements: ['Blade of Endless Bloodshed'] },
  ]);
  const [icon, bloodthirster, disciple, blade, enemy] = state.models!;
  assert.ok(bloodthirster.keywords?.includes('BLOOD LEGIONS'));
  assert.equal(boardModelProfile(state, bloodthirster)?.save, 2);
  assert.ok(boardModelProfile(state, disciple)?.keywords.includes('BLOOD LEGIONS'));
  assert.equal(boardModelProfile(state, disciple)?.keywords.includes('WORLD EATERS'), false);
  assert.ok(hasDeepStrike(state.armies![1]![2], ['Khorne Daemonkin']));
  assert.deepEqual(boardModelProfile(state, blade)?.weapons?.[1], { ...axe, attacks: 2, strength: 6, damage: 4 });
  const blessed: Snapshot = { ...state, khorneBlessings: { 1: { round: 1, dice: [], finished: true, active: ['Warp Blades'] } } };
  assert.equal(khorneBlessingApplies(blessed, bloodthirster, 'Warp Blades'), true);
  assert.equal(commanderMoraleReroll(blessed, bloodthirster), undefined);
  assert.equal(commanderMoraleReroll({ ...blessed, bloodTithe: { 1: { points: 0, active: ['Might of Khorne'] } } }, bloodthirster), 'Icon of War');
  icon.position = { x: 24, y: 24 };
  assert.equal(khorneBlessingApplies(blessed, bloodthirster, 'Warp Blades'), false);
  const destroyed = applyAction({ ...state, phase: 2 }, [], 1, { type: 'setWounds', id: bloodthirster.id, wounds: 0 }).state;
  assert.equal(destroyed.bloodTithe?.[1]?.points, 1);
  enemy.position = { x: 12, y: 16 };
  enemy.wounds = 1;
  const fight: Snapshot = { ...state, phase: 4, fightMovement: { phase: '1:1:4',
    pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    charges: { '1-3': { phase: '1:1:3', moved: true, successful: true, dice: [4, 4] } } };
  const draft = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: blade.id, target: enemy.id, weapon: 1 }).state;
  const kill = withRecordedMatchRandom([6, 6, 6, 6, 1, 1], () => applyAction(draft, [], 2, { type: 'approve' }));
  assert.equal(kill.state.bloodTithe?.[1]?.points, 1);
  assert.match(kill.label, /Blade of Endless Bloodshed/);
});

test('Cult of Blood buffs only its printed cultists, with the bearer’s increased aura and deployment enhancements', () => {
  const monster = { ...warrior, name: 'Daemon Prince of Khorne', keywords: ['WORLD EATERS', 'DAEMON', 'MONSTER', 'CHARACTER'] };
  const jakhal = { ...warrior, name: 'Jakhals', keywords: ['WORLD EATERS', 'JAKHALS', 'INFANTRY'] };
  const state = battlefield('Cult of Blood', [
    { name: monster.name, models: [monster], enhancements: ['Chosen of the Blood God'] },
    { name: monster.name, models: [monster], enhancements: ['Brazen Form'] },
    { name: 'Butcher', models: [warrior], enhancements: ['Butcher Lord'] },
    { name: jakhal.name, models: [jakhal] },
    { name: 'Tactician', models: [{ ...warrior, keywords: [...warrior.keywords, 'CHARACTER'] }], enhancements: ['Strategic Slaughter'] },
  ]);
  const [idol, durable, infiltrator, jakhals] = state.models!;
  idol.position = { x: 10, y: 10 };
  durable.position = { x: 40, y: 30 };
  jakhals.position = { x: 18, y: 10 };
  assert.equal(boardModelProfile(state, durable)?.toughness, 5);
  assert.equal(feelNoPainThreshold(state, durable), 5);
  assert.ok(hasInfiltrators(state, [infiltrator]));
  const command: Snapshot = { ...state, phase: 0, phaseOpening: '1:1:0',
    khorneBlessings: { 1: { round: 1, dice: [], active: [], finished: true } } };
  const inspired = applyAction(command, [], 1, { type: 'selectKhorneIdol', idol: 'Idol of Burning Wrath' }).state;
  assert.equal(khorneIdolAura(inspired, jakhals, 'Idol of Burning Wrath'), true);
  assert.equal(khorneIdolAura(inspired, infiltrator, 'Idol of Burning Wrath'), false);
  assert.equal(khorneIdolAura({ ...inspired, round: 2 }, jakhals, 'Idol of Burning Wrath'), false);
  const setup: Snapshot = { ...command, firstPlayer: undefined, setup: { defender: 1, sideWinner: 1, ready: [],
    formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } },
    redeployment: { next: 1, passes: 0 } } };
  assert.deepEqual(datasheetRedeployOptions(setup, 1).find(option => option.rule.name === 'Strategic Slaughter')?.targets, ['1-3']);
});

test('Goretrack Onslaught applies disembarkation bonuses, grants Scouts from formations and suppresses a hit target', () => {
  const rhino = { ...warrior, name: 'Chaos Rhino', keywords: ['WORLD EATERS', 'VEHICLE', 'TRANSPORT', 'DEDICATED TRANSPORT'] };
  const state = battlefield('Goretrack Onslaught', [
    { name: rhino.name, models: [rhino] },
    { name: 'Passenger', models: [warrior], enhancements: ['Aggressive Deployment'] },
    { name: 'Attacker', models: [warrior], enhancements: ['Murderous Onslaught'] },
    { name: 'Gunner', models: [warrior], enhancements: ['Unleash Hell'] },
    { name: 'Fighter', models: [warrior], enhancements: ['Infernal Infusion'] },
  ]);
  const [carrier, passenger, murderer, gunner, fighter, enemy] = state.models!;
  passenger.position = null;
  const setup: Snapshot = { ...state, firstPlayer: undefined, preBattle: { next: 1, passes: 0 }, setup: { defender: 1, sideWinner: 1, ready: [],
    formations: { 1: { reserves: [], passengers: [{ unit: 1, transport: carrier.id }] }, 2: { reserves: [], passengers: [] } } } };
  assert.equal(scoutRange(setup, 1, [carrier]), 9);
  const disembarked: Snapshot = { ...state, phase: 3, arrivals: { '1-2': { round: 1, active: 1, method: 'transport' } } };
  assert.ok(rushToTheFray(disembarked, murderer));
  assert.ok(boardModelProfile(disembarked, murderer)?.weapons?.[1].keywords.includes('Lance'));
  assert.equal(detachmentChargeRollBonus(disembarked, murderer), 1);
  assert.equal(overwatchTargetProtection(disembarked, murderer.id), 'Murderous Onslaught');
  assert.equal(rushToTheFray({ ...disembarked, active: 2 }, murderer), false);
  const fight: Snapshot = { ...state, phase: 4, phaseOpening: '1:1:4' };
  const infused = applyAction(fight, [], 1, { type: 'useWorldEatersEnhancement', id: fighter.id, rule: 'Infernal Infusion' }).state;
  assert.ok(hasModelRule(boardModelProfile(infused, fighter)!, 'Fights First'));
  assert.equal(worldEatersEnhancementOptions({ ...infused, round: 2, phaseOpening: '2:1:4' }, 1, fighter.id).length, 0);
  const shooting: Snapshot = { ...state, phase: 2, phaseOpening: '1:1:2' };
  const unleashed = applyAction(shooting, [], 1, { type: 'useWorldEatersEnhancement', id: gunner.id, rule: 'Unleash Hell', target: carrier.id }).state;
  const aimed = applyAction(unleashed, [], 1, { type: 'proposeShot', attacker: carrier.id, target: enemy.id, weapon: 0 }).state;
  const hit = withRecordedMatchRandom([6, 6, 6], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0]?.rule, 'Unleash Hell');
  const hitUnit = hit.postShotChoice![0].targets[0];
  const suppressed = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: carrier.id, target: hitUnit }).state;
  assert.equal(activePostShotEffects(suppressed, enemy.id)[0]?.rule, 'Unleash Hell');
  assert.equal(activePostShotEffects({ ...suppressed, round: 2, phase: 0 }, enemy.id).length, 0);
});

test('Brazen Engines upgrades the correct weapon and tests each enclosed enemy only once per Terror phase', () => {
  const vehicle = { ...warrior, name: 'Helbrute', keywords: ['WORLD EATERS', 'VEHICLE'] };
  const mauler = { ...warrior, name: 'Maulerfiend', keywords: ['WORLD EATERS', 'VEHICLE', 'DAEMON'],
    weapons: [{ ...axe, name: 'Maulerfiend Fists' }, { ...axe, name: 'Tendrils' }] };
  const state = battlefield('Brazen Engines', [
    { name: vehicle.name, models: [vehicle], enhancements: ['Murder-forged Entity (Upgrade)'] },
    { name: mauler.name, models: [mauler], enhancements: ['Talons of Butchery (Upgrade)'] },
  ]);
  const [forged, fiend, enemy] = state.models!;
  enemy.position = { x: 11.4, y: 11 };
  assert.ok(boardModelProfile(state, forged)?.keywords.includes('DAEMON'));
  assert.deepEqual(boardModelProfile(state, fiend)?.weapons?.map(weapon => weapon.keywords), [['Cleave 2'], []]);
  const fight: Snapshot = { ...state, phase: 4, phaseOpening: '1:1:4' };
  const rule = 'Terror of Khorne';
  assert.ok(moraleAbilityOptions(fight, 1, forged.id).some(entry => entry.rule === rule));
  const shocked = withRecordedMatchRandom([3, 4], () => applyAction(fight, [], 1,
    { type: 'useMoraleAbility', id: forged.id, rule, target: '2-0' })).state;
  assert.equal(shocked.models?.find(model => model.id === enemy.id)?.battleShocked, true);
  assert.equal(moraleAbilityOptions(shocked, 1, fiend.id).some(entry => entry.rule === rule), false);
});

test('Vessels of Wrath limits fight choices to non-epic Characters and buffs one unit through its next turn', () => {
  const prince = { ...warrior, name: 'Daemon Prince of Khorne', keywords: ['WORLD EATERS', 'DAEMON', 'MONSTER', 'CHARACTER'] };
  const fighter = { ...warrior, keywords: ['WORLD EATERS', 'INFANTRY', 'CHARACTER'] };
  const state = battlefield('Vessels of Wrath', [
    { name: prince.name, models: [prince], enhancements: ['Gateways to Glory'] },
    { name: 'Slaughterer', models: [fighter], enhancements: ['Archslaughterer'] },
    { name: 'Epic', models: [{ ...fighter, keywords: [...fighter.keywords, 'EPIC HERO'] }] },
  ]);
  const [daemon, arch, epic] = state.models!;
  assert.ok(boardModelProfile(state, daemon)?.keywords.includes('MOBILE'));
  assert.equal(detachmentChargeRollBonus(state, daemon), 1);
  const command: Snapshot = { ...state, phase: 0 };
  const blessed = applyAction(command, [], 1, { type: 'useWorldEatersEnhancement', id: arch.id, rule: 'Archslaughterer' }).state;
  assert.ok(khorneBlessingApplies(blessed, arch, 'Total Carnage'));
  assert.ok(khorneBlessingApplies({ ...blessed, active: 2 }, arch, 'Martial Excellence'));
  assert.equal(khorneBlessingApplies(blessed, daemon, 'Warp Blades'), false);
  assert.equal(khorneBlessingApplies({ ...blessed, round: 2 }, arch, 'Total Carnage'), false);
  const fight: Snapshot = { ...state, phase: 4, fightActivation: { phase: '1:1:4', unit: '1-0' } };
  assert.deepEqual(wrathOfKhorneOptions(fight, 1, daemon.id), ['cleave', 'ap']);
  assert.equal(wrathOfKhorneOptions({ ...fight, fightActivation: { phase: '1:1:4', unit: '1-2' } }, 1, epic.id).length, 0);
  const pierced = applyAction(fight, [], 1, { type: 'selectWrathOfKhorne', id: daemon.id, mode: 'ap' }).state;
  assert.equal(boardModelProfile(pierced, daemon)?.weapons?.[1].ap, -1);
  assert.equal(boardModelProfile({ ...pierced, phase: 5 }, daemon)?.weapons?.[1].ap, 0);
});
