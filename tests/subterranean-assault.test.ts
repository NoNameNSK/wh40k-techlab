import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeAtonementVow, advanceFor, boardModelProfile, canChargeAfterAdvance, canRerollAdvance, closeDeepStrikeOptions, closeDeepStrikeRegionIssue, closeDeepStrikeStopsCharge, cpTurn, feelNoPainThreshold, fixedAdvance, phasalSubjugatorApplies,
  datasheetMovementRollBonus, datasheetRedeployOptions, declareChargeIssue, enragedBehemothsAttack, factionWarlordOptions, freeChargeRerollRule, hasDeepStrike, hasSynapseKeyword,
  initial, isBurrowerUnit, layout, mayEnterReserveInFirstRound, mindhungerApplies, movementCharacteristic, movementPhaseKey, objectiveControlForState, rapidIngressOptions, snapshot,
  reservePlacementDenial, reservePointsStatus, stratagemDiscounts, tunnelIngressOptions, unitActionPermissions, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { setRosterForSyntheticEnhancementFixture } from './synthetic-enhancement-fixture.ts';
import { agentsFormationOptions, agentsPriorityActive, agentsPriorityOptions, canOutflankIntoEnemyZone, combatDoctrineOptions, eversorOverkillOption,
  fallBackLeadershipRules, fightStrikeOption,
  extremisSurcharge, formidableResolveTargets, guardOrderOptions, hasGuardOrder, hasModelRule, missionTacticsActive, timedEnemyMarkOptions, unitLeadershipCharacteristic } from '@techlab/protocol';
import { lethalSurgeOption, reserveIngressRound, reserveReturnOptions, rosterStratagemPayments } from '@techlab/protocol';
import { artillerySupportAffects, artillerySupportOptions, attackBoostChargePenalty,
  masterManoeuvristOptions, terrainBypassMode, unrestrictedModelMovement, votannAssailed, votannDeploymentOptions,
  votannUnitDoctrine, votannYieldOptions } from '@techlab/protocol';
import { tauPrototypeOptions, tauSupportOptions } from '@techlab/protocol';
import { cabalRitualOptions, cabalRitualTargets, captureFlowOfMagic, changehostAuraApplies, empoweredManifestationActive, kindredSorceryOptions,
  diamondOfDistortionApplies, moraleAbilityOptions, phaseDefenceOption, phaseDefenceSave, unravelledFatesTargets, warpmeldSacrificeOptions, whollyInFlowOfMagic } from '@techlab/protocol';
import { activePlague, contagionRange, hasActivePlague, miasmicBombardmentOptions } from '@techlab/protocol';
import { ascensionArrivalApplies, supportsAutomaticMelee, detachmentChargeRollBonus, ourTimeIsNighOption, xenocreedLedUnit } from '@techlab/protocol';
import { integratedTacticsTarget, psionicParasitismApplies, psionicParasitismOptions, timedEnemyMarkModifiers } from '@techlab/protocol';
import { commanderMoraleReroll, ordinaryOverwatchHitThreshold } from '@techlab/protocol';
import { captureHallowedGround, gateOfInfinityRemaining, purgationSnapThreshold, whollyInHallowedGround } from '@techlab/protocol';
import { channelledForceOption, greyKnightEnhancementOptions, greyKnightMoveOptions, sigilOfExigenceOptions } from '@techlab/protocol';
import { availableOverwatchAbilities, battleFocusReactionOption, chargeMoveCrossesEnemy, commandRerollOffers, conductorOfTormentOption, fallBackOptions, guidingPresenceOptions, leaderAdvanceReroll, overwatchHitThreshold, painEmpowered, phantasmalSmoke, reaperWagerStanding, scoutRange } from '@techlab/protocol';
import { detachmentSelection } from '../apps/server/army-reference.ts';
import { withEvaluationSeed, withRecordedMatchRandom, withExactMatchRandom } from '../apps/server/match-random.ts';
import { finishChivalricRound, finishChivalricTurn } from '../apps/server/chivalry.ts';
import { battleTurnIndex, bondsmanOptions, crushingImpactOptions, dreadAbilities, dreadAbilityApplies, dreadChoiceWindow, hasChivalricQuality, knightDefensiveLine, objectiveStratagemPayments, onKnightDefensiveLine, questorisEnhancementOptions,
  questorForgepactAura, spearheadTeaching, warDogAuraApplies } from '@techlab/protocol';
import { activeHagiomnifex, activeStarshatterCommand, armyEnhancementCount, canShootAfterRetreat, capturePowerMatrix, commandBattleShockTest,
  datasheetFightOnDeathOption, displacementClearance, distortionFieldsApplies, dreadMajestyApplies, hagiomnifexOptions, hasInfiltrators,
  consolidationObjectives, fightMoveDistance, haloOverrideOptions, hasHaloOverride, hiddenBeyondDetection, imperativeActive, increasedDetectionRange, isHidden, loneOperativeDistance, moritoiAncientsAttack, overwatchTargetProtection, pileInAssessment, postShotMovementPenalty, powerMatrixAttack,
  starshatterCommandOptions, weaponModeOptions } from '@techlab/protocol';

const ravener: ModelProfile = {
  name: 'Ravener', count: 1, wounds: 3, movement: 10, leadership: 7, oc: 1, toughness: 4, save: 4,
  keywords: ['Tyranids', 'Burrower'], footprint: { shape: 'round', diameter: 40 },
  weapons: [{ name: 'Spinefists', range: 18, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }],
};
const guard: ModelProfile = { ...ravener, name: 'Guard', keywords: ['Infantry'] };

const knight: ModelProfile = { ...guard, name: 'Knight Paladin', keywords: ['Imperial Knights', 'Vehicle', 'Titanic', 'Questoris'],
  wounds: 22, toughness: 11, save: 3, oc: 8 };

test('Servants of Change upgrades Spawn melee and grants detection only while a Mutant unit shoots', () => {
  const tzaangor = { ...guard, name: 'Tzaangor', keywords: ['Thousand Sons', 'Infantry', 'Mutant'] };
  const spawn = { ...guard, name: 'Chaos Spawn', keywords: ['Thousand Sons', 'Beast', 'Spawn'],
    weapons: [{ ...ravener.weapons![0], range: null }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Servants of Change'],
    roster: [{ name: 'Tzaangors', models: [tzaangor] },
      { name: 'Chaos Spawn', models: [spawn], enhancements: ['Thicket of Bladed Bone (Upgrade)'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [mutant, beast, target] = both.models!;
  assert.ok(boardModelProfile(both, mutant)?.keywords.includes('BATTLELINE'));
  assert.equal(boardModelProfile(both, beast)?.weapons?.[0].ap, -1);
  assert.deepEqual(boardModelProfile(both, beast)?.weapons?.[0].keywords, ['Cleave 1']);
  const shooting: Snapshot = { ...both, phase: 2, active: 1 };
  assert.equal(increasedDetectionRange(shooting, 1, target, '1-0'), 6);
  assert.equal(increasedDetectionRange(shooting, 1, target, '1-1'), 0);
  assert.equal(increasedDetectionRange({ ...shooting, phase: 1 }, 1, target, '1-0'), 0);
});

test('Unravelled Fates removes Battle-shock from one nearby Mutant unit at the start or end of the move', () => {
  const shaman = { ...guard, name: 'Tzaangor Shaman', keywords: ['Thousand Sons', 'Tzaangor Shaman', 'Mutant', 'Psyker'] };
  const tzaangor = { ...guard, name: 'Tzaangor', keywords: ['Thousand Sons', 'Infantry', 'Mutant'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Servants of Change'],
    roster: [{ name: shaman.name, models: [shaman], enhancements: ['Unravelled Fates'] },
      { name: 'Tzaangors', models: [tzaangor] }, { name: 'Other Tzaangors', models: [tzaangor] }] }).state;
  const [source, target, distant] = roster.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 14, y: 10 }; distant.position = { x: 24, y: 10 };
  target.battleShocked = true; distant.battleShocked = true;
  const phase: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 1 };
  assert.deepEqual([...unravelledFatesTargets(phase, 1, source.id).keys()], ['1-1']);
  source.movedOnTurn = cpTurn(phase);
  assert.equal(unravelledFatesTargets(phase, 1, source.id).size, 0);
  const moveEnd = { ...phase, lastMovement: { phase: movementPhaseKey(phase), units: ['1-0'] } };
  const resolved = applyAction(moveEnd, [], 1, { type: 'useUnravelledFates', id: source.id, target: '1-1' }).state;
  assert.equal(resolved.models?.find(model => model.id === target.id)?.battleShocked, false);
  assert.equal(resolved.models?.find(model => model.id === distant.id)?.battleShocked, true);
});

test('Rubricae Phalanx projects Stave Abominus and gates Arcane Thralls on a living bearer in range', () => {
  const sorcerer = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Character'],
    weapons: [{ ...ravener.weapons![0], range: null }, ravener.weapons![0]] };
  const rubric = { ...guard, name: 'Rubric Marine', keywords: ['Thousand Sons', 'Infantry', 'Rubricae'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Rubricae Phalanx'],
    roster: [{ name: sorcerer.name, models: [sorcerer], enhancements: ['Stave Abominus'] },
      { name: sorcerer.name, models: [sorcerer], enhancements: ['Arcane Thralls'] }, { name: 'Rubric Marines', models: [rubric] }] }).state;
  const [stave, thralls, marine] = roster.models!;
  stave.position = { x: 10, y: 10 }; thralls.position = { x: 14, y: 10 }; marine.position = { x: 19, y: 10 };
  assert.deepEqual(boardModelProfile(roster, stave)?.weapons?.map(weapon => weapon.keywords),
    [['Sustained Hits D3', 'Devastating Wounds'], []]);
  assert.equal(commanderMoraleReroll(roster, marine), 'Arcane Thralls');
  thralls.wounds = 0;
  assert.equal(commanderMoraleReroll(roster, marine), undefined);
});

test('Risen Rubricae restricts formation picks and grants Infiltrators to the attached leader', () => {
  const leader = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Character'] };
  const bodyguard = { ...guard, name: 'Rubric Marine', keywords: ['Thousand Sons', 'Infantry', 'Rubricae', 'Battleline'] };
  const elite = { ...guard, name: 'Scarab Occult Terminator', keywords: ['Thousand Sons', 'Infantry', 'Rubricae'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Rubricae Phalanx'],
    roster: [{ name: 'Rubric Marines', models: [bodyguard] }, { name: 'Rubric Marines', models: [bodyguard] },
      { name: 'Scarab Occult Terminators', models: [elite] },
      { name: leader.name, models: [leader], enhancements: ['Risen Rubricae'], attachedTo: 0 }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const setup: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const declare = (risenRubricae: number[]) => applyAction(setup, [], 1, { type: 'declareFormation',
    formation: { reserves: [], passengers: [], risenRubricae } }).state;
  assert.throws(() => declare([0, 2]));
  assert.throws(() => declare([0]));
  const finished = applyAction(declare([0, 1]), [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  const attached = finished.models!.filter(model => model.id.startsWith('1-0-'));
  assert.equal(attached.length, 2);
  assert.ok(hasInfiltrators(finished, attached));
  assert.equal(hasInfiltrators(finished, finished.models!.filter(model => model.id.startsWith('1-2-'))), false);
  assert.ok(declare([2]).setup?.declared?.includes(1));
});

test('Rubricae Phalanx modifies Hit while led and saves against attacks with base Damage 1', () => {
  const leader = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Character'] };
  const marine = { ...guard, name: 'Rubric Marine', save: 2, keywords: ['Thousand Sons', 'Infantry', 'Rubricae'] };
  const rival = { ...guard, weapons: [{ ...ravener.weapons![0], ap: -1 }, { ...ravener.weapons![0], name: 'Heavy gun', ap: -1, damage: 2 }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Rubricae Phalanx'],
    roster: [{ name: 'Rubric Marines', models: [marine] },
      { name: leader.name, models: [leader], enhancements: ['Lord of the Rubricae'], attachedTo: 0 }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [rival] }] }).state;
  const source = both.models!.find(model => model.owner === 1 && model.keywords?.includes('Rubricae'))!;
  const commander = both.models!.find(model => model.owner === 1 && model.id !== source.id)!;
  const target = both.models!.find(model => model.owner === 2)!;
  source.position = { x: 10, y: 10 }; commander.position = { x: 10, y: 12 }; target.position = { x: 15, y: 10 };
  function fire(attacker: typeof source, victim: typeof target, weapon: number) {
    const draft = applyAction({ ...both, active: attacker.owner, firstPlayer: 1, phase: 2 }, [], attacker.owner,
      { type: 'proposeShot', attacker: attacker.id, target: victim.id, weapon }).state;
    return withRecordedMatchRandom([6, 6, 6], () => applyAction(draft, [], victim.owner, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  }
  assert.equal(fire(source, target, 0)?.hit.threshold, 2);
  assert.equal(fire(target, source, 0)?.saves[0]?.threshold, 2);
  assert.equal(fire(target, source, 1)?.saves[0]?.threshold, 3);
  commander.wounds = 0;
  assert.equal(fire(source, target, 0)?.hit.threshold, 3);
});

test('Grand Coven chooses fresh Kindred Sorcery modes and applies weapon bonuses only until next own Command', () => {
  const mystic = { ...guard, name: 'Exalted Sorcerer', keywords: ['Thousand Sons', 'Psyker', 'Character'],
    weapons: [{ ...guard.weapons![0], name: 'Astral Bolt', damage: 'D3', keywords: ['Psychic'] }, guard.weapons![0]] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Grand Coven'],
    roster: [{ name: mystic.name, models: [mystic], enhancements: ['Eldritch Vortex of E’Taph'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 16, y: 10 };
  const opening: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  const choose = (state: Snapshot, mode: ReturnType<typeof kindredSorceryOptions>[number]) =>
    applyAction(state, [], 1, { type: 'selectKindredSorcery', mode }).state;
  const manifestation = choose(opening, 'Imbued Manifestation');
  const profiled = boardModelProfile(manifestation, source)?.weapons;
  assert.equal(profiled?.[0].range, 24);
  assert.equal(profiled?.[0].strength, 5);
  assert.equal(profiled?.[0].damage, 'D3+1');
  assert.equal(profiled?.[1].range, 18);
  assert.equal(boardModelProfile({ ...manifestation, active: 2 }, source)?.weapons?.[0].range, 24);
  const second = { ...manifestation, round: 2 };
  assert.equal(boardModelProfile(second, source)?.weapons?.[0].range, 18);
  assert.throws(() => choose(second, 'Imbued Manifestation'));
  const maelstrom = choose(second, 'Psychic Maelstrom');
  const shot = applyAction({ ...maelstrom, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 6, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 2);
  const wrath = choose({ ...maelstrom, round: 3 }, 'Wrath of the Immaterium');
  assert.ok(boardModelProfile(wrath, source)?.weapons?.[0].keywords?.includes('Devastating Wounds'));
});

test('Grand Coven permits one additional Doombolt with Incandaeum and extends only the Lore bearer’s Ritual range', () => {
  const mystic = { ...guard, name: 'Exalted Sorcerer', keywords: ['Thousand Sons', 'Psyker', 'Character'], rules: ['Cabal of Sorcerers'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Grand Coven'],
    roster: [{ name: mystic.name, models: [mystic], enhancements: ['Lord of Forbidden Lore'] },
      { name: mystic.name, models: [mystic], enhancements: ['Incandaeum'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [lore, repeater, enemy] = both.models!;
  lore.position = { x: 10, y: 10 }; repeater.position = { x: 10, y: 14 }; enemy.position = { x: 38, y: 10 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, phaseOpening: '1:1:2',
    cabalRitualUses: { '1:Doombolt': '1:1:2' } };
  assert.equal(cabalRitualOptions(shooting, 1, lore.id).some(rule => rule.name === 'Doombolt'), false);
  assert.equal(cabalRitualOptions(shooting, 1, repeater.id).some(rule => rule.name === 'Doombolt'), true);
  const repeated = withRecordedMatchRandom([6, 6], () => applyAction(shooting, [], 1,
    { type: 'startCabalRitual', id: repeater.id, rule: 'Doombolt' })).state;
  assert.equal(repeated.cabalRitualUses?.['1:Incandaeum'], '1:1:2');
  const ritual = { owner: 1, source: lore.id, rule: 'Doombolt', dice: [6, 6], total: 12 } as const;
  assert.ok(cabalRitualTargets({ ...shooting, cabalRitual: { ...ritual, dice: [...ritual.dice] } }, 1).has('2-0'));
  assert.equal(cabalRitualTargets({ ...shooting, cabalRitual: { ...ritual, source: repeater.id, dice: [...ritual.dice] } }, 1).has('2-0'), false);
});

test('Ritual of Regeneration heals a chosen model once per unit and Eruption returns its bearer independently', () => {
  const mage = { ...guard, wounds: 7, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Character', 'Psyker'],
    rules: ['Cabal of Sorcerers'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Ritual of Regeneration'],
    roster: [{ name: 'Rubrics', models: [{ ...guard, keywords: ['Thousand Sons', 'Infantry'] }] },
      { name: mage.name, models: [mage], enhancements: ['Eruption of Vitality'], attachedTo: 0 },
      { name: mage.name, models: [mage], enhancements: ['Curse of Life'] }] }).state;
  const [rubric, leader, cursed] = roster.models!;
  rubric.position = { x: 10, y: 10 }; leader.position = { x: 10, y: 12 }; cursed.position = { x: 16, y: 10 };
  cursed.wounds = 1;
  const opened: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2,
    cabalRitual: { owner: 1, source: cursed.id, rule: 'Doombolt', dice: [6, 6], total: 12 } };
  const heal = { type: 'resolveSorcerousInvigoration' as const, id: cursed.id };
  const healed = withRecordedMatchRandom([4], () => applyAction(opened, [], 1, heal)).state;
  assert.equal(healed.models?.find(model => model.id === cursed.id)?.wounds, 6);
  assert.throws(() => applyAction(healed, [], 1, heal));
  const killed = applyAction({ ...opened, cabalRitual: undefined }, [], 1, { type: 'setWounds', id: leader.id, wounds: 0 }).state;
  assert.equal(killed.willOfIron?.[0]?.rule, 'Eruption of Vitality');
  const transition: Snapshot = { ...killed, pending: { type: 'transition', approvals: [1], reaction: null } };
  const revival = withRecordedMatchRandom([2], () => applyAction(transition, [], 2, { type: 'approve' })).state;
  const position = revival.willOfIron?.[0]?.nearest;
  assert.ok(position);
  const revived = applyAction(revival, [], 1, { type: 'placeWillOfIron', id: leader.id, position }).state;
  const returned = revived.models?.find(model => model.name === leader.name && model.id !== cursed.id);
  assert.ok(returned);
  assert.notEqual(returned.id, leader.id);
  assert.equal(returned.wounds, 3);
  assert.equal(boardModelProfile(revived, returned)?.sourceUnit, undefined);
});

test('Sekhetar Cohort grants Psychic attacks and shares skill, healing and Lone Operative at the printed distances', () => {
  const robot = { ...guard, name: 'Sekhetar Robot', keywords: ['Thousand Sons', 'Sekhetar Robots', 'Vehicle'], wounds: 7,
    weapons: [guard.weapons![0], { ...guard.weapons![0], name: 'Melee', range: null }] };
  const psyker = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Character', 'Psyker'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Sekhetar Cohort'],
    roster: [{ name: 'Sekhetar Robots', models: [robot] },
      { name: psyker.name, models: [psyker], enhancements: ['Occulus Infernum'] },
      { name: psyker.name, models: [psyker], enhancements: ['Walking Rampart'] }] }).state;
  const [automaton, occulus, rampart] = own.models!;
  automaton.position = { x: 10, y: 10 }; occulus.position = { x: 15, y: 10 }; rampart.position = { x: 10, y: 13 };
  automaton.wounds = 1;
  const moving: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 1 };
  const base = boardModelProfile(moving, automaton)?.weapons;
  assert.deepEqual(base?.map(weapon => weapon.hit), [3, 2]);
  assert.ok(base?.every(weapon => weapon.keywords?.includes('Psychic')));
  assert.equal(loneOperativeDistance(moving, [rampart]), 12);
  assert.equal(loneOperativeDistance(moving, [occulus]), undefined);
  const buffed = applyAction(moving, [], 1, { type: 'useSekhetarSupport', rule: 'Occulus Infernum', id: occulus.id, target: '1-0' }).state;
  assert.deepEqual(boardModelProfile(buffed, automaton)?.weapons?.map(weapon => weapon.hit), [2, 2]);
  assert.equal(boardModelProfile({ ...buffed, round: 2 }, automaton)?.weapons?.[0].hit, 3);
  const healed = withRecordedMatchRandom([4], () => applyAction(buffed, [], 1,
    { type: 'useSekhetarSupport', rule: 'Walking Rampart', id: rampart.id, target: '1-0' })).state;
  assert.equal(healed.models?.find(model => model.id === automaton.id)?.wounds, 4);
  assert.throws(() => applyAction(healed, [], 1, { type: 'useSekhetarSupport', rule: 'Walking Rampart', id: rampart.id, target: '1-0' }));
  rampart.position = { x: 30, y: 22 }; occulus.position = { x: 30, y: 20 };
  assert.equal(loneOperativeDistance(moving, [rampart]), undefined);
  assert.equal(boardModelProfile(moving, automaton)?.weapons?.[1].hit, 3);
});

test('Warpforged Cabal adds a Channel reroll with a mortal wound cost, Vehicle proximity buffs and earlier Deadly Demise', () => {
  const psyker = { ...guard, name: 'Sorcerer', wounds: 5, keywords: ['Thousand Sons', 'Infantry', 'Character', 'Psyker'],
    rules: ['Cabal of Sorcerers'] };
  const vehicle = { ...guard, name: 'Predator', wounds: 8, keywords: ['Thousand Sons', 'Vehicle'], rules: ['Deadly Demise 1'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Warpforged Cabal'],
    roster: [{ name: vehicle.name, models: [vehicle] }, { name: psyker.name, models: [psyker], enhancements: ['Warp Syphon'] },
      { name: psyker.name, models: [psyker], enhancements: ['Perplexing Cloak'] },
      { name: psyker.name, models: [psyker], enhancements: ['Warp-Cursed Runemaster'] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [engine, syphon, cloak, runemaster, enemy] = both.models!;
  engine.position = { x: 10, y: 10 }; syphon.position = { x: 13, y: 9 };
  cloak.position = { x: 10, y: 13 }; runemaster.position = { x: 13, y: 14 }; enemy.position = { x: 40, y: 14 };
  const firing: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, phaseOpening: '1:1:2',
    cabalRitual: { owner: 1, source: syphon.id, rule: 'Doombolt', dice: [2, 3] } };
  assert.equal(loneOperativeDistance(firing, [cloak]), 12);
  const channelled = withRecordedMatchRandom([2], () => applyAction(firing, [], 1, { type: 'resolveCabalTest', channel: true })).state;
  assert.equal(channelled.cabalRitual?.syphonPending, true);
  assert.equal(channelled.cabalRitual?.total, undefined);
  const rerolled = withRecordedMatchRandom([5], () => applyAction(channelled, [], 1, { type: 'resolveWarpSyphon', target: '1-0' })).state;
  assert.deepEqual(rerolled.cabalRitual?.dice, [2, 3, 5]);
  assert.equal(rerolled.cabalRitual?.total, 10);
  assert.equal(rerolled.models?.find(model => model.id === engine.id)?.wounds, 7);
  assert.equal(rerolled.models?.find(model => model.id === syphon.id)?.wounds, 5);
  assert.ok(cabalRitualTargets({ ...rerolled, cabalRitual: { ...rerolled.cabalRitual!, source: runemaster.id } }, 1).has('2-0'));
  const noVehicle = { ...rerolled, models: rerolled.models?.filter(model => model.id !== engine.id) };
  assert.equal(cabalRitualTargets({ ...noVehicle, cabalRitual: { ...rerolled.cabalRitual!, source: runemaster.id } }, 1).has('2-0'), false);
  assert.equal(loneOperativeDistance(noVehicle, [cloak]), undefined);
  const destroyed = applyAction({ ...firing, cabalRitual: undefined }, [], 1, { type: 'setWounds', id: engine.id, wounds: 0 }).state;
  assert.ok(destroyed.deadlyDemise?.includes(engine.id));
  assert.equal(destroyed.deadlyDemiseThresholds?.[engine.id], 5);
});

test('Warpfire Infusion reports a reroll source and allows an additional stage only within Psyker range', async () => {
  const vehicle = { ...guard, name: 'Predator', keywords: ['Thousand Sons', 'Vehicle'] };
  const psyker = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Psyker', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Warpforged Cabal'],
    roster: [{ name: vehicle.name, models: [vehicle] }, { name: psyker.name, models: [psyker] }] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enabler, enemy] = roster.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 16, y: 10 };
  const firing: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2 };
  const reroll = { type: 'resolveAttackRoll' as const, choice: { rerollIndex: 0 } };
  async function attack(near: boolean) {
    enabler.position = near ? { x: 10, y: 14 } : { x: 10, y: 22 };
    const pending = applyAction(firing, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
    const hit = (await withExactMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' }))).state;
    assert.equal(hit.attackRollWindow?.rule, 'Warpfire Infusion');
    assert.equal(hit.attackRollWindow?.stage, 'hit');
    assert.deepEqual(hit.attackRollWindow?.trace,[1]);
    // Original semantic hit reroll 3 passes; new wound roll 1 fails.
    return (await withExactMatchRandom([3,1], () => applyAction(hit, [], 1, reroll))).state;
  }
  const close = await attack(true);
  assert.equal(close.attackRollWindow?.stage, 'wound');
  assert.deepEqual(close.attackRollWindow?.trace,[1,3,1]);
  const complete = (await withExactMatchRandom([6,4], () => applyAction(close, [], 1, reroll))).state;
  assert.equal(complete.lastShot?.dicePools?.[0].hitRerolls[0]?.source, 'Warpfire Infusion');
  assert.equal(complete.lastShot?.dicePools?.[0].woundRerolls[0]?.source, 'Warpfire Infusion');
  const far=await attack(false);
  assert.equal(far.attackRollWindow, undefined);
  assert.deepEqual(far.lastShot?.dicePools?.[0].woundRerolls,[]);
});

test('Hexwarp Thrallband freezes controlled regions at phase opening and applies printed Psychic weapon effects', () => {
  const psyker = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Psyker', 'Infantry', 'Character'], rules: ['Cabal of Sorcerers'],
    weapons: [{ ...guard.weapons![0], name: 'Arcane Bolt', keywords: ['Psychic'] }, guard.weapons![0]] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Hexwarp Thrallband'],
    roster: ['Arcane Might', 'Empowered Manifestation', 'Empyric Onslaught', 'Noctilith Mantle'].map(enhancement =>
      ({ name: psyker.name, models: [psyker], enhancements: [enhancement] })) }).state;
  const all = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Opponent', models: [guard] }] }).state;
  const [might, empowered, onslaught, noctilith, enemy] = all.models!;
  might.position = { x: 29, y: 10 }; empowered.position = { x: 7, y: 22 };
  onslaught.position = { x: 8, y: 12 }; noctilith.position = { x: 55, y: 33 }; enemy.position = { x: 35, y: 22 };
  const state: Snapshot = { ...all, firstPlayer: 1, active: 1, phase: 2, phaseOpening: '1:1:2',
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    layout: layout.parse({ id: 'hexwarp', name: 'Hexwarp', terrain: [], objectives: [{ name: 'Centre', marker: { x: 29, y: 10 } }],
      zones: { defender: [{ x: 0, y: 0 }, { x: 0, y: 44 }, { x: 10, y: 44 }, { x: 10, y: 0 }],
        attacker: [{ x: 50, y: 0 }, { x: 50, y: 44 }, { x: 60, y: 44 }, { x: 60, y: 0 }] } }) };
  assert.equal(whollyInFlowOfMagic(state, might), false);
  assert.equal(whollyInFlowOfMagic(state, noctilith), true);
  assert.equal(cabalRitualOptions(state, 1, noctilith.id).length, 0);
  assert.equal(boardModelProfile(state, might)?.weapons?.[0].strength, 5);
  assert.equal(boardModelProfile(state, onslaught)?.weapons?.[0].attacks, 4);
  captureFlowOfMagic(state, 1);
  assert.equal(whollyInFlowOfMagic(state, might), true);
  verifyFlowAttack();
  might.position = { x: 25, y: 16 };
  assert.equal(boardModelProfile(state, might)?.weapons?.[0].strength, 6);
  assert.equal(whollyInFlowOfMagic({ ...state, phase: 3 }, might), false);
  assert.ok(empoweredManifestationActive(state, empowered));
  assert.ok(cabalRitualTargets({ ...state, cabalRitual: { owner: 1, source: empowered.id, rule: 'Doombolt', dice: [6, 6], total: 12 } }, 1).has('2-0'));
  function verifyFlowAttack() {
    const attack = applyAction(state, [], 1, { type: 'proposeShot', attacker: might.id, target: enemy.id, weapon: 0 }).state;
    const resolved = withRecordedMatchRandom([6, 6, 6], () => applyAction(attack, [], 2, { type: 'approve' })).state;
    assert.equal(resolved.lastShot?.dicePools?.[0].wound.threshold, 2);
  }
});

test('Changehost of Deceit imports legal Tzeentch allies and grants reciprocal abilities only while nearby', () => {
  const daemon = { ...guard, name: 'Lord of Change', keywords: ['Legiones Daemonica', 'Tzeentch', 'Lord of Change', 'Character', 'Psyker'] };
  const mage = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Psyker', 'Character'], rules: ['Cabal of Sorcerers'] };
  const command = { type: 'setRoster' as const, armyFaction: 'Thousand Sons' as const, detachments: ['Changehost of Deceit'],
    roster: [{ name: mage.name, models: [mage], enhancements: ['Diabolic Savant'] },
      { name: daemon.name, models: [daemon], points: 280, enhancements: ['Duplicitous Malediction'] },
      { name: mage.name, models: [mage], enhancements: ['Tome of True Names'] }] };
  const own = applyAction(initial, [], 1, command).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 6 }] }] }).state;
  const [savant, ally, tome, enemy] = roster.models!;
  savant.position = { x: 12, y: 10 }; ally.position = { x: 17, y: 10 }; tome.position = { x: 10, y: 10 }; enemy.position = { x: 22, y: 10 };
  const shooting: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2, phaseOpening: '1:1:2' };
  assert.ok(ally.keywords?.includes('SCINTILLATING LEGIONS'));
  assert.equal(changehostAuraApplies(shooting, savant, 'Daemonic Illusions'), true);
  assert.equal(changehostAuraApplies(shooting, ally, 'Mortal Sorcery'), true);
  assert.ok(cabalRitualOptions(shooting, 1, ally.id).some(rule => rule.name === 'Doombolt'));
  const ritual = { ...shooting, cabalRitual: { owner: 1 as const, source: savant.id, rule: 'Doombolt' as const, dice: [2, 3] } };
  const channelled = withRecordedMatchRandom([4], () => applyAction(ritual, [], 1, { type: 'resolveCabalTest', channel: true })).state;
  assert.equal(channelled.cabalRitual?.total, 10);
  const defence = applyAction(shooting, [], 1, { type: 'resolvePhaseDefence', id: tome.id, use: true }).state;
  assert.equal(phaseDefenceSave(defence, tome.id), 2);
  assert.equal(phaseDefenceSave({ ...defence, phase: 3 }, tome.id), undefined);
  assert.equal(phaseDefenceOption({ ...defence, phase: 3, phaseOpening: '1:1:3' }, 1, tome.id), undefined);
  assert.ok(datasheetRedeployOptions({ ...shooting, firstPlayer: undefined, setup: { sideWinner: 1, defender: 1, ready: [],
    formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } },
    redeployment: { next: 1, passes: 0 }, deployment: { next: null, completed: ['1-0', '1-1', '1-2', '2-0'], skip: [] } } }, 1)
    .some(option => option.rule.name === 'Duplicitous Malediction'));
  ally.position = { x: 35, y: 29 };
  assert.equal(changehostAuraApplies(shooting, savant, 'Daemonic Illusions'), false);
  assert.equal(cabalRitualOptions(shooting, 1, ally.id).length, 0);
  assert.throws(() => applyAction(initial, [], 1, { ...command, roster: [command.roster[0],
    { ...command.roster[1], models: [{ ...daemon, keywords: [...daemon.keywords, 'WARLORD'] }] }] }), /Scintillating Legions/);
});

test('Nethershriek Mind-Eater takes a visible target at Shooting opening and applies 3 mortal wounds only on failure', () => {
  const daemon = { ...guard, name: 'Lord of Change', keywords: ['Legiones Daemonica', 'Tzeentch', 'Lord of Change', 'Character', 'Psyker'] };
  const mage = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Infantry', 'Psyker', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Changehost of Deceit'],
    roster: [{ name: mage.name, models: [mage] }, { name: daemon.name, models: [daemon], enhancements: ['Nethershriek Mind-Eater'] }] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 6 }] }] }).state;
  const [, source, enemy] = roster.models!;
  source.position = { x: 12, y: 10 }; enemy.position = { x: 22, y: 10 };
  const shooting: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2, phaseOpening: '1:1:2' };
  assert.equal(moraleAbilityOptions({ ...shooting, phaseOpening: undefined }, 1, source.id).length, 0);
  const use = { type: 'useMoraleAbility' as const, id: source.id, target: '2-0', rule: 'Nethershriek Mind-Eater' as const, visible: true as const };
  const failed = withRecordedMatchRandom([1, 1], () => applyAction(shooting, [], 1, use)).state;
  assert.equal(failed.models?.find(model => model.id === enemy.id)?.wounds, 3);
  assert.equal(failed.models?.find(model => model.id === enemy.id)?.battleShocked, true);
  const passed = withRecordedMatchRandom([6, 6], () => applyAction(shooting, [], 1, use)).state;
  assert.equal(passed.models?.find(model => model.id === enemy.id)?.wounds, 6);
});

test('Warpmeld Pact sacrifices are limited to eligible selected units and charge D3 wounds after the phase', () => {
  const tzaangor = { ...guard, name: 'Tzaangor', wounds: 8, keywords: ['Thousand Sons', 'Tzeentch', 'Infantry', 'Mutant'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Warpmeld Pact'],
    roster: [{ name: 'Tzaangors', models: [tzaangor] }] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = roster.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 15, y: 10 };
  const start: Snapshot = { ...roster, active: 1, firstPlayer: 1, phase: 2 };
  assert.deepEqual(warpmeldSacrificeOptions(start, 1, source.id), []);
  const selected = applyAction(start, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  assert.deepEqual(warpmeldSacrificeOptions(selected, 1, source.id), ['offence']);
  const sacrificed = applyAction(selected, [], 1, { type: 'useWarpmeldSacrifice', id: source.id, mode: 'offence' }).state;
  const aimed = applyAction(sacrificed, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([6, 6, 6], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  assert.equal(attack.models?.find(model => model.id === source.id)?.wounds, 8);
  const transition: Snapshot = { ...attack, pending: { type: 'transition', approvals: [1], reaction: null } };
  const paid = withRecordedMatchRandom([4], () => applyAction(transition, [], 2, { type: 'approve' })).state;
  assert.equal(paid.models?.find(model => model.id === source.id)?.wounds, 6);
  assert.equal(paid.phase, 2);
  assert.equal(paid.rosterStratagemEffects?.['Warpmeld Sacrifice offence:1-0'], undefined);
  const incoming = applyAction({ ...start, active: 2 }, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const defended = applyAction(incoming, [], 1, { type: 'useWarpmeldSacrifice', id: source.id, mode: 'defence' }).state;
  const firstConfirmation = applyAction(defended, [], 1, { type: 'approve' }).state;
  const enemyAttack = withRecordedMatchRandom([6, 6, 6], () => applyAction(firstConfirmation, [], 2, { type: 'approve' })).state;
  assert.equal(enemyAttack.lastShot?.dicePools?.[0]?.wound.threshold, 5);
});

test('Warpmeld Pact applies Bray Lord, Flowing Flesh, Diamond of Distortion and the optional Dagger test', () => {
  const shaman = { ...guard, name: 'Tzaangor Shaman', wounds: 4, keywords: ['Thousand Sons', 'Tzeentch', 'Psyker', 'MOUNTED'],
    rules: ['Cabal of Sorcerers'] };
  const sorcerer = { ...guard, name: 'Sorcerer', keywords: ['Thousand Sons', 'Psyker', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Thousand Sons', detachments: ['Warpmeld Pact'],
    roster: [{ name: 'Bodyguard', models: [guard] },
      { name: shaman.name, models: [shaman], enhancements: ['Diamond of Distortion'], attachedTo: 0 },
      { name: shaman.name, models: [shaman], enhancements: ['Warpmeld Dagger'] },
      { name: sorcerer.name, models: [sorcerer], enhancements: ['Bray Lord'] },
      { name: shaman.name, models: [shaman], enhancements: ['Flowing Flesh'] }] }).state;
  const [bodyguard, leader, dagger, bray, flowing] = own.models!;
  own.models!.forEach((model, index) => { model.position = { x: 10, y: 10 + 2 * index }; });
  assert.ok(diamondOfDistortionApplies(own, bodyguard));
  leader.wounds = 0;
  assert.equal(diamondOfDistortionApplies(own, bodyguard), false);
  assert.ok(hasModelRule(boardModelProfile(own, bray)!, 'Scouts 6'));
  assert.equal(flowing.maxWounds, 5);
  assert.equal(feelNoPainThreshold(own, flowing), 4);
  const opening: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 2,
    cabalRitual: { owner: 1, source: dagger.id, rule: 'Doombolt', dice: [2, 3] } };
  const test = applyAction(opening, [], 1, { type: 'resolveCabalTest', channel: false }).state;
  assert.equal(test.cabalRitual?.daggerPending, true);
  const verdict = withRecordedMatchRandom([4], () => applyAction(test, [], 1, { type: 'resolveWarpmeldDagger', use: true })).state;
  assert.equal(verdict.cabalRitual?.total, 7);
  assert.equal(verdict.models?.find(model => model.id === dagger.id)?.wounds, 2);
  assert.equal(applyAction(test, [], 1, { type: 'resolveWarpmeldDagger', use: false }).state.cabalRitual, undefined);
});

test('Traitoris Lance rerolls chosen Dread dice and grants one additional manual choice only in round one', () => {
  const chaosKnight = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character'], rules: ['Harbingers of Dread'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Traitoris Lance'],
    roster: [{ name: chaosKnight.name, models: [chaosKnight], enhancements: ['Malevolent Heraldry'] }] }).state;
  roster.models![0].position = { x: 10, y: 10 };
  const start: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0' };
  const opened = withRecordedMatchRandom([1, 1], () => applyAction(start, [], 1, { type: 'selectDread', choice: 'random' })).state;
  assert.deepEqual(opened.harbingersOfDread?.[1]?.reroll, [1, 1]);
  const rerolled = withRecordedMatchRandom([3], () => applyAction(opened, [], 1, { type: 'selectDread', reroll: [1] })).state;
  assert.deepEqual(rerolled.harbingersOfDread?.[1]?.active, [dreadAbilities[0], dreadAbilities[2]]);
  assert.ok(rerolled.harbingersOfDread?.[1]?.extra);
  assert.throws(() => applyAction(rerolled, [], 1, { type: 'selectDread', choice: 'random' }));
  const extra = applyAction(rerolled, [], 1, { type: 'selectDread', choice: dreadAbilities[1] }).state;
  assert.deepEqual(extra.harbingersOfDread?.[1]?.active, [dreadAbilities[0], dreadAbilities[2], dreadAbilities[1]]);
  assert.equal(dreadChoiceWindow(extra, 1), false);
});

test('Tyrant’s Shadow secures an objective and worsens enemy Leadership even after the bearer leaves', () => {
  const chaosKnight = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character'], rules: ['Harbingers of Dread'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Traitoris Lance'],
    roster: [{ name: chaosKnight.name, models: [chaosKnight], enhancements: ['Tyrant’s Shadow'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 12, y: 10 }; enemy.position = { x: 19, y: 10 };
  const end: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0,
    pending: { type: 'transition', approvals: [], reaction: null },
    layout: layout.parse({ id: 'shadow', name: 'Clear', terrain: [], objectives: [{ name: 'Centre', marker: source.position }] }) };
  const marked = applyAction(end, [], 1, { type: 'useTyrantsShadow', id: source.id, objective: 0 }).state;
  assert.equal(marked.objectiveState?.[0]?.securedEffect, 'tyrants-shadow');
  marked.models![0].position = { x: 42, y: 25 };
  assert.equal(unitLeadershipCharacteristic(marked, [marked.models![1]]), 8);
  assert.equal(unitLeadershipCharacteristic({ ...marked, objectiveState: undefined }, [marked.models![1]]), 7);
});

test('Veil of Medrengard sets distinct ranged and melee invulnerable saves', () => {
  const chaosKnight = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Traitoris Lance'],
    roster: [{ name: chaosKnight.name, models: [chaosKnight], enhancements: ['Veil of Medrengard'] }] }).state;
  const gun = { ...guard.weapons![0], ap: -5, strength: 12 };
  const attacking = { ...guard, weapons: [gun, { ...gun, name: 'Melee claws', range: null }] };
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [attacking] }] }).state;
  const [target, source] = both.models!;
  target.position = { x: 12, y: 10 }; source.position = { x: 18, y: 10 };
  const shooting: Snapshot = { ...both, firstPlayer: 2, active: 2, phase: 2 };
  const shot = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const hit = withRecordedMatchRandom([6, 6, 6], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  assert.equal(hit.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 4);
  source.position = { x: 14, y: 10 };
  const fight: Snapshot = { ...shooting, phase: 4,
    charges: { '2-0': { phase: '1:2:3', targets: ['1-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const attack = applyAction(fight, [], 2, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 1 }).state;
  const strike = withRecordedMatchRandom([6, 6, 6], () => applyAction(attack, [], 1, { type: 'approve' })).state;
  assert.equal(strike.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 5);
});

test('Hunting Warpack applies the two ranged upgrades and can scent one visible enemy per round', () => {
  const executioner = { ...knight, name: 'War Dog Executioner', keywords: ['Chaos Knights', 'War Dog', 'Executioner'] };
  const huntsman = { ...executioner, name: 'War Dog Huntsman', keywords: ['Chaos Knights', 'War Dog', 'Huntsman'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Hunting Warpack'],
    roster: [{ name: executioner.name, models: [executioner], enhancements: ['Snarling Rivalry (Upgrade)'] },
      { name: huntsman.name, models: [huntsman], enhancements: ['Soul-spoor Auspicator (Upgrade)'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, ally, target] = both.models!;
  source.position = { x: 10, y: 10 }; ally.position = { x: 10, y: 14 }; target.position = { x: 17, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2,
    layout: layout.parse({ id: 'scent', name: 'Clear', terrain: [], objectives: [] }) };
  assert.ok(boardModelProfile(state, source)?.weapons?.[0].keywords.includes('Ignores Cover'));
  assert.equal(boardModelProfile(state, ally)?.weapons?.[0].range, 24);
  const marked = applyAction(state, [], 1, { type: 'markForTimedEffect', id: source.id, rule: 'Scenting Fear', target: '2-0', visible: true }).state;
  assert.equal(increasedDetectionRange(marked, 1, target), 6);
  assert.equal(increasedDetectionRange({ ...marked, round: 2 }, 1, target), 6);
  assert.equal(timedEnemyMarkOptions(marked, 1, ally.id).some(option => option.rule.rule === 'Scenting Fear'), false);
});

test('Bastions of Tyranny detects before shooting and prioritizes Battle-shocked targets with rerollable Attacks', () => {
  const tyrant: ModelProfile = { ...knight, name: 'Knight Tyrant', keywords: ['Chaos Knights', 'Vehicle', 'Knight Tyrant'],
    weapons: [{ ...knight.weapons![0], attacks: 'D6' }] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Bastions of Tyranny'],
    roster: [{ name: tyrant.name, models: [tyrant], enhancements: ['Pterrorshade Rookery', 'Hate-filled Dominion'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 17, y: 10 }; target.battleShocked = true;
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2 };
  const selected = applyAction(state, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const marked = applyAction(selected, [], 1, { type: 'markForTimedEffect', id: source.id, rule: 'Pterrorshade Rookery', target: '2-0' }).state;
  assert.equal(increasedDetectionRange(marked, 1, target), 6);
  const pending = applyAction(marked, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const rolled = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.attackRollWindow?.rule, 'Hate-filled Dominion');
  const result = withRecordedMatchRandom([3, 1, 1, 1], () => applyAction(rolled, [], 1,
    { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  assert.equal(result.lastShot?.dicePools?.[0]?.attackDice[0]?.rerolls?.[0]?.source, 'Hate-filled Dominion');
  assert.equal(increasedDetectionRange(result, 1, target), 0);
});

test('Houndpack Lance applies Marked Prey, Final Howl, ranged Assault and the Walker upgrade', () => {
  const warDog = { ...knight, name: 'War Dog', keywords: ['Chaos Knights', 'War Dog', 'Vehicle'] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Houndpack Lance'],
    roster: [{ name: warDog.name, models: [warDog], enhancements: ['Preyslayer’s Mantle', 'Loping Predator', 'Panoply of the Cursed Knights'] },
      { name: warDog.name, models: [warDog], enhancements: ['Final Howl (Aura)'] }] }).state;
  const opposing = { ...guard, weapons: [{ ...guard.weapons![0], strength: 12, ap: -2 }] };
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [opposing] }] }).state;
  const [source, aura, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; aura.position = { x: 10, y: 14 }; enemy.position = { x: 16, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0',
    layout: layout.parse({ id: 'houndpack', name: 'Clear', terrain: [], objectives: [] }) };
  assert.ok(hasModelRule(boardModelProfile(command, source)!, 'Super-heavy Walker'));
  assert.ok(boardModelProfile(command, source)?.weapons?.[0].keywords.includes('Assault'));
  const marked = applyAction(command, [], 1, { type: 'markForTimedEffect', id: source.id, rule: 'Marked Prey', target: '2-0' }).state;
  assert.deepEqual(timedEnemyMarkOptions(marked, 1, aura.id), []);
  const shot = applyAction({ ...marked, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([6, 1, 5, 1, 5, 6, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.extraHits, 1);
  assert.equal(result.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Final Howl');
  const incoming = applyAction({ ...marked, active: 2, phase: 2 }, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const defence = withRecordedMatchRandom([6, 6, 6], () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(defence.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
});

test('Iconoclast Fiefdom caps Damned allies and applies Leadership, movement and CP auras', () => {
  const lord = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle'] };
  const damned = { ...guard, name: 'Cultist', keywords: ['Heretic Astartes', 'Infantry', 'Damned'] };
  const roster = [{ name: lord.name, models: [lord], enhancements: ['Cruel Lashmaster (Aura)', 'Iconoclast Idol (Aura)'] },
    { name: 'Cultist Mob', points: 100, models: [damned] }];
  const ready = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Iconoclast Fiefdom'], roster }).state;
  assert.throws(() => applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Iconoclast Fiefdom'],
    roster: [{ ...roster[0], enhancements: ['Cruel Lashmaster (Aura)'] }, { ...roster[1], points: 501 }] }), /500/);
  const [source, target] = ready.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 15, y: 10 };
  const move: Snapshot = { ...ready, firstPlayer: 1, active: 1, phase: 1,
    layout: layout.parse({ id: 'lashmaster', name: 'Clear', terrain: [], objectives: [] }) };
  assert.equal(commanderMoraleReroll(move, target), 'Wretched Thralls');
  assert.equal(movementCharacteristic(move, target), 12);
  assert.ok(stratagemDiscounts(move, 1, target.id, 'heroicIntervention').has('iconoclastIdol:' + source.id));
  const moved = applyAction(move, [], 1, { type: 'moveUnit', id: target.id, position: { x: 24, y: 10 } }).state;
  const movedTarget = moved.models![1];
  assert.equal(movementCharacteristic(moved, movedTarget), 12);
  assert.equal(movementCharacteristic({ ...moved, phase: 2 }, movedTarget), 10);
  assert.equal(stratagemDiscounts(moved, 1, target.id, 'heroicIntervention').size, 0);
});

test('Helhunt Lance extends War Dog auras, applies a personal Dread, and triggers Octagram after War Dog fire', () => {
  const leader = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character', 'Titanic'],
    rules: ['Taskmaster (Aura)', 'Harbingers of Dread'] };
  const abominant = { ...leader, name: 'Knight Abominant', keywords: [...leader.keywords, 'Knight Abominant'], rules: ['Harbingers of Dread'] };
  const dog = { ...knight, name: 'War Dog', keywords: ['Chaos Knights', 'War Dog'] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Helhunt Lance'],
    roster: [{ name: leader.name, models: [leader], enhancements: ['Throne Tyrannicus', 'Aspect of the Beast'] },
      { name: abominant.name, models: [abominant], enhancements: ['Octagram of Conjuration'] },
      { name: dog.name, models: [dog], enhancements: ['Hunter’s Helm'] }, { name: dog.name, models: [dog] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, ally, firstDog, secondDog, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; ally.position = { x: 10, y: 15 };
  firstDog.position = { x: 14, y: 10 }; secondDog.position = { x: 14, y: 15 }; enemy.position = { x: 20, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0',
    harbingersOfDread: { 1: { round: 1, active: ['Despair'] } } };
  assert.ok(warDogAuraApplies(command, source, 'Taskmaster'));
  assert.equal(warDogAuraApplies(command, ally, 'Taskmaster'), false);
  assert.equal(leaderAdvanceReroll(command, firstDog.id), 'Hunter’s Helm');
  assert.equal(freeChargeRerollRule(command, 1, firstDog.id), 'Hunter’s Helm');
  const empowered = applyAction(command, [], 1, { type: 'chooseDreadAspect', id: source.id, choice: 'Dominion' }).state;
  assert.ok(dreadAbilityApplies(empowered, source, 'Dominion'));
  assert.equal(dreadAbilityApplies(empowered, ally, 'Dominion'), false);
  const shared = applyAction(empowered, [], 1, { type: 'markForTimedEffect', id: source.id, rule: 'Throne Tyrannicus', target: ally.id }).state;
  assert.ok(warDogAuraApplies(shared, ally, 'Taskmaster'));
  assert.equal(warDogAuraApplies({ ...shared, round: 2 }, ally, 'Taskmaster'), false);
  const shot = applyAction({ ...shared, phase: 2 }, [], 1, { type: 'proposeShot', attacker: firstDog.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.postShotChoice?.[0]?.rule, 'Octagram of Conjuration');
  const shocked = withRecordedMatchRandom([1, 1], () => applyAction(resolved, [], 1,
    { type: 'resolvePostShotImpact', id: firstDog.id, target: '2-0' })).state;
  assert.equal(shocked.models![4].battleShocked, true);
});

test('Lords of Dread supports Objective Control, free dedication, healing, Advance and Charge, and Fights First', () => {
  const lord = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character', 'Warlord'] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Lords of Dread'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Throne Mechanicum of Skulls', 'Blade of Celerity', 'Putrid Carapace'] }] }).state;
  const [source] = roster.models!;
  source.position = { x: 10, y: 10 }; source.wounds = 15;
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0',
    layout: layout.parse({ id: 'courted', name: 'Clear', terrain: [], objectives: [{ name: 'Home', marker: source.position }] }) };
  assert.equal(boardModelProfile(command, source)?.save, 2);
  assert.equal(objectiveControlForState(command)[0].oc[1], 10);
  assert.ok(boardModelProfile(command, source)?.weapons?.[0].keywords.includes('Assault'));
  const free = objectiveStratagemPayments(command, 1, 'Claimed for the Dark Gods', '1-0')[0];
  assert.match(free.label, /Tyrannical Court/);
  const claimed = applyAction(command, [], 1, { type: 'useObjectiveStratagem', rule: 'Claimed for the Dark Gods', unit: '1-0',
    objective: 0, discount: free.discount }).state;
  assert.equal(claimed.objectiveState?.[0]?.securedControl, 5);
  const healed = withRecordedMatchRandom([5], () => applyAction(claimed, [], 1,
    { type: 'useCommandHealing', id: source.id, rule: 'Putrid Carapace' })).state;
  assert.equal(healed.models![0].wounds, 20);
  const charge: Snapshot = { ...healed, phase: 3, advances: { '1-0': { turn: cpTurn(healed), roll: 3 } } };
  assert.equal(freeChargeRerollRule(charge, 1, source.id), 'Throne Mechanicum of Skulls');
  assert.equal(canChargeAfterAdvance(charge, 1, [source]), false);
  const enabled = applyAction(charge, [], 1, { type: 'useDreadLordEnhancement', id: source.id, rule: 'Throne Mechanicum of Skulls' }).state;
  assert.ok(canChargeAfterAdvance(enabled, 1, [source]));
  const fight = applyAction({ ...enabled, phase: 4 }, [], 1, { type: 'useDreadLordEnhancement', id: source.id, rule: 'Blade of Celerity' }).state;
  assert.ok(hasModelRule(boardModelProfile(fight, source)!, 'Fights First'));
});

test('Lords of Dread offers Mirror’s tax and once-per-battle saving throw damage cancellation', () => {
  const lord = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character'] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Lords of Dread'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Mirror of Fates', 'Blessing of the Dark Master'] }] }).state;
  const gun = { ...guard, weapons: [{ ...guard.weapons![0], strength: 12, ap: -6, damage: 4 }] };
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [gun] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 16, y: 10 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, active: 2, phase: 2 };
  assert.ok(hasModelRule(boardModelProfile(shooting, source)!, 'Stealth'));
  const pending = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const save = withEvaluationSeed(685, () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(save.attackRollWindow?.rule, 'Blessing of the Dark Master', JSON.stringify(save.lastShot?.dicePools ?? save.pending));
  const cancelled = applyAction(save, [], 1, { type: 'resolveAttackRoll', choice: 'change' }).state;
  assert.equal(cancelled.models![0].wounds, source.wounds);
  assert.equal(cancelled.attackAbilityUses?.[source.id + ':Blessing of the Dark Master'], 'battle');
  const reactive: Snapshot = { ...shooting, active: 1, phase: 1, scores: { 2: { cp: 2, primary: 0, secondary: 0 } },
    pending: { type: 'transition', reaction: 2, approvals: [] } };
  const tax = applyAction(reactive, [], 2, { type: 'declareOverwatch', id: enemy.id }).state;
  assert.equal(tax.stratagemTaxWindow?.sources[0]?.name, 'Mirror of Fates');
});

test('Infernal Lance empowers a unit after a Leadership reroll and permits exactly one Surge use', () => {
  const lord: ModelProfile = { ...knight, name: 'Knight Desecrator', keywords: ['Chaos Knights', 'Vehicle', 'Character'],
    weapons: [knight.weapons![0], { ...knight.weapons![0], name: 'Claws', range: null }] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Chaos Knights', detachments: ['Infernal Lance'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Knight Diabolus', 'Blasphemous Engine', 'Fleshmetal Fusion', 'Bestial Aspect'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard,
    weapons: [{ ...guard.weapons![0], strength: 12, ap: -1 }] }] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 16, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  assert.equal(source.maxWounds, 24);
  assert.equal(boardModelProfile(command, source)?.toughness, 12);
  assert.equal(boardModelProfile(command, source)?.weapons?.[1].hit, 2);
  assert.ok(boardModelProfile(command, source)?.weapons?.[0].keywords.includes('Assault'));
  const rolling = withRecordedMatchRandom([1, 1], () => applyAction(command, [], 1,
    { type: 'advanceMaleficSurge', id: source.id, mode: 'empower' })).state;
  assert.deepEqual(rolling.maleficSurges?.['1-0']?.dice, [1, 1]);
  const failed = withRecordedMatchRandom([4], () => applyAction(rolling, [], 1,
    { type: 'advanceMaleficSurge', id: source.id, mode: 'keep' })).state;
  assert.equal(failed.maleficSurges?.['1-0']?.dice, undefined);
  assert.equal(failed.floatingDeathDamage?.wounds ?? 24 - failed.models![0].wounds, 2);
  const empowered = withRecordedMatchRandom([5, 5], () => applyAction(rolling, [], 1,
    { type: 'advanceMaleficSurge', id: source.id, mode: 'reroll' })).state;
  assert.equal(empowered.models![0].wounds, 24);
  const hunger = applyAction({ ...empowered, phase: 1 }, [], 1,
    { type: 'advanceMaleficSurge', id: source.id, mode: 'Unholy Hunger' }).state;
  assert.equal(movementCharacteristic(hunger, source), 13);
  assert.equal(advanceFor({ ...hunger, advances: { '1-0': { turn: cpTurn(hunger), roll: 5, penalty: 2 } } }, source.id), 5);
  const selection = applyAction({ ...empowered, phase: 2 }, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  assert.throws(() => applyAction({ ...selection, maleficSurges: hunger.maleficSurges }, [], 1,
    { type: 'advanceMaleficSurge', id: source.id, mode: 'Diabolic Lethal' }));
  const diabolic = applyAction(selection, [], 1, { type: 'advanceMaleficSurge', id: source.id, mode: 'Diabolic Lethal' }).state;
  assert.ok(boardModelProfile(diabolic, source)?.weapons?.[1].keywords.includes('Lance'));
  const shot = applyAction(diabolic, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([6, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.automaticWounds, 1);
  const aimed = applyAction({ ...empowered, active: 2, phase: 2 }, [], 2,
    { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const shielded = applyAction(aimed, [], 1, { type: 'advanceMaleficSurge', id: source.id, mode: 'Fortitude Invulnerable' }).state;
  assert.equal(boardModelProfile(shielded, source)?.invulnerable, 5);
  const defended = applyAction(aimed, [], 1, { type: 'advanceMaleficSurge', id: source.id, mode: 'Fortitude Feel No Pain' }).state;
  assert.equal(feelNoPainThreshold(defended, source), 6);
  const result = withRecordedMatchRandom([6, 6, 6], () => applyAction(defended, [], 1, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 3);
});

test('Virulent Vectorium secures an infected objective at Command end and projects the bearer weapon upgrades', () => {
  const lord: ModelProfile = { ...guard, name: 'Chaos Lord', keywords: ['Death Guard', 'Infantry', 'Character'],
    rules: ['Nurgle’s Gift (Aura)'], weapons: [{ ...guard.weapons![0], range: null }] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Virulent Vectorium'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Furnace of Plagues', 'Revolting Regeneration'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 20, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0,
    pending: { type: 'transition', approvals: [1], reaction: null },
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' },
      2: { reserves: [], passengers: [] } } },
    layout: layout.parse({ id: 'worldblight', name: 'Clear', terrain: [], objectives: [{ name: 'Home', marker: source.position }] }) };
  const weapon = boardModelProfile(command, source)?.weapons?.[0];
  assert.deepEqual([weapon?.attacks, weapon?.strength], [2, 5]);
  assert.ok(weapon?.keywords.includes('Devastating Wounds'));
  assert.equal(feelNoPainThreshold(command, source), 5);
  const settled = applyAction(command, [], 2, { type: 'approve' }).state;
  assert.equal(settled.objectiveState?.[0]?.securedEffect, 'worldblight');
  settled.models![0].position = { x: 35, y: 10 }; settled.models![1].position = { x: 12, y: 10 };
  assert.equal(activePlague(settled, settled.models![1]), 'Rattlejoint Ague');
  assert.equal(contagionRange({ ...command, rosterDetachments: { 1: ['Paragons of Putrescence'] } }, source), 6);
  assert.equal(contagionRange({ ...command, round: 3, rosterDetachments: { 1: ['Paragons of Putrescence'] },
    rosterStratagemEffects: { 'Blooming Pestilence:1-0': '3:1:0' } }, source), 12);
});

test('Death Guard supports a new round plague and keeps Host and Cornucophagus contagions separate', () => {
  const lord = { ...guard, name: 'Lord of Poxes', keywords: ['Death Guard', 'Infantry', 'Character', 'Lord of Poxes'], rules: ['Nurgle’s Gift (Aura)'] };
  const setup = { sideWinner: 1 as const, defender: 1 as const, ready: [] };
  const formations = { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' as const }, 2: { reserves: [], passengers: [] } };
  const artillery = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Champions of Contagion'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Cornucophagus'] }] }).state;
  const cornucophagus = artillery.models![0];
  const chosen = applyAction({ ...artillery, setup }, [], 1, { type: 'chooseDeathGuardPlague', id: cornucophagus.id,
    rule: 'Cornucophagus', plague: 'Skullsquirm Blight' }).state;
  const both = applyAction(chosen, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [bearer, enemy] = both.models!;
  bearer.position = { x: 10, y: 10 }; enemy.position = { x: 13, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0', setup: { ...setup, formations } };
  const replaced = applyAction(command, [], 1, { type: 'chooseDeathGuardPlague', rule: 'Manifold Maladies', plague: 'Scabrous Soulrot' }).state;
  assert.equal(activePlague(replaced, enemy), 'Scabrous Soulrot');
  assert.ok(hasActivePlague(replaced, enemy, 'Skullsquirm Blight'));
  assert.equal(hasActivePlague(replaced, enemy, 'Rattlejoint Ague'), false);
  const next = applyAction({ ...replaced, round: 2, phaseOpening: '2:1:0' }, [], 1, { type: 'chooseDeathGuardPlague', rule: 'Manifold Maladies' }).state;
  assert.equal(activePlague(next, enemy), 'Scabrous Soulrot');
  const host = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Paragons of Putrescence'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Host of the Hybridised Pox'] }] }).state;
  const current: Snapshot = { ...command, ...host, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0',
    models: [{ ...host.models![0], position: bearer.position }, enemy], setup: { ...setup, formations } };
  const spent = applyAction(current, [], 1, { type: 'chooseDeathGuardPlague', id: bearer.id, rule: 'Host of the Hybridised Pox', plague: 'Scabrous Soulrot' }).state;
  assert.ok(hasActivePlague(spent, enemy, 'Scabrous Soulrot'));
  assert.throws(() => applyAction({ ...spent, round: 2, phaseOpening: '2:1:0' }, [], 1,
    { type: 'chooseDeathGuardPlague', id: bearer.id, rule: 'Host of the Hybridised Pox', plague: 'Skullsquirm Blight' }));
});

test('Death Guard attack modifiers show Arch Contaminator, Daemon Weapon and Rejuvenating Swarm in dice', () => {
  const lord: ModelProfile = { ...guard, name: 'Lord of Poxes', keywords: ['Death Guard', 'Infantry', 'Character'],
    weapons: [{ ...guard.weapons![0], range: null }, { ...guard.weapons![0], strength: 6 }] };
  const one = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Virulent Vectorium'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Daemon Weapon of Nurgle', 'Arch Contaminator'] }] }).state;
  const both = applyAction(one, [], 2, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Paragons of Putrescence'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Rejuvenating Swarm'] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 12, y: 10 };
  const fight: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4,
    layout: layout.parse({ id: 'arch', name: 'Clear', terrain: [], objectives: [{ name: 'Home', marker: source.position }] }),
    objectiveState: [{ controller: 1, override: { controller: 1, actor: 1, reason: 'test' } }],
    charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const attack = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([5, 1, 5, 6], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.critical, 5);
  assert.equal(result.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Arch Contaminator');
  target.position = { x: 17, y: 10 };
  const aimed = applyAction({ ...fight, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 1 }).state;
  const shot = withRecordedMatchRandom([6, 6, 6], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.wound.threshold, 4);
});

test('Contagion Engines gains Assault and Mobile and restores a damaged engine after fighting', () => {
  const engine = { ...knight, name: 'Helbrute', keywords: ['Death Guard', 'Vehicle', 'Helbrute'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Contagion Engines'],
    roster: [{ name: engine.name, models: [engine], enhancements: ['Lancet of the Worldsore (Upgrade)', 'Parasitic Woe‑reaper (Upgrade)'] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 10, y: 10 }; source.wounds = 16; target.position = { x: 12, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4,
    charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
  const profile = boardModelProfile(state, source);
  assert.ok(profile?.keywords.includes('CONTAGION ENGINE'));
  assert.ok(profile?.keywords.includes('MOBILE'));
  assert.ok(profile?.weapons?.[0].keywords.includes('Assault'));
  state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const result = withRecordedMatchRandom([4], () => applyAction(state, [], 1, { type: 'recordFight', id: source.id, note: 'Готово' }));
  assert.equal(result.state.models![0].wounds, 18);
  assert.match(result.label, /Parasitic Woe-reaper/);
});

test('Deadly Vectors rolls once for each Afflicted unit at the start of the opponent’s Command', () => {
  const lord = { ...guard, name: 'Lord of Contagion', keywords: ['Death Guard', 'Terminator', 'Character'], rules: ['Nurgle’s Gift (Aura)'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Death Lord’s Chosen'],
    roster: [{ name: lord.name, models: [lord] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }, { name: 'Distant', models: [guard] }] }).state;
  const [source, target, distant] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 14, y: 10 }; distant.position = { x: 26, y: 10 };
  const end: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4, pending: { type: 'transition', approvals: [1], reaction: null, endTurn: true },
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' },
      2: { reserves: [], passengers: [] } } } };
  const started = withRecordedMatchRandom([2, 2, 4], () => applyAction(end, [], 2, { type: 'approve' }));
  assert.equal(started.state.phase, 0);
  assert.equal(started.state.active, 2);
  assert.match(started.label, /Deadly Vectors · Enemy/);
  assert.equal(started.state.models![1].wounds, target.wounds - 2);
  assert.equal(started.state.models![2].wounds, distant.wounds);
});

test('Terminator leadership shares Vile Vigour and the Fly King’s targeting limit while bodyguards remain', () => {
  const bodyguard = { ...guard, name: 'Deathshroud Terminator', keywords: ['Death Guard', 'Infantry', 'Terminator'] };
  const leader = { ...bodyguard, name: 'Lord of Contagion', sourceUnit: 'Lord of Contagion', keywords: [...bodyguard.keywords, 'Character'] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Death Lord’s Chosen'],
    roster: [{ name: 'Deathshroud', models: [bodyguard, leader], enhancements: ['Vile Vigour', 'Helm of The Fly King'] }] }).state;
  const [body, captain] = roster.models!;
  body.position = { x: 10, y: 10 }; captain.position = { x: 12, y: 10 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 1 };
  assert.equal(movementCharacteristic(state, body), 11);
  assert.equal(leaderAdvanceReroll(state, body.id), 'Vile Vigour');
  assert.equal(loneOperativeDistance(state, [body, captain]), 18);
  body.wounds = 0;
  assert.equal(loneOperativeDistance(state, [captain]), undefined);
});

test('Tallyband Summoners shares contagion with nearby Plague Legions and projects Fell Harvester', () => {
  const lord: ModelProfile = { ...guard, name: 'Lord of Poxes', keywords: ['Death Guard', 'Character'], rules: ['Nurgle’s Gift (Aura)'],
    weapons: [{ ...guard.weapons![0], range: null }] };
  const daemon = { ...guard, name: 'Plaguebearer', keywords: ['Plague Legions', 'Legiones Daemonica', 'Nurgle'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Tallyband Summoners'],
    roster: [{ name: lord.name, models: [lord], enhancements: ['Fell Harvester'] }, { name: 'Plaguebearers', models: [daemon] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, plague, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; plague.position = { x: 16, y: 10 }; enemy.position = { x: 20, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0,
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' },
      2: { reserves: [], passengers: [] } } } };
  assert.equal(boardModelProfile(state, source)?.weapons?.[0].attacks, 3);
  assert.equal(contagionRange(state, source), 6);
  assert.equal(activePlague(state, enemy), 'Rattlejoint Ague');
  source.position = { x: 35, y: 10 };
  assert.equal(contagionRange(state, source), 3);
  assert.equal(activePlague(state, enemy), undefined);
});

test('Flyblown Host grants Infiltrators to selected Plague Marines, with detection and wound reroll upgrades', () => {
  const marine = { ...guard, name: 'Plague Marine', keywords: ['Death Guard', 'Infantry', 'Plague Marines'], rules: ['Nurgle’s Gift (Aura)'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Flyblown Host'],
    roster: [{ name: 'Plague Marines', models: [marine], enhancements: ['Insectile Murmuration (Upgrade)', 'Plagueveil (Upgrade)'] },
      { name: 'Plague Marines', models: [marine] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const setup: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const declaration = applyAction(setup, [], 1, { type: 'declareFormation', formation: { reserves: [], passengers: [],
    plague: 'Rattlejoint Ague', flyblownMarines: [0] } }).state;
  const ready = applyAction(declaration, [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  const [source, ally, target] = ready.models!;
  assert.ok(hasInfiltrators(ready, [source]));
  assert.equal(hasInfiltrators(ready, [ally]), false);
  assert.equal(increasedDetectionRange(ready, 2, source), -3);
  source.position = { x: 10, y: 10 }; ally.position = { x: 12, y: 13 }; target.position = { x: 14, y: 10 };
  const shooting: Snapshot = { ...ready, firstPlayer: 1, active: 1, phase: 2 };
  const declared = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([6, 1, 5, 6], () => applyAction(declared, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Insectile Murmuration');
});

test('Mortarion’s Hammer selects distant units, extends Plague Wind, protects the spotter and offers free Fire Overwatch', () => {
  const caster = { ...guard, name: 'Malignant Plaguecaster', keywords: ['Death Guard', 'Character', 'Malignant Plaguecaster'],
    weapons: [{ ...guard.weapons![0], name: 'Plague Wind', range: 12 }] };
  const lord = { ...guard, name: 'Lord of Virulence', keywords: ['Death Guard', 'Character', 'Lord of Virulence'] };
  const tank = { ...guard, name: 'Plagueburst Crawler', keywords: ['Death Guard', 'Vehicle'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Mortarion’s Hammer'],
    roster: [{ name: caster.name, models: [caster], enhancements: ['Bilemaw Blight', 'Shriekworm Familiar', 'Eye of Affliction'] },
      { name: lord.name, models: [lord], enhancements: ['Tendrilous Emissions'] }, { name: tank.name, models: [tank] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Near', models: [guard] },
    { name: 'Far', models: [{ ...guard, keywords: ['Vehicle'] }] }] }).state;
  const [source, spotter, vehicle, near, far] = both.models!;
  source.position = { x: 10, y: 10 }; spotter.position = { x: 10, y: 14 }; vehicle.position = { x: 12, y: 14 };
  near.position = { x: 17, y: 8 }; far.position = { x: 29, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0',
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague', pointLimit: 2000 },
      2: { reserves: [], passengers: [] } } } };
  const choice = miasmicBombardmentOptions(command, 1);
  assert.equal(choice?.limit, 2);
  assert.deepEqual([...choice.targets.keys()], ['2-1']);
  const marked = applyAction(command, [], 1, { type: 'selectMiasmicTargets', targets: ['2-1'] }).state;
  assert.equal(activePlague(marked, far), 'Rattlejoint Ague');
  assert.equal(activePlague({ ...marked, round: 2 }, far), undefined);
  assert.equal(loneOperativeDistance(marked, [spotter]), 12);
  assert.equal(stratagemDiscounts(marked, 1, source.id, 'fireOverwatch').get('shriekworm:' + source.id)?.free, true);
  const shooting: Snapshot = { ...marked, phase: 2, layout: layout.parse({ id: 'ham', name: 'Clear', terrain: [], objectives: [] }) };
  assert.equal(boardModelProfile(shooting, source)?.weapons?.[0].range, 24);
  const pending = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: vehicle.id, target: near.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([6, 1, 5, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Tendrilous Emissions');
  const cover = [{ x: 27, y: 8 }, { x: 31, y: 8 }, { x: 31, y: 12 }, { x: 27, y: 12 }];
  const firing: Snapshot = { ...shooting, layout: layout.parse({ id: 'eye', name: 'Clear', terrain: [], objectives: [], terrainAreas: [cover] }) };
  const eyed = applyAction(firing, [], 1, { type: 'proposeShot', attacker: source.id, target: far.id, weapon: 0 }).state;
  const saved = withRecordedMatchRandom([6, 6, 6], () => applyAction(eyed, [], 2, { type: 'approve' })).state;
  assert.equal(saved.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 5);
});

test('Shamblerot reinforces with ten Poxwalkers and shares its lead bonuses and third-round ingress', () => {
  const pox = { ...guard, name: 'Poxwalker', wounds: 1, keywords: ['Death Guard', 'Infantry', 'Poxwalkers'], rules: ['Nurgle’s Gift (Aura)'] };
  const priest = { ...guard, name: 'Noxious Blightbringer', sourceUnit: 'Noxious Blightbringer', leadership: 7,
    keywords: ['Death Guard', 'Infantry', 'Character', 'Noxious Blightbringer'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Shamblerot Vectorium'],
    roster: [{ name: 'Poxwalkers', models: [pox, priest], enhancements: ['Witherbone Pipes', 'Talisman of Burgeoning', 'Lord of the Walking Pox'] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [body, leader, target] = both.models!;
  target.position = { x: 35, y: 10 };
  const setup = { sideWinner: 1 as const, defender: 1 as const, ready: [], formations: { 1: { reserves: [0], passengers: [], plague: 'Rattlejoint Ague' as const,
    pointLimit: 2000 }, 2: { reserves: [], passengers: [] } } };
  const ingress: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 1, setup };
  assert.equal(reserveIngressRound(ingress, body.id), 3);
  assert.ok(mayEnterReserveInFirstRound(ingress, body.id));
  assert.equal(boardModelProfile(ingress, body)?.oc, 2);
  assert.equal(boardModelProfile(ingress, body)?.toughness, 5);
  assert.equal(unitLeadershipCharacteristic(ingress, [body, leader]), 6);
  const end: Snapshot = { ...ingress, active: 2, phase: 4, pending: { type: 'transition', approvals: [2], reaction: null, endTurn: true } };
  const command = applyAction(end, [], 1, { type: 'approve' }).state;
  assert.equal(command.round, 2);
  assert.ok(command.setup?.formations?.[1]?.reserves.includes(1));
  const spawned = command.models?.filter(model => model.id.startsWith('1-1-')) ?? [];
  assert.equal(spawned.length, 10);
  assert.ok(spawned.every(model => model.position === null && hasModelRule(boardModelProfile(command, model)!, 'Feel No Pain 5+')));
});

test('Sorrowsyphon adds Plague Wind damage and queues only Poxwalker casualties', () => {
  const pox = { ...guard, name: 'Poxwalker', count: 3, wounds: 1, keywords: ['Death Guard', 'Infantry', 'Poxwalkers'] };
  const caster = { ...guard, name: 'Malignant Plaguecaster', sourceUnit: 'Malignant Plaguecaster',
    keywords: ['Death Guard', 'Character', 'Malignant Plaguecaster'], weapons: [{ ...guard.weapons![0], name: 'Plague Wind' }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Shamblerot Vectorium'],
    roster: [{ name: 'Poxwalkers', models: [pox, caster], enhancements: ['Sorrowsyphon'] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [a, b, c, source, target] = both.models!;
  for (const [index, model] of [a, b, c, source, target].entries()) model.position = { x: 8 + (model === target ? 12 : index), y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2 };
  assert.equal(boardModelProfile(state, source)?.weapons?.[0].damage, 2);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([1, 4], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.deepEqual(shot.callousSacrificeLoss, { unit: '1-0', count: 2, cause: 'Sorrowsyphon' });
  assert.throws(() => applyAction(shot, [], 1, { type: 'resolveCallousSacrificeLoss', id: source.id }));
  const resolved = applyAction(applyAction(shot, [], 1, { type: 'resolveCallousSacrificeLoss', id: a.id }).state, [], 1,
    { type: 'resolveCallousSacrificeLoss', id: b.id }).state;
  assert.equal(resolved.callousSacrificeLoss, undefined);
  assert.equal(resolved.models![0].wounds + resolved.models![1].wounds, 0);
});

test('Final Ingredient follows a destroyed Character and Visions extends Pestilent Fallout contagion', () => {
  const biologus: ModelProfile = { ...guard, name: 'Biologus Putrifier', keywords: ['Death Guard', 'Biologus Putrifier', 'Character'],
    weapons: [{ ...guard.weapons![0], range: null }] };
  const caster = { ...guard, name: 'Malignant Plaguecaster', keywords: ['Death Guard', 'Character', 'Malignant Plaguecaster'],
    rules: ['Pestilent Fallout'], weapons: [{ ...guard.weapons![0], name: 'Plague Wind', range: 24 }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Champions of Contagion'],
    roster: [{ name: biologus.name, models: [biologus], enhancements: ['Final Ingredient'] },
      { name: caster.name, models: [caster], enhancements: ['Visions of Virulence'] }] }).state;
  const victim = { ...guard, wounds: 1, keywords: ['Infantry', 'Character'] };
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy Character', models: [victim] },
    { name: 'Enemy Bodyguards', models: [guard] }] }).state;
  const [source, mage, target, distant] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 12, y: 10 }; mage.position = { x: 10, y: 17 }; distant.position = { x: 21, y: 17 };
  const fight: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4,
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [], plague: 'Rattlejoint Ague' },
      2: { reserves: [], passengers: [] } } },
    charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const pending = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: target.id, weapon: 0 }).state;
  const wounded = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(wounded.finalIngredient?.[1]?.source, source.id);
  const plague = applyAction(wounded, [], 1, { type: 'chooseDeathGuardPlague', id: source.id, rule: 'Final Ingredient', plague: 'Scabrous Soulrot' }).state;
  assert.equal(hasActivePlague(plague, distant, 'Scabrous Soulrot'), false);
  const shooting: Snapshot = { ...plague, round: 2, phase: 2 };
  const aimed = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: mage.id, target: distant.id, weapon: 0 }).state;
  const hit = withRecordedMatchRandom([6, 1], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0]?.rule, 'Pestilent Fallout');
  const marked = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: mage.id, target: '2-1' }).state;
  assert.equal(activePlague(marked, distant), 'Rattlejoint Ague');
  assert.ok(hasActivePlague(marked, distant, 'Scabrous Soulrot'));
});

test('Tallyband’s Knell calls a Battle-shock test and the Tome heals a successful Plague Legion', () => {
  const plaguecaster = { ...guard, name: 'Malignant Plaguecaster', keywords: ['Death Guard', 'Character', 'Malignant Plaguecaster'] };
  const greater = { ...knight, name: 'Great Unclean One', keywords: ['Plague Legions', 'Nurgle', 'Character', 'Great Unclean One'], leadership: 7 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Death Guard', detachments: ['Tallyband Summoners'],
    roster: [{ name: plaguecaster.name, models: [plaguecaster], enhancements: ['Tome of Bounteous Blessings'] },
      { name: greater.name, models: [greater], enhancements: ['Entropic Knell'] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, daemon, target] = both.models!;
  source.position = { x: 10, y: 10 }; daemon.position = { x: 13, y: 10 }; target.position = { x: 18, y: 10 };
  daemon.wounds = 8; target.wounds = 2;
  const enemyCommand: Snapshot = { ...both, firstPlayer: 1, active: 2, phase: 0 };
  const required = commandBattleShockTest(enemyCommand, 2, target.id);
  assert.equal(required?.auras.find(aura => aura.name === 'Entropic Knell')?.penalty, 1);
  const ownCommand: Snapshot = { ...enemyCommand, active: 1 };
  assert.equal(commandBattleShockTest(ownCommand, 1, daemon.id)?.leadership, 6);
  const restored = withRecordedMatchRandom([4], () => applyAction(ownCommand, [], 1,
    { type: 'rollBattleShock', id: daemon.id, dice: [3, 3] }));
  assert.equal(restored.state.models![1].wounds, 10);
  assert.match(restored.label, /Tome of Bounteous Blessings/);
});

test('Valourstrike Lance grants all friendly Knights Assault after a friendly Knight Advances', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Valourstrike Lance'],
    roster: [{ name: knight.name, models: [knight] }, { name: knight.name, models: [knight] }] }).state;
  const [, recipient] = roster.models!;
  const moving: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 1 };
  assert.equal(boardModelProfile(moving, recipient)?.weapons?.[0].keywords.includes('Assault'), false);
  const advanced = { ...moving, advances: { '1-0': { turn: cpTurn(moving), roll: 3 } } };
  assert.ok(boardModelProfile(advanced, recipient)?.weapons?.[0].keywords.includes('Assault'));
  assert.equal(boardModelProfile({ ...advanced, active: 2 }, recipient)?.weapons?.[0].keywords.includes('Assault'), false);
});

test('Valourstrike enhancements target another visible Knight and expire at their phase boundaries', () => {
  for (const [phase, rule] of [[1, 'Bearer of the Evanescent Ion'], [2, 'Bearer of the Judicant’s Helm'],
    [3, 'Bearer of the Lancer’s Sigil']] as const) {
    const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Valourstrike Lance'],
      roster: [{ name: knight.name, models: [knight], enhancements: [rule] }, { name: knight.name, models: [knight] }] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 8, y: 10 }; target.position = { x: 12, y: 10 };
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase, phaseOpening: movementPhaseKey({ round: 1, active: 1, phase }),
      pending: phase === 1 ? { type: 'transition', approvals: [], reaction: null } : null };
    const option = timedEnemyMarkOptions(state, 1, source.id).find(entry => entry.rule.rule === rule);
    assert.ok(option);
    assert.ok(option.targets.has(target.id));
    assert.equal(option.targets.has(source.id), false);
    const marked = applyAction(state, [], 1, { type: 'markForTimedEffect', id: source.id, rule, target: target.id, visible: true }).state;
    const bonus = (candidate: Snapshot) => phase === 1 ? hasModelRule(boardModelProfile(candidate, target)!, 'Stealth') :
      phase === 2 ? boardModelProfile(candidate, target)?.weapons?.[0].keywords.includes('Ignores Cover') :
        freeChargeRerollRule(candidate, 1, target.id) === rule;
    assert.ok(bonus(marked));
    assert.equal(bonus({ ...marked, phase: phase === 1 ? 1 : 4, round: phase === 1 ? 2 : 1 }), false);
  }
});

test('Throne-bonded Outriders retain their upgrade and gain Ignores Cover only while bonded', () => {
  const armiger: ModelProfile = { ...knight, name: 'Armiger Warglaive', keywords: ['Imperial Knights', 'Vehicle', 'Armiger'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Throne-bonded Outriders'],
    roster: [{ name: armiger.name, models: [armiger], enhancements: ['Gyro-optimised Actuators (Upgrade)'] }] }).state;
  const [model] = roster.models!;
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 1, phase: 0 };
  assert.ok(boardModelProfile(command, model)?.keywords.includes('MOBILE'));
  assert.equal(boardModelProfile(command, model)?.weapons?.[0].keywords.includes('Ignores Cover'), false);
  const bonded: Snapshot = { ...command, bondsmanGrants: { [model.id]: { source: '1-1-0-0', rule: 'Errant’s Duty', turn: battleTurnIndex(command) } } };
  assert.ok(boardModelProfile(bonded, model)?.weapons?.[0].keywords.includes('Ignores Cover'));
  assert.equal(boardModelProfile({ ...bonded, round: 2 }, model)?.weapons?.[0].keywords.includes('Ignores Cover'), false);
});

test('Ancestral Overbleed is available only for its Armiger’s reactive stratagems', () => {
  const armiger = { ...knight, name: 'Armiger Warglaive', keywords: ['Imperial Knights', 'Vehicle', 'Armiger'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Throne-bonded Outriders'],
    roster: [{ name: armiger.name, models: [armiger], enhancements: ['Ancestral Overbleed (Upgrade)'] }] }).state;
  const [model] = roster.models!;
  model.position = { x: 10, y: 10 };
  const opponent: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 1, phase: 1,
    pending: { type: 'transition', approvals: [], reaction: 1 } };
  assert.ok(stratagemDiscounts(opponent, 1, model.id, 'fireOverwatch').has('ancestralOverbleed:' + model.id));
  assert.ok(stratagemDiscounts(opponent, 1, model.id, 'heroicIntervention').has('ancestralOverbleed:' + model.id));
  assert.equal(stratagemDiscounts(opponent, 1, model.id, 'commandReroll').size, 0);
  const paid = applyAction(opponent, [], 1, { type: 'declareOverwatch', id: model.id, discount: 'ancestralOverbleed:' + model.id });
  assert.equal(paid.state.scores?.[1]?.cp ?? 0, 0);
  assert.match(paid.label, /Ancestral Overbleed/);
});

test('Freeblade Company and Dominus Foebreakers project their Knight defensive profiles', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Freeblade Company'],
    roster: [ { name: knight.name, models: [knight], enhancements: ['Sanctuary'] },
      { name: knight.name, models: [knight], enhancements: ['Hunter’s Eye'] }] }).state;
  const [protectedKnight, hunter] = roster.models!;
  assert.equal(feelNoPainThreshold(roster, hunter), 6);
  assert.equal(boardModelProfile(roster, protectedKnight)?.invulnerable, 5);
  assert.ok(boardModelProfile(roster, hunter)?.weapons?.[0].keywords.includes('Ignores Cover'));
  const dominus = { ...knight, name: 'Knight Castellan', keywords: ['Imperial Knights', 'Vehicle', 'Dominus'] };
  const plated = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Dominus Foebreakers'],
    roster: [{ name: dominus.name, models: [dominus], enhancements: ['Blessed Plate'] }] }).state;
  assert.equal(boardModelProfile(plated, plated.models![0])?.toughness, 12);
});

test('Freeblade Knights heal at Command start and Bringer of Justice improves melee attacks and Hit rolls', () => {
  const meleeKnight: ModelProfile = { ...knight, weapons: [{ ...knight.weapons![0], range: null }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Freeblade Company'],
    roster: [{ name: knight.name, models: [meleeKnight], enhancements: ['Bringer of Justice'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', detachments: ['Invasion Fleet'], roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 12, y: 10 }; source.wounds = 20;
  const ready: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [2],
    formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const started = withRecordedMatchRandom([6, 1], () => applyAction(ready, [], 1, { type: 'readyForFirstTurn' })).state;
  assert.equal(started.models![0].wounds, 21);
  const fight: Snapshot = { ...started, phase: 4,
    charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const declared = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([1, 1, 1], () => applyAction(declared, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.rolls.length, 3);
});

test('Imperial Knights resolve Purgation’s Hit and Wound rerolls and Pennant Sustained Hits in combat', () => {
  const cases = [
    { detachment: 'Gate Warden Lance', rule: 'Purgation’s Hand', dice: [1, 6, 1, 6, 1] },
    { detachment: 'Questoris Companions', rule: 'Pennant of Silvered Fury', dice: [6, 1, 1, 1] },
  ] as const;
  for (const { detachment, rule, dice } of cases) {
    const meleeKnight: ModelProfile = { ...knight, weapons: [{ ...knight.weapons![0], range: null }] };
    const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: [detachment],
      roster: [{ name: knight.name, models: [meleeKnight], enhancements: [rule] }] }).state;
    const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
    const [source, enemy] = both.models!;
    source.position = { x: 12, y: 10 }; enemy.position = { x: 14, y: 10 };
    const fight: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4, knightFoundations: { 1: [0, 1] },
      layout: layout.parse({ id: 'knight-melee', name: 'Clear', terrain: [], objectives: [
        { name: 'West', marker: { x: 8, y: 10 } }, { name: 'East', marker: { x: 25, y: 10 } },
      ] }), charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
    const chosen = rule === 'Pennant of Silvered Fury' ? applyAction(fight, [], 1,
      { type: 'useQuestorisEnhancement', id: source.id, rule }).state : fight;
    chosen.fightMovement = { phase: movementPhaseKey(chosen), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const declared = applyAction(chosen, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: enemy.id, weapon: 0 }).state;
    const result = withRecordedMatchRandom([...dice], () => applyAction(declared, [], 2, { type: 'approve' })).state;
    const pool = result.lastShot?.dicePools?.[0];
    if (rule === 'Purgation’s Hand') {
      assert.equal(pool?.hitRerolls[0]?.source, rule);
      assert.equal(pool?.woundRerolls[0]?.source, rule);
    } else {
      assert.equal(pool?.extraHits, 2);
    }
  }
});

test('Rain of Devastation improves the Dominus Hit threshold against a target on a terrain footprint', () => {
  const dominus = { ...knight, name: 'Knight Castellan', keywords: ['Imperial Knights', 'Vehicle', 'Dominus'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Dominus Foebreakers'],
    roster: [{ name: dominus.name, models: [dominus] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, keywords: ['Vehicle'] }] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 16, y: 10 };
  const area = [{ x: 14, y: 8 }, { x: 20, y: 8 }, { x: 20, y: 12 }, { x: 14, y: 12 }];
  function threshold(terrainAreas: typeof area[]) {
    const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2,
      layout: layout.parse({ id: 'rain', name: 'Clear', terrain: [], objectives: [], terrainAreas }) };
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.hit.threshold;
  }
  assert.equal(threshold([area]), 2);
  assert.equal(threshold([]), 3);
});

test('Archeotech Autoloaders rerolls the weapon’s Attacks die without spending CP', () => {
  const dominus: ModelProfile = { ...knight, name: 'Knight Castellan', keywords: ['Imperial Knights', 'Vehicle', 'Dominus'],
    weapons: [{ ...knight.weapons![0], attacks: 'D6' }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Dominus Foebreakers'],
    roster: [{ name: dominus.name, models: [dominus], enhancements: ['Archeotech Autoloaders'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 16, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2 };
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const rolled = withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.attackRollWindow?.rule, 'Archeotech Autoloaders');
  assert.equal(rolled.attackRollWindow?.stage, 'attacks');
  const resolved = withRecordedMatchRandom([3, 1, 1, 1], () => applyAction(rolled, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })).state;
  const pool = resolved.lastShot?.dicePools?.[0];
  assert.equal(pool?.attackDice[0]?.rerolls?.[0]?.source, 'Archeotech Autoloaders');
  assert.equal(pool?.hit.rolls.length, pool?.attackCounts[0]);
  assert.equal(resolved.scores?.[1]?.cp ?? 0, state.scores?.[1]?.cp ?? 0);
});

test('Spearhead-at-Arms grants Bondsman to three targets and loses the teaching when only one remains', () => {
  const sourceProfile = { ...knight, name: 'Knight Errant', rules: ['Errant’s Duty'] };
  const armiger: ModelProfile = { ...knight, name: 'Armiger Warglaive', keywords: ['Imperial Knights', 'Vehicle', 'Armiger'],
    weapons: [{ ...knight.weapons![0], range: null }] };
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Spearhead-at-Arms'],
    roster: [{ name: sourceProfile.name, models: [sourceProfile], enhancements: ['Mentor’s Pride', 'Fables of Nightmare', 'Martial Tuition', 'Tales of Heroism'] },
      ...Array.from({ length: 3 }, () => ({ name: armiger.name, models: [armiger] }))], }).state;
  const [source, a, b, c] = roster.models!;
  for (const [index, member] of roster.models!.entries()) member.position = { x: 10 + index * 4, y: 10 };
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0 };
  assert.equal(bondsmanOptions(command, 1, source.id)?.max, 3);
  const assigned = applyAction(command, [], 1, { type: 'assignBondsman', id: source.id, target: a.id, additionalTargets: [b.id, c.id] }).state;
  assert.equal(Object.keys(assigned.bondsmanGrants ?? {}).length, 3);
  assert.ok(spearheadTeaching(assigned, a.id, 'Mentor’s Pride'));
  assert.ok(boardModelProfile(assigned, a)?.weapons?.[0].keywords.includes('Precision'));
  assert.equal(stratagemDiscounts(assigned, 1, a.id, 'counteroffensive').get('martialTuition:' + source.id)?.free, true);
  const rivalRoster = applyAction(initial, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const rival = rivalRoster.models![0];
  rival.position = { x: 14, y: 12 };
  const fight: Snapshot = { ...assigned, phase: 4, active: 2, models: [...assigned.models!, rival],
    armies: { ...assigned.armies, 2: rivalRoster.armies![2] } };
  fight.fighting = { phase: movementPhaseKey(fight), used: ['2-0'] };
  const paid = applyAction(fight, [], 1, { type: 'resolveCounteroffensive', id: a.id, discount: 'martialTuition:' + source.id });
  assert.equal(paid.state.scores?.[1]?.cp ?? 0, 0);
  assert.equal(paid.state.fightActivation?.unit, '1-1');
  assert.match(paid.label, /Martial Tuition/);
  const combat: Snapshot = { ...fight, active: 1, fighting: undefined,
    charges: { '1-1': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [a.id] } } };
  const fightPhase = movementPhaseKey(combat);
  combat.fightStances = { '2-0': { mode: 'hitPenalty', phase: fightPhase } };
  combat.fightMovement = { phase: fightPhase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const declared = applyAction(combat, [], 1, { type: 'proposeShot', mode: 'melee', attacker: a.id, target: rival.id, weapon: 0 }).state;
  const rolled = withRecordedMatchRandom([2], () => applyAction(declared, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.lastShot?.dicePools?.[0]?.hit.threshold, 3);
  assigned.models!.find(model => model.id === b.id)!.wounds = 0;
  assigned.models!.find(model => model.id === c.id)!.wounds = 0;
  assert.equal(!!spearheadTeaching(assigned, a.id, 'Mentor’s Pride'), false);
  assert.equal(boardModelProfile(assigned, a)?.weapons?.[0].keywords.includes('Precision'), false);
});

test('Questoris Companions retains a completed Quality and offers a winning Knight’s shooting enhancement', () => {
  const profile = { ...knight, rules: ['Code Chivalric'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questoris Companions'],
    roster: [{ name: knight.name, models: [profile], enhancements: ['Wyrmslayer Divination'] }] }).state;
  const [source] = roster.models!;
  source.position = { x: 10, y: 10 };
  const round = 2;
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0, round,
    layout: layout.parse({ id: 'questoris', name: 'Clear', terrain: [], objectives: [] }),
    phaseOpening: movementPhaseKey({ round, active: 1, phase: 0 }),
    chivalricOaths: { 1: { deed: 'realm', quality: 'valour', honoured: true } } };
  const sworn = applyAction(command, [], 1, { type: 'selectChivalricOath', deed: 'tally', quality: 'challenge' }).state;
  assert.ok(sworn.chivalricOaths?.[1]?.additional);
  assert.ok(hasChivalricQuality(sworn, source, 'valour'));
  const selection = applyAction({ ...sworn, phase: 2 }, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  assert.ok(questorisEnhancementOptions(selection, 1, source.id).some(option => option.rule === 'Wyrmslayer Divination'));
  const used = applyAction(selection, [], 1, { type: 'useQuestorisEnhancement', id: source.id, rule: 'Wyrmslayer Divination' }).state;
  assert.ok(used.questorisExpended?.includes(source.id + ':Wyrmslayer Divination'));
  assert.deepEqual(questorisEnhancementOptions(used, 1, source.id), []);
  const oath = used.chivalricOaths![1]!;
  oath.destroyed = { '2-0': round, '2-1': round, '2-2': round };
  const completed = { ...used, active: 2 as const };
  const cp = completed.scores?.[1]?.cp ?? 0;
  assert.deepEqual(finishChivalricTurn(completed), []);
  assert.match(finishChivalricRound(completed)[0], /Honoured.*\+1 CP/);
  assert.equal(completed.scores?.[1]?.cp, cp + 1);
  assert.deepEqual(completed.questorisExpended, []);
  assert.deepEqual(finishChivalricRound(completed), []);
});

test('Crushing Condemnation offers only visible unengaged targets and rolls six 4+ for mortal wounds', () => {
  const meleeKnight: ModelProfile = { ...knight, weapons: [{ ...knight.weapons![0], range: null }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questoris Companions'],
    roster: [{ name: knight.name, models: [meleeKnight], enhancements: ['Crushing Condemnation'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [
    { name: 'Engaged', models: [{ ...guard, wounds: 1 }] }, { name: 'Exposed', models: [{ ...guard, wounds: 5 }] },
    { name: 'Distant', models: [guard] },
  ] }).state;
  const [source, inFight, exposed, distant] = both.models!;
  source.position = { x: 10, y: 10 }; inFight.position = { x: 12, y: 10 };
  exposed.position = { x: 18, y: 14 }; distant.position = { x: 28, y: 14 };
  const phase: Snapshot = { ...both, layout: layout.parse({ id: 'condemnation', name: 'Clear', terrain: [], objectives: [] }),
    firstPlayer: 1, active: 1, phase: 4,
    charges: { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [source.id] } } };
  phase.fightMovement = { phase: movementPhaseKey(phase), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  assert.deepEqual(questorisEnhancementOptions(phase, 1, source.id), []);
  const declared = applyAction(phase, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: inFight.id, weapon: 0 }).state;
  const state = withRecordedMatchRandom([6, 6, 1], () => applyAction(declared, [], 2, { type: 'approve' })).state;
  assert.equal(state.questorisCrushing?.source, source.id);
  assert.deepEqual([...questorisEnhancementOptions(state, 1, source.id)[0].targets.keys()], ['2-1']);
  const result = withRecordedMatchRandom([1, 2, 3, 4, 5, 6], () => applyAction(state, [], 1,
    { type: 'useQuestorisEnhancement', id: source.id, rule: 'Crushing Condemnation', target: '2-1' }));
  assert.match(result.label, /1, 2, 3, 4, 5, 6.*3$/);
  assert.equal(result.state.floatingDeathDamage?.wounds ?? (exposed.wounds - result.state.models![2].wounds), 3);
  assert.equal(result.state.questorisCrushing, undefined);
});

test('Herald of Triumph opens after placing the charge and applies a Battle-shock penalty', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questoris Companions'],
    roster: [{ name: knight.name, models: [knight], enhancements: ['Herald of Triumph'] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 18, y: 10 };
  const state: Snapshot = { ...both, layout: layout.parse({ id: 'herald', name: 'Clear', terrain: [], objectives: [] }),
    firstPlayer: 1, active: 1, phase: 3 };
  const charge = withRecordedMatchRandom([5, 5], () => applyAction(state, [], 1,
    { type: 'rollCharge', id: source.id, targets: ['2-0'] })).state;
  assert.deepEqual(questorisEnhancementOptions(charge, 1, source.id), []);
  const completed = applyAction(charge, [], 1, { type: 'moveUnit', id: source.id, position: { x: 16, y: 10 } }).state;
  assert.deepEqual([...questorisEnhancementOptions(completed, 1, source.id)[0].targets.keys()], ['2-0']);
  const shocked = withRecordedMatchRandom([3, 4], () => applyAction(completed, [], 1,
    { type: 'useQuestorisEnhancement', id: source.id, rule: 'Herald of Triumph' }));
  assert.equal(shocked.state.models![1].battleShocked, true);
  assert.ok(shocked.state.questorisExpended?.includes(source.id + ':Herald of Triumph'));
});

test('Gate Warden Lance marks two foundations and permits a free Crushing Impact on its defensive line', () => {
  const field = layout.parse({ id: 'gate', name: 'Clear', terrain: [], objectives: [
    { name: 'West', marker: { x: 8, y: 10 } }, { name: 'East', marker: { x: 25, y: 10 } },
  ] });
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Gate Warden Lance'],
    roster: [{ name: knight.name, models: [knight], enhancements: ['Vengeful Tread', 'Augury Halo'] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 12, y: 10 }; enemy.position = { x: 14, y: 10 };
  const marked = applyAction({ ...both, firstPlayer: 1, active: 1, phase: 0, layout: field }, [], 1,
    { type: 'chooseKnightFoundations', objectives: [0, 1] }).state;
  assert.deepEqual(marked.knightFoundations?.[1], [0, 1]);
  const line = knightDefensiveLine(marked, 1);
  assert.ok(onKnightDefensiveLine(source, line));
  assert.equal(onKnightDefensiveLine({ ...source, position: { x: 12, y: 15 } }, line), false);
  assert.ok(boardModelProfile(marked, source)?.weapons?.[0].keywords.includes('Ignores Cover'));
  assert.equal(boardModelProfile(marked, { ...source, position: { x: 12, y: 15 } })?.weapons?.[0].keywords.includes('Ignores Cover'), false);
  const charge: Snapshot = { ...marked, phase: 3, crushingImpactWindow: '1-0' };
  assert.ok(crushingImpactOptions(charge, 1, source.id)?.free);
});

test('Acquisitor-at-Arms lends the bearer OC to its bonded Armiger while no enemy is on the line', () => {
  const armiger = { ...knight, name: 'Armiger Warglaive', keywords: ['Imperial Knights', 'Vehicle', 'Armiger'], oc: 6 };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Gate Warden Lance'],
    roster: [{ name: knight.name, models: [knight], enhancements: ['Acquisitor-at-Arms'] }, { name: armiger.name, models: [armiger] }] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, friend, enemy] = both.models!;
  source.position = { x: 15, y: 10 }; friend.position = { x: 15, y: 18 }; enemy.position = { x: 24, y: 15 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, knightFoundations: { 1: [0, 1] },
    layout: layout.parse({ id: 'acquisitor', name: 'Clear', terrain: [], objectives: [
      { name: 'West', marker: { x: 8, y: 10 } }, { name: 'East', marker: { x: 25, y: 10 } }, { name: 'South', marker: friend.position },
    ] }) };
  const bonded: Snapshot = { ...command, bondsmanGrants: { [friend.id]: { source: source.id, rule: 'Errant’s Duty', turn: battleTurnIndex(command) } } };
  assert.equal(objectiveControlForState(bonded)[2].oc[1], 14);
  enemy.position = { x: 24, y: 10 };
  assert.equal(objectiveControlForState(bonded)[2].oc[1], 6);
});

test('Questor Forgepact validates Mechanicus allies and applies the Knight aura only within range', () => {
  const ranger = { ...guard, name: 'Skitarii Ranger', keywords: ['Adeptus Mechanicus', 'Infantry', 'Skitarii Rangers'] };
  const allied = { name: 'Skitarii Rangers', points: 90, models: [ranger] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questor Forgepact'],
    roster: [{ name: knight.name, models: [knight], enhancements: ['Knight of the Opus Machina (Aura)'] }, allied] }).state;
  const [source, skitarii] = own.models!;
  source.position = { x: 10, y: 10 }; skitarii.position = { x: 12, y: 10 };
  assert.ok(questorForgepactAura(own, skitarii, false));
  assert.ok(questorForgepactAura(own, skitarii, true));
  skitarii.position = { x: 24, y: 10 };
  assert.equal(questorForgepactAura(own, skitarii, false), undefined);
  assert.throws(() => applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questor Forgepact'],
    roster: [{ name: knight.name, models: [knight] }, { ...allied, points: 501 }] }));
});

test('Magos Questoris adds two wounds to a Sacristan Pledge repair', () => {
  const priest = { ...guard, name: 'Tech-Priest Dominus', keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Character'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Imperial Knights', detachments: ['Questor Forgepact'],
    roster: [{ name: knight.name, models: [knight] },
      { name: priest.name, points: 70, models: [priest], enhancements: ['Magos Questoris'] }] }).state;
  const [target, source] = roster.models!;
  target.position = { x: 10, y: 10 }; source.position = { x: 12, y: 10 };
  target.wounds = 10;
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0 };
  const repaired = withRecordedMatchRandom([4], () => applyAction(command, [], 1,
    { type: 'repairModel', id: source.id, target: target.id }));
  assert.equal(repaired.state.models![0].wounds, 14);
  assert.match(repaired.label, /Magos Questoris/);
  assert.throws(() => applyAction(repaired.state, [], 1, { type: 'repairModel', id: source.id, target: target.id }));
});

test('Designation Force marks multiple visible enemy units permanently and applies the two eligible formation upgrades', () => {
  const sentinel = { ...guard, keywords: ['Astra Militarum', 'Scout Sentinel', 'Vehicle'] };
  const platoon = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Platoon', 'Smoke'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Designation Force'], roster: [
    { name: 'Scout Sentinels', models: [sentinel], enhancements: ['Long-range Scout (Upgrade)'] },
    { name: 'Scouts', models: [platoon], enhancements: ['Recon Star (Upgrade)'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }, { name: 'Enemy 2', models: [guard] }] }).state;
  const [source, reserve, a, b] = both.models!;
  source.position = { x: 10, y: 10 }; a.position = { x: 16, y: 10 }; b.position = { x: 16, y: 14 };
  assert.ok(hasInfiltrators(both, [source]));
  assert.ok(mayEnterReserveInFirstRound({ ...both, firstPlayer: 1, phase: 1 }, reserve.id));
  const open: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1 };
  const first = applyAction(open, [], 1, { type: 'markForTimedEffect', id: source.id, rule: 'Signal Flares', target: '2-0', visible: true }).state;
  assert.equal(increasedDetectionRange({ ...first, phase: 1, round: 2 }, 1, a), 3);
  const last = applyAction({ ...first, round: 2 }, [], 1, { type: 'markForTimedEffect', id: source.id, rule: 'Signal Flares', target: '2-1', visible: true }).state;
  assert.deepEqual(last.designatedUnits, ['2-0', '2-1']);
  assert.equal(increasedDetectionRange(last, 1, b), 3);
});

test('Abhuman Auxiliaries grants Take Aim and an Abhuman order to Commissars and applies both upgrades', () => {
  const commissar: ModelProfile = { ...guard, name: 'Commissar', keywords: ['Astra Militarum', 'Commissar', 'Officer', 'Infantry', 'Character'],
    officerOrders: { limit: 1, range: 6, targets: ['Regiment'], allowed: ['Duty and Honour!'] } };
  const ratlings: ModelProfile = { ...guard, name: 'Ratling', keywords: ['Astra Militarum', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Abhuman Auxiliaries'], roster: [
    { name: commissar.name, models: [commissar], enhancements: ['Exemplar of Duty (Upgrade)'] },
    { name: 'Ratlings', models: [ratlings], enhancements: ['Sharp Eyes (Upgrade)'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, sniper, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; sniper.position = { x: 12, y: 10 }; enemy.position = { x: 20, y: 10 };
  assert.equal(feelNoPainThreshold(both, source), 4);
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  const order = guardOrderOptions(state, 1, source.id);
  assert.ok(order?.orderNames.includes('Take Aim!'));
  assert.ok(order?.targets.some(target => target.id === '1-1'));
  const commanded = applyAction(state, [], 1, { type: 'issueGuardOrder', id: source.id, order: 'Take Aim!', target: '1-1' }).state;
  assert.equal(commanded.guardOrders?.['1-1']?.[0], 'Take Aim!');
  assert.equal(guardOrderOptions(commanded, 1, source.id)?.targets.some(target => target.id === '1-1') ?? false, false);
  const aim = applyAction({ ...commanded, phase: 2 }, [], 1, { type: 'selectShootingUnit', id: sniper.id }).state;
  assert.equal(increasedDetectionRange(aim, 1, enemy), 6);
  const finish = applyAction(aim, [], 1, { type: 'selectShootingUnit', id: sniper.id, finish: true }).state;
  assert.equal(increasedDetectionRange(finish, 1, enemy), 0);
});

test('Combined Arms applies Born Soldiers, Drill Commander and Death Mask and grants both kinds of extra Orders', () => {
  const soldier: ModelProfile = { ...guard, name: 'Soldier', keywords: ['Astra Militarum', 'Infantry', 'Regiment'], oc: 2 };
  const officer: ModelProfile = { ...soldier, name: 'Officer', sourceUnit: 'Officer', keywords: [...soldier.keywords, 'Officer', 'Character'],
    officerOrders: { limit: 1, range: 6, targets: ['Regiment'] } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Combined Arms'], roster: [
    { name: 'Platoon', models: [soldier, officer], enhancements: ['Death Mask of Ollanius', 'Drill Commander', 'Grand Strategist', 'Reactive Command'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 5 }] },
    { name: 'Carrier', models: [{ ...guard, keywords: ['Vehicle', 'Transport'], transport: { accepts: ['Infantry'], capacity: 6 } }] },
    { name: 'Passengers', models: [guard] },
  ] }).state;
  const [source, commander, enemy, carrier, passenger] = both.models!;
  source.position = { x: 10, y: 10 }; commander.position = { x: 12, y: 10 }; enemy.position = { x: 20, y: 10 };
  carrier.position = { x: 15, y: 15 };
  const command: Snapshot = { ...both, firstPlayer: 1, phase: 0, active: 1,
    layout: layout.parse({ id: 'born-soldiers', name: 'Clear', terrain: [], objectives: [{ name: 'Control', marker: source.position }] }) };
  assert.equal(guardOrderOptions(command, 1, commander.id)?.available, 2);
  const shocked = { ...command, models: command.models!.map(model => model.owner === 1 ? { ...model, battleShocked: true } : model) };
  assert.equal(objectiveControlForState(shocked)[0].oc[1], 2);
  const shooting: Snapshot = { ...command, phase: 2 };
  const declaration = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([5, 5], () => applyAction(declaration, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.automaticWounds, 1);
  const enemyMove: Snapshot = { ...command, active: 2, phase: 1,
    setup: { sideWinner: 1, ready: [], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [{ unit: 2, transport: carrier.id }] },
    } } };
  const arrival = applyAction(enemyMove, [], 2, { type: 'arriveUnit', id: passenger.id,
    placements: [{ id: passenger.id, position: { x: 15, y: 17 } }] }).state;
  assert.equal(arrival.guardReactiveOrders?.[0], commander.id);
  const orders = applyAction(arrival, [], 1, { type: 'issueGuardOrder', id: commander.id, source: 'reactiveCommand',
    order: 'Take Aim!', target: '1-0' }).state;
  assert.deepEqual(orders.guardOrders?.['1-0'], ['Take Aim!']);
  assert.equal(orders.guardOrderUses?.[commander.id], undefined);
});

test('Grizzled Company adds the printed Orders, extends their range and rerolls the ordered unit’s Hit rolls of one', () => {
  const infantry: ModelProfile = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Regiment'] };
  const officer: ModelProfile = { ...infantry, name: 'Commissar', keywords: [...infantry.keywords, 'Officer', 'Commissar', 'Character'],
    officerOrders: { limit: 1, range: 6, targets: ['Regiment'] } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Grizzled Company'], roster: [
    { name: 'Commissar', models: [officer], enhancements: ['Aquilan Eye', 'Spec Ops Veteran', 'Laud Hailer', 'Abhuman Detail'] },
    { name: 'Bullgryn Squad', models: [{ ...infantry, keywords: ['Astra Militarum', 'Infantry', 'Ogryn'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 20, y: 10 }; enemy.position = { x: 27, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  const orders = guardOrderOptions(state, 1, source.id);
  assert.equal(orders?.available, 2);
  assert.ok(orders?.orderNames.some(order => String(order) === 'Move to the Shadows'));
  assert.ok(orders?.targets.some(option => option.id === '1-1'));
  const ordered = applyAction(state, [], 1, { type: 'issueGuardOrder', id: source.id, order: 'Target Weak Spot', target: '1-1' }).state;
  const shot = applyAction({ ...ordered, phase: 2 }, [], 1, { type: 'proposeShot', attacker: target.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([1, 4, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Ruthless Discipline');
  assert.equal(fired.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
});

test('Bridgehead Strike buffs Scions and arrivals, and Bombast issues a shared Order using a single allowance', () => {
  const scions: ModelProfile = { ...guard, keywords: ['Astra Militarum', 'Militarum Tempestus', 'Tempestus Scions', 'Infantry', 'Regiment'] };
  const officer: ModelProfile = { ...scions, name: 'Tempestor Prime', keywords: [...scions.keywords, 'Officer', 'Character', 'Warlord'],
    masterVox: true, officerOrders: { limit: 1, range: 6, targets: ['Regiment'] } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Bridgehead Strike'], roster: [
    { name: officer.name, models: [officer], enhancements: ['Bombast-class Vox-array', 'Priority Drop Beacon'] },
    ...Array.from({ length: 3 }, () => ({ name: 'Tempestus Scions', models: [scions] })),
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, a, b, c, enemy] = both.models!;
  [source, a, b, c, enemy].forEach((model, index) => { model.position = { x: 10 + index * 3, y: 10 }; });
  enemy.position = { x: 25, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  const profile = boardModelProfile(state, a);
  assert.ok(profile && hasModelRule(profile, 'Battleline'));
  assert.equal(profile.oc, 2);
  const point = layout.parse({ id: 'scion-control', name: 'Clear', terrain: [], objectives: [{ name: 'Control', marker: b.position }] });
  assert.ok(objectiveControlForState({ ...state, layout: point })[0].oc[1] >= 2);
  assert.ok(mayEnterReserveInFirstRound({ ...state, phase: 1 }, source.id));
  const ordered = applyAction(state, [], 1, { type: 'issueGuardOrder', id: source.id, order: 'Take Aim!', target: '1-1',
    additionalTargets: ['1-2', '1-3'] }).state;
  assert.deepEqual(Object.keys(ordered.guardOrders ?? {}).sort(), ['1-1', '1-2', '1-3']);
  assert.equal(ordered.guardOrderUses?.[source.id]?.count, 1);
  const arrived: Snapshot = { ...state, phase: 2, arrivals: { '1-1': { method: 'reserve', active: 1, round: 1 } } };
  const shot = applyAction(arrived, [], 1, { type: 'proposeShot', attacker: a.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([4, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.hit.threshold, 2);
});

test('Mechanised Assault disembarks an enhanced Officer after Advance, secures from the carrier and applies shooting effects', () => {
  const infantry = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Officer', 'Character'] };
  const engine = { ...guard, keywords: ['Astra Militarum', 'Tech-Priest Enginseer', 'Character'] };
  const transport = { ...guard, keywords: ['Astra Militarum', 'Vehicle', 'Transport'],
    weapons: guard.weapons?.map(weapon => ({ ...weapon, keywords: ['Assault'] })),
    transport: { accepts: ['Infantry'], capacity: 6 } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Mechanised Assault'], roster: [
    { name: 'Officer', models: [infantry], enhancements: ['Vanguard Honours', 'Bold Leadership', 'Smoke Grenades'] },
    { name: 'Enginseer', models: [engine], enhancements: ['Sacred Unguents'] },
    { name: 'Carrier', models: [transport] },
    { name: 'Unenhanced', models: [infantry] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 5 }] },
  ] }).state;
  const [officer, enginseer, carrier, unenhanced, enemy] = both.models!;
  enginseer.position = { x: 10, y: 7 }; carrier.position = { x: 10, y: 10 }; enemy.position = { x: 23, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, phase: 0, active: 1,
    layout: layout.parse({ id: 'armoured-fist', name: 'Clear', terrain: [], objectives: [{ name: 'Control', marker: carrier.position }] }),
    setup: { sideWinner: 1, ready: [], formations: {
      1: { reserves: [], passengers: [{ unit: 0, transport: carrier.id }, { unit: 3, transport: carrier.id }] },
      2: { reserves: [], passengers: [] },
    } }, pending: { type: 'transition', reaction: null, approvals: [1] } };
  const movement = applyAction(command, [], 2, { type: 'approve' }).state;
  assert.equal(movement.objectiveState?.[0]?.securedEffect, 'bold-leadership');
  movement.advances = { '1-2': { turn: cpTurn(movement), roll: 3 } };
  movement.models![2].movementUsed = { phase: movementPhaseKey(movement), distance: 4 };
  const place = (id: string) => ({ type: 'arriveUnit' as const, id, placements: [{ id, position: { x: 12, y: 12 } }] });
  assert.throws(() => applyAction(movement, [], 1, place(unenhanced.id)), /Advance/);
  const arrived = applyAction(movement, [], 1, place(officer.id));
  assert.match(arrived.label, /Vanguard Honours/);
  assert.equal(arrived.state.arrivals?.['1-0']?.rapid, true);
  assert.equal(arrived.state.models?.[0].movedOnTurn, cpTurn(arrived.state));
  const shooting: Snapshot = { ...arrived.state, phase: 2, phaseOpening: '1:1:2' };
  assert.equal(timedEnemyMarkOptions(shooting, 1, enginseer.id).find(option => option.rule.rule === 'Sacred Unguents')?.targets.get('1-2'), 'Carrier');
  const marked = applyAction(shooting, [], 1, { type: 'markForTimedEffect', id: enginseer.id, rule: 'Sacred Unguents', target: '1-2' }).state;
  const shot = applyAction(marked, [], 1, { type: 'proposeShot', attacker: carrier.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([1, 4, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Sacred Unguents');
  const passengerShot = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: officer.id, target: enemy.id, weapon: 0 }).state;
  const passengerFired = withRecordedMatchRandom([4, 3, 6], () => applyAction(passengerShot, [], 2, { type: 'approve' })).state;
  assert.equal(passengerFired.lastShot?.dicePools?.[0]?.wound?.threshold, 3);
  const enemyShot = applyAction({ ...shooting, active: 2 }, [], 2,
    { type: 'proposeShot', attacker: enemy.id, target: officer.id, weapon: 0 }).state;
  const enemyFired = withRecordedMatchRandom([4, 4, 6], () => applyAction(enemyShot, [], 1, { type: 'approve' })).state;
  assert.equal(enemyFired.lastShot?.dicePools?.[0]?.hit.threshold, 4);
  assert.equal(enemyFired.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 3);
});

test('Recon Element allows bearer Scouts and resolves Scare Gas and Tripwires during the enemy turn', () => {
  const scout = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Officer', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Recon Element'], roster: [
    { name: 'Recon Officer', models: [scout], enhancements: ['Survival Gear', 'Scare Gas Grenades', 'Tripwires', 'Guerrilla Honours'] },
    { name: 'Titanic', models: [{ ...guard, keywords: ['Astra Militarum', 'Vehicle', 'Titanic'] }] },
    { name: 'Recon Soldiers', models: [{ ...guard, keywords: ['Astra Militarum', 'Infantry'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, titanic, soldiers, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; titanic.position = { x: 10, y: 22 }; enemy.position = { x: 18, y: 10 };
  soldiers.position = { x: 13, y: 13 };
  const deployment: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [],
    formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } },
    redeployment: { next: 1, passes: 0 } } };
  assert.deepEqual(datasheetRedeployOptions(deployment, 1).find(option => option.rule.name === 'Guerrilla Honours')?.targets, ['1-2']);
  const state: Snapshot = { ...both, firstPlayer: 1, active: 2, phase: 1, phaseOpening: '1:2:1' };
  assert.equal(hasModelRule(boardModelProfile(state, source)!, 'Stealth'), false);
  assert.equal(hasModelRule(boardModelProfile(state, titanic)!, 'Stealth'), false);
  assert.equal(scoutRange({ ...state, preBattle: { next: 1, passes: 0 } }, 1, [source]), 6);
  const marked = withRecordedMatchRandom([1, 1], () => applyAction(state, [], 1,
    { type: 'markForTimedEffect', id: source.id, rule: 'Scare Gas Grenades', target: '2-0' })).state;
  assert.ok(marked.models?.find(model => model.id === enemy.id)?.battleShocked);
  assert.equal(timedEnemyMarkOptions({ ...marked, phase: 2, phaseOpening: '1:2:2' }, 1, source.id).length, 0);
  const move = withRecordedMatchRandom([5], () => applyAction(state, [], 2,
    { type: 'placeModel', id: enemy.id, position: { x: 16, y: 10 } }));
  assert.match(move.label, /Tripwires/);
  assert.ok(move.state.tripwires?.['2-0']);
});

test('Steel Hammer grants command, applies Engine Speaker, allows the Assault Hatches charge and resolves Blast and damage rerolls', () => {
  const tank = { ...guard, name: 'Titan', keywords: ['Astra Militarum', 'Titanic', 'Vehicle', 'Transport', 'Character'],
    weapons: guard.weapons?.map(weapon => ({ ...weapon, damage: 'D6' as const, keywords: ['Blast'] })),
    transport: { accepts: ['Infantry'], capacity: 6 } };
  const engine = { ...guard, keywords: ['Astra Militarum', 'Tech-Priest Enginseer', 'Character'], rules: ['Omnissiah’s Blessing'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Steel Hammer'], roster: [
    { name: tank.name, models: [tank], enhancements: ['Battalion Commander', 'Assault Hatches', 'Titan Killer'] },
    { name: 'Enginseer', models: [engine], enhancements: ['Engine Speaker'] },
    { name: 'Passenger', models: [guard] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 8, save: 6 }] },
  ] }).state;
  const [carrier, engineer, passenger, enemy] = both.models!;
  carrier.position = { x: 10, y: 10 }; engineer.position = { x: 10, y: 7 }; enemy.position = { x: 18, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  assert.equal(guardOrderOptions(command, 1, carrier.id)?.available, 2);
  const repaired = applyAction(command, [], 1, { type: 'repairModel', id: engineer.id, target: carrier.id }).state;
  assert.equal(movementCharacteristic(repaired, carrier), carrier.movement + 3);
  const movement: Snapshot = { ...repaired, phase: 1, setup: { sideWinner: 1, ready: [], formations: {
    1: { reserves: [], passengers: [{ unit: 2, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
  } } };
  movement.models![0].movementUsed = { phase: movementPhaseKey(movement), distance: 4 };
  const arrived = applyAction(movement, [], 1, { type: 'arriveUnit', id: passenger.id,
    placements: [{ id: passenger.id, position: { x: 12, y: 10 } }] }).state;
  assert.equal(arrived.arrivals?.['1-2']?.transportCharge, 'Assault Hatches');
  arrived.models![3].position = { x: 7.5, y: 10 };
  const shot = applyAction({ ...arrived, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: carrier.id, target: enemy.id, weapon: 0 }).state;
  const rolled = withEvaluationSeed(290, () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.attackRollWindow?.rule, 'Titan Killer', JSON.stringify(rolled.lastShot?.dicePools ?? rolled.pending));
  assert.equal(rolled.attackRollWindow?.stage, 'damage');
  const rerolled = withRecordedMatchRandom([5], () => applyAction(rolled, [], 1,
    { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })).state;
  assert.equal(rerolled.lastShot?.dicePools?.[0]?.hit.threshold, 3);
  assert.equal(rerolled.lastShot?.dicePools?.[0]?.damageDice[0]?.rerolls?.[0]?.source, 'Titan Killer');
});

test('Armoured Infantry orders a Squadron, copies an Officer order and embarks at the end of the enemy Fight phase', () => {
  const officer: ModelProfile = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Officer', 'Character', 'Regiment'],
    officerOrders: { limit: 2, range: 6, targets: ['Regiment'] } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Armoured Infantry'], roster: [
    { name: 'Officer', models: [officer], enhancements: ['Grand Strategist', 'Exemplary Officer', 'Master Manoeuvrist'] },
    { name: 'Sentinel', models: [{ ...guard, keywords: ['Astra Militarum', 'Vehicle', 'Squadron', 'Armoured Skirmisher'] }] },
    { name: 'Platoon', models: [{ ...guard, keywords: ['Astra Militarum', 'Infantry', 'Regiment', 'Platoon'] }] },
    { name: 'Enginseer', models: [{ ...guard, keywords: ['Astra Militarum', 'Tech-Priest Enginseer', 'Character'] }],
      enhancements: ['Omnissian Unguents (Aura)'] },
    { name: 'Carrier', models: [{ ...guard, keywords: ['Astra Militarum', 'Vehicle', 'Transport'],
      transport: { accepts: ['Infantry'], capacity: 6 } }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, sentinel, platoon, engineer, carrier, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; platoon.position = { x: 12.5, y: 10 };
  sentinel.position = { x: 13, y: 13 }; engineer.position = { x: 13, y: 16 };
  carrier.position = { x: 10, y: 13 }; enemy.position = { x: 20, y: 13 };
  const setup: NonNullable<Snapshot['setup']> = { sideWinner: 1, defender: 1, ready: [],
    formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } },
    redeployment: { next: 1, passes: 0 } };
  assert.deepEqual(datasheetRedeployOptions({ ...both, setup }, 1).find(option => option.rule.name === 'Grand Strategist')?.targets,
    ['1-0', '1-1', '1-2']);
  const command: Snapshot = { ...both, setup, firstPlayer: 1, active: 1, phase: 0 };
  assert.equal(guardOrderOptions(command, 1, source.id)?.available, 2);
  assert.equal(feelNoPainThreshold(command, sentinel), 5);
  const issued = applyAction(command, [], 1, {
    type: 'issueGuardOrder', id: source.id, target: '1-0', order: 'Take Aim!', additionalTargets: ['1-2'],
  }).state;
  assert.deepEqual(issued.guardOrders?.['1-2'], ['Take Aim!']);
  const signalled = applyAction(issued, [], 1, { type: 'issueGuardOrder', id: source.id, target: '1-1', order: 'On My Signal' }).state;
  const move = applyAction({ ...signalled, active: 2, phase: 1 }, [], 2,
    { type: 'placeModel', id: enemy.id, position: { x: 19, y: 13 } }).state;
  assert.ok(move.proximityMove?.options.some(option => option.unit === '1-1' && option.rule === 'On My Signal'));
  const fight: Snapshot = { ...signalled, active: 2, phase: 4, pending: { type: 'transition', reaction: null, approvals: [2] } };
  assert.equal(masterManoeuvristOptions(fight, 1)[0]?.id, carrier.id);
  const boarded = applyAction(fight, [], 1, { type: 'embarkUnit', id: source.id, transport: carrier.id });
  assert.match(boarded.label, /Master Manoeuvrist/);
  assert.deepEqual(boarded.state.setup?.formations?.[1]?.passengers, [{ unit: 0, transport: carrier.id }]);
});

test('Hammer of the Emperor sets an automatic Advance and shares Calm Under Fire without spending a second Order', () => {
  const tank: ModelProfile = { ...guard, keywords: ['Astra Militarum', 'Vehicle', 'Squadron', 'Officer', 'Character'],
    officerOrders: { limit: 2, range: 6, targets: ['Squadron'] } };
  const wing = { ...guard, keywords: ['Astra Militarum', 'Vehicle', 'Squadron'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Hammer of the Emperor'], roster: [
    { name: 'Vehicle Officer', models: [tank], enhancements: ['Calm Under Fire', 'Indomitable Steed', 'Regimental Banner', 'Veteran Crew'] },
    { name: 'Tank One', models: [wing] }, { name: 'Tank Two', models: [wing] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, first, second, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; first.position = { x: 13, y: 12 }; second.position = { x: 14, y: 10 };
  enemy.position = { x: 22, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  assert.equal(feelNoPainThreshold(command, source), 6);
  assert.equal(boardModelProfile(command, source)?.oc, 4);
  assert.deepEqual(fixedAdvance({ ...command, phase: 1 }, first.id), { name: 'Iron Tread', distance: 6 });
  const ordered = applyAction(command, [], 1,
    { type: 'issueGuardOrder', id: source.id, target: '1-1', order: 'Take Aim!', additionalTargets: ['1-2'] });
  assert.match(ordered.label, /Calm Under Fire/);
  assert.equal(ordered.state.guardOrderUses?.[source.id]?.count, 1);
  assert.throws(() => applyAction(ordered.state, [], 1,
    { type: 'issueGuardOrder', id: source.id, target: '1-1', order: 'Take Cover!', additionalTargets: ['1-2'] }));
  const shot = applyAction({ ...ordered.state, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([1, 4, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Veteran Crew');
});

test('Siege Regiment resolves all Artillery Support modes at the start of the round with live range and size limits', () => {
  const officer = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Officer', 'Character'],
    weapons: guard.weapons?.map(weapon => ({ ...weapon, keywords: ['Pistol'] })) };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Siege Regiment'], roster: [
    { name: 'Officer', models: [officer], enhancements: ['Legacy Sidearm', 'Flash Grenades'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Near', models: [guard] }, ...Array.from({ length: 4 }, (_, index) => ({ name: 'Enemy ' + index, models: [guard] })),
  ] }).state;
  const [source, near, ...remote] = both.models!;
  source.position = { x: 10, y: 10 }; near.position = { x: 20, y: 10 };
  remote.forEach((model, index) => { model.position = { x: 30 + index * 3, y: 10 }; });
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0' };
  assert.equal(boardModelProfile(command, source)?.weapons?.[0]?.attacks, 3);
  assert.equal(overwatchTargetProtection(command, source.id), 'Flash Grenades');
  assert.equal(artillerySupportOptions(command, 1)?.limit, 3);
  assert.equal(artillerySupportOptions(command, 1)?.enemy.size, 4);
  assert.throws(() => applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Incendiary Bombardment', targets: ['2-0'] }));
  const barrage = withRecordedMatchRandom([5, 5, 5, 5], () =>
    applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Creeping Barrage', targets: [] })).state;
  assert.equal(barrage.artillerySupport?.[1]?.targets.length, 3);
  assert.equal(barrage.artillerySupport?.[1]?.rolls?.length, 3);
  const order = ['2-4', '2-1', '2-3', '2-2'];
  assert.throws(() => applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Creeping Barrage',
    targets: [], order: ['2-4', '2-4', '2-3', '2-2'] }), /укажите каждый/);
  assert.throws(() => applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Smoke Shells',
    targets: ['1-0'], order }), /укажите каждый/);
  const reordered = withRecordedMatchRandom([5, 4, 5, 6], () =>
    applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Creeping Barrage', targets: [], order })).state;
  assert.deepEqual(reordered.artillerySupport?.[1]?.targets, ['2-4', '2-3', '2-2']);
  assert.deepEqual(reordered.artillerySupport?.[1]?.rolls?.map(roll => roll.unit), order);
  assert.equal(movementCharacteristic(barrage, remote[0]), remote[0].movement - 2);
  assert.equal(attackBoostChargePenalty(barrage, '2-1', []), 2);
  assert.equal(attackBoostChargePenalty({ ...barrage, round: 2 }, '2-1', []), 0);
  const incendiary = applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Incendiary Bombardment', targets: ['2-1'] }).state;
  assert.ok(artillerySupportAffects(incendiary, remote[0].id, 'Incendiary Bombardment'));
  const smoke = applyAction(command, [], 1, { type: 'chooseArtillerySupport', mode: 'Smoke Shells', targets: ['1-0'] }).state;
  assert.ok(hasModelRule(boardModelProfile(smoke, source)!, 'Stealth'));
  assert.ok(snapshot.safeParse(smoke).success);
  const offBoard: Snapshot = { ...command,
    models: command.models!.map(model => model.id === source.id || model.id === near.id ? { ...model, position: null } : model),
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], passengers: [] }, 2: { reserves: [0], passengers: [] },
    } },
  };
  const offBoardChoices = artillerySupportOptions(offBoard, 1)!;
  assert.ok(offBoardChoices.friendly.has('1-0'));
  assert.ok(!offBoardChoices.enemy.has('2-0'));
  const reservedSmoke = applyAction(offBoard, [], 1, { type: 'chooseArtillerySupport', mode: 'Smoke Shells', targets: ['1-0'] }).state;
  assert.ok(artillerySupportAffects(reservedSmoke, source.id, 'Smoke Shells'));

});

test('Siege Regiment grants led Regiment Scouts and Stalwart protection without replacing the active order', () => {
  const line = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Regiment'] };
  const officer: ModelProfile = { ...line, name: 'Officer', sourceUnit: 'Officer', keywords: [...line.keywords, 'Officer', 'Character'],
    officerOrders: { limit: 1, range: 6, targets: ['Regiment'] } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Siege Regiment'], roster: [
    { name: 'Regiment', models: [line, officer], enhancements: ['Eager Advance', 'Stalwart’s Honours'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [bodyguard, leader, enemy] = both.models!;
  bodyguard.position = { x: 10, y: 10 }; leader.position = { x: 10, y: 12 };
  enemy.position = { x: 20, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0 };
  assert.equal(scoutRange({ ...command, preBattle: { next: 1, passes: 0 } }, 1, [bodyguard, leader]), 6);
  const order = applyAction(command, [], 1, { type: 'issueGuardOrder', id: leader.id, target: '1-0', order: 'Take Aim!' }).state;
  assert.deepEqual(order.guardOrders?.['1-0'], ['Take Aim!']);
  const shot = applyAction({ ...order, active: 2, phase: 2 }, [], 2, { type: 'proposeShot', attacker: enemy.id, target: bodyguard.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([4, 4, 5], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 3);
});

test('Armoured Trailblazers gives Sagitaur Scouts and applies the two roster upgrades to weapons and horizontal traversal', () => {
  const sagitaur = { ...guard, name: 'Sagitaur', keywords: ['Leagues of Votann', 'Sagitaur', 'Vehicle', 'Transport'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Armoured Trailblazers'], roster: [
    { name: 'Sagitaur', models: [sagitaur], enhancements: ['Saturation Rounds (Upgrade)', 'Optimised Attack Lines (Upgrade)'] },
  ] }).state;
  const source = own.models![0];
  source.position = { x: 12, y: 12 };
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 1 };
  assert.ok(boardModelProfile(state, source)?.weapons?.[0]?.keywords.includes('Ignores Cover'));
  assert.equal(scoutRange({ ...state, preBattle: { next: 1, passes: 0 } }, 1, [source]), 6);
  const traversal = unrestrictedModelMovement(state, source, 'move');
  assert.equal(traversal?.terrainOnly, true);
  assert.equal(terrainBypassMode(traversal), 'horizontal');
});

test('Farseekers applies Eye of the Hunt and supports both detection upgrades', () => {
  const pioneer = { ...guard, keywords: ['Leagues of Votann', 'Hernkyn', 'Pioneers', 'Mounted'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Farseekers'], roster: [
    { name: 'Hernkyn Pioneers', models: [pioneer], enhancements: ['Pan-spectral Lockons (Upgrade)'] },
    { name: 'Hernkyn Yaegirs', models: [{ ...pioneer, keywords: ['Leagues of Votann', 'Hernkyn', 'Yaegirs', 'Infantry'] }],
      enhancements: ['Shroudwërke Talismans (Upgrade)'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, yaegir, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; yaegir.position = { x: 12, y: 14 }; enemy.position = { x: 20, y: 10 };
  const state: Snapshot = { ...both, phase: 2, firstPlayer: 1, active: 1 };
  assert.equal(increasedDetectionRange(state, 2, yaegir), -3);
  const marked = applyAction(state, [], 1,
    { type: 'markForTimedEffect', id: source.id, rule: 'Pan-spectral Lockons', target: '2-0', visible: true }).state;
  assert.equal(increasedDetectionRange({ ...marked, round: 2, phase: 1 }, 1, enemy), 3);
  const shot = applyAction(marked, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([4, 4, 5], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.threshold, 2);
});

test('Brandfast Oathband grants free Overwatch and distinguishes passive aura, paid and disembarked Sustained Hits', () => {
  const khl = { ...guard, name: 'Kâhl', keywords: ['Leagues of Votann', 'Kâhl', 'Character', 'Infantry'] };
  const carrier = { ...guard, name: 'Sagitaur', keywords: ['Leagues of Votann', 'Vehicle', 'Transport'],
    transport: { accepts: ['Infantry'], capacity: 6 } };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Brandfast Oathband'], roster: [
    { name: khl.name, models: [khl], enhancements: ['Trivärg Cyber Implant', 'Precursive Judgement', 'Tactical Alchemy'] },
    { name: 'Sagitaur', models: [carrier] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 8 }] }] }).state;
  const [source, transport, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; transport.position = { x: 10, y: 14 }; enemy.position = { x: 20, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, yieldPoints: { 1: 3 },
    layout: layout.parse({ id: 'firebase', name: 'Clear', terrain: [],
      zones: { attacker: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 44 }, { x: 0, y: 44 }],
        defender: [{ x: 55, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 44 }, { x: 55, y: 44 }] },
      objectives: [{ name: 'Control', marker: source.position }] }) };
  assert.ok(availableOverwatchAbilities({ ...command, phase: 1, active: 2 }, 1, source.id).includes('precursiveJudgement'));
  assert.equal(overwatchHitThreshold(command, 1, source.id, 'precursiveJudgement'), 5);
  const alchemy = withRecordedMatchRandom([5], () => applyAction(command, [], 1,
    { type: 'useVotannYieldRule', id: source.id, rule: 'Tactical Alchemy' })).state;
  assert.equal(alchemy.yieldPoints?.[1], 2);
  assert.equal(alchemy.scores?.[1]?.cp, 1);
  const shooting: Snapshot = { ...alchemy, phase: 2 };
  const checkShot = (state: Snapshot) => {
    const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
    return withEvaluationSeed(1800, () =>
      withRecordedMatchRandom([6, 6, 6, 6, 6, 6, 6], () => applyAction(shot, [], 2, { type: 'approve' }))).state.lastShot?.dicePools?.[0];
  };
  const auraShot = checkShot(shooting);
  assert.equal(auraShot?.extraHits, 1, JSON.stringify(auraShot));
  const selected = applyAction(shooting, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  assert.equal(votannYieldOptions(selected, 1, source.id)[0]?.cost, 2);
  const paid = applyAction(selected, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Trivärg Cyber Implant' }).state;
  assert.equal(paid.yieldPoints?.[1], 0);
  assert.equal(checkShot(paid)?.extraHits, 2);
  assert.equal(checkShot({ ...shooting, arrivals: { '1-0': { round: 1, active: 1, method: 'transport' } } })?.extraHits, 2);
});

test('Brandfast Signature Restoration adds one wound to Forgewrought Expertise', () => {
  const smith = { ...guard, keywords: ['Leagues of Votann', 'Iron-Master', 'Character'], rules: ['Forgewrought Expertise'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brandfast Oathband'], roster: [
    { name: 'Iron-Master', models: [smith], enhancements: ['Signature Restoration'] },
    { name: 'Vehicle', models: [{ ...guard, keywords: ['Leagues of Votann', 'Vehicle'], wounds: 8 }] },
  ] }).state;
  const [source, target] = own.models!;
  source.position = { x: 10, y: 10 }; target.position = { x: 12, y: 10 }; target.wounds = 3;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 1,
    pending: { type: 'transition', approvals: [], reaction: null } };
  const repaired = withRecordedMatchRandom([2], () => applyAction(state, [], 1, { type: 'repairModel', id: source.id, target: target.id }));
  assert.equal(repaired.state.models?.[1]?.wounds, 5);
  assert.match(repaired.label, /Signature Restoration/);
});

test('Hearthguard Covenant grants Ironskein and close-range wound rerolls, and retains an unfought fighter from High Kâhl', () => {
  const leader = { ...guard, name: 'Kâhl', keywords: ['Leagues of Votann', 'Kâhl', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Hearthguard Covenant'], roster: [
    { name: leader.name, models: [leader], enhancements: ['Ironskein', 'High Kâhl'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 18, y: 10 };
  const fire: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2 };
  assert.equal(source.maxWounds, 5);
  const shot = applyAction(fire, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([4, 1, 5, 4], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Avatars of the Ancestors');
  const fought = withRecordedMatchRandom([6], () => applyAction({ ...fire, phase: 4 }, [], 1,
    { type: 'setWounds', id: source.id, wounds: 0 })).state;
  assert.equal(fought.retainedFighters?.[source.id], 'High Kâhl');
});

test('Hearthband uses the nearest target for AP and rerolls, and protects the declared target with a paid Bastion Shield', () => {
  const khl = { ...guard, name: 'Kâhl', keywords: ['Leagues of Votann', 'Kâhl', 'Character'],
    weapons: guard.weapons?.map(weapon => ({ ...weapon, ap: -2 })) };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Hearthband'], roster: [
    { name: khl.name, models: [khl], enhancements: ['Quake Multigenerator', 'Bastion Shield', 'Ironskein'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 8, weapons: khl.weapons }] },
  ] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 25, y: 10 };
  const fire: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, yieldPoints: { 1: 1 } };
  assert.equal(source.maxWounds, 5);
  const shot = applyAction(fire, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([4, 1, 5, 4], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Methodical Annihilation');
  assert.equal(fired.lastShot?.dicePools?.[0]?.saves[0]?.ap, -3);
  assert.equal(fired.postShotChoice?.[0]?.rule, 'Quake Multigenerator');
  const marked = applyAction(fired, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  assert.ok(marked.postShotEffects?.['2-0']?.some(effect => effect.rule === 'Quake Multigenerator'));
  const incoming = applyAction({ ...fire, active: 2 }, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  assert.equal(votannYieldOptions(incoming, 1, source.id)[0]?.rule, 'Bastion Shield');
  const defended = applyAction(incoming, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Bastion Shield' }).state;
  assert.equal(defended.yieldPoints?.[1], 0);
  const confirmed = applyAction(defended, [], 2, { type: 'approve' }).state;
  const resolved = withRecordedMatchRandom([4, 4, 6], () => applyAction(confirmed, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
});

test('Hearthfyre Arsenal gains off-home objective Yield, adds led OC and pays for scoped rerolls with Mantle refund', () => {
  const body = { ...guard, name: 'Brôkhyr', keywords: ['Leagues of Votann', 'Brôkhyr', 'Infantry'] };
  const leader = { ...guard, name: 'Memnyr Strategist', sourceUnit: 'Memnyr Strategist',
    keywords: ['Leagues of Votann', 'Memnyr Strategist', 'Infantry', 'Character'] };
  const smith = { ...guard, name: 'Iron-master', keywords: ['Leagues of Votann', 'Iron-master', 'Brôkhyr', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Hearthfyre Arsenal'], roster: [
    { name: body.name, models: [body, leader], enhancements: ['Mantle of Elders', 'Calculated Tenacity', 'Fârstrydr Node'] },
    { name: smith.name, models: [smith], enhancements: ['Graviton Vault'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 8, keywords: ['Vehicle'] }] },
  ] }).state;
  const [source, strategist, engineer, enemy] = both.models!;
  source.position = { x: 16, y: 10 }; strategist.position = { x: 16, y: 12 };
  engineer.position = { x: 16, y: 22 }; enemy.position = { x: 25, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, armyFactions: { 1: 'Leagues of Votann' },
    setup: { sideWinner: 1, defender: 2, ready: [] },
    layout: layout.parse({ id: 'optimum', name: 'Clear', terrain: [], zones: {
      attacker: [{ x: 0, y: 0 }, { x: 5, y: 0 }, { x: 5, y: 44 }, { x: 0, y: 44 }],
      defender: [{ x: 55, y: 0 }, { x: 60, y: 0 }, { x: 60, y: 44 }, { x: 55, y: 44 }],
    }, objectives: [{ name: 'Control', marker: strategist.position }] }), pending: { type: 'transition', reaction: null, approvals: [1] } };
  assert.ok(hasDeepStrike(command.armies![1]![0], ['Hearthfyre Arsenal']));
  assert.equal(objectiveControlForState(command)[0].oc[1], 4);
  const movement = applyAction(command, [], 2, { type: 'approve' }).state;
  assert.equal(movement.yieldPoints?.[1], 1);
  const shooting: Snapshot = { ...movement, phase: 2 };
  const selection = applyAction(shooting, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const optimal = withRecordedMatchRandom([5], () => applyAction(selection, [], 1,
    { type: 'useVotannYieldRule', id: source.id, rule: 'Optimal Application' })).state;
  assert.equal(optimal.yieldPoints?.[1], 1);
  const shot = applyAction(optimal, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([1, 6, 4, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Optimal Application');
  const vaultShot = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: engineer.id, target: enemy.id, weapon: 0 }).state;
  const vault = withRecordedMatchRandom([4, 3], () => applyAction(vaultShot, [], 2, { type: 'approve' })).state;
  assert.equal(vault.postShotChoice?.[0]?.rule, 'Graviton Vault');
});

test('Persecution Prospect restricts fire to the marked target, pins repeat hits, generates Yield and redeploys Hernkyn', () => {
  const pioneer = { ...guard, name: 'Prospector', keywords: ['Leagues of Votann', 'Hernkyn', 'Infantry', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Persecution Prospect'], roster: [
    { name: 'Prospector', models: [pioneer], enhancements: ['Eye for Weakness', 'Writ of Acquisition', 'Surgical Saboteur', 'Nomad Strategist'] },
    { name: 'Hernkyn', models: [{ ...pioneer, keywords: ['Leagues of Votann', 'Hernkyn', 'Infantry'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Infantry', models: [{ ...guard, wounds: 8 }] },
    { name: 'Vehicle', models: [{ ...guard, wounds: 8, keywords: ['Vehicle'] }] },
  ] }).state;
  const [source, scout, enemy, vehicle] = both.models!;
  source.position = { x: 10, y: 10 }; scout.position = { x: 14, y: 11 };
  enemy.position = { x: 19, y: 10 }; vehicle.position = { x: 22, y: 10 };
  const phase: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, yieldPoints: { 1: 2 } };
  const select = (state: Snapshot, id: string) => applyAction(state, [], 1, { type: 'selectShootingUnit', id }).state;
  const mark = (state: Snapshot, id: string, target: string) => applyAction(state, [], 1,
    { type: 'markForTimedEffect', id, rule: 'Guerrilla Adepts', target }).state;
  const shoot = (state: Snapshot, id: string, target: string) => {
    const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: id, target, weapon: 0 }).state;
    return withRecordedMatchRandom([4, 4, 5], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  };
  const selected = select(phase, source.id);
  assert.throws(() => mark(selected, source.id, '2-1'));
  const marked = mark(selected, source.id, '2-0');
  assert.throws(() => shoot(marked, source.id, vehicle.id), /Guerrilla Adepts/);
  const fired = shoot(marked, source.id, enemy.id);
  assert.equal(fired.yieldPoints?.[1], 3);
  assert.ok(votannAssailed(fired, 1, enemy.id)?.assailed);
  assert.equal(votannAssailed(fired, 1, enemy.id)?.pinned, false);
  const pinned = shoot(mark(select(fired, scout.id), scout.id, '2-0'), scout.id, enemy.id);
  assert.ok(votannAssailed(pinned, 1, enemy.id)?.pinned);
  assert.equal(attackBoostChargePenalty({ ...pinned, active: 2, phase: 3 }, '2-0', []), 2);
  assert.equal(votannAssailed({ ...pinned, round: 2 }, 1, enemy.id), undefined);
  const punished = shoot(phase, source.id, vehicle.id);
  assert.equal(punished.postShotChoice?.[0]?.rule, 'Surgical Saboteur');
  const sabotage = applyAction(punished, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-1' }).state;
  assert.equal(votannAssailed(sabotage, 1, vehicle.id)?.pinned, true);
  const fight: Snapshot = { ...pinned, phase: 4, active: 2, pending: { type: 'transition', approvals: [], reaction: null },
    setup: { sideWinner: 1, ready: [], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const nomad = applyAction(fight, [], 1, { type: 'useVotannDeploymentRule', id: source.id, rule: 'Nomad Strategist',
    targets: ['1-0', '1-1'], amount: 2 }).state;
  assert.deepEqual(nomad.setup?.formations?.[1]?.reserves, [0, 1]);
});

test('Dêlve Assault Shift grants formation Deep Strike, restores non-characters and accelerates a Cthonian reserve', () => {
  const sourceProfile = { ...guard, name: 'Navigator', keywords: ['Leagues of Votann', 'Character', 'Infantry'] };
  const beserk = { ...guard, name: 'Beserk', count: 3, keywords: ['Leagues of Votann', 'Cthonian', 'Cthonian Beserks', 'Infantry'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Dêlve Assault Shift'], roster: [
    { name: sourceProfile.name, models: [sourceProfile], enhancements: ['Dêlvewerke Navigator', 'Multiwave System Jammer', 'Quake Supervisor', 'Piledriver'] },
    { name: 'Cthonian Beserks', models: [beserk] },
    { name: 'Cthonian Reserve', models: [{ ...beserk, count: 1 }] },
    { name: 'Artillery', models: [{ ...guard, keywords: ['Leagues of Votann', 'Artillery'] }] },
  ] }).state;
  const [source, alive, casualty, casualtyTwo, reserve, artillery] = own.models!;
  source.position = { x: 12, y: 10 }; alive.position = { x: 15, y: 10 }; artillery.position = { x: 12, y: 12 };
  casualty.wounds = 0; casualtyTwo.wounds = 0;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 1, yieldPoints: { 1: 4 },
    setup: { sideWinner: 1, ready: [], formations: { 1: { reserves: [2], passengers: [], deepStrike: [2] },
      2: { reserves: [], passengers: [] } } } };
  assert.ok(hasDeepStrike(state.armies![1]![1], ['Dêlve Assault Shift']));
  assert.equal(loneOperativeDistance(state, [source]), 12);
  assert.equal(votannDeploymentOptions(state, 1, source.id).find(option => option.rule === 'Dêlvewerke Navigator')?.targets.get('1-1')?.available, 2);
  const restored = applyAction(state, [], 1, { type: 'useVotannDeploymentRule', id: source.id, targets: ['1-1'], rule: 'Dêlvewerke Navigator', amount: 2 }).state;
  assert.equal(restored.yieldPoints?.[1], 2);
  assert.ok(restored.models?.[2].position && restored.models[3].position);
  const jammed = applyAction(restored, [], 1,
    { type: 'useVotannDeploymentRule', id: source.id, targets: ['1-2'], rule: 'Multiwave System Jammer' }).state;
  assert.equal(reserveIngressRound(jammed, reserve.id), 2);
  const fight: Snapshot = { ...jammed, phase: 4, fightActivation: { phase: '1:1:4', unit: '1-0' } };
  const damage = applyAction(fight, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Piledriver', amount: 2 }).state;
  assert.equal(damage.yieldUses?.[source.id + ':Piledriver amount'], '2');
});

test('Needgaârd Oathband records kills, spends Yield on activation and discounts Command Re-roll once per turn', () => {
  const sourceProfile = { ...guard, name: 'Speculator', keywords: ['Leagues of Votann', 'Character', 'Infantry'],
    weapons: guard.weapons?.map(weapon => ({ ...weapon, name: 'Autoch-pattern combi-bolter' })) };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Needgaârd Oathband'], roster: [
    { name: sourceProfile.name, models: [sourceProfile], enhancements: ['Oathbound Speculator', 'Iron Ambassador', 'Dead Reckoning', 'Ancestral Crest'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 19, y: 10 };
  const fire: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, yieldPoints: { 1: 6 } };
  const selected = applyAction(fire, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const speculated = applyAction(selected, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Oathbound Speculator' }).state;
  const ambassador = applyAction(speculated, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Iron Ambassador', amount: 2 }).state;
  assert.deepEqual(ambassador.yieldLedger?.[1], { turn: cpTurn(fire), gained: 0, spent: 5 });
  const declared = applyAction(ambassador, [], 1,
    { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const fired = withEvaluationSeed(715, () => applyAction(declared, [], 2, { type: 'approve' })).state;
  assert.equal(fired.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  assert.equal(fired.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Oathbound Speculator', JSON.stringify(fired.lastShot?.dicePools));
  assert.equal(fired.yieldPoints?.[1], 2);
  const end: Snapshot = { ...fire, phase: 4, pending: { type: 'transition', reaction: null, endTurn: true, approvals: [] } };
  const recovered = applyAction(end, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Dead Reckoning' }).state;
  assert.equal(recovered.yieldPoints?.[1], 7);
  const move: Snapshot = { ...fire, phase: 1, scores: { 1: { cp: 0, primary: 0, secondary: 0 } } };
  const rolled = withRecordedMatchRandom([1], () => applyAction(move, [], 1, { type: 'rollAdvance', id: source.id })).state;
  const crest = [...stratagemDiscounts(rolled, 1, '1-0', 'commandReroll')].find(([, option]) => option.name === 'Ancestral Crest');
  assert.ok(crest);
  const rerolled = withRecordedMatchRandom([5], () => applyAction(rolled, [], 1,
    { type: 'rerollAdvance', id: source.id, discount: crest[0] })).state;
  assert.equal(rerolled.yieldPoints?.[1], 5);
  assert.equal(stratagemDiscounts(rerolled, 1, '1-0', 'commandReroll').has(crest[0]), false);
});

test('Mercenary Oathband can toggle doctrine, suppress enemy control and earn Yield from a Prospector kill', () => {
  const fighter = { ...guard, name: 'Kâhl', keywords: ['Leagues of Votann', 'Kâhl', 'Character', 'Infantry'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Mercenary Oathband'], roster: [
    { name: fighter.name, models: [fighter], enhancements: ['Asset Manipulator', 'Mercenary Prospector', 'Etacarn SB9 Targeting Implant'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 1 }] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 14, y: 10 };
  const command: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0', yieldPoints: { 1: 9 },
    armyFactions: { 1: 'Leagues of Votann' }, layout: layout.parse({ id: 'asset-ownership', name: 'Clear', terrain: [],
      objectives: [{ name: 'Control', marker: enemy.position }] }) };
  assert.equal(votannUnitDoctrine(command, source.id), 'Hostile Acquisition');
  const manipulated = applyAction(command, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Asset Manipulator' }).state;
  assert.equal(objectiveControlForState(manipulated)[0].oc[2], 0);
  const close: Snapshot = { ...manipulated, pending: { type: 'transition', reaction: null, approvals: [] } };
  const toggled = applyAction(close, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Ruthless Reinvestment' }).state;
  assert.equal(votannUnitDoctrine(toggled, source.id), 'Fortify Takeover');
  const shoot = applyAction({ ...toggled, phase: 2, pending: null }, [], 1, { type: 'selectShootingUnit', id: source.id }).state;
  const implant = applyAction(shoot, [], 1, { type: 'useVotannYieldRule', id: source.id, rule: 'Etacarn SB9 Targeting Implant' }).state;
  const declared = applyAction(implant, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const result = withEvaluationSeed(61404, () => applyAction(declared, [], 2, { type: 'approve' }));
  assert.equal(result.state.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Etacarn SB9 Targeting Implant', JSON.stringify(result.state.lastShot?.dicePools));
  assert.equal(result.state.lastShot?.dicePools?.[0]?.extraHits, 1);
  assert.equal(result.state.yieldPoints?.[1], 2);
});

test('Metaphysical Brokerage tops up Yield earned this turn independently of the existing balance', () => {
  const strategist = { ...guard, name: 'Memnyr Strategist', keywords: ['Leagues of Votann', 'Memnyr Strategist', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Mercenary Oathband'], roster: [
    { name: strategist.name, models: [strategist], enhancements: ['Metaphysical Brokerage'] },
  ] }).state;
  own.models![0].position = { x: 10, y: 10 };
  const end: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 4, yieldPoints: { 1: 5 },
    pending: { type: 'transition', reaction: null, approvals: [1], endTurn: true } };
  end.yieldLedger = { 1: { turn: cpTurn(end), gained: 1, spent: 3 } };
  const next = applyAction(end, [], 2, { type: 'approve' });
  assert.equal(next.state.yieldPoints?.[1], 7);
  assert.match(next.label, /Metaphysical Brokerage/);
});

test('Imperialis Fleet grants formation abilities only to eligible units and respects round timing for At All Costs', () => {
  const captain = { ...guard, name: 'Voidmaster', keywords: ['Agents of the Imperium', 'Voidfarers', 'Infantry', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Imperialis Fleet'], roster: [
    { name: captain.name, models: [captain], enhancements: ['Combat Landers', 'Clandestine Operation'] },
    { name: 'Voidfarers', models: [{ ...captain, keywords: captain.keywords.slice(0, 3) }] },
    { name: 'Grey Knights Terminator Squad', models: [{ ...captain, keywords: ['Agents of the Imperium', 'Infantry'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  assert.deepEqual(agentsFormationOptions(both, 1, 'Clandestine Operation').map(entry => entry.index), [0, 1]);
  assert.deepEqual(agentsFormationOptions(both, 1, 'Combat Landers').map(entry => entry.index), [0, 1]);
  const [source, infiltrator, excluded, enemy] = both.models!;
  const formation = { reserves: [0], passengers: [], deepStrike: [0], agentsDeepStrike: [0], agentsInfiltrators: [1] };
  const prepared: Snapshot = { ...both, setup: { sideWinner: 1, ready: [], formations: { 1: formation, 2: { reserves: [], passengers: [] } } } };
  const profile = boardModelProfile(prepared, source);
  assert.ok(profile && hasModelRule(profile, 'Deep Strike'));
  assert.ok(hasInfiltrators(prepared, [infiltrator]));
  assert.equal(hasInfiltrators(prepared, [excluded]), false);
  source.position = { x: 10, y: 10 }; enemy.position = { x: 20, y: 10 };
  const opening: Snapshot = { ...both, firstPlayer: 1, phase: 0, active: 1, phaseOpening: '1:1:0' };
  assert.deepEqual([...agentsPriorityOptions(opening, 1)!.targets.keys()], ['2-0']);
  const marked = applyAction(opening, [], 1, { type: 'chooseAgentsPriority', target: '2-0' }).state;
  assert.equal(agentsPriorityActive({ ...marked, active: 2 }, 1)?.target, '2-0');
  assert.equal(agentsPriorityActive({ ...marked, round: 2 }, 1), undefined);
  assert.equal(agentsPriorityOptions(marked, 1), undefined);
});

test('Formidable Resolve improves the Inquisitor and removes nearby Battle-shock once per battle', () => {
  const inquisitor = { ...guard, name: 'Inquisitor', keywords: ['Agents of the Imperium', 'Inquisitor', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Malleus, Daemon Hunters'], roster: [
    { name: inquisitor.name, models: [inquisitor], enhancements: ['Formidable Resolve'] },
    { name: 'Friendly', models: [guard] },
  ] }).state;
  const [source, friendly] = own.models!;
  source.position = { x: 10, y: 10 }; friendly.position = { x: 18, y: 10 }; friendly.battleShocked = true;
  const state: Snapshot = { ...own, firstPlayer: 1, phase: 0, active: 1, phaseOpening: '1:1:0' };
  assert.equal(source.wounds, 4);
  assert.equal(boardModelProfile(state, source)?.leadership, 6);
  assert.deepEqual([...formidableResolveTargets(state, 1, source.id).keys()], ['1-1']);
  const resolved = applyAction(state, [], 1, { type: 'useFormidableResolve', id: source.id, target: '1-1' }).state;
  assert.equal(resolved.models?.[1].battleShocked, false);
  assert.equal(formidableResolveTargets(resolved, 1, source.id).size, 0);
});

test('Deathwatch Mission Tactics last until the next own turn and expend each tactic once', () => {
  const watch = { ...guard, name: 'Watch Master', keywords: ['Agents of the Imperium', 'Deathwatch', 'Watch Master', 'Character'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], range: null }] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Xenos, Alien Hunters'], roster: [
    { name: watch.name, models: [watch], enhancements: ['Blackweave Shroud', 'Universal Anathema'] },
    { name: 'Agents', models: [{ ...guard, keywords: ['Agents of the Imperium', 'Infantry'] }] },
  ] }).state;
  const state: Snapshot = { ...own, firstPlayer: 1, phase: 0, active: 1, phaseOpening: '1:1:0' };
  const [source, ally] = state.models!;
  const chosen = applyAction(state, [], 1, { type: 'selectCombatDoctrine', mode: 'devastator' }).state;
  assert.equal(missionTacticsActive({ ...chosen, active: 2 }, source, 'devastator'), true);
  assert.equal(missionTacticsActive(chosen, ally, 'devastator'), false);
  assert.ok(boardModelProfile(chosen, source)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.ok(boardModelProfile(chosen, source)?.weapons?.[1].keywords.includes('Anti-Infantry 2+'));
  assert.ok(boardModelProfile(chosen, source)?.weapons?.[1].keywords.includes('Anti-Monster 4+'));
  assert.equal(feelNoPainThreshold(chosen, source), 4);
  assert.equal(feelNoPainThreshold(chosen, ally), undefined);
  assert.deepEqual(combatDoctrineOptions({ ...chosen, round: 2, phaseOpening: '2:1:0' }, 1), ['assault', 'tactical']);
});

test('Amulet of Auto-chastisement targets visible non-Titanic vehicles and uses both results of a Leadership test', () => {
  const watch = { ...guard, name: 'Watch Master', keywords: ['Agents of the Imperium', 'Deathwatch', 'Watch Master', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Xenos, Alien Hunters'], roster: [
    { name: watch.name, models: [watch], enhancements: ['Amulet of Auto-chastisement'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Vehicle', models: [{ ...guard, keywords: ['Vehicle'] }] },
    { name: 'Titanic', models: [{ ...guard, keywords: ['Vehicle', 'Titanic'] }] },
  ] }).state;
  const [source, vehicle, titanic] = both.models!;
  source.position = { x: 10, y: 10 }; vehicle.position = { x: 15, y: 10 }; titanic.position = { x: 16, y: 14 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 2, phaseOpening: '1:2:2' };
  const rule = 'Amulet of Auto-chastisement';
  assert.deepEqual([...timedEnemyMarkOptions(state, 1, source.id)[0].targets.keys()], ['2-0']);
  const action = { type: 'markForTimedEffect', id: source.id, target: '2-0', visible: true, rule } as const;
  const key = source.id + ':' + rule;
  const pass = withRecordedMatchRandom([5, 5], () => applyAction(state, [], 1, action)).state;
  const fail = withRecordedMatchRandom([2, 1], () => applyAction(state, [], 1, action)).state;
  assert.equal(pass.timedEnemyMarks?.[key]?.mischiefMode, 'hit');
  assert.equal(fail.timedEnemyMarks?.[key]?.mischiefMode, 'cannotShoot');
});

test('Root out Heresy and Ordo Malleus enhancements apply only the relevant weapon and morale effects', () => {
  const inquisitor = { ...guard, name: 'Inquisitor', keywords: ['Agents of the Imperium', 'Inquisitor', 'Character'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], name: 'Sword', range: null }] };
  const hereticus = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Hereticus, Purgation Force'], roster: [
    { name: inquisitor.name, models: [inquisitor], enhancements: ['Ignis Judicium'] },
  ] }).state;
  assert.deepEqual(boardModelProfile(hereticus, hereticus.models![0])?.weapons?.[0].keywords,
    ['Ignores Cover', 'Devastating Wounds', 'Melta 1', 'Precision']);
  assert.deepEqual(boardModelProfile(hereticus, hereticus.models![0])?.weapons?.[1].keywords, []);
  const malleus = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Malleus, Daemon Hunters'], roster: [
    { name: inquisitor.name, models: [inquisitor], enhancements: ['Daemon Slayer', 'Grimoire of True Names (Aura)'] },
  ] }).state;
  const both = applyAction(malleus, [], 2, { type: 'setRoster', roster: [{ name: 'Daemon', models: [guard] }] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 17, y: 10 };
  const sword = boardModelProfile(both, source)?.weapons?.[1];
  assert.equal(sword?.attacks, 2);
  assert.ok(sword?.keywords.includes('Anti-Daemon 3+'));
  assert.equal(unitLeadershipCharacteristic(both, [enemy]), 8);
  source.wounds = 0;
  assert.equal(unitLeadershipCharacteristic(both, [enemy]), 7);
});

test('Hereticus lets the Inquisitor redeploy Agents, tests nearby Fall Back and rerolls Hits against Psykers while leading', () => {
  const agents = { ...guard, keywords: ['Agents of the Imperium', 'Inquisitorial Agents', 'Infantry'] };
  const leader = { ...agents, name: 'Inquisitor', sourceUnit: 'Inquisitor', keywords: [...agents.keywords, 'Inquisitor', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Hereticus, Purgation Force'], roster: [
    { name: 'Agents', models: [agents, leader], enhancements: ['Liber Heresius', 'No Escape (Aura)', 'Witch Hunter'] },
    { name: 'Grey Knights', models: [{ ...guard, keywords: ['Grey Knights'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Psykers', models: [{ ...guard, keywords: ['Chaos', 'Psyker'], count: 5 }] },
  ] }).state;
  const [source, inquisitor, allies, enemy, ...enemies] = both.models!;
  source.position = { x: 10, y: 10 }; inquisitor.position = { x: 11.8, y: 10 }; allies.position = { x: 12, y: 14 };
  enemy.position = { x: 17, y: 10 };
  enemies.forEach((model, index) => { model.position = { x: 17 + 2 * index, y: 13 }; });
  const setup: NonNullable<Snapshot['setup']> = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } };
  const deployment: Snapshot = { ...both, setup };
  const redeploy = datasheetRedeployOptions(deployment, 1).find(option => option.rule.name === 'Liber Heresius');
  assert.deepEqual(redeploy?.targets, ['1-0']);
  const shooting: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1 };
  assert.deepEqual(fallBackLeadershipRules(shooting, [enemy], [source, inquisitor]), ['No Escape (Aura)']);
  const aimed = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 6, 1, 2], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Witch Hunter');
  assert.equal(resolved.lastShot?.dicePools?.[0]?.extraHits, 1);
});

test('Destroy the Daemonic rerolls both Hit and Wound rolls of one against a Daemon', () => {
  const inquisitor = { ...guard, name: 'Inquisitor', keywords: ['Agents of the Imperium', 'Inquisitor', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Malleus, Daemon Hunters'], roster: [
    { name: inquisitor.name, models: [inquisitor] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Daemon', models: [{ ...guard, keywords: ['Daemon'] }] },
  ] }).state;
  const [source, enemy] = both.models!;
  source.position = { x: 10, y: 10 }; enemy.position = { x: 17, y: 10 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1 };
  const aim = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 4, 1, 4, 5], () => applyAction(aim, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Destroy the Daemonic');
  assert.equal(resolved.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Destroy the Daemonic');
});

test('Extremis Sanction applies its mandatory surcharge and allows Overkill twice in different rounds', () => {
  const eversor = { ...guard, name: 'Eversor Assassin',
    keywords: ['Agents of the Imperium', 'Officio Assassinorum', 'Eversor Assassin', 'Infantry'], rules: ['Overkill'] };
  const detachment = ['Veiled Blade Elimination Force'];
  const roster = { name: eversor.name, models: [eversor], points: 100 };
  assert.equal(extremisSurcharge(roster, detachment), 15);
  assert.equal(extremisSurcharge({ ...roster, enhancements: ['Intraneural Biotech'] }, detachment), 0);
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: detachment, roster: [roster] }).state;
  const [source] = own.models!;
  source.position = { x: 10, y: 12 };
  const state: Snapshot = { ...own, firstPlayer: 1, phase: 1, active: 1 };
  const action = { type: 'useEversorOverkill', id: source.id } as const;
  const first = applyAction(state, [], 1, action).state;
  assert.equal(eversorOverkillOption(first, 1, source.id), undefined);
  const second = applyAction({ ...first, round: 2 }, [], 1, action).state;
  assert.deepEqual(second.extremisUses?.[source.id + ':Overkill'], [1, 2]);
  assert.equal(eversorOverkillOption({ ...second, round: 3 }, 1, source.id), undefined);
  const interference = stratagemDiscounts(state, 1, source.id, 'heroicIntervention').get('intraneural:' + source.id);
  assert.equal(interference?.independent, true);
});

test('Veiled Blade assassin upgrades apply Esoteric Explosives at 3+ and upgrade the Exitus rifle', () => {
  const faction = ['Agents of the Imperium', 'Officio Assassinorum', 'Infantry'];
  const culexus = { ...guard, name: 'Culexus Assassin', keywords: [...faction, 'Culexus Assassin', 'Grenades'] };
  const vindicare = { ...guard, name: 'Vindicare Assassin', keywords: [...faction, 'Vindicare Assassin'],
    weapons: [{ ...guard.weapons![0], name: 'Exitus rifle' }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Veiled Blade Elimination Force'], roster: [
    { name: culexus.name, models: [culexus] }, { name: vindicare.name, models: [vindicare] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Target', models: [{ ...guard, wounds: 8 }] },
  ] }).state;
  const [source, sniper, target] = both.models!;
  source.position = { x: 10, y: 10 }; sniper.position = { x: 10, y: 15 }; target.position = { x: 16, y: 10 };
  assert.deepEqual(boardModelProfile(both, sniper)?.weapons?.[0].keywords, ['Anti-Monster 4+', 'Anti-Vehicle 4+']);
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1, scores: { 1: { primary: 0, secondary: 0, cp: 1 } } };
  const result = withRecordedMatchRandom([3, 3, 3, 1, 2, 2], () => applyAction(state, [], 1,
    { type: 'useExplosives', id: source.id, target: '2-0', visible: true }));
  assert.match(result.label, /Esoteric Explosives/);
  assert.equal(result.state.models?.[2].wounds, 5);
});

test('Fleetmaster pays zero CP even for Violent Acquisition and shares the use with Masters of the Void', () => {
  const captain = { ...guard, name: 'Voidmaster', keywords: ['Agents of the Imperium', 'Voidfarers', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Imperialis Fleet'], roster: [
    { name: captain.name, models: [captain], enhancements: ['Fleetmaster'] },
    { name: 'Reserves', models: [captain] },
  ] }).state;
  const [source, reserves] = own.models!;
  source.position = { x: 10, y: 10 };
  const state: Snapshot = { ...own, firstPlayer: 1, phase: 1, active: 1 };
  const discount = 'fleetmaster:' + source.id;
  assert.equal(rosterStratagemPayments({ ...state, phase: 2 }, 1, ['1-0'], 'Violent Acquisition')[0]?.label, '0 CP · Fleetmaster');
  const paid = applyAction(state, [], 1, { type: 'useRosterStratagem', rule: 'Masters of the Void', units: ['1-0'], discount }).state;
  assert.equal(paid.scores?.[1]?.cp, 0);
  assert.equal(canOutflankIntoEnemyZone(paid, reserves.id), true);
  assert.equal(canOutflankIntoEnemyZone({ ...paid, phase: 2 }, reserves.id), false);
  assert.equal(rosterStratagemPayments({ ...paid, phase: 2 }, 1, ['1-0'], 'Violent Acquisition').length, 0);
  assert.equal(rosterStratagemPayments({ ...paid, round: 2, phase: 2 }, 1, ['1-0'], 'Violent Acquisition')[0]?.discount, discount);
});

test('Digital Weapons allocates its mortal wounds to a selected visible Character and rolls once', () => {
  const captain = { ...guard, name: 'Voidmaster', keywords: ['Agents of the Imperium', 'Voidfarers', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Imperialis Fleet'], roster: [
    { name: captain.name, models: [captain], enhancements: ['Digital Weapons'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [guard, { ...guard, name: 'Commander', sourceUnit: 'Commander', keywords: ['Infantry', 'Character'] }] },
  ] }).state;
  const [source, bodyguard, character] = both.models!;
  source.position = { x: 10, y: 10 }; bodyguard.position = { x: 12, y: 10 }; character.position = { x: 12, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 4, active: 1,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } },
    layout: layout.parse({ id: 'digital-weapon-test', name: 'Open ground', objectives: [], terrain: [] }) };
  const option = fightStrikeOption(state, 1, source.id);
  assert.equal(option?.rule, 'Digital Weapons');
  assert.equal(option.precision[0]?.id, character.id);
  const attack = { type: 'resolveFightStrike', id: source.id, target: '2-0', precision: character.id } as const;
  const result = withRecordedMatchRandom([4, 5, 2], () => applyAction(state, [], 1, attack)).state;
  assert.equal(result.models?.[1].wounds, 3);
  assert.equal(result.models?.[2].wounds, 1);
  assert.throws(() => applyAction(result, [], 1, attack));
});

test('Decoy Targets relocates the Callidus and suppresses the sacrificed model’s destruction trigger', () => {
  const callidus = { ...guard, name: 'Callidus Assassin',
    keywords: ['Agents of the Imperium', 'Officio Assassinorum', 'Callidus Assassin', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Veiled Blade Elimination Force'], roster: [
    { name: callidus.name, models: [callidus] },
    { name: 'Decoy', models: [{ ...guard, rules: ['Deadly Demise 1'] }] },
  ] }).state;
  const [source, decoy] = own.models!;
  source.position = { x: 10, y: 10 }; decoy.position = { x: 20, y: 10 };
  const state: Snapshot = { ...own, firstPlayer: 1, phase: 1, active: 1 };
  const action = { type: 'useDecoyTargets', id: source.id, target: decoy.id } as const;
  const moved = applyAction(state, [], 1, action).state;
  assert.deepEqual(moved.models?.[0].position, decoy.position);
  assert.equal(moved.models?.[0].movedOnTurn, cpTurn(state));
  assert.equal(moved.models?.[1].wounds, 0);
  assert.equal(moved.deadlyDemise?.length ?? 0, 0);
  assert.equal(moved.manualStratagemCasualties?.models.some(model => model.id === decoy.id) ?? false, false);
  assert.throws(() => applyAction(moved, [], 1, action));
});

test('Xenocreed rerolls require a living attached leader and only that leader gains protection', () => {
  const cult = { ...guard, keywords: ['Genestealer Cults', 'Infantry'] };
  const magus = { ...cult, name: 'Magus', keywords: [...cult.keywords, 'Character', 'Magus'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Xenocreed Congregation'], roster: [
    { name: 'Neophyte Hybrids', models: [cult] },
    { name: 'Magus', models: [magus], attachedTo: 0, enhancements: ['Incendiary Inspiration'] },
  ] }).state;
  const [bodyguard, leader] = own.models!;
  assert.equal(xenocreedLedUnit(own, bodyguard.id), true);
  assert.equal(freeChargeRerollRule(own, 1, '1-0'), 'Unquestioning Fanaticism');
  assert.equal(canChargeAfterAdvance(own, 1, [bodyguard, leader]), true);
  assert.equal(feelNoPainThreshold(own, leader), 3);
  assert.equal(feelNoPainThreshold(own, bodyguard), undefined);
  leader.wounds = 0;
  assert.equal(xenocreedLedUnit(own, bodyguard.id), false);
});

test('Host of Ascension reserve arrival and once-per-battle charge bonus expire separately', () => {
  const cult = { ...guard, keywords: ['Genestealer Cults', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Host of Ascension'], roster: [
    { name: 'Primus', models: [cult], enhancements: ['Our Time is Nigh'] },
  ] }).state;
  const [bearer] = own.models!;
  const during: Snapshot = { ...own, round: 2, phase: 3, firstPlayer: 1, active: 1,
    arrivals: { '1-0': { round: 1, active: 2, method: 'reserve', rapid: true } } };
  assert.equal(ascensionArrivalApplies(during, bearer.id), true);
  assert.ok(ourTimeIsNighOption(during, bearer.id));
  during.ourTimeIsNigh = { '1-0': movementPhaseKey(during) };
  assert.equal(detachmentChargeRollBonus(during, bearer), 2);
  assert.equal(ourTimeIsNighOption(during, bearer.id), false);
  const after: Snapshot = { ...during, active: 2 };
  assert.equal(ascensionArrivalApplies(after, bearer.id), false);
  assert.equal(detachmentChargeRollBonus(after, bearer), 0);
  assert.equal(ourTimeIsNighOption(after, bearer.id), false);
});

test('Purestrain upgrade and Enemy Within are scoped to eligible models and the opponent’s Fight end', () => {
  const strain = { ...guard, name: 'Purestrain Genestealer', keywords: ['Genestealer Cults', 'Purestrain Genestealers'],
    weapons: [{ ...guard.weapons![0], range: null }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Purestrain Broodswarm'], roster: [
    { name: 'Purestrain Genestealers', models: [strain], enhancements: ['Mark of the Star Children (Upgrade)'] },
    { name: 'Neophyte Hybrids', models: [{ ...strain, keywords: ['Genestealer Cults'] }] },
  ] }).state;
  const [upgraded, other] = roster.models!;
  upgraded.position = { x: 8, y: 8 };
  other.position = { x: 10, y: 8 };
  const state: Snapshot = { ...roster, firstPlayer: 1, round: 1, phase: 4, active: 2,
    setup: { sideWinner: 1, ready: [1, 2] }, pending: { type: 'transition', approvals: [2], reaction: null, endTurn: true } };
  assert.equal(boardModelProfile(state, upgraded)?.toughness, 5);
  assert.equal(boardModelProfile(state, upgraded)?.weapons?.[0].strength, 5);
  assert.equal(boardModelProfile(state, other)?.toughness, 4);
  assert.ok(reserveReturnOptions(state, 1, upgraded.id).some(option => option.rule === 'Enemy Within'));
  assert.ok(!reserveReturnOptions(state, 1, other.id).some(option => option.rule === 'Enemy Within'));
});

test('Hypermorphic Fury grants eligible units +1 Charge and Sustained Hits 1 only after moving successfully this turn', () => {
  const aberrant = { ...guard, keywords: ['Genestealer Cults', 'Aberrants'],
    weapons: [{ ...guard.weapons![0], range: null },
      { ...guard.weapons![0], name: 'Ranged control', range: 12 },
      { ...guard.weapons![0], name: 'Existing sustained hits', range: null, keywords: ['Sustained Hits 2'] }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Biosanctic Broodsurge'], roster: [
    { name: 'Aberrants', models: [aberrant] },
  ] }).state;
  const [model] = roster.models!;
  const state: Snapshot = { ...roster, firstPlayer: 1, round: 1, phase: 4, active: 1 };
  assert.equal(detachmentChargeRollBonus(state, model), 1);
  state.charges = { '1-0': { phase: '1:1:3', dice: [4, 4], moved: true, successful: true, movedModels: [model.id] } };
  assert.equal(boardModelProfile(state, model)?.weapons?.[0].attacks, 1);
  assert.ok(boardModelProfile(state, model)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.ok(!boardModelProfile(state, model)?.weapons?.[1].keywords.includes('Sustained Hits 1'));
  assert.deepEqual(boardModelProfile(state, model)?.weapons?.[2].keywords, ['Sustained Hits 2']);
  assert.ok(!boardModelProfile({ ...state, active: 2 }, model)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.ok(!boardModelProfile({ ...state, phase: 2 }, model)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  state.charges['1-0'].successful = undefined;
  assert.equal(boardModelProfile(state, model)?.weapons?.[0].attacks, 1);
  assert.ok(!boardModelProfile(state, model)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
});

test('Outlander Claw improves Mounted objective control until the unit is Battle-shocked', () => {
  const jackal = { ...guard, keywords: ['Genestealer Cults', 'Mounted', 'Atalan Jackals'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Outlander Claw'], roster: [
    { name: 'Atalan Jackals', models: [jackal] },
  ] }).state;
  const [model] = roster.models!;
  model.position = { x: 10, y: 10 };
  const onObjective: Snapshot = { ...roster, layout: layout.parse({ id: 'outlander-test', name: 'Outlander',
    objectives: [{ name: 'Marker', marker: model.position }], terrain: [] }) };
  assert.equal(objectiveControlForState(onObjective)[0]?.oc[1], 2);
  model.battleShocked = true;
  assert.equal(objectiveControlForState(onObjective)[0]?.oc[1], 0);
});

test('Brood Brothers designate a visible target and impose an exclusive shooting target', () => {
  const guardsman = { ...guard, keywords: ['Astra Militarum', 'Infantry'], rules: ['Voice of Command'] };
  const cultist = { ...guard, keywords: ['Genestealer Cults', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brood Brothers Auxilia'], roster: [
    { name: 'Cadians', models: [guardsman] }, { name: 'Primus', models: [cultist], enhancements: ['Martial Espionage'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Target', models: [guard] }, { name: 'Other Target', models: [guard] },
  ] }).state;
  const [cadian, neophyte, target, other] = both.models!;
  [cadian, neophyte, target, other].forEach((model, index) => { model.position = { x: 8 + (index % 2) * 4, y: 8 + Math.floor(index / 2) * 8 }; });
  const phase: Snapshot = { ...both, round: 2, firstPlayer: 1, phase: 2, active: 1 };
  assert.ok(!boardModelProfile(phase, cadian)?.rules?.includes('Voice of Command'));
  const selected = applyAction(phase, [], 1, { type: 'selectShootingUnit', id: cadian.id }).state;
  const marked = applyAction(selected, [], 1, { type: 'markForTimedEffect', id: cadian.id, target: '2-0', rule: 'Integrated Tactics', visible: true }).state;
  assert.equal(integratedTacticsTarget(marked, cadian.id), '2-0');
  assert.deepEqual(timedEnemyMarkModifiers(marked, neophyte, target.id), [{ rule: 'Integrated Tactics', effect: 'hit' }]);
  const supported = applyAction(marked, [], 1, { type: 'markForTimedEffect', id: neophyte.id, target: '1-0', rule: 'Martial Espionage' }).state;
  assert.deepEqual(timedEnemyMarkModifiers(supported, cadian, target.id), [{ rule: 'Martial Espionage', effect: 'broodPenetration' }]);
  assert.throws(() => applyAction(supported, [], 1, { type: 'markForTimedEffect', id: neophyte.id, target: '1-0', rule: 'Martial Espionage' }));
  assert.throws(() => applyAction(marked, [], 1, { type: 'proposeShot', attacker: cadian.id, target: other.id, weapon: 0 }), /Integrated Tactics/);
  for(const targets of [['2-1'],['2-0','2-1']]) {
    assert.throws(()=>applyAction(marked,[],1,{type:'declareManualAttack',id:cadian.id,targets}),/Integrated Tactics/);
    assert.throws(()=>applyAction(marked,[],1,{type:'proposeManualShooting',attacker:cadian.id,targets:targets.map(unit=>({unit,hit:false})),remaining:[]}),/Integrated Tactics/);
  }
  assert.ok(applyAction(marked,[],1,{type:'declareManualAttack',id:cadian.id,targets:['2-0']}).state.manualAttack);
  const short=structuredClone(marked);
  short.armies![1]![0].models[0].weapons![0].range=3;
  assert.throws(()=>applyAction(short,[],1,{type:'declareManualAttack',id:cadian.id,targets:['2-0']}),/Integrated Tactics/);
  const doubled={...marked,timedEnemyMarks:{...marked.timedEnemyMarks,'1-9:Integrated Tactics':{...marked.timedEnemyMarks!['1-0:Integrated Tactics']}}};
  assert.deepEqual(timedEnemyMarkModifiers(doubled,neophyte,target.id),[{rule:'Integrated Tactics',effect:'hit'}]);
});

test('Integrated Tactics combines unit range and sight without granting an individual out-of-range shot', async()=>{
  const {baseDistance,visibleToShooter}=await import('@techlab/protocol');
  const profile={...guard,count:2,keywords:['Astra Militarum','Infantry'],footprint:{shape:'round' as const,diameter:25}};
  const cultist={...guard,keywords:['Genestealer Cults','Infantry']};
  const own=applyAction(initial,[],1,{type:'setRoster',detachments:['Brood Brothers Auxilia'],roster:[{name:'Cadians',models:[profile]},{name:'Cult',models:[cultist]}]}).state;
  const both=applyAction(own,[],2,{type:'setRoster',roster:[{name:'Target',models:[{...guard,footprint:{shape:'round',diameter:25}}]}]}).state;
  const [near,far,cult,enemy]=both.models!;
  near.position={x:16.5,y:18};far.position={x:15.4,y:20.6};cult.position={x:8,y:8};enemy.position={x:35.2,y:18};
  const polygon=[{x:22,y:16.5},{x:22.5,y:16.5},{x:22.5,y:19.3},{x:22,y:19.3}];
  const state={...both,firstPlayer:1 as const,active:1 as const,phase:2,round:2,layout:layout.parse({id:'integrated',name:'Integrated',objectives:[],terrain:[{name:'Wall',category:'light',polygon,height:12,platforms:[]}]})};
  assert.ok(baseDistance(near,enemy)<=18);assert.ok(baseDistance(far,enemy)>18);
  assert.equal(visibleToShooter(state,near,enemy),false);assert.equal(visibleToShooter(state,far,enemy),true);
  const selected=applyAction(state,[],1,{type:'selectShootingUnit',id:near.id}).state;
  const marked=applyAction(selected,[],1,{type:'markForTimedEffect',id:near.id,rule:'Integrated Tactics',target:'2-0',visible:true}).state;
  assert.equal(integratedTacticsTarget(marked,near.id),'2-0');
  assert.throws(()=> applyAction(marked,[],1,{type:'declareManualAttack',id:near.id,targets:['2-0']}),/Integrated Tactics/);
});

test('Final Day sacrifices a legal Cult unit, doubles healing with Synaptic Auger and scopes the Hit bonus', () => {
  const synapse = { ...guard, name: 'Winged Hive Tyrant', wounds: 10,
    keywords: ['Tyranids', 'Winged Hive Tyrant', 'Vanguard Invader', 'Synapse', 'Character'] };
  const cultist = { ...guard, wounds: 5, keywords: ['Genestealer Cults', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Final Day'], roster: [
    { name: 'Winged Hive Tyrant', models: [synapse], enhancements: ['Synaptic Auger'] },
    { name: 'Neophyte Hybrids', models: [cultist] },
  ] }).state;
  const [tyrant, offering] = own.models!;
  tyrant.wounds = 1;
  tyrant.position = { x: 8, y: 8 };
  offering.position = { x: 10, y: 8 };
  const state: Snapshot = { ...own, round: 2, firstPlayer: 1, phase: 1, active: 1,
    pending: { type: 'transition', reaction: null, approvals: [1] } };
  assert.equal(psionicParasitismOptions(state, 1).length, 1);
  const action = { type: 'usePsionicParasitism', id: tyrant.id, recipient: tyrant.id, sacrifice: offering.id } as const;
  const used = withRecordedMatchRandom([6], () => applyAction(state, [], 1, action)).state;
  assert.deepEqual(used.models?.map(model => model.wounds), [9, 1]);
  assert.throws(() => applyAction(used, [], 1, action), /Psionic Parasitism/);
  assert.equal(psionicParasitismApplies(used, tyrant.id), true);
  assert.equal(psionicParasitismApplies({ ...used, round: 3, phase: 0 }, tyrant.id), true);
  assert.equal(psionicParasitismApplies({ ...used, round: 3, phase: 1 }, tyrant.id), false);
});

test('Killer Reputation identifies only eligible models and enhanced ranged Strength belongs to their unit', () => {
  const hero = { ...guard, name: 'Kelermorph', keywords: ['GENESTEALER CULTS', 'CHARACTER', 'KELERMORPH'] };
  const companion = { ...guard, keywords: ['GENESTEALER CULTS', 'INFANTRY'] };
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Heroes of the Uprising'], roster: [
    { name: 'Kelermorph', models: [hero, companion], enhancements: ['Contraband Munitions'] },
  ] }).state;
  const [killer, ordinary] = state.models!;
  assert.ok(boardModelProfile(state, killer)?.keywords.includes('KILLER'));
  assert.ok(!boardModelProfile(state, ordinary)?.keywords.includes('KILLER'));
  assert.equal(boardModelProfile(state, killer)?.weapons?.[0].strength, 6);
  assert.equal(boardModelProfile(state, ordinary)?.weapons?.[0].strength, 6);
});

test('Xenocult heals its Neophytes inside a terrain area and their upgrade reduces enemy Detection Range', () => {
  const cult = { ...guard, name: 'Neophyte Hybrid', count: 2, keywords: ['Genestealer Cults', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Xenocult Masses'], roster: [
    { name: 'Neophyte Hybrids', models: [cult], enhancements: ['Devious Disguises (Upgrade)'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [first, second, enemy] = both.models!;
  first.position = { x: 10, y: 10 }; first.wounds = 1;
  second.position = { x: 12, y: 10 }; second.wounds = 1;
  enemy.position = { x: 20, y: 20 };
  const polygon = [{ x: 8, y: 8 }, { x: 14, y: 8 }, { x: 14, y: 12 }, { x: 8, y: 12 }];
  const ready: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [2],
    formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    layout: layout.parse({ id: 'xenocult', name: 'Ruins', objectives: [], terrain: [], terrainAreas: [polygon] }) };
  assert.equal(increasedDetectionRange(ready, 2, first), -3);
  const started = withRecordedMatchRandom([6, 1], () => applyAction(ready, [], 1, { type: 'readyForFirstTurn' })).state;
  assert.equal(started.active, 1);
  assert.deepEqual(started.reanimation?.queue, [{ unit: '1-0', rule: 'Hordes of the Faithful', remaining: 3 }]);
  // Unit healing chooses an injured model per wound; an unambiguous last wound is automatic.
  const selected = applyAction(started, [], 1, { type: 'resolveReanimation', unit: '1-0', target: first.id }).state;
  assert.equal(selected.reanimation?.queue[0].remaining, 2);
  const healed = applyAction(selected, [], 1, { type: 'resolveReanimation', unit: '1-0', target: first.id }).state;
  assert.equal(healed.reanimation, undefined);
  assert.deepEqual(healed.models?.filter(model => model.owner === 1).map(model => model.wounds), [3, 2]);
});

test('Cult allies respect Warlord, points and keyword requirements', () => {
  const warlord = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Infantry', 'Character'] };
  const allied = { ...guard, name: 'Kasrkin', keywords: ['Astra Militarum', 'Infantry'] };
  const assign = (profile: ModelProfile, points = 400) => applyAction(initial, [], 1, { type: 'setRoster',
    detachments: ['Brood Brothers Auxilia'], roster: [{ name: 'Primus', models: [warlord] }, { name: profile.name, points, models: [profile] }] }).state;
  assert.throws(() => assign({ ...allied, keywords: [...allied.keywords, 'AIRCRAFT'] }), /Brood Brothers/);
  assert.throws(() => assign({ ...allied, name: 'Ratlings', keywords: [...allied.keywords, 'RATLINGS'] }), /Brood Brothers/);
  assert.throws(() => assign({ ...allied, keywords: ['ORKS','INFANTRY'] }), /Genestealer Cults/);
  assert.throws(() => applyAction(initial, [], 1, { type: 'setRoster', armyFaction:'Genestealer Cults',
    detachments:['Host of Ascension'], roster:[{name:'Primus',models:[warlord]},{name:allied.name,models:[allied]}] }), /Brood Brothers/);
  assert.throws(() => assign({ ...allied, keywords: [...allied.keywords, 'WARLORD'] }), /Warlord/);
  const own = assign(allied, 501);
  assert.deepEqual(factionWarlordOptions(own, 1).map(model => model.unit), ['Primus']);
  const ready: Snapshot = { ...own, setup: { sideWinner: 1, defender: 1, ready: [] } };
  assert.throws(() => applyAction(ready, [], 1, { type: 'declareFormation', formation: { pointLimit: 1000, reserves: [], passengers: [] } }), /Brood Brothers.*500/);
});

test('Brood Brothers recheck a sealed size-less roster and require a Cult Warlord at readiness', () => {
  const cult:ModelProfile = {...guard,name:'Cult trooper',keywords:['GENESTEALER CULTS','INFANTRY']};
  const cast:ModelProfile = {...guard,name:'Castellan',keywords:['ASTRA MILITARUM','CHARACTER','INFANTRY']};
  const own = applyAction(initial, [], 1, {type:'setRoster',armyFaction:'Genestealer Cults',detachments:['Brood Brothers Auxilia'],
    roster:[{name:'Cult',models:[cult],points:70},{name:'Allies',models:[cast],points:505}]}).state;
  const both = applyAction(own, [], 2, {type:'setRoster',armyFaction:'Astra Militarum',detachments:['Combined Arms'],
    roster:[{name:'Castellan',models:[cast],points:55}]}).state;
  const setup: Snapshot = {...both,setup:{sideWinner:1,defender:1,ready:[]}};
  assert.throws(()=>applyAction(setup,[],1,{type:'readyForFirstTurn'}),/Warlord/);
  const sealed = applyAction(setup,[],1,{type:'declareFormation',formation:{reserves:[],passengers:[]}}).state;
  assert.throws(()=>applyAction(sealed,[],2,{type:'declareFormation',formation:{pointLimit:1000,reserves:[],passengers:[]}}),/Brood Brothers.*500/);
});

test('Battle-shocked Kasrkin can select Warrior Elite, but a new Battle-shock ends the order', () => {
  const kas:ModelProfile = {...guard,name:'Kasrkin',keywords:['ASTRA MILITARUM','INFANTRY'],rules:['Warrior Elite']};
  const cult:ModelProfile = {...guard,name:'Magus',keywords:['GENESTEALER CULTS','CHARACTER']};
  const own = applyAction(initial, [], 1, {type:'setRoster',armyFaction:'Genestealer Cults',detachments:['Brood Brothers Auxilia'],
    roster:[{name:'Kasrkin',models:[kas]},{name:'Magus',models:[cult]}]}).state;
  const [m,c]=own.models!;m.position={x:15,y:20};c.position={x:10,y:10};m.battleShocked=true;
  const open:Snapshot={...own,firstPlayer:1,active:1,phase:1,round:2,phaseOpening:'2:1:1'};
  assert.ok(guardOrderOptions(open,1,m.id,'warriorElite'));
  const order={type:'issueGuardOrder',id:m.id,target:'1-0',source:'warriorElite',order:'Move! Move! Move!'} as const;
  const selected=applyAction(open,[],1,order).state;
  assert.ok(hasGuardOrder(selected,selected.models![0],'Move! Move! Move!'));
  assert.equal(movementCharacteristic(selected,selected.models![0]),m.movement+3);
  const cleared=applyAction(selected,[],1,{type:'setBattleShock',id:m.id,shocked:false}).state;
  const shocked=applyAction(cleared,[],1,{type:'setBattleShock',id:m.id,shocked:true}).state;
  assert.equal(hasGuardOrder(shocked,shocked.models![0],'Move! Move! Move!'),false);
  assert.equal(shocked.warriorEliteOrders?.['1-0']?.round,2);
  assert.throws(()=>applyAction(shocked,[],1,order),/приказ/);
});

test('GSC profile enhancements scope defensive rerolls, Overwatch and offensive benefits to their bearers', () => {
  const cult = { ...guard, name: 'Magus', keywords: ['Genestealer Cults', 'Infantry', 'Character', 'Magus'] };
  const profile = (detachment: string, enhancement: string, model = cult) => applyAction(initial, [], 1,
    { type: 'setRoster', detachments: [detachment], roster: [{ name: model.name, models: [model], enhancements: [enhancement] }] }).state;
  const reliquant = profile('Xenocreed Congregation', 'Gene-sire’s Reliquant');
  assert.equal(commanderMoraleReroll(reliquant, reliquant.models![0]), 'Gene-sire’s Reliquant');
  const firepoint = profile('Brood Brothers Auxilia', 'Fire-point Commander');
  assert.equal(ordinaryOverwatchHitThreshold(firepoint, firepoint.models![0].id), 5);
  const demonic = profile('Final Day', 'Enraptured Damnation');
  assert.equal(overwatchTargetProtection(demonic, demonic.models![0].id), 'Enraptured Damnation');
  const hero = profile('Brood Brothers Auxilia', 'The Hero Returned');
  assert.equal(boardModelProfile(hero, hero.models![0])?.leadership, 6);
  const reprisal = profile('Brood Brothers Auxilia', 'Adaptive Reprisal');
  reprisal.models![0].position = { x: 10, y: 10 };
  assert.ok([...stratagemDiscounts(reprisal, 1, reprisal.models![0].id, 'heroicIntervention').values()]
    .some(choice => choice.name === 'Adaptive Reprisal' && !choice.independent));
  const vanguard = profile('Final Day', 'Vanguard Tyrant', { ...guard, name: 'Winged Hive Tyrant',
    keywords: ['Tyranids', 'Character', 'Winged Hive Tyrant', 'Vanguard Invader'], weapons: [{ ...guard.weapons![0], range: null }] });
  assert.equal(boardModelProfile(vanguard, vanguard.models![0])?.weapons?.[0].strength, 5);
  assert.equal(boardModelProfile(vanguard, vanguard.models![0])?.weapons?.[0].ap, -1);
  const toxins = profile('Heroes of the Uprising', 'Gene-tailored Toxins', { ...cult, name: 'Sanctus', keywords: [...cult.keywords, 'SANCTUS'] });
  assert.equal(boardModelProfile(toxins, toxins.models![0])?.weapons?.[0].damage, 2);
});

test('Biosanctic enhancements alter deployment, melee and heroic intervention only for eligible bearers', () => {
  const carrier = { ...guard, name: 'Abominant', keywords: ['Genestealer Cults', 'Character', 'Abominant'],
    weapons: [{ ...guard.weapons![0], range: null }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Biosanctic Broodsurge'], roster: [
    { name: 'Abominant one', models: [carrier], enhancements: ['Predatory Instincts'] },
    { name: 'Abominant two', models: [carrier], enhancements: ['Biomorph Adaptation'] },
  ] }).state;
  const [scout, brawler] = roster.models!;
  scout.position = { x: 8, y: 8 };
  assert.equal(hasInfiltrators(roster, [scout]), true);
  assert.equal(hasInfiltrators(roster, [brawler]), false);
  assert.ok([...stratagemDiscounts(roster, 1, scout.id, 'heroicIntervention').values()].some(choice =>
    choice.name === 'Predatory Instincts' && choice.independent));
  assert.equal(boardModelProfile(roster, brawler)?.weapons?.[0].damage, 2);
  assert.equal(boardModelProfile(roster, brawler)?.weapons?.[0].ap, -1);
});

test('Outlander Claw allows a mounted bearer to shoot after Fall Back', () => {
  const bearer = { ...guard, name: 'Jackal Alphus', keywords: ['Genestealer Cults', 'Mounted', 'Character'],
    weapons: [{ ...guard.weapons![0], name: 'Cult sniper rifle' }] };
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Outlander Claw'], roster: [
    { name: bearer.name, models: [bearer], enhancements: ['Serpentine Tactics'] },
    { name: bearer.name, models: [bearer], enhancements: ['Starfall Shells'] },
  ] }).state;
  const [serpentine, starfall] = state.models!;
  state.fallBacks = { '1-0': { turn: cpTurn(state), mode: 'ordered', moved: true },
    '1-1': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  assert.equal(canShootAfterRetreat(state, serpentine), true);
  assert.equal(canShootAfterRetreat(state, starfall), false);
  assert.ok(boardModelProfile(state, starfall)?.rules?.includes('Starfall Shells'));
});

test('GSC shooting uses reserve critical effects and named bonuses against Characters', () => {
  const attacker = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Infantry', 'Character', 'Primus'] };
  const enemy = { ...guard, keywords: ['Character', 'Infantry'] };
  function fire(detachment: string, enhancement: string, dice: number[], fromReserve = false) {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: 'Primus', models: [attacker], enhancements: [enhancement] },
    ] }).state;
    const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [enemy] }] }).state;
    const [shooter, target] = both.models!;
    shooter.position = { x: 10, y: 12 }; target.position = { x: 18, y: 12 };
    const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, round: 2,
      arrivals: fromReserve ? { '1-0': { round: 2, active: 1, method: 'reserve' } } : undefined };
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: shooter.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom(dice, () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  }
  const ambush = fire('Host of Ascension', 'A Chink In Their Armour', [6, 3, 4], true);
  assert.equal(ambush?.extraHits, 1);
  assert.equal(ambush?.automaticWounds, 1);
  assert.equal(fire('Host of Ascension', 'Assassination Edict', [2], false)?.hit.threshold, 2);
  const denunciator = fire('Xenocreed Congregation', 'Denunciator of Tyrants', [2, 3, 4]);
  assert.equal(denunciator?.hit.threshold, 2);
  assert.equal(denunciator?.wound.threshold, 3);
});

test('Prowling Agitant opens a reactive move only after an enemy moves within 8 inches', () => {
  const carrier = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Host of Ascension'], roster: [
    { name: carrier.name, models: [carrier], enhancements: ['Prowling Agitant'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [bearer, enemy] = both.models!;
  bearer.position = { x: 20, y: 20 }; enemy.position = { x: 31, y: 20 };
  const movement: Snapshot = { ...both, round: 2, phase: 1, firstPlayer: 1, active: 2,
    layout: layout.parse({ id: 'prowl', name: 'Prowling Agitant', objectives: [], terrain: [] }) };
  const distant = applyAction(movement, [], 2, { type: 'moveUnit', id: enemy.id, position: { x: 30, y: 20 } }).state;
  assert.equal(distant.proximityMove, undefined);
  const close = applyAction(movement, [], 2, { type: 'moveUnit', id: enemy.id, position: { x: 27, y: 20 } }).state;
  assert.ok(close.proximityMove?.options.some(option => option.rule === 'Prowling Agitant'));
});

test('Deeds that Speak to the Masses sets the extra Resurgence points from the first Command phase', () => {
  const carrier = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Infantry', 'Character', 'Primus', 'Warlord'], rules: ['Cult Ambush'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Xenocreed Congregation'], roster: [
    { name: carrier.name, models: [carrier], enhancements: ['Deeds that Speak to the Masses'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [{ name: 'Enemy', models: [{...guard, keywords: ['Tyranids', 'Infantry', 'Character', 'Warlord']}] }] }).state;
  both.models!.forEach((model, index) => { model.position = { x: 12 + index * 10, y: 12 }; });
  const ready: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [2], formations: {
    1: { reserves: [], passengers: [], pointLimit: 1000 }, 2: { reserves: [], passengers: [] },
  } } };
  const started = withRecordedMatchRandom([6, 1], () => applyAction(ready, [], 1, { type: 'readyForFirstTurn' })).state;
  assert.equal(started.cultAmbush?.points[1], 8);
  assert.equal(started.cultAmbush?.points[2], undefined);
});

test('Biosanctic healing also works in the opponent’s Command phase and Alien Majesty never reduces OC below one', () => {
  const aberrant = { ...guard, name: 'Abominant', keywords: ['Genestealer Cults', 'Character', 'Abominant'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Biosanctic Broodsurge'], roster: [
    { name: 'Patient', models: [aberrant], enhancements: ['Mutagenic Regeneration'] },
    { name: 'Oppressor', models: [aberrant], enhancements: ['Alien Majesty'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
    { name: 'Enemy', models: [{ ...guard, oc: 2 }, { ...guard, oc: 1 }] },
  ] }).state;
  const [patient, oppressor, heavyOC, lightOC] = both.models!;
  patient.position = { x: 10, y: 10 }; patient.wounds = 1;
  oppressor.position = { x: 20, y: 20 };
  heavyOC.position = { x: 22, y: 19 };
  lightOC.position = { x: 22, y: 21 };
  const ready: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [2], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } }, layout: layout.parse({ id: 'majesty', name: 'Majesty', objectives: [{ name: 'Control', marker: { x: 22, y: 20 } }], terrain: [] }) };
  const started = withRecordedMatchRandom([1, 6], () => applyAction(ready, [], 1, { type: 'readyForFirstTurn' })).state;
  assert.equal(started.active, 2);
  assert.equal(started.models?.find(model => model.id === patient.id)?.wounds, 2);
  assert.equal(objectiveControlForState(started)[0].oc[2], 2);
});

test('Genestealer Cult attack enhancements report their sources and apply the selected debuff', () => {
  function fire(detachment: string, enhancement: string, shooter: ModelProfile, dice: number[], disembarked = false) {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: shooter.name, models: [shooter], enhancements: [enhancement] },
    ] }).state;
    const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [{ ...guard, wounds: 10 }] }] }).state;
    const [source, target] = both.models!;
    source.position = { x: 10, y: 10 }; target.position = { x: 16, y: 10 };
    const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, round: 2,
      arrivals: disembarked ? { '1-0': { round: 2, active: 1, method: 'transport' } } : undefined };
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return { source, target, state: withRecordedMatchRandom(dice, () => applyAction(pending, [], 2, { type: 'approve' })).state };
  }
  const cult = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Infantry', 'Character'] };
  const patriarch = { ...cult, name: 'Patriarch', keywords: [...cult.keywords, 'Patriarch'] };
  const talons = fire('Purestrain Broodswarm', 'Talons of the Sire', patriarch, [4, 1, 4, 6]);
  assert.equal(talons.state.lastShot?.dicePools?.[0].woundRerolls[0]?.source, 'Talons of the Sire');
  const commando = fire('Outlander Claw', 'Assault Commando', cult, [1, 5, 5, 6], true);
  assert.equal(commando.state.lastShot?.dicePools?.[0].hitRerolls[0]?.source, 'Assault Commando');
  const jackal = { ...cult, name: 'Jackal Alphus', keywords: [...cult.keywords, 'Mounted'],
    weapons: [{ ...guard.weapons![0], name: 'Cult sniper rifle' }] };
  const starfall = fire('Outlander Claw', 'Starfall Shells', jackal, [4, 1]);
  assert.equal(starfall.state.postShotChoice?.[0]?.rule, 'Starfall Shells');
  const marked = applyAction(starfall.state, [], 1, { type: 'resolvePostShotImpact', id: starfall.source.id, target: '2-0' }).state;
  assert.equal(marked.postShotEffects?.['2-0']?.[0]?.rule, 'Starfall Shells');
});

test('Final Day Inhuman Integration adds Sustained Hits only when friendly Tyranids are near the target', () => {
  const cult = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Character'] };
  const tyranid = { ...guard, name: 'Lictor', keywords: ['Tyranids', 'Vanguard Invader'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Final Day'], roster: [
    { name: cult.name, models: [cult], enhancements: ['Inhuman Integration'] }, { name: tyranid.name, models: [tyranid] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [guard] }] }).state;
  const [shooter, catalyst, target] = both.models!;
  shooter.position = { x: 10, y: 12 }; target.position = { x: 20, y: 12 };
  function fire(x: number, surge = false) {
    catalyst.position = { x, y: 16 };
    let phase: Snapshot = { ...both, round: 2, firstPlayer: 1, phase: 2, active: 1,
      phaseOpening: '2:1:2', scores: { 1: { primary: 0, secondary: 0, cp: 2 }, 2: { primary: 0, secondary: 0, cp: 0 } } };
    phase = applyAction(phase, [], 1, surge ?
      { type: 'useRosterStratagem', rule: 'Psi Surge', units: ['1-1'] } :
      { type: 'declineOpeningRosterStratagem', rule: 'Psi Surge' }).state;
    const proposal = applyAction(phase, [], 1, { type: 'proposeShot', attacker: shooter.id, target: target.id, weapon: 0 }).state;
    return withEvaluationSeed(1542, () => applyAction(proposal, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  }
  assert.equal(fire(19)?.extraHits, 1);
  assert.equal(fire(19)?.hit.threshold, 2);
  assert.equal(fire(35)?.extraHits, 0);
  assert.equal(fire(35)?.hit.threshold, 3);
  const extended = fire(27, true);
  assert.equal(extended?.hit.threshold, 2);
  assert.equal(extended?.extraHits, 0);
});

test('Final Day Psi Surge retains its reuse lock until next own Command has ended', () => {
  const tyranid = { ...guard, name: 'Lictor', keywords: ['Tyranids', 'Vanguard Invader'] };
  const army = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Final Day'], roster: [
    { name: tyranid.name, models: [tyranid] }, { name: tyranid.name, models: [tyranid] },
  ] }).state;
  army.models!.forEach((model, i) => { model.position = { x: 15 + 6 * i, y: 15 }; });
  const get = (round: number, active: 1 | 2, phase: 0 | 1 | 4) =>
    ({ round, active, phase, phaseOpening: [round, active, phase].join(':') });
  const proposal = { type: 'useRosterStratagem' as const, rule: 'Psi Surge' as const, units: ['1-1'] };
  for (const active of [1, 2] as const) {
    const opening: Snapshot = { ...army, firstPlayer: 1, ...get(2, active, 4),
      scores: { 1: { primary: 0, secondary: 0, cp: 3 }, 2: { primary: 0, secondary: 0, cp: 0 } } };
    const purchased = applyAction(opening, [], 1, { ...proposal, units: ['1-0'] }).state;
    assert.throws(() => applyAction({ ...purchased, ...get(3, 1, 0) }, [], 1, proposal), /цели|стратагем/i);
    if (active === 1) assert.throws(() => applyAction({ ...purchased, ...get(2, 2, 1) }, [], 1, proposal), /цели|стратагем/i);
    const next = applyAction({ ...purchased, ...get(3, 1, 1) }, [], 1, proposal).state;
    assert.equal(next.scores?.[1]?.cp, 1);
  }
});

test('Cartographic Data-leech improves borrowed guns and leaves the transport’s own weapon unchanged', () => {
  const tech = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Infantry', 'Character'] };
  const transport = { ...guard, name: 'Goliath Truck', keywords: ['Genestealer Cults', 'Vehicle', 'Transport'], rules: ['Firing Deck 2'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Outlander Claw'], roster: [
    { name: transport.name, models: [transport] }, { name: tech.name, models: [tech], enhancements: ['Cartographic Data-leech'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Target', models: [guard] }] }).state;
  const [carrier, passenger, enemy] = both.models!;
  carrier.position = { x: 10, y: 12 }; enemy.position = { x: 17, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [{ unit: 1, transport: carrier.id }] }, 2: { reserves: [], passengers: [] },
    } } };
  function fire(passengerId?: string) {
    const proposal = applyAction(state, [], 1, { type: 'proposeShot', attacker: carrier.id, target: enemy.id, weapon: 0, passenger: passengerId }).state;
    return withRecordedMatchRandom([2, 1], () => applyAction(proposal, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.hit.threshold;
  }
  assert.equal(fire(passenger.id), 2);
  assert.equal(fire(), 3);
});

test('Inspired to Greatness offers a free damage reroll through the attack dice window', () => {
  const gunner = { ...guard, name: 'Primus', keywords: ['Genestealer Cults', 'Character', 'Primus'],
    weapons: [{ ...guard.weapons![0], damage: 'D6' as const }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Xenocult Masses'], roster: [
    { name: gunner.name, models: [gunner], enhancements: ['Inspired to Greatness'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 10 }] }] }).state;
  const [primus, enemy] = both.models!;
  primus.position = { x: 10, y: 10 }; enemy.position = { x: 16, y: 10 };
  const phase: Snapshot = { ...both, phase: 2, active: 1, firstPlayer: 1 };
  const proposal = applyAction(phase, [], 1, { type: 'proposeShot', attacker: primus.id, target: enemy.id, weapon: 0 }).state;
  const opened = withEvaluationSeed(290, () => applyAction(proposal, [], 2, { type: 'approve' })).state;
  assert.equal(opened.attackRollWindow?.rule, 'Inspired to Greatness', JSON.stringify(opened.lastShot?.dicePools));
  const rerolled = withRecordedMatchRandom([5], () => applyAction(opened, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })).state;
  assert.equal(rerolled.lastShot?.dicePools?.[0]?.damageDice[0]?.rerolls?.[0]?.source, 'Inspired to Greatness');
});

test('Grey Knight enhancements apply only to their eligible profiles and Mailed Fist grants Assault after Advance', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Terminator', 'Infantry', 'Character'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], name: 'Blade', range: null }] };
  const vehicle = { ...guard, name: 'Dreadnought', keywords: ['Grey Knights', 'Vehicle', 'Walker', 'Character'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster',
    detachments: ['Hallowed Conclave', 'Sanctic Spearhead', 'Fires of Purgation', 'Brotherhood Strike'], roster: [
      { name: knight.name, models: [knight], enhancements: ['Sanctic Reaper', 'Eye of the Augurium', 'Nemesis Rounds'] },
      { name: vehicle.name, models: [vehicle], enhancements: ['Driven by Duty'] },
      { name: 'Purgation Squad', models: [knight], enhancements: ['Boons of Deimos (Upgrade)', 'Precognicient Volleys (Upgrade)'] },
      { name: 'Librarian', models: [knight], enhancements: ['Tome of Forbidden Ways', 'Blinding Aura'] },
    ] }).state;
  const [terminator, dread, purgator, librarian] = own.models!;
  own.models!.forEach((model, index) => { model.position = { x: 8 + index * 3, y: 10 }; });
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 2, round: 1,
    advances: { '1-1': { turn: 3, roll: 6, fixed: true } }, fallBacks: { '1-0': { turn: 3, mode: 'ordered', moved: true } },
    arrivals: { '1-3': { round: 1, active: 1, method: 'reserve', deepStrike: true } } };
  assert.equal(boardModelProfile(state, terminator)?.weapons?.[1]?.attacks, 4);
  assert.equal(canShootAfterRetreat(state, terminator), true);
  assert.equal(ordinaryOverwatchHitThreshold(state, terminator.id), 5);
  assert.ok([...stratagemDiscounts(state, 1, terminator.id, 'heroicIntervention').values()].some(choice =>
    choice.name === 'Eye of the Augurium' && choice.independent));
  assert.equal(fixedAdvance({ ...state, phase: 1 }, dread.id)?.distance, 6);
  assert.ok(boardModelProfile(state, dread)?.weapons?.[0]?.keywords.includes('Assault'));
  assert.equal(fightMoveDistance(state, dread), 6);
  assert.equal(fightMoveDistance(state, terminator), 3);
  assert.equal(boardModelProfile(state, purgator)?.weapons?.[0]?.strength, 6);
  assert.equal(purgationSnapThreshold(state, purgator), 5);
  assert.equal(purgationSnapThreshold(state, terminator), undefined);
  assert.equal(gateOfInfinityRemaining(state, 1), 4);
  assert.equal(overwatchTargetProtection(state, librarian.id), 'Blinding Aura');
});

test('Warpbane captures Hallowed Ground at phase opening and applies Purifier bubbles and enhancements', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Infantry', 'Character'],
    weapons: [{ ...guard.weapons![0], name: 'Nemesis weapon', range: null }] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Warpbane Task Force'], roster: [
    { name: 'Champion', models: [knight], enhancements: ['Radiant Champion', 'Mandulian Reliquary', 'Phial of the Abyss'] },
    { name: 'Purifier Squad', models: [{ ...knight, keywords: ['Grey Knights', 'Purifier Squad', 'Infantry'] }] },
  ] }).state;
  const [champion, purifier] = own.models!;
  champion.position = { x: 30, y: 20 }; purifier.position = { x: 20, y: 20 };
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    layout: layout.parse({ id: 'hallowed', name: 'Hallowed', terrain: [], objectives: [{ name: 'Centre', marker: champion.position }],
      zones: { defender: [{ x: 0, y: 0 }, { x: 0, y: 44 }, { x: 10, y: 44 }, { x: 10, y: 0 }],
        attacker: [{ x: 50, y: 0 }, { x: 50, y: 44 }, { x: 60, y: 44 }, { x: 60, y: 0 }] } }) };
  assert.equal(objectiveControlForState(state)[0].oc[1], 4);
  assert.ok(boardModelProfile(state, champion)?.rules?.includes('Stealth'));
  assert.ok(boardModelProfile(state, champion)?.weapons?.[0]?.keywords.includes('Precision'));
  assert.equal(whollyInHallowedGround(state, champion), false);
  captureHallowedGround(state, 1);
  assert.equal(whollyInHallowedGround(state, champion), true);
  assert.equal(whollyInHallowedGround({ ...state, phase: 2 }, champion), false);
  champion.position = { x: 24, y: 20 };
  assert.equal(whollyInHallowedGround({ ...state, phase: 2 }, champion), true);
});

test('Grey Knight opening enhancements last for their intended phase or round', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Terminator', 'Infantry', 'Character'],
    weapons: [{ ...guard.weapons![0], name: 'Nemesis weapon', range: null }] };
  const state = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Augurium Task Force', 'Warpbane Task Force'], roster: [
    { name: 'Champion', models: [knight], enhancements: ['Grimoire of Conjunctions', 'Shield of Prophecy', 'Paragon of Sanctity'] },
    { name: 'Warrior', models: [{ ...knight, keywords: ['Grey Knights', 'Infantry'] }] },
  ] }).state;
  const [bearer, target] = state.models!;
  bearer.position = { x: 13, y: 13 }; target.position = { x: 16, y: 13 };
  const command: Snapshot = { ...state, firstPlayer: 1, round: 2, phase: 0, active: 1, phaseOpening: '2:1:0' };
  assert.ok(greyKnightEnhancementOptions(command, 1, bearer.id).some(option => option.rule === 'Shield of Prophecy'));
  const shielded = applyAction(command, [], 1, { type: 'useGreyKnightEnhancement', id: bearer.id, rule: 'Shield of Prophecy' }).state;
  assert.equal(boardModelProfile(shielded, bearer)?.toughness, 6);
  assert.equal(boardModelProfile({ ...shielded, round: 3 }, bearer)?.toughness, 4);
  const fight: Snapshot = { ...shielded, phase: 4, phaseOpening: '2:1:4' };
  const prepared = applyAction(fight, [], 1, { type: 'useGreyKnightEnhancement', id: bearer.id, rule: 'Grimoire of Conjunctions' }).state;
  assert.equal(boardModelProfile(prepared, bearer)?.weapons?.[0]?.strength, 8);
  const chosen = applyAction(prepared, [], 1, { type: 'useGreyKnightEnhancement', id: bearer.id, rule: 'Paragon of Sanctity', target: '1-1' }).state;
  assert.equal(whollyInHallowedGround(chosen, target), true);
  assert.equal(whollyInHallowedGround(chosen, bearer), false);
  assert.throws(() => applyAction(chosen, [], 1, { type: 'useGreyKnightEnhancement', id: bearer.id, rule: 'Paragon of Sanctity', target: '1-0' }));
});

test('Grey Knights open proper movement windows and Prescient Redeployment requires spare Gate of Infinity capacity', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Terminator', 'Infantry', 'Character'],
    rules: ['Gate of Infinity'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Augurium Task Force', 'Banishers'], roster: [
    { name: knight.name, models: [knight], enhancements: ['One Foot in the Future', 'Ephemeral Tome'] },
  ] }).state;
  const [bearer] = own.models!;
  bearer.position = { x: 12, y: 12 };
  const movement: Snapshot = { ...own, firstPlayer: 1, round: 2, phase: 1, active: 1, phaseOpening: '2:1:1',
    setup: { sideWinner: 1, ready: [1, 2], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const redeploy = { type: 'returnToReserves', id: bearer.id, mode: 'reserve',
    source: { kind: 'datasheet', rule: 'Prescient Redeployment' } } as const;
  assert.ok(reserveReturnOptions(movement, 1, bearer.id).some(option => option.rule === 'Prescient Redeployment'));
  assert.throws(() => applyAction({ ...movement, gateOfInfinity: { 1: { turn: 3, units: ['1-1', '1-2', '1-3'] } } }, [], 1, redeploy));
  assert.equal(applyAction(movement, [], 1, redeploy).state.models?.[0].position, null);
  const arrived: Snapshot = { ...movement, arrivals: { '1-0': { round: 2, active: 1, method: 'reserve' } } };
  assert.equal(greyKnightMoveOptions(arrived, 1, bearer.id)[0]?.rule, 'One Foot in the Future');
  const foot = withRecordedMatchRandom([4], () => applyAction(arrived, [], 1, {
    type: 'useGreyKnightMove', id: bearer.id, rule: 'One Foot in the Future',
  })).state;
  assert.equal(foot.proximityMove?.options[0]?.limit, 4);
  assert.equal(foot.shootingMoveChargeBlocked?.['1-0'], cpTurn(arrived));
  const shooting: Snapshot = { ...movement, phase: 2, phaseOpening: '2:1:2' };
  assert.equal(greyKnightMoveOptions(shooting, 1, bearer.id)[0]?.rule, 'Ephemeral Tome');
});

test('Channelled Force rolls Leadership once per activation and grants the selected Psychic melee rule', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Terminator', 'Character'],
    weapons: [{ ...guard.weapons![0], name: 'Force sword', range: null, keywords: ['Psychic'] }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Banishers'], roster: [{ name: knight.name, models: [knight] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [bearer, enemy] = both.models!;
  bearer.position = { x: 10, y: 10 }; enemy.position = { x: 12, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const select = { type: 'chooseChannelledForce', id: bearer.id, mode: 'lethal' } as const;
  assert.ok(channelledForceOption(state, 1, bearer.id));
  const failed = withRecordedMatchRandom([1, 1], () => applyAction(state, [], 1, select)).state;
  assert.equal(failed.channelledForce?.['1-0']?.mode, undefined);
  assert.throws(() => applyAction(failed, [], 1, select));
  const passed = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 1, select)).state;
  const pending = applyAction(passed, [], 1, { type: 'proposeShot', mode: 'melee', attacker: bearer.id, target: enemy.id, weapon: 0 }).state;
  const rolled = withRecordedMatchRandom([6, 5], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.lastShot?.dicePools?.[0]?.automaticWounds, 1);
});

test('Sigil of Exigence prevents close placement and lets the attacker select a new legal target', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Character', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctic Spearhead'], roster: [
    { name: knight.name, models: [knight], enhancements: ['Sigil of Exigence'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Shooter', models: [guard] }] }).state;
  const [bearer, enemy] = both.models!;
  bearer.position = { x: 10, y: 12 }; enemy.position = { x: 20, y: 12 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, phase: 2, active: 2 };
  const aimed = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: bearer.id, weapon: 0 }).state;
  assert.equal(sigilOfExigenceOptions(aimed, 1).length, 1);
  const react = (x: number) => applyAction(aimed, [], 1, { type: 'resolveSigilOfExigence', id: bearer.id,
    placements: [{ id: bearer.id, position: { x, y: 12, z: 0 } }] });
  assert.throws(() => react(25), /8″/);
  const teleported = react(45);
  assert.equal(teleported.state.models?.[0].position?.x, 45);
  const pending = teleported.state.pending;
  assert.ok(pending?.type === 'shot' && pending.sigilRetarget);
  assert.deepEqual(pending.sigilRetarget.slots.map(slot => slot.slot), [0]);
  assert.equal(applyAction(teleported.state, [], 2, { type: 'resolveSigilRetarget', targets: [] }).state.pending, null);
  assert.match(teleported.label, /новые цели/);
  assert.equal(sigilOfExigenceOptions(applyAction(aimed, [], 1, { type: 'resolveSigilOfExigence', id: bearer.id }).state, 1).length, 0);
});

test('Grey Knight movement and weapon benefits honor deployment, disembarkation and Psychic targeting', () => {
  const knight = { ...guard, name: 'Interceptor', keywords: ['Grey Knights', 'Infantry', 'Character'],
    rules: ['Deep Strike', 'Personal Teleporters'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster',
    detachments: ['Immaterial Interdiction', 'Sanctic Spearhead', 'Argent Assault'], roster: [
      { name: 'Interceptor Squad', models: [knight], enhancements: ['Predestined Coordinates (Upgrade)', 'Astral Overlap (Upgrade)'] },
      { name: 'Champion', models: [{ ...knight, keywords: [...knight.keywords, 'Terminator'] }],
        enhancements: ['Quickening Foci', 'Spiritus Machina', 'Psychic Celerity', 'Vigilance of Titan'] },
    ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [interceptor, champion, enemy] = both.models!;
  interceptor.position = { x: 10, y: 10 }; champion.position = { x: 14, y: 10 }; enemy.position = { x: 20, y: 10 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 1, round: 1,
    arrivals: { '1-1': { round: 1, active: 1, method: 'transport' } } };
  assert.equal(mayEnterReserveInFirstRound(state, interceptor.id), true);
  assert.ok(boardModelProfile(state, interceptor)?.rules?.includes('Stealth'));
  assert.equal(freeChargeRerollRule(state, 1, champion.id), 'Quickening Foci');
  assert.equal(detachmentChargeRollBonus(state, champion), 1);
  const shooting: Snapshot = { ...state, phase: 2, phaseOpening: '1:1:2' };
  const detected = applyAction(shooting, [], 1, { type: 'markForTimedEffect', id: champion.id,
    target: '2-0', rule: 'Vigilance of Titan', visible: true }).state;
  assert.equal(increasedDetectionRange(detected, 1, enemy), 6);
  const attack = applyAction(detected, [], 1, { type: 'proposeShot', attacker: champion.id, target: enemy.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([4, 2, 5, 5], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Spiritus Machina');
  const aimed = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: interceptor.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([1], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.ok(fired.proximityMove?.options[0]?.reactionRules?.includes('Echojump'));
  assert.ok(fired.proximityMove?.options[0]?.reactionRules?.includes('Personal Teleporters'));
  const surge = withRecordedMatchRandom([4], () => applyAction(fired, [], 1, { type: 'acceptProximityMove', unit: '1-0',
    reactionRule: 'Echojump', surgeTarget: '2-0' })).state;
  assert.equal(surge.proximityMove?.options[0]?.limit, 5);
  assert.equal(surge.proximityMove?.options[0]?.surge, true);
  assert.throws(() => applyAction(surge, [], 1, { type: 'acceptProximityMove', unit: '1-0', reactionRule: 'Personal Teleporters' }));
});

test('Grey Knights resolve Searing Soulflame, Pyresoul and Inescapable Judgement with their specific roll timings', () => {
  const knight = { ...guard, name: 'Brother-Captain', keywords: ['Grey Knights', 'Infantry', 'Character'],
    rules: ['Righteous Persecution'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Fires of Purgation', 'Banishers', 'Hallowed Conclave'], roster: [
    { name: 'Purgation Squad', models: [knight], enhancements: ['Pyresoul (Psychic)', 'Inescapable Judgement (Psychic)'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 12 }] }] }).state;
  const [bearer, target] = both.models!;
  bearer.position = { x: 10, y: 10 }; target.position = { x: 16, y: 10 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, phaseOpening: '1:1:2' };
  const pyresoul = withRecordedMatchRandom([3], () => applyAction(shooting, [], 1, { type: 'useShootingPower', id: bearer.id,
    target: '2-0', visible: true, rule: 'Pyresoul (Psychic)' })).state;
  assert.equal(pyresoul.models?.[1].wounds, 10);
  const attacked = applyAction(pyresoul, [], 1, { type: 'proposeShot', attacker: bearer.id, target: target.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([4, 2], () => applyAction(attacked, [], 2, { type: 'approve' })).state;
  assert.equal(fired.postShotChoice?.[0]?.rule, 'Righteous Persecution');
  const shocked = withRecordedMatchRandom([3, 4], () => applyAction(fired, [], 1, { type: 'resolvePostShotImpact', id: bearer.id, target: '2-0' }));
  assert.match(shocked.label, /Searing Soulflame/);
  assert.equal(shocked.state.battleShockResults?.at(-1)?.penalty, 1);
  target.position = { x: 12, y: 10 };
  const retreat: Snapshot = { ...both, firstPlayer: 1, active: 2, phase: 1, fallBackInterruption: {
    owner: 1, unit: '2-0', id: target.id, mode: 'ordered', options: [{ id: bearer.id, rule: 'Inescapable Judgement (Psychic)' }],
  } };
  const judgement = withRecordedMatchRandom([6, 2], () => applyAction(retreat, [], 1, { type: 'resolveFallBackInterruption',
    id: bearer.id, rule: 'Inescapable Judgement (Psychic)' })).state;
  assert.equal(judgement.models?.[1].wounds, 8);
});

test('Brotherhood Strike resolves Banishing Wave on arrival, then Fury of Titan reports both reroll sources', () => {
  const knight = { ...guard, name: 'Librarian', keywords: ['Grey Knights', 'Infantry', 'Character'], rules: ['Deep Strike'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brotherhood Strike'], roster: [
    { name: knight.name, models: [knight], enhancements: ['Banishing Wave (Psychic)'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 8 }] }] }).state;
  const [bearer, enemy] = both.models!;
  enemy.position = { x: 25, y: 20 };
  const state: Snapshot = { ...both, firstPlayer: 1, round: 2, phase: 1, active: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } }, layout: layout.parse({ id: 'arrival', name: 'Arrival', objectives: [], terrain: [] }) };
  const arrived = withRecordedMatchRandom([6, 3], () => applyAction(state, [], 1, { type: 'arriveUnit', id: bearer.id,
    placements: [{ id: bearer.id, position: { x: 14, y: 20, z: 0 } }] }));
  assert.match(arrived.label, /Banishing Wave/);
  assert.equal(arrived.state.models?.[1].wounds, 6);
  const aim = applyAction({ ...arrived.state, phase: 2 }, [], 1, { type: 'proposeShot', attacker: bearer.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 4, 1, 4, 5], () => applyAction(aim, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Fury of Titan');
  assert.equal(resolved.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Fury of Titan');
});

test('Doomseer’s Amulet requires its bearer to arrive from Reinforcements and applies a morale penalty', () => {
  const knight = { ...guard, name: 'Librarian', keywords: ['Grey Knights', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Augurium Task Force'], roster: [
    { name: knight.name, models: [knight], enhancements: ['Doomseer’s Amulet'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [bearer, enemy] = both.models!;
  bearer.position = { x: 10, y: 12 }; enemy.position = { x: 18, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 1, round: 2 };
  const trigger = { type: 'markForTimedEffect', id: bearer.id, target: '2-0', visible: true, rule: 'Doomseer’s Amulet' } as const;
  assert.throws(() => applyAction(state, [], 1, trigger));
  const arrived: Snapshot = { ...state, arrivals: { '1-0': { method: 'reserve', round: 2, active: 1 } } };
  const resolved = withRecordedMatchRandom([3, 4], () => applyAction(arrived, [], 1, trigger)).state;
  assert.equal(resolved.battleShockResults?.at(-1)?.penalty, 1);
  assert.equal(resolved.models?.[1].battleShocked, true);
});

test('Banishers and Argent Assault apply attack modifiers only in their correct attack windows', () => {
  const knight = { ...guard, name: 'Librarian', keywords: ['Grey Knights', 'Infantry', 'Character'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], name: 'Blade', range: null }] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Banishers', 'Argent Assault'], roster: [
    { name: 'Paladin Squad', models: [knight], enhancements: ['Sigil of the Hunt', 'Sixty-sixth Seal'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, toughness: 6 }] }] }).state;
  const [bearer, enemy] = both.models!;
  bearer.position = { x: 10, y: 10 }; enemy.position = { x: 16, y: 10 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2 };
  const aim = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: bearer.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 4, 6, 6], () => applyAction(aim, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Sigil of the Hunt');
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
  enemy.position = { x: 12, y: 10 };
  const fight: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 4,
    fightMovement: { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const pending = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: bearer.id, target: enemy.id, weapon: 1 }).state;
  const strike = withRecordedMatchRandom([4, 4, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(strike.lastShot?.dicePools?.[0]?.wound.threshold, 4);
  assert.equal(strike.lastShot?.dicePools?.[0]?.saves[0]?.ap, 0);
});

function sanctifiedOratorsBattle() {
  const profile = { ...guard, name: 'Canoness', keywords: ['ADEPTA SORORITAS', 'CHARACTER'], wounds: 4 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctified Orators'], roster: [
    { name: 'Canoness', enhancements: ['Hagiomnifex (Upgrade)'], models: [profile] },
    { name: 'Sisters', models: [guard] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Rival', models: [{ ...guard, toughness: 4,
    weapons: [{ ...guard.weapons![0], strength: 5, range: 36 }] }] }] }).state;
  const [bearer, sisters, rival] = roster.models!;
  bearer.position = { x: 10, y: 12 };
  sisters.position = { x: 10, y: 15 };
  rival.position = { x: 17, y: 12 };
  bearer.wounds = 1;
  const open = (phase: number, active: 1 | 2 = 1, previous = roster): Snapshot => {
    const state: Snapshot = { ...previous, round: 2, active, phase, firstPlayer: 1 };
    return { ...state, phaseOpening: movementPhaseKey(state) };
  };
  const select = (state: Snapshot, mode?: NonNullable<Snapshot['hagiomnifex']>[string]['mode']) =>
    snapshot.parse(applyAction(state, [], 1, { type: 'selectHagiomnifex', unit: '1-0', mode }).state);
  return { bearer, sisters, rival, open, select };
}

test('Hagiomnifex opens once per unit per turn, and a skipped phase preserves the later choice', () => {
  const { bearer, open, select } = sanctifiedOratorsBattle();
  const start = open(0);
  assert.deepEqual(hagiomnifexOptions(start, 1).map(option => option.unit), ['1-0']);
  assert.deepEqual(hagiomnifexOptions(start, 2), []);
  assert.throws(() => select({ ...start, phaseOpening: undefined }, 'Sermon of Intolerance'));
  const skipped = select(start);
  assert.deepEqual(hagiomnifexOptions(skipped, 1), []);
  const used = select(open(1, 1, skipped), 'Catechism of Raging Fervour');
  assert.equal(movementCharacteristic(used, bearer), bearer.movement + 1);
  const later = open(2, 1, used);
  assert.equal(activeHagiomnifex(later, bearer.id), undefined);
  assert.equal(movementCharacteristic(later, bearer), bearer.movement);
  assert.throws(() => select(later, 'Rite of Revelation'));
  assert.equal(hagiomnifexOptions(open(0, 2, later), 1).length, 1);
});

test('Hagiomnifex reveals hidden units only to the bearer’s unit and automatically passes Battle-shock', () => {
  const { bearer, sisters, rival, open, select } = sanctifiedOratorsBattle();
  rival.position = { x: 27, y: 12 };
  const area = [{ x: 26, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 15 }, { x: 26, y: 15 }];
  const shooting = { ...open(2), layout: layout.parse({ id: 'rite', name: 'Rite', objectives: [], terrainAreas: [area],
    terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 2 }] }) };
  const rite = select(shooting, 'Rite of Revelation');
  assert.equal(hiddenBeyondDetection(shooting, bearer, rival), true);
  assert.equal(hiddenBeyondDetection(rite, bearer, rival), true);
  assert.equal(hiddenBeyondDetection(rite, bearer, rival, undefined, bearer.id), false);
  assert.equal(hiddenBeyondDetection(rite, sisters, rival, undefined, sisters.id), true);
  assert.throws(() => applyAction(shooting, [], 1, { type: 'proposeShot', attacker: bearer.id, target: rival.id, weapon: 0 }), /Hidden/);
  assert.equal(applyAction(rite, [], 1, { type: 'proposeShot', attacker: bearer.id, target: rival.id, weapon: 0 }).state.pending?.type, 'shot');
  const sermon = select(open(0), 'Sermon of Intolerance');
  const roll = applyAction(sermon, [], 1, { type: 'rollBattleShock', id: bearer.id, dice: [1, 1] }).state;
  assert.equal(roll.battleShockResults?.at(-1)?.passed, true);
  assert.deepEqual(roll.battleShockResults?.at(-1)?.dice, []);
  assert.equal(roll.battleShockResults?.at(-1)?.rule, 'Sermon of Intolerance');
});

test('Hagiomnifex changes authoritative wound thresholds through Strength and conditional defence', () => {
  const { bearer, rival, open, select } = sanctifiedOratorsBattle();
  function wound(state: Snapshot, attacker: typeof bearer, target: typeof rival) {
    const pending = applyAction(state, [], attacker.owner, { type: 'proposeShot', attacker: attacker.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 1], () => applyAction(pending, [], target.owner, { type: 'approve' }))
      .state.lastShot?.dicePools?.[0]?.wound.threshold;
  }
  assert.equal(wound(open(2), bearer, rival), 4);
  assert.equal(wound(select(open(2), 'Psalm of Righteous Smiting'), bearer, rival), 3);
  assert.equal(wound(open(2, 2), rival, bearer), 3);
  assert.equal(wound(select(open(2, 2), 'Chorus of Repudiation'), rival, bearer), 4);
});

test('Hymns of Battle excludes only the Sanctified Orators upgrade from the army enhancement count', () => {
  const character = { ...guard, keywords: ['ADEPTA SORORITAS', 'CHARACTER'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctified Orators', 'Chorus of Condemnation'], roster: [
    { name: 'Canoness', enhancements: ['Hagiomnifex (Upgrade)'], models: [character] },
    { name: 'Canoness with Jump Pack', enhancements: ['Clarion of Urgency'], models: [
      { ...character, keywords: [...character.keywords, 'CANONESS', 'JUMP PACK'], rules: ['Enhancement: Clarion of Urgency', 'Enhancement: Hagiomnifex'] },
    ] },
  ] }).state;
  assert.equal(armyEnhancementCount(snapshot.parse(roster), 1), 1);
  assert.equal(armyEnhancementCount({ ...roster, rosterSources: undefined }, 1), 1);
  assert.equal(armyEnhancementCount({ ...roster, rosterDetachments: { 1: ['Chorus of Condemnation'] } }, 1), 3);
  assert.equal(armyEnhancementCount(roster, 2), 0);
});

test('Hymns of Battle improves the Battle-shock threshold for friendly Sororitas Characters only', () => {
  const character = { ...guard, keywords: ['ADEPTA SORORITAS', 'CHARACTER'] };
  const infantry = { ...guard, keywords: ['ADEPTA SORORITAS', 'INFANTRY'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Sanctified Orators'], roster: [
    { name: 'Canoness', models: [character] }, { name: 'Battle Sisters', models: [infantry] },
  ] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Rival', models: [character] }] }).state;
  const state: Snapshot = { ...both, firstPlayer: 1, models: both.models!.map(model => ({ ...model, wounds: 1 })) };
  const [canoness, sisters, rival] = state.models!;
  function roll(current: Snapshot, id: string) {
    return applyAction(current, [], current.active, { type: 'rollBattleShock', id, dice: [3, 3] }).state.battleShockResults?.at(-1);
  }
  for (const [current, id, threshold] of [
    [state, canoness.id, 6], [state, sisters.id, 7], [{ ...state, active: 2 as const }, rival.id, 7],
    [{ ...state, rosterDetachments: {} }, canoness.id, 7],
  ] as const) {
    const result = roll(current, id);
    assert.equal(result?.leadership, threshold);
    assert.equal(result?.passed, threshold === 6);
  }
});

function armies() {
  const army = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
    { name: 'Raveners', models: [ravener] },
    { name: 'Trygon', models: [{ ...ravener, name: 'Trygon', keywords: ['Tyranids', 'Trygon'] }] },
  ] }).state;
  return applyAction(army, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
}

test('Surprise Assault rerolls a hit of 1 and records its source', () => {
  const roster = armies();
  const [source, , target] = roster.models!;
  source.position = { x: 10, y: 10 };
  target.position = { x: 19, y: 10 };
  const state = { ...roster, firstPlayer: 1 as const, active: 1 as const, phase: 2 };
  function fire(detachments: string[]) {
    const proposed = applyAction({ ...state, rosterDetachments: { 1: detachments } }, [], 1, {
      type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0,
    }).state;
    return withRecordedMatchRandom([1, 5, 4, 2], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  }
  assert.deepEqual(fire(['Subterranean Assault']).lastShot?.dicePools?.[0]?.hitRerolls,
    [{ index: 0, value: 5, source: 'Surprise Assault' }]);
  assert.deepEqual(fire([]).lastShot?.dicePools?.[0]?.hitRerolls, []);
});

test('Subterranean Assault grants BURROWER to both Mawloc and Trygon without changing native keywords', () => {
  const state = armies();
  const [ravener, trygon] = state.models!;
  assert.equal(isBurrowerUnit(state, 1, trygon.id), true);
  assert.equal(isBurrowerUnit(state, 1, '1-1'), true);
  assert.equal(isBurrowerUnit(state, 2, trygon.id), false);
  assert.equal(isBurrowerUnit({ ...state, rosterDetachments: {} }, 1, trygon.id), false);
  assert.equal(isBurrowerUnit({ ...state, rosterDetachments: {} }, 1, ravener.id), true);
  const mawloc = { ...state, models: [{ ...trygon, keywords: ['TYRANIDS', 'MAWLOC'] }] };
  assert.equal(isBurrowerUnit(mawloc, 1, trygon.id), true);
  const legacy = { ...state, models: [{ ...ravener, keywords: ['TYRANIDS'], unit: 'Raveners' }] };
  assert.equal(isBurrowerUnit(legacy, 1, ravener.id), true);
});

function reinforcementState(): Snapshot {
  const state = armies();
  state.models![2].position = { x: 30, y: 22 };
  return { ...state, firstPlayer: 1, active: 1, round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [], formations: {
      1: { reserves: [0, 1], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
  };
}

test('a reserve arrival queues a Tunnel Marker and another unit can emerge through it', () => {
  const state = reinforcementState();
  const [ravener, trygon] = state.models!;
  const ingress = { type: 'arriveUnit' as const, id: ravener.id,
    placements: [{ id: ravener.id, position: { x: 3, y: 22 } }] };
  const entered = applyAction(state, [], 1, ingress).state;
  assert.deepEqual(entered.pendingTunnelMarker, { owner: 1, unit: '1-0' });
  assert.throws(() => applyAction(entered, [], 1, { type: 'request' }), /Tunnel Marker/);
  assert.throws(() => applyAction(entered, [], 2, { type: 'placeTunnelMarker', position: { x: 3, y: 22 } }), /Tunnel Marker/);
  assert.throws(() => applyAction(entered, [], 1, { type: 'placeTunnelMarker', position: { x: 12, y: 22 } }), /1″/);
  const explicitMarker = { x: 4.7, y: 22 };
  const placed = snapshot.parse(applyAction(entered, [], 1, { type: 'placeTunnelMarker', position: explicitMarker }).state);
  assert.equal(placed.pendingTunnelMarker, undefined);
  const [id] = Object.keys(placed.tunnelMarkers!);
  assert.deepEqual(placed.tunnelMarkers?.[id]?.position, explicitMarker);
  const rollback = applyAction(placed, [
    { version: 2, actor: 1, label: 'Прибытие', after: entered, voided: false },
    { version: 3, actor: 1, label: 'Tunnel Marker', after: placed, voided: false },
  ], 1, { type: 'rollback', target: 3 });
  assert.equal(rollback.voidFrom, 3);
  assert.deepEqual(snapshot.parse(entered).pendingTunnelMarker, { owner: 1, unit: '1-0' });
  assert.deepEqual(tunnelIngressOptions(placed, 2, trygon.id), []);
  const next = { ...ingress, id: trygon.id, tunnelMarker: id, placements: [{ id: trygon.id, position: { x: 12, y: 22 } }] };
  assert.throws(() => applyAction(placed, [], 1, { ...next, placements: [{ id: trygon.id, position: { x: 19, y: 22 } }] }), /в пределах 9″/);
  const through = applyAction(placed, [], 1, next);
  assert.match(through.label, /выход через Tunnel Marker/);
  assert.deepEqual(through.state.pendingTunnelMarker, { owner: 1, unit: '1-1' });
});

test('a move into range removes only the enemy tunnel', () => {
  const state = reinforcementState();
  state.active = 2;
  const enemy = state.models![2];
  const friendly = { owner: 2 as const, position: { x: 24, y: 22 } };
  state.tunnelMarkers = { first: { owner: 1, position: { x: 24, y: 22 } }, friendly };
  const move = { type: 'moveUnit' as const, id: enemy.id, position: { x: 27, y: 22 } };
  const arrived = applyAction(state, [], 2, move);
  assert.match(arrived.label, /Tunnel Marker снято: 1/);
  assert.deepEqual(arrived.state.tunnelMarkers, { friendly });
});

function enhancementState(name: string) {
  return applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
    { name: 'Trygon', enhancements: [name], models: [{ ...ravener, name: 'Trygon',
      keywords: ['Tyranids', 'Trygon', 'Character', 'Deep Strike'],
      weapons: [...ravener.weapons!, { name: 'Talons', range: null, attacks: 1, hit: 3, strength: 8, ap: 0, damage: 1,
        count: 1, keywords: [] }] }] },
  ] }).state;
}

test('Trygon Prime grants Synapse and only changes melee profiles', () => {
  const state = enhancementState('Trygon Prime');
  const model = state.models![0];
  assert.equal(hasSynapseKeyword(state, model), true);
  assert.deepEqual(boardModelProfile(state, model)?.weapons?.map(weapon => [weapon.hit, weapon.strength]), [[3, 4], [2, 9]]);
  assert.equal(hasSynapseKeyword({ ...state, rosterDetachments: {} }, model), false);
  const ineligible = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
    { name: 'Winged Tyranid Prime', enhancements: ['Trygon Prime'], models: [
      { ...ravener, name: 'Winged Tyranid Prime', keywords: ['Tyranids', 'Character'] },
    ] },
  ] }).state;
  assert.equal(hasSynapseKeyword(ineligible, ineligible.models![0]), false);
});

test('Vanguard Intellect permits round-one Deep Strike without enabling tunnel arrival', () => {
  const state: Snapshot = { ...enhancementState('Vanguard Intellect'), firstPlayer: 1, active: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    tunnelMarkers: { first: { owner: 1, position: { x: 24, y: 22 } } },
  };
  assert.equal(mayEnterReserveInFirstRound(state, '1-0'), true);
  assert.deepEqual(tunnelIngressOptions(state, 1, '1-0'), []);
  assert.equal(mayEnterReserveInFirstRound({ ...state, rosterDetachments: {} }, '1-0'), false);
});

test('Tremor Senses exposes friendly redeployment after deployment', () => {
  const state = enhancementState('Tremor Senses');
  state.models![0].position = { x: 3, y: 4 };
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  },
    redeployment: { next: 1, passes: 0 } };
  const [option] = datasheetRedeployOptions(state, 1);
  assert.equal(option.rule.name, 'Tremor Senses');
  assert.equal(option.rule.limit, 3);
  assert.deepEqual(option.targets, ['1-0']);
});

test('Synaptic Strategy gives independent free Rapid Ingress once per battle', () => {
  const state = enhancementState('Synaptic Strategy');
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
  } };
  state.active = 2;
  state.firstPlayer = 1;
  state.round = 2;
  state.phase = 1;
  state.pending = { type: 'transition', approvals: [], reaction: 1 };
  assert.equal(rapidIngressOptions(state, 1, '1-0').find(option => option.rule === 'synaptic')?.cost, 0);
  state.rapidIngressUses = { '1:Synaptic Strategy': 'battle' };
  assert.equal(rapidIngressOptions(state, 1, '1-0').some(option => option.rule === 'synaptic'), false);
});

function lionsBattle(enhancement: string, captain = 'Shield‑Captain in Allarus Terminator Armour') {
  const profile = { ...ravener, name: 'Allarus Custodian', rules: ['Deep Strike'], keywords: ['Adeptus Custodes', 'Terminator'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Lions of the Emperor'], roster: [
    { name: 'Allarus Custodians', models: [profile] },
    { name: captain, attachedTo: 0, enhancements: [enhancement], models: [
      { ...profile, name: captain, keywords: [...profile.keywords, 'Character'] },
    ] },
    { name: 'Second Custodians', models: [profile] },
  ] }).state;
  return { ...roster, firstPlayer: 1, active: 1, phase: 1, setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [0, 1], deepStrike: [], passengers: [] }, 2: { reserves: [], deepStrike: [], passengers: [] },
  } } } satisfies Snapshot;
}

test('Lightning Descent allows only the eligible captain’s unit to arrive in its first Movement phase', () => {
  const state = lionsBattle('Lightning Descent');
  const [guard, captain, other] = state.models!;
  const arrive = { type: 'arriveUnit' as const, id: guard.id, placements: [
    { id: guard.id, position: { x: 3, y: 12 } }, { id: captain.id, position: { x: 3, y: 14 } },
  ] };
  const placed = applyAction(state, [], 1, arrive);
  assert.equal(placed.state.arrivals?.['1-0']?.method, 'reserve');
  assert.match(placed.label, /Lightning Descent/);
  assert.throws(() => applyAction(lionsBattle('Lightning Descent', 'Shield-Captain'), [], 1, arrive));
  assert.throws(() => applyAction(state, [], 1, { type: 'arriveUnit', id: other.id,
    placements: [{ id: other.id, position: { x: 3, y: 24 } }] }));
  assert.equal(mayEnterReserveInFirstRound({ ...state, active: 2 }, guard.id), false);
});

test('Leonine Ferocity permits free Rapid Ingress before or after the ordinary use and has its own phase limit', () => {
  const ready = lionsBattle('Leonine Ferocity');
  const state: Snapshot = { ...ready, active: 2, round: 2,
    pending: { type: 'transition', approvals: [], reaction: 1 }, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  const [guard, captain, other] = state.models!;
  const leonine = { type: 'arriveUnit' as const, id: guard.id, rapidIngress: { rule: 'leonine' as const }, placements: [
    { id: guard.id, position: { x: 3, y: 12 } }, { id: captain.id, position: { x: 3, y: 14 } },
  ] };
  const normal = { type: 'arriveUnit' as const, id: other.id, rapidIngress: { rule: 'normal' as const },
    placements: [{ id: other.id, position: { x: 3, y: 24 } }] };
  const free = applyAction(state, [], 1, leonine).state;
  assert.equal(free.scores?.[1]?.cp, 1);
  assert.equal(free.rapidIngressUses?.['1:Rapid Ingress'], undefined);
  assert.equal(applyAction(free, [], 1, normal).state.scores?.[1]?.cp, 0);
  const paid = applyAction(state, [], 1, normal).state;
  const combined = snapshot.parse(applyAction(paid, [], 1, leonine).state);
  assert.equal(combined.scores?.[1]?.cp, 0);
  assert.equal(combined.rapidIngressUses?.['1:Rapid Ingress'], movementPhaseKey(state));
  assert.equal(combined.rapidIngressUses?.['1:Leonine Ferocity'], movementPhaseKey(state));
  const used = { ...state, rapidIngressUses: combined.rapidIngressUses };
  assert.equal(rapidIngressOptions(used, 1, guard.id).some(option => option.rule === 'leonine'), false);
  assert.equal(rapidIngressOptions({ ...used, round: 3 }, 1, guard.id).some(option => option.rule === 'leonine'), true);
});

test('Trygon can become Character and Warlord in formation only with Subterranean Assault', () => {
  const state = armies();
  state.setup = { sideWinner: 1, defender: 1, ready: [] };
  const trygon = state.models![1];
  const choose = { type: 'declareFormation' as const, formation: { reserves: [], passengers: [],
    trygonCharacters: [trygon.id], trygonWarlord: trygon.id } };
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, choose), /Subterranean Assault/);
  const declared = applyAction(state, [], 1, choose).state;
  const revealed = applyAction(declared, [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  assert.ok(revealed.models?.find(model => model.id === trygon.id)?.keywords?.includes('CHARACTER'));
  assert.ok(revealed.models?.find(model => model.id === trygon.id)?.keywords?.includes('WARLORD'));
});

test('Enraged Behemoths follows starting and half-strength thresholds', () => {
  const state = armies();
  state.rosterDetachments = { 1: ['Crusher Stampede'] };
  const model = state.models![1];
  model.keywords = ['Tyranids', 'Monster'];
  model.position = { x: 15, y: 15 };
  state.layout = { id: 'crusher', name: 'Crusher test', terrain: [], objectives: [{ name: 'Marker', marker: model.position }] };
  const oc = () => objectiveControlForState(state)[0].oc[1];
  assert.deepEqual(enragedBehemothsAttack(state, model), { hit: 0, wound: 0 });
  assert.equal(oc(), model.oc + 2);
  model.battleShocked = true;
  assert.equal(oc(), 0);
  model.battleShocked = false;
  model.wounds = 2;
  assert.deepEqual(enragedBehemothsAttack(state, model), { hit: 1, wound: 0 });
  assert.equal(oc(), model.oc);
  model.wounds = 1;
  assert.deepEqual(enragedBehemothsAttack(state, model), { hit: 1, wound: 1 });
  assert.deepEqual(enragedBehemothsAttack({ ...state, rosterDetachments: {} }, model), { hit: 0, wound: 0 });
});

test('Mindhunger grants Deep Strike to Lictors and reroll eligibility only against Character units', () => {
  const unit = { name: 'Neurolictor', models: [{ ...ravener, name: 'Neurolictor' }] };
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ambush Predators'], roster: [unit] }).state;
  const model = state.models![0];
  const character = { ...model, owner: 2 as const, keywords: ['Character'] };
  assert.equal(hasDeepStrike(unit, state.rosterDetachments?.[1]), true);
  assert.equal(hasDeepStrike(unit), false);
  assert.equal(hasDeepStrike({ models: [boardModelProfile(state, model)!] }), true);
  assert.equal(mindhungerApplies(state, model, [character]), true);
  assert.equal(mindhungerApplies(state, model, [{ ...character, keywords: ['Infantry'] }]), false);
});

test('Mindhunger rerolls an actual hit roll of one only against a Character unit', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ambush Predators'], roster: [
    { name: 'Lictor', models: [{ ...ravener, name: 'Lictor', keywords: ['Tyranids', 'Infantry'] }] },
  ] }).state;
  for (const keyword of ['Character', 'Infantry']) {
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
      { name: 'Enemy', models: [{ ...guard, keywords: [keyword] }] },
    ] }).state;
    const [lictor, target] = roster.models!;
    lictor.position = { x: 12, y: 12 };
    target.position = { x: 20, y: 12 };
    const pending = applyAction({ ...roster, firstPlayer: 1, phase: 2 }, [], 1,
      { type: 'proposeShot', attacker: lictor.id, target: target.id, weapon: 0 }).state;
    const shot = withRecordedMatchRandom([1, 5, 4, 2], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
    assert.deepEqual(shot?.dicePools?.[0]?.hitRerolls, keyword === 'Character' ? [{ index: 0, value: 5, source: 'Mindhunger' }] : []);
  }
});

test('Cryptophotaic Camouflage reduces detection for the upgraded Leapers only', () => {
  function setup(name: string) {
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ambush Predators'], roster: [
      { name, enhancements: ['Cryptophotaic Camouflage (Upgrade)'], models: [{ ...ravener, name, keywords: ['Tyranids', 'Infantry'] }] },
    ] }).state;
    return { roster, target: roster.models![0] };
  }
  const { roster, target } = setup('Von Ryan’s Leapers');
  assert.equal(increasedDetectionRange(roster, 2, target), -3);
  assert.equal(increasedDetectionRange({ ...roster, rosterDetachments: {} }, 2, target), 0);
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
  const [leapers, shooter] = both.models!;
  leapers.position = { x: 25, y: 12 };
  shooter.position = { x: 10, y: 12 };
  const area = [{ x: 24, y: 10 }, { x: 29, y: 10 }, { x: 29, y: 15 }, { x: 24, y: 15 }];
  const shooting: Snapshot = { ...both, firstPlayer: 2, active: 2, phase: 2,
    layout: layout.parse({ id: 'camouflage', name: 'Camouflage', objectives: [], terrainAreas: [area],
      terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 2 }] }) };
  const shot = { type: 'proposeShot', attacker: shooter.id, target: leapers.id, weapon: 0 } as const;
  assert.throws(() => applyAction(shooting, [], 2, shot), /Hidden/);
  assert.equal(applyAction({ ...shooting, rosterDetachments: {} }, [], 2, shot).state.pending?.type, 'shot');
  const lictor = setup('Lictor');
  assert.equal(increasedDetectionRange(lictor.roster, 2, lictor.target), 0);
});

test('Encircling Horrors offers a D3+3 normal move after a nearby enemy move', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ambush Predators'], roster: [
    { name: 'Neurolictor', enhancements: ['Encircling Horrors (Upgrade)'], models: [{ ...ravener, name: 'Neurolictor' }] },
  ] }).state;
  const both = applyAction(roster, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
  const [hunter, mover] = both.models!;
  hunter.position = { x: 27, y: 22 };
  mover.position = { x: 40, y: 22 };
  const state: Snapshot = { ...both, firstPlayer: 2, active: 2, phase: 1 };
  const move = { type: 'moveUnit', id: mover.id, position: { x: 35, y: 22 } } as const;
  const reaction = applyAction(state, [], 2, move).state;
  assert.deepEqual(reaction.proximityMove?.options, [{ unit: '1-0', rule: 'Encircling Horrors' }]);
  const accepted = withRecordedMatchRandom([4], () => applyAction(reaction, [], 1, { type: 'acceptProximityMove', unit: '1-0' })).state;
  assert.equal(accepted.proximityMove?.options[0]?.limit, 5);
  assert.equal(applyAction(state, [], 2, { ...move, position: { x: 38, y: 22 } }).state.proximityMove, undefined);
  assert.equal(applyAction({ ...state, rosterDetachments: {} }, [], 2, move).state.proximityMove, undefined);
});

test('Questing Tendrils permits Vanguard Invaders to charge after Advance', () => {
  const state = armies();
  const model = { ...state.models![0], keywords: ['Tyranids', 'Vanguard Invader'] };
  state.rosterDetachments = { 1: ['Vanguard Onslaught'] };
  assert.equal(canChargeAfterAdvance(state, 1, [model]), true);
  assert.equal(canChargeAfterAdvance(state, 1, [{ ...model, keywords: ['Tyranids'] }]), false);
  assert.equal(canChargeAfterAdvance({ ...state, rosterDetachments: {} }, 1, [model]), false);
});

test('Questing Tendrils permits authoritative charges after Advance or Fall Back for the appropriate keywords', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Vanguard Onslaught'], roster: [
    { name: 'Vanguard', models: [{ ...ravener, keywords: ['Tyranids', 'Vanguard Invader'] }] },
    { name: 'Brood', models: [{ ...ravener, keywords: ['Tyranids'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
  const [vanguard, brood, enemy] = roster.models!;
  vanguard.position = { x: 10, y: 10 };
  brood.position = { x: 10, y: 13 };
  enemy.position = { x: 15, y: 12 };
  const ready: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 3 };
  const turn = cpTurn(ready);
  const state: Snapshot = { ...ready, advances: { '1-0': { turn, roll: 2 } }, fallBacks: { '1-1': { turn, mode: 'ordered', moved: true } } };
  function charge(current: Snapshot, id: string) {
    return withRecordedMatchRandom([5, 5], () => applyAction(current, [], 1, { type: 'rollCharge', id, target: '2-0' })).state;
  }
  assert.deepEqual(charge(state, vanguard.id).charges?.['1-0']?.dice, [5, 5]);
  assert.deepEqual(charge(state, brood.id).charges?.['1-1']?.dice, [5, 5]);
  assert.throws(() => charge({ ...state, rosterDetachments: {} }, brood.id), /отступал/);
  assert.throws(() => charge({ ...state, fallBacks: {}, advances: { '1-1': { turn, roll: 2 } } }, brood.id), /Advance/);
});

test('Neuronode redeploys three eligible units above the reserve points limit and rejects a fourth', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Vanguard Onslaught'], roster: [
    { name: 'Tyranid Prime', points: 100, enhancements: ['Neuronode'], models: [{ ...ravener, keywords: ['Tyranids', 'Character'] }] },
    ...Array.from({ length: 5 }, (_, index) => ({ name: 'Ravener brood ' + index, points: 100,
      models: [{ ...ravener, keywords: ['Tyranids', 'Vanguard Invader'] }] })),
  ] }).state;
  const models = roster.models!;
  for (const [index, model] of models.entries()) if (index !== 5) model.position = { x: 5 + 3 * index, y: 5 };
  roster.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [5], deepStrike: [], passengers: [], pointLimit: 600 }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } };
  const start = applyAction(roster, [], 1, { type: 'beginDatasheetRedeploy', rule: 'Neuronode', id: models[0].id }).state;
  const redeploy = (state: Snapshot, index: number) => applyAction(state, [], 1,
    { type: 'datasheetRedeployToReserves', id: models[index].id }).state;
  const moved = [1, 2, 3].reduce(redeploy, start);
  assert.deepEqual(moved.setup?.formations?.[1]?.reserves, [5, 1, 2, 3]);
  assert.equal(reservePointsStatus(moved.setup!.formations![1]!, moved.armies![1]!), 'exceeded');
  assert.throws(() => redeploy(moved, 4));
  assert.doesNotThrow(() => applyAction(moved, [], 1, { type: 'finishDatasheetRedeploy' }));
});

test('Vanguard Prime removes Hunter Organism and makes Deathleaper selectable as Warlord', () => {
  const profile = { ...ravener, name: 'Deathleaper', keywords: ['Tyranids', 'Character', 'Vanguard Invader'], rules: ['Hunter Organism'] };
  const build = (detachment: string) => applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [{ name: 'Deathleaper', models: [profile] }] }).state;
  const state = build('Vanguard Onslaught');
  const [deathleaper] = state.models!;
  const nominate = (current: Snapshot) => applyAction(current, [], 1, { type: 'selectFactionWarlord', id: deathleaper.id }).state;
  assert.equal(boardModelProfile(state, deathleaper)?.rules?.includes('Hunter Organism'), false);
  const selected = snapshot.parse(nominate(state));
  assert.equal(boardModelProfile(selected, selected.models![0])?.keywords.includes('WARLORD'), true);
  assert.throws(() => nominate(selected));
  const outside = build('Invasion Fleet');
  assert.equal(boardModelProfile(outside, outside.models![0])?.rules?.includes('Hunter Organism'), true);
  assert.throws(() => nominate(outside));
});

for (const [name, detachment, targets] of [
  ['Alien Cunning', 'Invasion Fleet', ['1-0', '1-1']],
  ['Neuronode', 'Vanguard Onslaught', ['1-1']],
] as const) test(name + ' uses the shared redeployment chooser with its own target filter', () => {
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Tyranid Prime', enhancements: [name], models: [{ ...ravener, keywords: ['Tyranids', 'Character'] }] },
    { name: 'Raveners', models: [{ ...ravener, keywords: ['Tyranids', 'Vanguard Invader'] }] },
  ] }).state;
  state.models![0].position = { x: 3, y: 4 };
  state.models![1].position = { x: 6, y: 4 };
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } };
  const [option] = datasheetRedeployOptions(state, 1);
  assert.equal(option?.rule.name, name);
  assert.equal(option.rule.limit, 3);
  assert.deepEqual(option.targets, targets);
  assert.deepEqual(datasheetRedeployOptions({ ...state, rosterDetachments: { 1: ['Crusher Stampede'] } }, 1), []);
  const begun = applyAction(state, [], 1, { type: 'beginDatasheetRedeploy', rule: name, id: option.source.id }).state;
  const moved = snapshot.parse(applyAction(begun, [], 1,
    { type: 'datasheetRedeployToReserves', id: state.models![1].id }).state);
  assert.deepEqual(moved.setup?.formations?.[1]?.reserves, [1]);
  assert.equal(moved.models?.[1].position, null);
  if (name === 'Neuronode') assert.throws(() =>
    applyAction(begun, [], 1, { type: 'datasheetRedeployToReserves', id: state.models![0].id }));
});

for (const { name, detachment, bearer, eligible, ineligible, limit, excludesBearer } of [
  { name: 'Veiled Hunter', detachment: 'Skitarii Hunter Cohort', bearer: ['Skitarii Marshal'],
    eligible: ['Skitarii', 'Infantry'], ineligible: ['Skitarii'], limit: 3, excludesBearer: true },
  { name: 'Shedskin Raiment', detachment: 'Serpent\u2019s Brood', bearer: ['Shadowseer', 'Harlequins'],
    eligible: ['Harlequins'], ineligible: ['Aeldari'], limit: 3, excludesBearer: false },
  { name: 'Guerrilla Honours', detachment: 'Recon Element', bearer: ['Astra Militarum', 'Infantry', 'Officer'],
    eligible: ['Astra Militarum', 'Infantry'], ineligible: ['Astra Militarum'], limit: 3, excludesBearer: true },
  { name: 'Tactical Perfection', detachment: 'Mercurial Host', bearer: ["Emperor's Children"],
    eligible: ["Emperor's Children"], ineligible: ['Infantry'], limit: 2, excludesBearer: false },
  { name: 'Strategic Slaughter', detachment: 'Cult of Blood', bearer: ['World Eaters'],
    eligible: ['Jakhals'], ineligible: ['World Eaters'], limit: 3, excludesBearer: true },
] as const) test(name + ' enforces its redeployment limits in the match reducer', () => {
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Bearer', enhancements: [name], models: [{ ...ravener, keywords: ['Character', ...bearer] }] },
    { name: 'Eligible', models: [{ ...ravener, keywords: [...eligible] }] },
    { name: 'Ineligible', models: [{ ...ravener, keywords: [...ineligible] }] },
  ] }).state;
  state.models!.forEach((model, index) => { model.position = { x: 4 + index * 3, y: 4 }; });
  state.setup = { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } };
  const begun = snapshot.parse(applyAction(state, [], 1, { type: 'beginDatasheetRedeploy', rule: name, id: state.models![0].id }).state);
  assert.equal(begun.setup?.redeployment?.plan?.limit, limit);
  assert.deepEqual(begun.setup?.redeployment?.plan?.targets, excludesBearer ? ['1-1'] : ['1-0', '1-1']);
  assert.throws(() => applyAction(begun, [], 1, { type: 'datasheetRedeployToReserves', id: state.models![2].id }));
  const moved = applyAction(begun, [], 1, { type: 'datasheetRedeployToReserves', id: state.models![1].id }).state;
  assert.deepEqual(moved.setup?.formations?.[1]?.reserves, [1]);
  if (name === 'Guerrilla Honours') {
    state.models![0].position = null;
    assert.deepEqual(datasheetRedeployOptions(state, 1), []);
  }
});

for (const [detachment, keyword] of [
  ['Skyshroud Spearhead', 'Tomb Blades'],
  ['D\u00ealve Assault Shift', 'Cthonian Beserks'],
] as const) test(detachment + ' grants Deep Strike in formation and in the live model profile', () => {
  const profile = { ...ravener, keywords: [keyword] };
  const unit = { name: keyword, models: [profile] };
  assert.equal(hasDeepStrike(unit, [detachment]), true);
  assert.equal(hasDeepStrike(unit, []), false);
  assert.equal(hasDeepStrike({ ...unit, models: [profile, guard] }, [detachment]), false);
  const state = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [unit] }).state;
  const effective = boardModelProfile(state, state.models![0])!;
  assert.equal(hasDeepStrike({ models: [effective] }), true);
  const setup: Snapshot = { ...state, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const action = { type: 'declareFormation' as const, formation: { reserves: [0], deepStrike: [0], passengers: [],
    acceptUnknownReservePoints: true as const } };
  assert.doesNotThrow(() => applyAction(setup, [], 1, action));
  assert.throws(() => applyAction({ ...setup, rosterDetachments: {} }, [], 1, action));
});

test('Transdimensional Deployment improves shooting only on the turn of the Tomb Blades ingress', () => {
  const attackerRoster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Skyshroud Spearhead'], roster: [
    { name: 'Tomb Blades', models: [{ ...ravener, keywords: ['Necrons', 'Tomb Blades'] }] },
  ] }).state;
  const roster = applyAction(attackerRoster, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
  const [source, target] = roster.models!;
  source.position = { x: 10, y: 10 };
  target.position = { x: 19, y: 10 };
  function fire(round: number) {
    const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 2,
      arrivals: { '1-0': { round, active: 1, phase: 1, method: 'reserve' } } };
    const proposed = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom([2, 5, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state.lastShot;
  }
  assert.equal(fire(2)?.dicePools?.[0]?.hit.threshold, 2);
  assert.equal(fire(1)?.dicePools?.[0]?.hit.threshold, 3);
});

test('Deepening Madness gives ranged weapons Assault and allows shooting after Advance only for an eligible upgraded unit', () => {
  const ranged = ravener.weapons![0];
  const melee = { ...ranged, name: 'Blade', range: null };
  function build(keywords: string[], detachment = 'Skyshroud Spearhead') {
    const army = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: 'Lokhust Destroyers', enhancements: ['Deepening Madness (Upgrade)'], models: [
        { ...ravener, name: 'Lokhust Destroyer', keywords: ['Necrons', ...keywords], weapons: [ranged, melee] },
      ] },
    ] }).state;
    const roster = applyAction(army, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [guard] }] }).state;
    const [attacker, target] = roster.models!;
    attacker.position = { x: 12, y: 12 };
    target.position = { x: 19, y: 12 };
    const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2 };
    state.advances = { '1-0': { turn: cpTurn(state), roll: 2 } };
    return state;
  }
  const shot = (state: Snapshot) => applyAction(state, [], 1, {
    type: 'proposeShot', attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0,
  });
  const upgraded = build(['Mounted', 'Destroyer Cult']);
  assert.deepEqual(boardModelProfile(upgraded, upgraded.models![0])?.weapons?.map(weapon => weapon.keywords), [['Assault'], []]);
  assert.equal(shot(upgraded).state.pending?.type, 'shot');
  assert.throws(() => shot(build(['Mounted'])), /Advance/);
  assert.throws(() => shot(build(['Destroyer Cult'])), /Advance/);
  assert.throws(() => shot(build(['Mounted', 'Destroyer Cult'], 'Awakened Dynasty')), /Advance/);
});

test('Hyperspatial Transfer Node gives the attached unit a fixed six-inch Advance without rolling', () => {
  const profile = { ...ravener, keywords: ['Necrons', 'Infantry'] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hypercrypt Legion'], roster: [
    { name: 'Necron Warriors', models: [profile] },
    { name: 'Overlord', attachedTo: 0, enhancements: ['Hyperspatial Transfer Node'], models: [
      { ...profile, name: 'Overlord', keywords: ['Necrons', 'Character'] },
    ] },
    { name: 'Immortals', models: [profile] },
  ] }).state;
  const [bodyguard, bearer, other] = roster.models!;
  bodyguard.position = { x: 12, y: 12 };
  bearer.position = { x: 12, y: 14 };
  other.position = { x: 17, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 1, scores: { 1: { cp: 1, primary: 0, secondary: 0 } } };
  assert.deepEqual(fixedAdvance(state, bodyguard.id), { name: 'Hyperspatial Transfer Node', distance: 6 });
  assert.equal(fixedAdvance(state, other.id), undefined);
  assert.equal(fixedAdvance({ ...state, rosterDetachments: {} }, bodyguard.id), undefined);
  assert.equal(fixedAdvance({ ...state, models: [bodyguard, { ...bearer, wounds: 0 }, other] }, bodyguard.id), undefined);
  const advanced = withRecordedMatchRandom([], () => applyAction(state, [], 1, { type: 'rollAdvance', id: bodyguard.id }), true).state;
  assert.equal(advanced.advances?.['1-0']?.fixed, true);
  assert.equal(advanceFor(advanced, bearer.id), 6);
  assert.equal(canRerollAdvance(advanced, 1, bodyguard.id), false);
  assert.deepEqual(advanced.diceStats, state.diceStats);
});

function awakenedBattle(enhancement: string) {
  const weapon = { ...ravener.weapons![0], hit: 4, ap: -5, damage: 2 };
  const warrior = { ...ravener, name: 'Warrior', keywords: ['Necrons', 'Infantry'], weapons: [weapon], rules: [], wounds: 6 };
  const leader = { ...warrior, name: 'Overlord', keywords: [...warrior.keywords, 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Awakened Dynasty'], roster: [
    { name: 'Warriors', models: [warrior] },
    { name: 'Overlord', attachedTo: 0, enhancements: [enhancement], models: [leader] },
    { name: 'Near Immortals', models: [warrior] }, { name: 'Far Immortals', models: [warrior] },
    { name: 'Royal Warden', models: [leader] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Guard', models: [
    { ...warrior, name: 'Guard', keywords: [] },
  ] }] }).state;
  const [bodyguard, bearer, near, far, character, enemy] = roster.models!;
  bodyguard.position = { x: 12, y: 12 };
  bearer.position = { x: 12, y: 14 };
  near.position = { x: 17, y: 14 };
  far.position = { x: 22, y: 14 };
  character.position = { x: 16, y: 11 };
  enemy.position = { x: 21, y: 20 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2 };
  return { state, bodyguard, bearer, near, far, character, enemy };
}

test('Hand of the Dynasty permits actions or ranged fire after Advance and grants roster-specific upgrades', () => {
  const rifle = { ...ravener.weapons![0], range: 24, attacks: 1, keywords: [] };
  const blade = { ...rifle, range: null };
  const necron = { ...ravener, name: 'Necron', keywords: ['Necrons', 'Infantry'], rules: [], weapons: [rifle, blade] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Hand of the Dynasty'], roster: [
    { name: 'Immortals', models: [necron], enhancements: ['Tools of Dominion (Upgrade)'] },
    { name: 'Necron Warriors', models: [necron], enhancements: ['Enlivened Sentinels (Upgrade)'] },
    { name: 'Lychguard', models: [necron], enhancements: ['Tools of Dominion (Upgrade)', 'Enlivened Sentinels (Upgrade)'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...necron, keywords: ['Infantry'], wounds: 20 }] },
  ] }).state;
  const [immortal, warrior, lychguard, enemy] = roster.models!;
  [immortal, warrior, lychguard, enemy].forEach((model, i) => { model.position = { x: 12 + i * 3, y: 15 }; });
  enemy.position = { x: 22, y: 20 };
  const movement: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 1 };
  let spent = movement;
  for (const model of [immortal, warrior, lychguard]) {
    spent = withRecordedMatchRandom([3], () => applyAction(spent, [], 1, { type: 'rollAdvance', id: model.id })).state;
  }
  const state = { ...spent, phase: 2 as const };
  assert.ok(boardModelProfile(state, immortal)?.weapons?.[0].keywords.includes('Rapid Fire 1'));
  assert.deepEqual(boardModelProfile(state, immortal)?.weapons?.[1].keywords, []);
  assert.ok(boardModelProfile(state, warrior)?.weapons?.[0].keywords.includes('Assault'));
  assert.ok(boardModelProfile(state, warrior)?.rules?.includes('Scouts 5"'));
  assert.deepEqual(boardModelProfile(state, lychguard)?.weapons?.[0].keywords, []);
  assert.ok(!boardModelProfile(state, lychguard)?.rules?.some(rule => rule.includes('Scouts')));
  const action = applyAction(state, [], 1, { type: 'setUnitAction', id: warrior.id, performing: true }).state;
  assert.equal(action.unitActions?.['1-1'], cpTurn(state));
  assert.throws(() => applyAction(state, [], 1, { type: 'setUnitAction', id: lychguard.id, performing: true }), /Advance/);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: immortal.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hit.rolls.length, 2);
});

test("The Phaeron's Armoury accelerates only Titanic Fly models and tests nearby depleted enemy units", () => {
  const obelisk = { ...ravener, name: 'Obelisk', keywords: ['Necrons', 'Titanic', 'Fly', 'Obelisk'], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["The Phaeron's Armoury"], roster: [
    { name: 'Obelisk', models: [obelisk], enhancements: ['Mortality Shroud (Aura) (Upgrade)'] },
    { name: 'Grounded construct', models: [{ ...obelisk, keywords: ['Necrons', 'Titanic'] }] },
  ] }).state;
  const guard = { ...ravener, name: 'Guard', keywords: ['Infantry'], wounds: 10, rules: [] };
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: ['Near', 'Far', 'Uninjured'].map(name => ({ name, models: [guard] })) }).state;
  const [source, grounded, near, far, uninjured] = roster.models!;
  source.position = { x: 12, y: 15 };
  grounded.position = { x: 12, y: 20 };
  near.position = { x: 20, y: 15 };
  far.position = { x: 24, y: 15 };
  uninjured.position = { x: 20, y: 19 };
  near.wounds = far.wounds = 9;
  const state = { ...roster, firstPlayer: 1, active: 2, phase: 0 } as const;
  assert.equal(movementCharacteristic(state, source), source.movement + 6);
  assert.equal(movementCharacteristic(state, grounded), grounded.movement);
  assert.deepEqual(commandBattleShockTest(state, 2, near.id)?.auras.map(aura => aura.name), ['Mortality Shroud']);
  assert.equal(commandBattleShockTest(state, 2, far.id), undefined);
  assert.equal(commandBattleShockTest(state, 2, uninjured.id), undefined);
  const result = applyAction(state, [], 2, { type: 'rollBattleShock', id: near.id, dice: [1, 1] });
  assert.match(result.label, /Mortality Shroud/);
});

test('Prelocational Optimiser offers exactly one ranged mode after Eternity Gate this turn', () => {
  const weapon = { ...ravener.weapons![0], range: 24, attacks: 1, hit: 3, ap: -6, damage: 1, keywords: [] };
  const warrior = { ...ravener, name: 'Warrior', keywords: ['Necrons', 'Infantry'], rules: [], weapons: [weapon] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ["The Phaeron's Armoury"], roster: [
    { name: 'Monolith', models: [{ ...warrior, name: 'Monolith', keywords: ['Necrons', 'Vehicle'], rules: ['Eternity Gate'] }] },
    { name: 'Necron Warriors', models: [warrior] },
    { name: 'Overlord', attachedTo: 1, models: [{ ...warrior, name: 'Overlord', keywords: [...warrior.keywords, 'Character'] }],
      enhancements: ['Prelocational Optimiser'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...warrior, name: 'Guard', keywords: ['Infantry'], wounds: 10 }] },
  ] }).state;
  const [monolith, bodyguard, bearer, enemy] = roster.models!;
  [monolith, bodyguard, bearer, enemy].forEach((model, i) => { model.position = { x: 9 + i * 6, y: 15 }; });
  const ready: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 1,
    layout: layout.parse({ id: 'gate', name: 'Gate', objectives: [], terrain: [] }),
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } } };
  const gate = applyAction(ready, [], 1, { type: 'selectEternityGate', id: monolith.id, target: '1-1' }).state;
  const ingress = applyAction(gate, [], 1, { type: 'arriveUnit', id: bodyguard.id, placements: [
    { id: bodyguard.id, position: { x: 12, y: 15 } }, { id: bearer.id, position: { x: 12, y: 17 } },
  ] }).state;
  const state = { ...ingress, phase: 2 as const };
  const options = weaponModeOptions(state, 1, bodyguard.id, false);
  assert.deepEqual(options.map(({ rule, source, modes }) => [rule.rule, source, modes]),
    [['Prelocational Optimiser', bearer.id, ['sustained1', 'lethal']]]);
  assert.deepEqual(weaponModeOptions({ ...state, round: 3 }, 1, bodyguard.id, false), []);
  const shot = { type: 'proposeShot', attacker: bodyguard.id, target: enemy.id, weapon: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, shot), /режим оружия/);
  const resolve = (mode: 'sustained1' | 'lethal', rolls: number[]) => {
    const pending = applyAction(state, [], 1, { ...shot, weaponModes: [{ source: bearer.id, mode }] }).state;
    return withRecordedMatchRandom(rolls, () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  assert.equal(resolve('lethal', [6, 1])?.automaticWounds, 1);
  assert.equal(resolve('sustained1', [6, 1, 1])?.extraHits, 1);
});

test('Starshatter Arsenal applies objective Hit bonus, ranged Assault, Ignore Cover and both Dread Majesty rerolls', () => {
  const rifle = { ...ravener.weapons![0], range: 30, attacks: 1, hit: 4, ap: -6, keywords: [] };
  const necron = { ...ravener, name: 'Necron', keywords: ['Necrons'], rules: [], weapons: [rifle] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Starshatter Arsenal'], roster: [
    { name: 'Overlord', models: [{ ...necron, keywords: ['Necrons', 'Character', 'Overlord'] }], enhancements: ['Dread Majesty (Aura)'] },
    { name: 'Skimmer', models: [{ ...necron, keywords: ['Necrons', 'Vehicle', 'Character'] }], enhancements: ['Miniaturised Nebuloscope'] },
    { name: 'Titan', models: [{ ...necron, keywords: ['Necrons', 'Vehicle', 'Titanic'] }] },
    { name: 'Monster', models: [{ ...necron, keywords: ['Necrons', 'Monster'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...necron, keywords: ['Infantry'], wounds: 20 }] },
  ] }).state;
  const [overlord, skimmer, titan, monster, target] = roster.models!;
  [overlord, skimmer, titan, monster, target].forEach((model, i) => { model.position = { x: 12 + i * 3, y: 15 }; });
  target.position = { x: 24, y: 23 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2,
    layout: layout.parse({ id: 'test', name: 'Test', objectives: [{ name: 'Marker', marker: target.position }], terrain: [] }) };
  assert.deepEqual(boardModelProfile(state, skimmer)?.weapons?.[0].keywords, ['Assault', 'Ignores Cover']);
  assert.deepEqual(boardModelProfile(state, titan)?.weapons?.[0].keywords, []);
  assert.equal(dreadMajestyApplies(state, titan), false);
  assert.equal(dreadMajestyApplies(state, monster), false);
  const attack = (id: string, x: number, rolls: number[]) => {
    const current = { ...state, models: state.models?.map(model => model.id === target.id ? { ...model, position: { x, y: 23 } } : model) };
    const pending = applyAction(current, [], 1, { type: 'proposeShot', attacker: id, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom(rolls, () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  const near = attack(skimmer.id, 24, [1, 6, 1, 6, 1]);
  assert.equal(near?.hit.threshold, 3);
  assert.equal(near?.hitRerolls[0]?.source, 'Dread Majesty');
  assert.equal(near?.woundRerolls[0]?.source, 'Dread Majesty');
  assert.equal(attack(skimmer.id, 31, [1, 1])?.hit.threshold, 4);
  assert.equal(attack(monster.id, 24, [1])?.hit.threshold, 4);
});

test('Starshatter Command enhancements target nearby non-Titanic units until the bearer’s next Command phase', () => {
  const weapon = { ...ravener.weapons![0], range: 24, attacks: 1, hit: 4, ap: -6, damage: 3, keywords: [] };
  const necron = { ...ravener, name: 'Necron', keywords: ['Necrons', 'Character'], rules: [], weapons: [weapon], wounds: 8 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Starshatter Arsenal'], roster: [
    { name: 'Leader', models: [necron], enhancements: ['Demanding Leader'] },
    { name: 'Chronomancer', models: [necron], enhancements: ['Chrono-impedance Fields'] },
    { name: 'Skimmer', models: [{ ...necron, keywords: ['Necrons', 'Vehicle'] }] },
    { name: 'Mounted', models: [{ ...necron, keywords: ['Necrons', 'Mounted'] }] },
    { name: 'Titanic', models: [{ ...necron, keywords: ['Necrons', 'Vehicle', 'Titanic'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...necron, keywords: ['Infantry'] }] },
  ] }).state;
  const [leader, chrono, target, distant, titanic, opponent] = roster.models!;
  [leader, chrono, target, distant, titanic, opponent].forEach((model, i) => { model.position = { x: 10 + i * 2, y: 15 }; });
  distant.position = { x: 40, y: 15 };
  titanic.position = { x: 13, y: 18 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 0 };
  const demanding = { type: 'selectStarshatterCommand', id: leader.id, target: '1-2', rule: 'Demanding Leader' } as const;
  const fields = { type: 'selectStarshatterCommand', id: chrono.id, target: '1-2', rule: 'Chrono-impedance Fields' } as const;
  assert.deepEqual([...starshatterCommandOptions(state, 1, leader.id)[0].targets.keys()], ['1-2']);
  assert.throws(() => applyAction(state, [], 1, { ...demanding, target: '1-3' }), /Demanding Leader/);
  assert.throws(() => applyAction(state, [], 1, { ...demanding, target: '1-4' }), /Demanding Leader/);
  const chosen = applyAction(applyAction(state, [], 1, demanding).state, [], 1, fields).state;
  assert.throws(() => applyAction(chosen, [], 1, fields), /Chrono-impedance Fields/);
  const retreated: Snapshot = { ...chosen, phase: 2, fallBacks: { '1-2': { turn: cpTurn(chosen), mode: 'ordered', moved: true } } };
  assert.equal(canShootAfterRetreat(retreated, target), true);
  assert.equal(canShootAfterRetreat({ ...retreated, starshatterCommand: undefined }, target), false);
  const pending = applyAction({ ...chosen, active: 2, phase: 2 }, [], 2, {
    type: 'proposeShot', attacker: opponent.id, target: target.id, weapon: 0,
  }).state;
  const resolved = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.models?.find(model => model.id === target.id)?.wounds, 6);
  assert.equal(activeStarshatterCommand({ ...chosen, round: 3 }, target.id, 'Chrono-impedance Fields'), false);
  assert.deepEqual([...starshatterCommandOptions({ ...chosen, round: 3 }, 1, leader.id)[0].targets.keys()], ['1-2']);
});

test('Annihilation Protocol modifies charges and improves ranged AP against the closest eligible target', () => {
  const rifle = { ...ravener.weapons![0], range: 24, attacks: 1, hit: 3, ap: -1, damage: 1, keywords: [] };
  const model = { ...ravener, name: 'Destroyer', keywords: ['Necrons', 'Destroyer Cult'], rules: [], weapons: [rifle], wounds: 10 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Annihilation Legion'], roster: [
    { name: 'Destroyer', models: [model] }, { name: 'Flayed Ones', models: [{ ...model, keywords: ['Necrons', 'Flayed Ones'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: ['Near', 'Far'].map(name => ({
    name, models: [{ ...model, keywords: ['Infantry'] }],
  })) }).state;
  const [destroyer, flayed, near, far] = roster.models!;
  destroyer.position = { x: 12, y: 15 };
  flayed.position = { x: 12, y: 20 };
  near.position = { x: 18, y: 15 };
  far.position = { x: 22, y: 15 };
  near.wounds = 4;
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 3 };
  assert.equal(freeChargeRerollRule(state, 1, flayed.id), 'Annihilation Protocol');
  const charge = withRecordedMatchRandom([3, 3], () => applyAction(state, [], 1,
    { type: 'rollCharge', id: destroyer.id, targets: ['2-0', '2-1'] })).state;
  assert.equal(charge.charges?.['1-0']?.bonus, 1);
  const ap = (attacker: string, target: string) => {
    const pending = applyAction({ ...state, phase: 2 }, [], 1, { type: 'proposeShot', attacker, target, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.saves[0]?.ap;
  };
  assert.equal(ap(destroyer.id, near.id), -2);
  assert.equal(ap(destroyer.id, far.id), -1);
  assert.equal(ap(flayed.id, near.id), -1);
});

test('Annihilation Legion enhancements follow the bearer’s unit', () => {
  const rifle = { ...ravener.weapons![0], range: 24, attacks: 12, hit: 2, strength: 12, ap: -1, damage: 1, keywords: [] };
  const necron = { ...ravener, name: 'Necron', keywords: ['Necrons'], rules: [], weapons: [rifle], wounds: 10 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Annihilation Legion'], roster: [
    { name: 'Warriors', models: [necron] },
    { name: 'Overlord', attachedTo: 0, models: [{ ...necron, name: 'Overlord', keywords: ['Necrons', 'Character'] }],
      enhancements: ['Ingrained Superiority'] },
    { name: 'Lychguard', models: [necron] },
    { name: 'Warden', attachedTo: 2, models: [{ ...necron, name: 'Warden', keywords: ['Necrons', 'Character'] }],
      enhancements: ['Eternal Madness'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...necron, keywords: ['Infantry'],
      weapons: [{ ...rifle, name: 'Blade', range: null, attacks: 1 }] }] },
  ] }).state;
  const [attacker, leader, defended, warden, enemy] = roster.models!;
  [attacker, leader, defended, warden, enemy].forEach((model, i) => { model.position = { x: 10 + i * 3, y: 15 }; });
  enemy.position = { x: 25, y: 20 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2 };
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: attacker.id, target: enemy.id, weapon: 0 }).state;
  const result = withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(result.attackRollWindow?.rule, 'Ingrained Superiority');
  assert.equal(result.attackRollWindow?.stage, 'savePoolOrder');
  const resolved = withEvaluationSeed(290, () => applyAction(result, [], 1, { type: 'resolveAttackRoll', choice: 'change' })).state;
  assert.deepEqual(new Set(resolved.lastShot?.dicePools?.[0]?.saves.map(save => save.ap)), new Set([-2, -1]));
  assert.equal(datasheetFightOnDeathOption(state, defended, true), undefined);
  assert.equal(datasheetFightOnDeathOption({ ...state, phase: 4 }, defended, true)?.threshold, 4);
  assert.equal(datasheetFightOnDeathOption({ ...state, phase: 4, models: state.models?.map(model =>
    model.id === warden.id ? { ...model, wounds: 0 } : model) }, defended, true), undefined);
  defended.wounds = 1;
  enemy.position = { x: 16, y: 17 };
  const fight: Snapshot = { ...state, phase: 4, active: 2 };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const strike = applyAction(fight, [], 2, { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: defended.id, weapon: 0 }).state;
  const killed = (die: number) => withRecordedMatchRandom([6, 6, 1, die], () => applyAction(strike, [], 1, { type: 'approve' })).state;
  assert.equal(killed(3).fightOnDeath, undefined);
  const retained = snapshot.parse(killed(4));
  assert.equal(retained.fightOnDeathRules?.[defended.id], 'Eternal Madness');
  const removed = applyAction(retained, [], 1, { type: 'skipFightOnDeath', id: defended.id }).state;
  assert.equal(removed.models?.find(model => model.id === defended.id)?.position, null);
});

test('Soulless Reaper tests a unit that Falls Back from any model in the bearer’s unit', () => {
  const destroyer = { ...ravener, name: 'Destroyer', keywords: ['Necrons', 'Destroyer Cult'], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Annihilation Legion'], roster: [
    { name: 'Destroyers', models: [destroyer] },
    { name: 'Destroyer Lord', attachedTo: 0, enhancements: ['Soulless Reaper'], models: [
      { ...destroyer, name: 'Destroyer Lord', keywords: [...destroyer.keywords, 'Character'] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...destroyer, keywords: ['Infantry'] }] },
  ] }).state;
  const [destroyerModel, bearer, guard] = roster.models!;
  destroyerModel.position = { x: 12, y: 15 };
  bearer.position = { x: 9.5, y: 15 };
  guard.position = { x: 14.25, y: 15 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 2, phase: 1 };
  const pending = applyAction(state, [], 2, { type: 'declareFallBack', id: guard.id, mode: 'ordered' }).state;
  assert.deepEqual(pending.fallBackInterruption?.options, [{ id: bearer.id, rule: 'Soulless Reaper' }]);
  function roll(die: number) {
    return withRecordedMatchRandom([die], () =>
      applyAction(pending, [], 1, { type: 'resolveFallBackInterruption', id: bearer.id })).state;
  }
  assert.equal(roll(3).stationaryDuringMovement?.['2-0'], cpTurn(state));
  assert.equal(roll(3).fallBacks?.['2-0'], undefined);
  assert.equal(roll(2).fallBacks?.['2-0']?.mode, 'ordered');
});

test('Cryptek Conclave extends range and lets a Cryptek unit choose additional attack modes', () => {
  const rifle = { ...ravener.weapons![0], range: 18, hit: 3, strength: 3, ap: -6, keywords: [] };
  const fighter = { ...ravener, name: 'Warrior', keywords: ['Necrons', 'Infantry'], weapons: [rifle], rules: [] };
  const cryptek = { ...fighter, name: 'Cryptek', keywords: [...fighter.keywords, 'Character', 'Cryptek'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cryptek Conclave'], roster: [
    { name: 'Warriors', models: [fighter] },
    { name: 'Cryptek', attachedTo: 0, enhancements: ['Atomic Disintegrators'], models: [cryptek] },
    { name: 'Support', models: [fighter] },
    { name: 'Support Cryptek', attachedTo: 2, enhancements: ['Gauntlet of Compression'], models: [cryptek] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Vehicle', models: [{ ...fighter, keywords: ['Vehicle'], wounds: 10, toughness: 12 }] },
  ] }).state;
  const [warrior, atomic, support, gauntlet, target] = roster.models!;
  [warrior, atomic, support, gauntlet, target].forEach((model, i) => { model.position = { x: 10 + i * 3, y: 15 }; });
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2 };
  assert.ok(boardModelProfile(state, atomic)?.weapons?.[0].keywords.includes('Assault'));
  assert.equal(boardModelProfile(state, support)?.weapons?.[0].range, 24);
  assert.equal(boardModelProfile(state, gauntlet)?.weapons?.[0].range, 24);
  assert.ok(weaponModeOptions(state, 1, warrior.id, false)[0].modes.includes('antiVehicle5'));
  assert.ok(!weaponModeOptions(state, 1, support.id, false)[0].modes.includes('antiVehicle5'));
  const shot = { type: 'proposeShot', attacker: warrior.id, target: target.id, weapon: 0 } as const;
  const aimed = applyAction(state, [], 1, { ...shot, weaponModes: [{ source: atomic.id, mode: 'antiVehicle5' }] }).state;
  const resolved = withRecordedMatchRandom([4, 5, 1], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.critical, 5);
  const advanced: Snapshot = { ...state, advances: { '1-0': { turn: cpTurn(state), roll: 2 } } };
  assert.throws(() => applyAction(advanced, [], 1, { ...shot, weaponModes: [{ source: atomic.id, mode: 'heavy' }] }), /Assault/);
  assert.equal(applyAction(advanced, [], 1, { ...shot, weaponModes: [{ source: atomic.id, mode: 'assault' }] }).state.pending?.type, 'shot');
});

test('Cryptek enhancements pin targets hit by the bearer and refund a stratagem on an objective', () => {
  const rifle = { ...ravener.weapons![0], hit: 3, strength: 4, ap: -6, keywords: [] };
  const cryptek = { ...ravener, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'], weapons: [rifle], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cryptek Conclave'], roster: [
    { name: 'Cryptek', models: [cryptek], enhancements: ['Gravitic Bolas'] },
    { name: 'Officer', models: [cryptek], enhancements: ['Quantum Abacus'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...cryptek, keywords: ['Infantry'], wounds: 10 }] },
  ] }).state;
  const [bearer, officer, guard] = roster.models!;
  bearer.position = { x: 12, y: 15 };
  officer.position = { x: 14, y: 13 };
  guard.position = { x: 20, y: 15 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2, scores: { 1: { cp: 1, primary: 0, secondary: 0 } },
    layout: layout.parse({ id: 'test', name: 'Test', objectives: [{ name: 'Marker', marker: officer.position }], terrain: [] }) };
  const aimed = applyAction(state, [], 1, { type: 'proposeShot', attacker: bearer.id, target: guard.id, weapon: 0,
    weaponModes: [{ source: bearer.id, mode: 'heavy' }] }).state;
  const hit = withEvaluationSeed(1542, () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(hit.postShotChoice?.[0].rule, 'Gravitic Bolas');
  const pinned = applyAction(hit, [], 1, { type: 'resolvePostShotImpact', id: bearer.id, target: '2-0' }).state;
  assert.equal(movementCharacteristic({ ...pinned, phase: 1, active: 2 }, guard), guard.movement - 2);
  assert.equal(postShotMovementPenalty(pinned, guard.id, 'charge'), 2);
  const failed = withRecordedMatchRandom([1, 1], () => applyAction({ ...state, phase: 3 }, [], 1,
    { type: 'rollCharge', id: officer.id, targets: ['2-0'] })).state;
  const reroll = { type: 'rerollCharge', id: officer.id } as const;
  const paid = withRecordedMatchRandom([5, 5, 3], () => applyAction(failed, [], 1, reroll));
  assert.equal(paid.state.scores?.[1]?.cp, 1);
  assert.match(paid.label, /Quantum Abacus.*D6: 3 \+ 1.*\+1 CP/);
  assert.equal(withRecordedMatchRandom([5, 5, 3], () => applyAction({ ...failed, layout: undefined }, [], 1, reroll)).state.scores?.[1]?.cp, 0);
});

test('Cursed Legion grants Destroyer Cult upgrades and extends Cold Fervour after a qualifying attack', () => {
  const rifle = { ...ravener.weapons![0], range: 24, attacks: 1, strength: 4, hit: 4, ap: -6, damage: 5, keywords: [] };
  const blade = { ...rifle, name: 'Blade', range: null, attacks: 'D6+1' };
  const necron = { ...ravener, name: 'Necron', keywords: ['Necrons'], weapons: [rifle, blade], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cursed Legion'], roster: [
    { name: 'Bodyguard', models: [necron] },
    { name: 'Overlord', attachedTo: 0, enhancements: ['Destroyer Ankh'], models: [
      { ...necron, name: 'Overlord', keywords: ['Necrons', 'Overlord', 'Character'] },
    ] },
    { name: 'Cryptek', enhancements: ['Murdermind'], models: [
      { ...necron, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'] },
    ] },
    { name: 'Skorpekh Lord', enhancements: ['Mark of the Nekrosor'], models: [
      { ...necron, name: 'Skorpekh Lord', keywords: ['Necrons', 'Destroyer Cult', 'Character'] },
    ] },
    { name: 'Construct', models: [{ ...necron, name: 'Construct', keywords: ['Necrons', 'Monster'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...necron, name: 'Guard', keywords: ['Infantry'], wounds: 8 }] },
  ] }).state;
  const [guard, ankh, murdermind, marked, construct, enemy] = roster.models!;
  [guard, ankh, murdermind, marked, construct, enemy].forEach((model, index) => { model.position = { x: 12 + index * 2, y: 15 }; });
  enemy.position = { x: 24, y: 25 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  assert.ok(ankh.keywords?.includes('Destroyer Cult'));
  assert.ok(murdermind.keywords?.includes('Destroyer Cult'));
  assert.equal(boardModelProfile(state, ankh)?.weapons?.[1].attacks, 'D6+3');
  assert.equal(boardModelProfile(state, ankh)?.weapons?.[0].strength, 6);
  assert.equal(movementCharacteristic(state, guard), guard.movement + 2);
  assert.equal(movementCharacteristic(state, murdermind), murdermind.movement + 3);
  assert.equal(boardModelProfile(state, guard)?.weapons?.[0].strength, 4);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: marked.id, target: enemy.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' }));
  assert.equal(attack.state.lastShot?.dicePools?.[0]?.hit.threshold, 3);
  assert.equal(attack.state.models?.find(model => model.id === enemy.id)?.wounds, 3);
  assert.match(attack.label, /Cold Fervour/);
  const after = snapshot.parse(attack.state);
  assert.equal(boardModelProfile(after, guard)?.weapons?.[0].strength, 6);
  assert.equal(boardModelProfile(after, construct)?.weapons?.[0].strength, 4);
  assert.equal(boardModelProfile({ ...after, active: 2 }, guard)?.weapons?.[0].strength, 4);
});

test('Cursed Circlet offers a D6 surge after the opponent kills a model in the bearer’s unit', () => {
  const destroyer = { ...ravener, name: 'Destroyer', keywords: ['Necrons', 'Destroyer Cult'], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cursed Legion'], roster: [
    { name: 'Destroyers', models: [destroyer] },
    { name: 'Destroyer Lord', attachedTo: 0, enhancements: ['Cursed Circlet'], models: [
      { ...destroyer, name: 'Destroyer Lord', keywords: [...destroyer.keywords, 'Character'] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Guard', models: [{ ...destroyer, keywords: ['Infantry'] }] },
  ] }).state;
  const [destroyerModel, bearer, guard] = roster.models!;
  [destroyerModel, bearer, guard].forEach((model, i) => { model.position = { x: 13 + i * 3, y: 15 }; });
  guard.position = { x: 22, y: 15 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 2, phase: 2 };
  const casualty = (wounds: number) => {
    const pending = applyAction(state, [], 2, { type: 'proposeManualShooting', attacker: guard.id,
      targets: [{ unit: '1-0', hit: true }], remaining: [{ id: destroyerModel.id, wounds }] }).state;
    return applyAction(pending, [], 1, { type: 'approve' }).state;
  };
  assert.equal(casualty(1).proximityMove, undefined);
  const reaction = casualty(0);
  assert.equal(reaction.proximityMove?.options[0].rule, 'Cursed Circlet');
  const surge = withRecordedMatchRandom([5], () => applyAction(reaction, [], 1, { type: 'acceptProximityMove',
    unit: '1-0', reactionRule: 'Cursed Circlet', surgeTarget: '2-0',
  })).state;
  assert.equal(surge.proximityMove?.options[0].limit, 5);
});

test('Obeisance Phalanx marks Worthy Foes and applies each eligible Overlord enhancement', () => {
  const rifle = { ...ravener.weapons![0], range: 28, attacks: 1, strength: 4, hit: 4, ap: -6, damage: 8, keywords: [] };
  const blade = { ...rifle, name: 'Blade', range: null };
  const overlord = { ...ravener, name: 'Overlord', keywords: ['Necrons', 'Overlord', 'Noble', 'Character'], rules: [],
    weapons: [rifle, blade], wounds: 10 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Obeisance Phalanx'], roster: [
    { name: 'Honourable', models: [overlord], enhancements: ['Honourable Combatant'] },
    { name: 'Unflinching', models: [overlord], enhancements: ['Unflinching Will'] },
    { name: 'Warrior', models: [overlord], enhancements: ['Warrior Noble'] },
    { name: 'Conqueror', models: [overlord], enhancements: ['Eternal Conqueror'] },
    { name: 'Warriors', models: [{ ...overlord, keywords: ['Necrons', 'Infantry'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy Character', models: [{ ...overlord, keywords: ['Character', 'Infantry'], wounds: 8 }] },
    { name: 'Enemy Infantry', models: [{ ...overlord, keywords: ['Infantry'], wounds: 12 }] },
  ] }).state;
  const [honour, unflinching, warrior, conqueror, bodyguard, target, other] = roster.models!;
  [honour, unflinching, warrior, conqueror, bodyguard, target, other].forEach((model, i) => {
    model.position = { x: 10 + 3 * i, y: 14 };
  });
  target.position = { x: 28, y: 20 };
  other.position = { x: 16, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 0, round: 2,
    scores: { 2: { cp: 1, primary: 0, secondary: 0 } },
    layout: layout.parse({ id: 'test', name: 'Test', objectives: [{ name: 'Marker', marker: target.position }], terrain: [] }) };
  assert.throws(() => applyAction(state, [], 1, { type: 'request' }), /Worthy Foes/);
  const chosen = applyAction(state, [], 1, { type: 'selectWorthyFoe', target: '2-0' }).state;
  assert.deepEqual(boardModelProfile(chosen, unflinching)?.weapons?.[1].keywords, ['Precision', 'Anti-Infantry 5+']);
  const fire = (attacker: string, target: string, rolls: number[], current: Snapshot = { ...chosen, phase: 2 }) => {
    const pending = applyAction(current, [], 1, { type: 'proposeShot', attacker, target, weapon: 0 }).state;
    return withRecordedMatchRandom(rolls, () => applyAction(pending, [], 2, { type: 'approve' }));
  };
  const kill = fire(honour.id, target.id, [6, 6, 1]);
  assert.equal(kill.state.scores?.[2]?.cp, 0);
  assert.equal(kill.state.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  assert.match(kill.label, /Honourable Combatant/);
  const offer = fire(conqueror.id, target.id, [1, 6, 6, 1]).state;
  assert.equal(offer.attackRollWindow?.rule, 'Eternal Conqueror');
  const reroll = applyAction(offer, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndices: [0] } })
    .state.lastShot?.dicePools?.[0];
  assert.equal(reroll?.hitRerolls[0]?.source, 'Eternal Conqueror');
  const disengaged = { ...chosen, phase: 2 as const, models: chosen.models?.map(model =>
    model.id === other.id ? { ...model, position: { x: 25, y: 24 } } : model) };
  assert.equal(fire(bodyguard.id, target.id, [6, 6, 1], disengaged).state.lastShot?.dicePools?.[0]?.wound.threshold, 4);
  const fight: Snapshot = { ...chosen, phase: 4, active: 2 };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const strike = applyAction(fight, [], 2, { type: 'proposeShot', mode: 'melee', attacker: other.id, target: warrior.id, weapon: 1 }).state;
  const resolved = withRecordedMatchRandom([1], () => applyAction(strike, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hit.threshold, 5);
});

test('Canoptek Court captures Power Matrix at phase start and requires the entire attached unit inside', () => {
  const cryptek = { ...ravener, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'], rules: [] };
  const warrior = { ...cryptek, name: 'Warrior', keywords: ['Necrons', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Canoptek Court'], roster: [
    { name: 'Warriors', models: [warrior] },
    { name: 'Cryptek', attachedTo: 0, enhancements: ['Hyperphasic Fulcrum'], models: [cryptek] },
    { name: 'Warriors', models: [warrior] },
    { name: 'Cryptek', attachedTo: 2, enhancements: ['Dimensional Sanctum'], models: [cryptek] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...warrior, keywords: ['Infantry'] }] },
  ] }).state;
  const [member, fulcrum, infiltrator, sanctum, enemy] = roster.models!;
  member.position = { x: 19, y: 15 };
  fulcrum.position = { x: 19, y: 17 };
  infiltrator.position = { x: 25, y: 18 };
  sanctum.position = { x: 24, y: 20 };
  enemy.position = { x: 30, y: 15 };
  const bounds = (left: number, right: number) => [{ x: left, y: 1 }, { x: right, y: 1 }, { x: right, y: 39 }, { x: left, y: 39 }];
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2,
    setup: { defender: 1, sideWinner: 1, ready: [] },
    layout: layout.parse({ id: 'matrix', name: 'Matrix', terrain: [], objectives: [{ name: 'Neutral', marker: { x: 19, y: 16 } }],
      zones: { defender: bounds(1, 12), attacker: bounds(35, 59) } }) };
  assert.equal(hasInfiltrators(state, [infiltrator, sanctum]), true);
  assert.equal(hasInfiltrators(state, [member, fulcrum]), false);
  assert.deepEqual(powerMatrixAttack(state, member), { wholly: false, fulcrum: false });
  capturePowerMatrix(state);
  assert.deepEqual(state.powerMatrix?.zones[1], ['neutral']);
  assert.deepEqual(powerMatrixAttack(state, member), { wholly: true, fulcrum: true });
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: member.id, target: enemy.id, weapon: 0 }).state;
  const choice = applyAction(pending, [], 2, { type: 'approve' }).state;
  assert.equal(choice.attackRollWindow?.rule, 'Power Matrix');
  assert.deepEqual(powerMatrixAttack({ ...state, phase: 4 }, member), { wholly: false, fulcrum: false });
  fulcrum.position = { x: 35.2, y: 17 };
  assert.deepEqual(powerMatrixAttack(state, member), { wholly: false, fulcrum: false });
});

test('Autodivinator responds to ability CP and Tesla Weave applies before rolling the declared charge', () => {
  const cryptek = { ...ravener, name: 'Cryptek', keywords: ['Necrons', 'Cryptek', 'Character'], wounds: 10, rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Canoptek Court'], roster: [
    { name: 'Autodivinator', models: [cryptek], enhancements: ['Autodivinator'] },
    { name: 'Tesla Weave', models: [cryptek], enhancements: ['Metalodermal Tesla Weave'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Cryptek Conclave'], roster: [
    { name: 'Quantum Abacus', models: [{ ...cryptek, rules: ['Unleash Wrath'] }], enhancements: ['Quantum Abacus'] },
  ] }).state;
  const [auto, tesla, attacker] = roster.models!;
  auto.position = { x: 12, y: 20 };
  tesla.position = { x: 12, y: 15 };
  attacker.position = { x: 19, y: 15 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 2, phase: 3, scores: { 2: { cp: 1, primary: 0, secondary: 0 } } };
  const charge = { type: 'rollCharge', id: attacker.id, targets: ['1-1'] } as const;
  const damaged = withRecordedMatchRandom([6, 1, 1], () => applyAction(state, [], 2, { ...charge, targets: [...charge.targets] }));
  assert.equal(damaged.state.models?.find(model => model.id === attacker.id)?.wounds, 7);
  assert.equal(damaged.state.charges?.['2-0']?.failed, true);
  assert.match(damaged.label, /Metalodermal Tesla Weave.*D6: 6 → 3.*Чардж/);
  assert.equal(damaged.state.pendingTeslaCharge, undefined);
  const d3 = withRecordedMatchRandom([2, 5, 1, 1], () => applyAction(state, [], 2, { ...charge, targets: [...charge.targets] }));
  assert.equal(d3.state.models?.find(model => model.id === attacker.id)?.wounds, 7);
  const reroll = withRecordedMatchRandom([4, 4, 4, 2], () => applyAction(damaged.state, [], 2, { type: 'rerollCharge', id: attacker.id }));
  assert.equal(reroll.state.scores?.[1]?.cp, 1);
  assert.match(reroll.label, /Quantum Abacus.*Autodivinator/);
  const close = { ...attacker, position: { x: 16, y: 15 } };
  const counterState: Snapshot = { ...state, models: [auto, tesla, close], active: 1,
    scores: { 2: { cp: 2, primary: 0, secondary: 0 } },
    pending: { type: 'transition', approvals: [], reaction: 2 } };
  const counter = withRecordedMatchRandom([1, 6, 4, 4], () => applyAction(counterState, [], 2,
    { type: 'rollCountercharge', mode: 'fray', id: attacker.id, targets: ['1-1'] }));
  assert.equal(counter.state.models?.find(model => model.id === attacker.id)?.wounds, 7);
  assert.deepEqual(counter.state.charges?.['2-0']?.dice, [4, 4]);
  assert.equal(counter.state.scores?.[2]?.cp, 0);
  assert.equal(counter.state.pendingTeslaCharge, undefined);
  const firstTarget = withRecordedMatchRandom([5, 5], () => applyAction(state, [], 2,
    { type: 'rollCharge', id: attacker.id, targets: ['1-0'] }));
  const revised = withRecordedMatchRandom([6], () => applyAction(firstTarget.state, [], 2,
    { type: 'chooseChargeTargets', id: attacker.id, targets: ['1-1'] }));
  assert.equal(revised.state.models?.find(model => model.id === attacker.id)?.wounds, 7);
  assert.deepEqual(revised.state.charges?.['2-0']?.dice, [5, 5]);
  assert.deepEqual(revised.state.charges?.['2-0']?.targets, ['1-1']);
  const movement: Snapshot = { ...counterState, phase: 1, unleashWrathOwner: 2,
    arrivals: { '1-1': { round: counterState.round, active: 1, phase: 1, method: 'reserve' } } };
  const reactive = withRecordedMatchRandom([6, 5, 5], () => applyAction(movement, [], 2,
    { type: 'useUnleashWrath', id: attacker.id, choice: { mode: 'charge', target: '1-1' } }));
  assert.equal(reactive.state.models?.find(model => model.id === attacker.id)?.wounds, 7);
  assert.equal(reactive.state.charges?.['2-0']?.countercharge, 'unleashWrath');
  assert.equal(reactive.state.pending?.type === 'transition' && reactive.state.pending.reaction, 2);
});

test('Grav-Assault Force saves against shooting and grants its two movement upgrades', () => {
  const grav = { ...ravener, keywords: ['Adeptus Custodes', 'Vehicle', 'Grav-assault'], invulnerable: undefined, save: 3 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Grav‑Assault Force'], roster: [
    { name: 'Tank', models: [grav], enhancements: ['Anti-gravitic Mobility (Upgrade)'] },
    { name: 'Transport', models: [{ ...grav, keywords: [...grav.keywords, 'Transport'] }], enhancements: ['Combat Deployment (Upgrade)'] },
    { name: 'Passenger', models: [{ ...grav, keywords: ['Adeptus Custodes', 'Infantry'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [
    { ...ravener, weapons: [{ ...ravener.weapons![0], range: 24, attacks: 1, ap: -4 }] },
  ] }] }).state;
  const [tank, transport, passenger, attacker] = roster.models!;
  tank.position = { x: 12, y: 17 };
  transport.position = { x: 12, y: 10 };
  attacker.position = { x: 19, y: 17 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 1,
    layout: layout.parse({ id: 'grav-assault', name: 'Grav-assault', terrain: [], objectives: [] }),
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [], passengers: [{ unit: 2, transport: transport.id }] },
      2: { reserves: [], passengers: [] } } } };
  state.fallBacks = { '1-0': { turn: cpTurn(state), mode: 'ordered', moved: true } };
  assert.equal(canShootAfterRetreat(state, tank), true);
  const arrival = applyAction(state, [], 1, { type: 'arriveUnit', id: passenger.id,
    placements: [{ id: passenger.id, position: { x: 15, y: 10 } }] }).state;
  assert.equal(freeChargeRerollRule(arrival, 1, passenger.id), 'Combat Deployment');
  assert.equal(overwatchTargetProtection(arrival, passenger.id), 'Combat Deployment');
  const enemyTurn: Snapshot = { ...arrival, active: 2, phase: 2 };
  assert.equal(overwatchTargetProtection(enemyTurn, passenger.id), undefined);
  const shot = applyAction(enemyTurn, [], 2, { type: 'proposeShot', attacker: attacker.id, target: tank.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 6, 4], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 4);
});

test('Dread Host grants charge rerolls, applies the favoured stance and upgrades the bearer’s melee weapons', () => {
  const weapon = ravener.weapons![0];
  const profile = { ...ravener, keywords: ['Adeptus Custodes', 'Infantry', 'Character'], rules: ['Martial Ka’tah'],
    weapons: [weapon, { ...weapon, name: 'Spear', range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Dread Host'], roster: [
    { name: 'Exemplar', models: [profile], enhancements: ['Auric Exemplar'] },
    { name: 'Blademaster', models: [profile], enhancements: ['Flawless Bladework'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [ravener] },
  ] }).state;
  const [exemplar, blades, enemy] = roster.models!;
  exemplar.position = { x: 12, y: 12 };
  blades.position = { x: 12, y: 18 };
  enemy.position = { x: 14, y: 12 };
  const fight: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 2, phase: 4 };
  fight.phaseOpening = movementPhaseKey(fight);
  assert.equal(freeChargeRerollRule(fight, 1, exemplar.id), 'Instruments of the Emperor’s Wrath');
  assert.equal(fightMoveDistance(fight, enemy), 3);
  const select = { type: 'selectMartialKatah', id: exemplar.id, stance: 'Dacatarai' } as const;
  const stance = applyAction(fight, [], 1, select).state;
  assert.equal(fightMoveDistance(stance, enemy), 1);
  assert.deepEqual(boardModelProfile(stance, exemplar)?.weapons?.[0].keywords, []);
  assert.deepEqual(boardModelProfile(stance, exemplar)?.weapons?.[1].keywords, ['Cleave 1']);
  assert.deepEqual(boardModelProfile(stance, blades)?.weapons?.[1].keywords, ['Sustained Hits 1']);
  const charge: Snapshot = { ...fight, active: 1, phase: 3, phaseOpening: undefined,
    models: [exemplar, blades, { ...enemy, position: { x: 18, y: 12 } }] };
  const attempt = withRecordedMatchRandom([1, 1], () =>
    applyAction(charge, [], 1, { type: 'rollCharge', id: exemplar.id, targets: ['2-0'] })).state;
  const reroll = withRecordedMatchRandom([5, 5], () => applyAction(attempt, [], 1, { type: 'rerollCharge', id: exemplar.id }));
  assert.match(reroll.label, /Instruments of the Emperor’s Wrath/);
  assert.equal(reroll.state.charges?.['1-0']?.failed, undefined);
});

test('Might of the Moritoi swaps objective control for rerolls as Dreadnoughts lose wounds', () => {
  const ranged = { ...ravener.weapons![0], strength: 4 };
  const profile: ModelProfile = { ...ravener, wounds: 8, keywords: ['Adeptus Custodes', 'Vehicle', 'Dreadnought'],
    weapons: [ranged, { ...ranged, range: null, attacks: 'D3', damage: 'D6+1' }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Might of the Moritoi'], roster: [
    { name: 'Ancient', models: [profile], enhancements: ['Memento Moritoi (one per army) (Upgrade)'] },
    { name: 'Uplink', models: [profile], enhancements: ['Augury Uplink (one per army) (Upgrade)'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [ravener] },
  ] }).state;
  const [ancient, uplink, enemy] = roster.models!;
  ancient.position = { x: 12, y: 12 };
  uplink.position = { x: 12, y: 18 };
  enemy.position = { x: 19, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2,
    layout: layout.parse({ id: 'ancients', name: 'Ancients', terrain: [], objectives: [{ name: 'Marker', marker: ancient.position }] }) };
  assert.equal(objectiveControlForState(state)[0]?.oc[1], 3);
  assert.deepEqual(moritoiAncientsAttack(state, ancient), { hitOnes: false, woundOnes: false });
  assert.equal(feelNoPainThreshold(state, uplink), 5);
  assert.equal(feelNoPainThreshold(state, ancient), undefined);
  const weapon = boardModelProfile(state, ancient)?.weapons?.[1];
  assert.equal(weapon?.attacks, 'D3+1');
  assert.equal(weapon?.strength, 5);
  assert.equal(weapon?.damage, 'D6+2');
  ancient.wounds = 4;
  assert.deepEqual(moritoiAncientsAttack(state, ancient), { hitOnes: true, woundOnes: false });
  ancient.wounds = 3;
  assert.equal(objectiveControlForState(state)[0]?.oc[1], 1);
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: ancient.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([1, 5, 1, 5, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Moritoi Ancients');
  assert.equal(resolved.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Moritoi Ancients');
});

test('Honoured Companions protect a 12-inch ingress area and get objective rerolls and independent intervention', () => {
  const sentinel = { ...ravener, keywords: ['Adeptus Custodes', 'Infantry', 'Trusted Sentinel'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Honoured Companions'], roster: [
    { name: 'Sentries', models: [sentinel], enhancements: ['Celeritous Sentries (Upgrade)'] },
    { name: 'Shrike', models: [{ ...sentinel, keywords: ['Adeptus Custodes', 'Infantry', 'Character'] }], enhancements: ['Arae-Shrike'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [ravener] },
  ] }).state;
  const [sentries, shrike, enemy] = roster.models!;
  sentries.position = { x: 18, y: 12 };
  shrike.position = { x: 10, y: 12 };
  enemy.position = { x: 24, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2,
    layout: layout.parse({ id: 'companions', name: 'Companions', terrain: [], objectives: [{ name: 'Marker', marker: sentries.position }] }) };
  assert.match(reservePlacementDenial(state, enemy, { x: 22, y: 12 }, 0) ?? '', /Arae-Shrike/);
  assert.equal(reservePlacementDenial(state, enemy, { x: 26, y: 12 }, 0), undefined);
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: sentries.id, target: enemy.id, weapon: 0 }).state;
  const rolled = withRecordedMatchRandom([5, 1, 5, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Companion’s Watch');
  const charge: Snapshot = { ...state, active: 2, phase: 3, pending: { type: 'transition', approvals: [], reaction: 1 },
    scores: { 1: { cp: 2, primary: 0, secondary: 0 } } };
  const discount = stratagemDiscounts(charge, 1, sentries.id, 'heroicIntervention').get(sentries.id);
  assert.equal(discount?.independent, true);
  const intervention = withRecordedMatchRandom([6, 6], () => applyAction(charge, [], 1,
    { type: 'rollCountercharge', id: sentries.id, mode: 'fray', targets: ['2-0'], discount: sentries.id })).state;
  assert.equal(intervention.scores?.[1]?.cp, 1);
  assert.equal(intervention.charges?.['1-0']?.independentCountercharge, true);
  assert.equal(stratagemDiscounts(intervention, 1, sentries.id, 'heroicIntervention').has(sentries.id), false);
});

test('Aquilan Shield protects infantry on objectives, boosts shooting and heals at a phase opening', () => {
  const ranged = { ...ravener.weapons![0], strength: 6 };
  const profile = { ...ravener, wounds: 8, keywords: ['Adeptus Custodes', 'Infantry', 'Character'],
    rules: ['Martial Ka’tah'], weapons: [ranged] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Aquilan Shield'], roster: [
    { name: 'Infantry', models: [profile], enhancements: ['Not a Shell Wasted'] },
    { name: 'Caducatrix', models: [profile], enhancements: ['Pareldor’s Caducatrix'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ravener, weapons: [ranged] }] },
  ] }).state;
  const [infantry, caducatrix, enemy] = roster.models!;
  infantry.position = { x: 12, y: 12 };
  caducatrix.position = { x: 12, y: 18 };
  caducatrix.wounds = 2;
  enemy.position = { x: 19, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 2, phase: 2,
    layout: layout.parse({ id: 'aquilan', name: 'Aquilan', terrain: [], objectives: [{ name: 'Marker', marker: infantry.position }] }) };
  state.phaseOpening = movementPhaseKey(state);
  const heal = { type: 'useCommandHealing', rule: 'Pareldor’s Caducatrix', id: caducatrix.id } as const;
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, heal), /в начале фазы/);
  const healed = withRecordedMatchRandom([2], () => applyAction(state, [], 1, heal));
  assert.equal(healed.state.models?.find(model => model.id === caducatrix.id)?.wounds, 6);
  assert.throws(() => applyAction(healed.state, [], 1, heal), /в начале фазы/);
  const incoming = applyAction(healed.state, [], 2, { type: 'proposeShot', attacker: enemy.id, target: infantry.id, weapon: 0 }).state;
  const save = withRecordedMatchRandom([6, 1], () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(save.lastShot?.dicePools?.[0]?.wound.threshold, 4);
  const outgoing: Snapshot = { ...healed.state, active: 1, models: [infantry, caducatrix, { ...enemy, position: { x: 35, y: 12 } }] };
  const attack = { type: 'proposeShot', attacker: infantry.id, target: enemy.id, weapon: 0 } as const;
  assert.throws(() => applyAction(outgoing, [], 1, attack), /дальност/);
  const salvus = applyAction(outgoing, [], 1, { type: 'selectMartialKatah', id: infantry.id, stance: 'Salvus' }).state;
  const shot = applyAction(salvus, [], 1, attack).state;
  const misses = withRecordedMatchRandom([1, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(misses.lastShot?.dicePools?.[0]?.hit.rolls.length, 2);
});

test('Solar Watch charges after Falling Back and grants the targeted advance charge and roll upgrades', () => {
  const profile = { ...ravener, name: 'Custodian', keywords: ['Adeptus Custodes', 'Infantry'], rules: ['Martial Ka’tah'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Solar Watch'], roster: [
    { name: 'Eagles', models: [profile], enhancements: ['Auric Eagle (Upgrade)'] },
    { name: 'Shield-Captain', models: [{ ...profile, name: 'Shield-Captain', keywords: [...profile.keywords, 'Character'] }],
      enhancements: ['Sally Forth'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [ravener] },
  ] }).state;
  const [eagles, captain, enemy] = roster.models!;
  eagles.position = { x: 12, y: 12 };
  captain.position = { x: 12, y: 16 };
  enemy.position = { x: 19, y: 12 };
  const move: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 1 };
  move.phaseOpening = movementPhaseKey(move);
  assert.equal(datasheetMovementRollBonus(move, eagles.id), 1);
  const calistus = applyAction(move, [], 1, { type: 'selectMartialKatah', id: eagles.id, stance: 'Calistus' }).state;
  assert.equal(movementCharacteristic(calistus, eagles), eagles.movement + 2);
  const charge: Snapshot = { ...move, phase: 3 };
  charge.phaseOpening = movementPhaseKey(charge);
  assert.equal(declareChargeIssue({ ...charge, fallBacks: { '1-0': { turn: cpTurn(charge), mode: 'ordered', moved: true } } }, 1, [eagles]), undefined);
  charge.advances = { '1-0': { turn: cpTurn(charge), roll: 4 } };
  const roll = { type: 'rollCharge', id: eagles.id, targets: ['2-0'] } as const;
  assert.throws(() => applyAction(charge, [], 1, { ...roll, targets: [...roll.targets] }), /Advance/);
  const select = { type: 'selectSallyForth', id: captain.id, target: '1-0' } as const;
  const nominated = applyAction(charge, [], 1, select).state;
  const rolled = withRecordedMatchRandom([4, 4], () => applyAction(nominated, [], 1, { ...roll, targets: [...roll.targets] }));
  assert.equal(rolled.state.charges?.['1-0']?.bonus, 1);
  assert.match(rolled.label, /4 \+ 4 \+ 1/);
});

test('Shadowkeepers protect an objective, shock one engaged unit and can select objective consolidation while engaged', () => {
  const weapon = { ...ravener.weapons![0], range: null, strength: 6 };
  const profile = { ...ravener, name: 'Custodian', wounds: 8, keywords: ['Adeptus Custodes', 'Infantry', 'Character'],
    rules: ['Martial Ka’tah'], weapons: [weapon] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shadowkeepers'], roster: [
    { name: 'Destroyer', models: [profile], enhancements: ['Unstoppable Destroyer'] },
    { name: 'Warded', models: [profile], enhancements: ['Genalchemic Warding'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ravener, weapons: [weapon] }] },
  ] }).state;
  const [destroyer, warded, enemy] = roster.models!;
  destroyer.position = { x: 12, y: 12 };
  warded.position = { x: 12, y: 18 };
  enemy.position = { x: 14, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 4,
    layout: layout.parse({ id: 'shadowkeepers', name: 'Shadowkeepers', terrain: [],
      objectives: [{ name: 'Rear marker', marker: { x: 8.5, y: 12 } }] }) };
  state.phaseOpening = movementPhaseKey(state);
  assert.equal(fightMoveDistance(state, destroyer), 4);
  assert.equal(feelNoPainThreshold(state, warded), 5);
  assert.equal(consolidationObjectives(state, [destroyer])[0]?.index, 0);
  const assessment = pileInAssessment(state, [destroyer], [{ ...destroyer, position: { x: 8.5, y: 12 } }], undefined, true, 0);
  assert.equal(assessment.error, undefined);
  assert.equal(assessment.issues.size, 0);
  const attack = { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: destroyer.id, weapon: 0 } as const;
  const fight: Snapshot = { ...state, active: 2, phaseOpening: undefined };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const pending = applyAction(fight, [], 2, attack).state;
  const roll = withRecordedMatchRandom([6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(roll.lastShot?.dicePools?.[0]?.wound.threshold, 4);
  const select = { type: 'selectMartialKatah', id: destroyer.id, stance: 'Kaptaris', target: '2-0' } as const;
  const shocked = withRecordedMatchRandom([1, 1], () => applyAction(state, [], 1, select)).state;
  assert.equal(shocked.models?.find(model => model.id === enemy.id)?.battleShocked, true);
});

test('Emperor’s Chosen prompts for one hit and one wound reroll per unit and applies both bearer upgrades', async () => {
  const first = ravener.weapons![0];
  const profile = { ...ravener, keywords: ['Adeptus Custodes', 'Infantry', 'Character'],
    weapons: [first, { ...first, name: 'Another weapon', strength: 5 }, { ...first, name: 'Honoured Spear', range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Emperor’s Chosen'], roster: [
    { name: 'Armouries', models: [profile], enhancements: ['From the Hall of Armouries'] },
    { name: 'Mantle', models: [profile], enhancements: ['Radiant Mantle'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [ravener] },
  ] }).state;
  const [source, mantle, enemy] = roster.models!;
  source.position = { x: 12, y: 12 };
  mantle.position = { x: 12, y: 17 };
  enemy.position = { x: 18, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  assert.ok(boardModelProfile(state, source)?.weapons?.[2].keywords?.includes('Devastating Wounds'));
  assert.ok(!boardModelProfile(state, mantle)?.weapons?.[2].keywords?.includes('Devastating Wounds'));
  const aimed = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0,
    additionalWeapons: [{ attacker: source.id, target: enemy.id, weapon: 1 }] }).state;
  const hit = (await withExactMatchRandom([1], () => applyAction(aimed, [], 2, { type: 'approve' }))).state;
  assert.equal(hit.attackRollWindow?.rule, 'Magna Imperator');
  assert.equal(hit.attackRollWindow?.stage, 'hit');
  assert.deepEqual(hit.attackRollWindow?.trace,[1]);
  const reroll = { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } } as const;
  const wound = (await withExactMatchRandom([3,1], () => applyAction(hit, [], 1, reroll))).state;
  assert.equal(wound.attackRollWindow?.stage, 'wound');
  assert.deepEqual(wound.attackRollWindow?.trace,[1,3,1]);
  const complete = (await withExactMatchRandom([6,4,1], () => applyAction(wound, [], 1, reroll))).state;
  assert.equal(complete.attackRollWindow, undefined);
  assert.equal(complete.lastShot?.dicePools?.length, 2);
  assert.equal(complete.lastShot?.dicePools?.[0].hitRerolls[0]?.source, 'Magna Imperator');
  assert.equal(complete.lastShot?.dicePools?.[0].woundRerolls[0]?.source, 'Magna Imperator');
  assert.deepEqual(complete.lastShot?.dicePools?.[1].hitRerolls,[]);
  assert.deepEqual(complete.lastShot?.dicePools?.[1].woundRerolls,[]);
  const incoming = applyAction({ ...state, active: 2 }, [], 2,
    { type: 'proposeShot', attacker: enemy.id, target: mantle.id, weapon: 0 }).state;
  const missed = withRecordedMatchRandom([1], () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(missed.lastShot?.dicePools?.[0].hit.threshold, 4);
});

test('Emissaries Imperatus gain Fights First, ignore movement for actions under Conversai and use the Auriferous Orb', () => {
  const blade = { ...ravener.weapons![0], range: null };
  const profile = { ...ravener, wounds: 8, keywords: ['Adeptus Custodes', 'Infantry', 'Character'],
    rules: ['Martial Ka’tah'], weapons: [blade] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Emissaries Imperatus'], roster: [
    { name: 'Orb', models: [profile], enhancements: ['Auriferous Orb'] },
    { name: 'Blade', models: [profile], enhancements: ['Edge of the Blade'] },
  ] }).state;
  const ranged = { ...ravener, wounds: 8, keywords: ['Infantry'] };
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [ranged] }] }).state;
  const [orb, edge, enemy] = roster.models!;
  orb.position = { x: 12, y: 12 };
  edge.position = { x: 18, y: 18 };
  enemy.position = { x: 20, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 0 };
  assert.ok(boardModelProfile(state, edge)?.rules?.includes('Fights First'));
  const conversai = applyAction(state, [], 1, { type: 'selectMartialKatah', id: orb.id, stance: 'Conversai' }).state;
  const permissions = unitActionPermissions(conversai, orb.id);
  assert.equal(permissions.advanced, true);
  assert.equal(permissions.retreated, true);
  const aimed = applyAction({ ...conversai, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: orb.id, target: enemy.id, weapon: 1 }).state;
  const rolled = withRecordedMatchRandom([6, 1, 1, 2], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.lastShot?.dicePools?.[0]?.devastatingWounds, 1);
  assert.equal(rolled.postShotChoice?.[0].rule, 'Blinding Light');
  const blinded = applyAction(rolled, [], 1, { type: 'resolvePostShotImpact', id: orb.id, target: '2-0' }).state;
  assert.ok(blinded.postShotEffects?.['2-0']?.some(effect => effect.rule === 'Blinding Light'));
  const fight: Snapshot = { ...state, phase: 4, models: [orb, { ...edge, position: { x: 18, y: 12 } }, enemy], charges: {
    '1-1': { phase: '2:1:3', targets: ['2-0'], dice: [5, 5], successful: true, moved: true, movedModels: [edge.id] },
  } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const attack = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: edge.id, target: enemy.id, weapon: 0 }).state;
  const fought = withRecordedMatchRandom([1, 5, 1, 5, 6], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(fought.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Edge of the Blade');
  assert.equal(fought.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Edge of the Blade');
});

test('Auric Champions mark a foe, clear Battle-shock once per round and revive the Superior Creation bearer', () => {
  const profile = { ...ravener, wounds: 7, keywords: ['Adeptus Custodes', 'Infantry', 'Character'], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Auric Champions'], roster: [
    { name: 'Inspiring', models: [profile], enhancements: ['Inspirational Exemplar'] },
    { name: 'Shrouded', models: [profile], enhancements: ['Shroud of the Hidden Blade'] },
    { name: 'Superior', models: [profile], enhancements: ['Superior Creation'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [ravener] }] }).state;
  const [source, shroud, superior, enemy] = roster.models!;
  source.position = { x: 12, y: 12 };
  shroud.position = { x: 12, y: 17 };
  superior.position = { x: 12, y: 22 };
  shroud.battleShocked = true;
  enemy.position = { x: 18, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 0 };
  state.phaseOpening = movementPhaseKey(state);
  assert.deepEqual(boardModelProfile(state, shroud)?.rules, ['Stealth', 'Lone Operative']);
  const inspire = { type: 'useMoraleAbility', id: source.id, rule: 'Inspirational Exemplar', target: '1-1' } as const;
  const rallied = applyAction(state, [], 1, inspire).state;
  assert.equal(rallied.models?.find(model => model.id === shroud.id)?.battleShocked, false);
  rallied.models!.find(model => model.id === shroud.id)!.battleShocked = true;
  assert.throws(() => applyAction(rallied, [], 1, inspire));
  const marked = applyAction(rallied, [], 1, { type: 'selectDreadfulFoe', target: '2-0' }).state;
  const aimed = applyAction({ ...marked, phase: 2 }, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([6, 1], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  const removed = applyAction(shot, [], 1, { type: 'setWounds', id: superior.id, wounds: 0 }).state;
  assert.equal(removed.willOfIron?.[0]?.rule, 'Superior Creation');
  const transition: Snapshot = { ...removed, pending: { type: 'transition', approvals: [1], reaction: null } };
  const revival = withRecordedMatchRandom([2], () => applyAction(transition, [], 2, { type: 'approve' })).state;
  assert.ok(revival.willOfIron?.[0]?.nearest);
  const placed = applyAction(revival, [], 1, { type: 'placeWillOfIron', id: superior.id, position: revival.willOfIron![0].nearest! }).state;
  assert.equal(placed.models?.find(model => model.id === superior.id)?.wounds, 3);
  assert.equal(applyAction(placed, [], 1, { type: 'setWounds', id: superior.id, wounds: 0 }).state.willOfIron, undefined);
});

test('Guardians of the Throne choose melee abilities, redeploy and activate Eagle’s Eye during allocation', () => {
  const ranged = { ...ravener.weapons![0], ap: -4 };
  const profile = { ...ravener, save: 2, invulnerable: 4, wounds: 6, keywords: ['Adeptus Custodes', 'Infantry', 'Character'],
    weapons: [ranged, { ...ranged, name: 'Spear', range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Guardians of the Throne'], roster: [
    { name: 'Light', models: [profile], enhancements: ['Emperor’s Light'] },
    { name: 'Bane', models: [profile], enhancements: ['Bane of Abominations'] },
    { name: 'Castellan', models: [profile], enhancements: ['Castellan’s Mark'] },
    { name: 'Eagle', models: [profile], enhancements: ['Eagle’s Eye'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Target', models: [{ ...ravener, keywords: ['Character'], weapons: [ranged] }] },
  ] }).state;
  const [light, bane, castellan, eagle, enemy] = roster.models!;
  light.position = { x: 12, y: 12 };
  bane.position = { x: 12, y: 17 };
  castellan.position = { x: 12, y: 20 };
  eagle.position = { x: 12, y: 23 };
  enemy.position = { x: 19, y: 19 };
  assert.equal(eagle.maxWounds, 7);
  assert.equal(boardModelProfile(roster, eagle)?.wounds, 7);
  assert.ok(boardModelProfile(roster, light)?.weapons?.[2].keywords?.includes('Extra Attacks'));
  const deployment: Snapshot = { ...roster, setup: { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } } };
  assert.equal(datasheetRedeployOptions(deployment, 1)[0]?.source.id, castellan.id);
  const shoot: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  const aimed = applyAction(shoot, [], 1, { type: 'proposeShot', attacker: bane.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([6, 1], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.wound.threshold, 3);
  const incoming = applyAction({ ...shoot, active: 2 }, [], 2,
    { type: 'proposeShot', attacker: enemy.id, target: eagle.id, weapon: 0 }).state;
  const allocated = withEvaluationSeed(1562, () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(allocated.attackRollWindow?.rule, 'Eagle’s Eye');
  const protectedModel = withEvaluationSeed(1562, () => applyAction(allocated, [], 1,
    { type: 'resolveAttackRoll', choice: 'change' })).state;
  assert.equal(protectedModel.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 3);
  assert.equal(protectedModel.lastShot?.dicePools?.[0]?.saves[0]?.saved, true);
  assert.equal(protectedModel.attackAbilityUses?.['1:Eagle’s Eye'], 'battle');
  const fight: Snapshot = { ...shoot, phase: 4, models: [light, bane, castellan, eagle, { ...enemy, position: { x: 14, y: 12 } }] };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  assert.deepEqual(weaponModeOptions(fight, 1, light.id, true)[0]?.modes, ['sustained1', 'lethal']);
  const melee = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: light.id, target: enemy.id, weapon: 1,
    weaponModes: [{ source: light.id, mode: 'lethal' }] }).state;
  const wounded = withRecordedMatchRandom([6, 1], () => applyAction(melee, [], 2, { type: 'approve' }));
  assert.equal(wounded.state.lastShot?.dicePools?.[0]?.automaticWounds, 1);
  assert.match(wounded.label, /Martial Mastery/);
});

test('Null Maiden Vigil promotes Prosecutors, offers a Warlord and applies its morale and attack effects', () => {
  const sister = { ...ravener, name: 'Sister', keywords: ['Adeptus Custodes', 'Anathema Psykana', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Null Maiden Vigil'], roster: [
    { name: 'Prosecutor Squad', models: [sister] },
    { name: 'Huntress', models: [{ ...sister, keywords: [...sister.keywords, 'Character'] }], enhancements: ['Huntress’ Eye'] },
    { name: 'Oblivion', models: [sister], enhancements: ['Oblivion Knight'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Psyker', models: [{ ...ravener, keywords: ['Psyker'] }] },
  ] }).state;
  const [prosecutors, huntress, knight, enemy] = roster.models!;
  prosecutors.position = { x: 12, y: 12 };
  huntress.position = { x: 12, y: 16 };
  knight.position = { x: 12, y: 20 };
  enemy.position = { x: 20, y: 16 };
  assert.ok(prosecutors.keywords?.includes('BATTLELINE'));
  assert.ok(factionWarlordOptions(roster, 1).some(model => model.id === huntress.id));
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 2, phase: 0 };
  assert.ok(commandBattleShockTest(command, 2, enemy.id)?.auras.some(rule => rule.name === 'Creeping Dread' && rule.penalty === 1));
  const shocked = withRecordedMatchRandom([3, 4], () => applyAction(command, [], 2, { type: 'rollBattleShock', id: enemy.id })).state;
  assert.equal(shocked.models?.find(model => model.id === enemy.id)?.battleShocked, true);
  const move: Snapshot = { ...command, phase: 1, active: 1 };
  const hunt = { type: 'useMoraleAbility', id: huntress.id, rule: 'Huntress’ Eye', target: '2-0' } as const;
  const hunted = withRecordedMatchRandom([3, 4], () => applyAction(move, [], 1, hunt)).state;
  assert.equal(hunted.models?.find(model => model.id === enemy.id)?.battleShocked, true);
  assert.throws(() => applyAction(hunted, [], 1, hunt));
  const shot = applyAction({ ...move, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: knight.id, target: enemy.id, weapon: 0 }).state;
  const result = withRecordedMatchRandom([2, 1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(result.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  assert.equal(result.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Haloscreed Battle Clade enforces the format limit, upgrades its units and grants a free Hazardous reroll', async () => {
  const weapon = { ...ravener.weapons![0], keywords: ['Hazardous'] };
  const profile = { ...ravener, keywords: ['Adeptus Mechanicus', 'Infantry', 'Character'], weapons: [weapon], rules: ['Doctrina Imperatives'] };
  const construct = { ...profile, keywords: ['Adeptus Mechanicus', 'Kastelan Robots', 'Vehicle'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Haloscreed Battle Clade'], roster: [
    { name: 'Kastelan Robots', models: [construct] },
    { name: 'Cybernetica Datasmith', models: [{ ...profile, name: 'Cybernetica Datasmith' }], attachedTo: 0, enhancements: ['Transoracular Dyad Wafers'] },
    { name: 'Cognitive', models: [profile], enhancements: ['Cognitive Reinforcement'] },
    { name: 'Ordnance', models: [profile], enhancements: ['Sanctified Ordnance'] },
    { name: 'Tech-Priest Dominus', models: [{ ...profile, name: 'Tech-Priest Dominus',
      weapons: [{ ...weapon, range: null, attacks: 2, damage: 'D3' }] }], enhancements: ['Inloaded Lethality'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Ravener', models: [ravener] }] }).state;
  const [robot, smith, cognitive, ordnance, dominus, enemy] = roster.models!;
  robot.position = { x: 12, y: 10 };
  smith.position = { x: 12, y: 11.7 };
  cognitive.position = { x: 12, y: 15 };
  ordnance.position = { x: 12, y: 20 };
  dominus.position = { x: 12, y: 24 };
  enemy.position = { x: 33, y: 20 };
  const command: Snapshot = { ...roster, firstPlayer: 1, round: 2, active: 1, phase: 0 };
  assert.equal(haloOverrideOptions(command, 1)?.limit, 2);
  assert.equal(haloOverrideOptions(command, 1)?.targets.has('1-0'), false);
  assert.equal(hasHaloOverride(command, smith.id), true);
  assert.ok(imperativeActive(command, cognitive, 'protector'));
  assert.ok(imperativeActive(command, cognitive, 'conqueror'));
  assert.equal(boardModelProfile(command, ordnance)?.weapons?.[0]?.range, 24);
  assert.equal(boardModelProfile(command, dominus)?.weapons?.[0]?.attacks, 5);
  assert.equal(boardModelProfile(command, dominus)?.weapons?.[0]?.damage, 'D3+1');
  const choose = { type: 'selectHaloOverride', mode: 'Microactuator Bracing', targets: ['1-1', '1-2'] } as const;
  assert.throws(() => applyAction(command, [], 1, { ...choose, targets: ['1-0'] }));
  assert.throws(() => applyAction(command, [], 1, { ...choose, targets: ['1-1', '1-2', '1-3'] }));
  const braced = applyAction(command, [], 1, { ...choose, targets: [...choose.targets] }).state;
  assert.equal(boardModelProfile(braced, ordnance)?.toughness, 5);
  assert.equal(boardModelProfile({ ...braced, active: 2 }, robot)?.toughness, 5);
  const expired = { ...braced, round: 3 };
  assert.equal(boardModelProfile(expired, ordnance)?.toughness, 4);
  assert.equal(hasHaloOverride(expired, ordnance.id), false);
  assert.equal(hasHaloOverride(expired, robot.id), true);
  assert.throws(() => applyAction(braced, [], 1, { ...choose, targets: ['1-3'] }));
  for (const mode of ['Electromotive Energisation', 'Predation Protocols', 'Muted Servomotors'] as const) {
    const selected = applyAction(command, [], 1, { ...choose, mode, targets: ['1-2'] }).state;
    if (mode === 'Electromotive Energisation') assert.equal(movementCharacteristic(selected, robot), robot.movement + 2);
    if (mode === 'Predation Protocols') assert.equal(canChargeAfterAdvance(selected, 1, [robot, smith]), true);
    if (mode === 'Muted Servomotors') assert.ok(boardModelProfile(selected, robot)?.rules?.includes('Stealth'));
  }
  const aimed = applyAction({ ...braced, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: ordnance.id, target: enemy.id, weapon: 0 }).state;
  const risky = (await withExactMatchRandom([1,1], () => applyAction(aimed, [], 2, { type: 'approve' }))).state;
  assert.equal(risky.attackRollWindow?.hazardRerolls?.[0]?.source, 'Sanctified Ordnance');
  assert.deepEqual(risky.attackRollWindow?.trace,[1,1]);
  const shot = (await withExactMatchRandom([6], () => applyAction(risky, [], 1,
    { type: 'resolveAttackRoll', choice: { hazardReroll: 'Sanctified Ordnance' } }))).state;
  assert.equal(shot.lastShot?.hazardRolls?.[0]?.source, 'Sanctified Ordnance');
  assert.equal(shot.lastShot?.hazardRolls?.[0]?.roll, 6);
  assert.deepEqual(shot.scores,risky.scores);
});

test('Eradication Cohort uses both imperatives on the same Skitarii unit and modifies the equipped profiles', () => {
  const rifle = ravener.weapons![0];
  const base = { ...ravener, rules: ['Doctrina Imperatives'], weapons: [rifle, { ...rifle, range: null }] };
  const marshal = { ...base, name: 'Skitarii Marshal', keywords: ['Adeptus Mechanicus', 'Skitarii', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Eradication Cohort'], roster: [
    { name: 'Skitarii Marshal', models: [marshal], enhancements: ['Omnicogitator'] },
    { name: 'Tech-Priest', models: [{ ...base, keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Character'] }],
      enhancements: ['Martial Signatum Amplificator'] },
    { name: 'Vanes', models: [marshal], enhancements: ['Belicosa-class Capacitor Vanes'] },
    { name: 'Fury', models: [marshal], enhancements: ['Omnissiah’s Fury'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Ravener', models: [ravener] }] }).state;
  const [omni, signatum, vanes, fury, enemy] = roster.models!;
  omni.position = { x: 12, y: 12 };
  signatum.position = { x: 12, y: 17 };
  vanes.position = { x: 12, y: 20 };
  fury.position = { x: 12, y: 23 };
  enemy.position = { x: 19, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  assert.ok(imperativeActive(state, omni, 'conqueror'));
  assert.ok(imperativeActive(state, omni, 'protector'));
  assert.ok(boardModelProfile(state, signatum)?.keywords.includes('SKITARII'));
  assert.equal(boardModelProfile(state, vanes)?.weapons?.[0]?.range, 24);
  assert.equal(boardModelProfile(state, vanes)?.weapons?.[0]?.strength, 5);
  const blade = boardModelProfile(state, fury)?.weapons?.[1];
  assert.equal(blade?.attacks, 3);
  assert.equal(blade?.ap, -1);
  assert.equal(blade?.damage, 2);
  const aimed = applyAction(state, [], 1, { type: 'proposeShot', attacker: omni.id, target: enemy.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([1, 5, 1, 5, 6], () => applyAction(aimed, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.hitRerolls[0]?.source, 'Murderous Imperative · Protector');
  assert.equal(attack.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Murderous Imperative · Conqueror');
});

test('Skitarii Hunter Cohort grants stealth, infiltrating Scouts, Thrallnet and a post-shot Normal move', () => {
  const profile = { ...ravener, keywords: ['Adeptus Mechanicus', 'Skitarii', 'Infantry'],
    rules: ['Doctrina Imperatives'], weapons: [{ ...ravener.weapons![0], count: 1 }] };
  const marshal = { ...profile, name: 'Skitarii Marshal', keywords: [...profile.keywords, 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Skitarii Hunter Cohort'], roster: [
    { name: 'Skitarii Vanguard', models: [profile] },
    { name: 'Skitarii Marshal', models: [marshal], attachedTo: 0, enhancements: ['Clandestine Infiltrator'] },
    { name: 'Thrallnet Marshal', models: [marshal], enhancements: ['Cantic Thrallnet'] },
    { name: 'Uplink Marshal', models: [marshal], enhancements: ['Battle-sphere Uplink'] },
    { name: 'Veiled Marshal', models: [{ ...marshal, keywords: [...marshal.keywords, 'Skitarii Marshal'] }], enhancements: ['Veiled Hunter'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Ravener', models: [ravener] }] }).state;
  const [vanguard, infiltrator, thrallnet, uplink, veiled, enemy] = roster.models!;
  vanguard.position = { x: 12, y: 12 };
  infiltrator.position = { x: 12, y: 13.7 };
  thrallnet.position = { x: 12, y: 16 };
  uplink.position = { x: 12, y: 20 };
  veiled.position = { x: 12, y: 24 };
  enemy.position = { x: 18, y: 20 };
  assert.equal(hasInfiltrators(roster, [vanguard, infiltrator]), true);
  assert.ok(boardModelProfile(roster, vanguard)?.rules?.includes('Scouts 6'));
  assert.ok(boardModelProfile(roster, vanguard)?.rules?.includes('Stealth'));
  const command: Snapshot = { ...roster, firstPlayer: 2, active: 2, round: 2, phase: 0 };
  command.phaseOpening = movementPhaseKey(command);
  assert.throws(() => applyAction(command, [], 2, { type: 'request' }), /Cantic Thrallnet/);
  const chosen = applyAction(command, [], 1, { type: 'selectCanticThrallnet', target: '1-2' }).state;
  assert.equal(imperativeActive(chosen, uplink, 'protector'), true);
  assert.equal(imperativeActive(chosen, uplink, 'conqueror'), true);
  assert.equal(imperativeActive({ ...chosen, round: 3 }, uplink, 'protector'), false);
  const shot = applyAction({ ...chosen, active: 1, phase: 2 }, [], 1,
    { type: 'proposeShot', attacker: uplink.id, target: enemy.id, weapon: 0 }).state;
  const rolled = withRecordedMatchRandom([1], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(rolled.proximityMove?.options[0]?.rule, 'Battle-sphere Uplink');
  const deployment: Snapshot = { ...roster, setup: { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } } };
  assert.equal(datasheetRedeployOptions(deployment, 1).find(option => option.rule.name === 'Veiled Hunter')?.source.id, veiled.id);
});

test('Cohort Acquisitus detects analysed enemies and grants Lone Operative and Infiltrators', () => {
  const skitarii = { ...ravener, keywords: ['Adeptus Mechanicus', 'Skitarii', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cohort Acquisitus'], roster: [
    { name: 'Skitarii Rangers', models: [skitarii] },
    { name: 'Skitarii Marshal', models: [{ ...skitarii, name: 'Skitarii Marshal', keywords: [...skitarii.keywords, 'Character'] }],
      attachedTo: 0, enhancements: ['Explorator Dispensation'] },
    { name: 'Serberys Raiders', models: [{ ...skitarii, keywords: ['Adeptus Mechanicus', 'Skitarii', 'Mounted'] }],
      enhancements: ['Stealth-screened Cybercanids (Upgrade)'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [ravener] }] }).state;
  const [rangers, marshal, raiders, enemy] = roster.models!;
  rangers.position = { x: 12, y: 12 };
  marshal.position = { x: 12, y: 14 };
  raiders.position = { x: 12, y: 17 };
  enemy.position = { x: 22, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  assert.ok(boardModelProfile(state, rangers)?.keywords.includes('RECON AUGURY'));
  assert.equal(hasInfiltrators(state, [rangers, marshal]), true);
  assert.equal(loneOperativeDistance(state, [raiders]), 15);
  const analyse = { type: 'markForTimedEffect', id: rangers.id, rule: 'Enhanced Augurs', target: '2-0', visible: true } as const;
  const analysed = applyAction(state, [], 1, analyse).state;
  assert.deepEqual(analysed.analysedUnits, ['2-0']);
  assert.equal(increasedDetectionRange({ ...analysed, phase: 0, active: 2, round: 3 }, 1, enemy), 3);
  assert.throws(() => applyAction(analysed, [], 1, analyse));
  assert.throws(() => applyAction({ ...state, models: [rangers, marshal, raiders, { ...enemy, position: { x: 29, y: 12 } }] }, [], 1, analyse));
});

test('Data-psalm Conclave selects a Benediction and limits the Autosermon to one unit and one turn', () => {
  const ranged = { ...ravener.weapons![0], damage: 3 };
  const profile = { ...ravener, wounds: 6, keywords: ['Adeptus Mechanicus', 'Cult Mechanicus', 'Tech-Priest', 'Character'],
    weapons: [ranged, { ...ravener.weapons![0], name: 'Axe', range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Data-psalm Conclave'], roster: [
    { name: 'Locum', models: [profile], enhancements: ['Mechanicus Locum'] },
    { name: 'Cantor', models: [profile], enhancements: ['Data-blessed Autosermon'] },
    { name: 'Mantle', models: [profile], enhancements: ['Mantle of the Gnosticarch'] },
    { name: 'Guard', models: [profile], enhancements: ['Temporcopia'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ravener, wounds: 9, weapons: [ranged] }] },
  ] }).state;
  const [locum, cantor, mantle, guard, enemy] = roster.models!;
  locum.position = { x: 12, y: 12 };
  cantor.position = { x: 12, y: 16 };
  mantle.position = { x: 12, y: 20 };
  guard.position = { x: 12, y: 24 };
  guard.battleShocked = true;
  enemy.position = { x: 19, y: 16 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 1, phase: 0 };
  state.phaseOpening = movementPhaseKey(state);
  assert.equal(boardModelProfile(state, locum)?.leadership, 6);
  assert.ok(boardModelProfile(state, guard)?.rules?.includes('Fights First'));
  assert.throws(() => applyAction(state, [], 1, { type: 'request' }), /Benedictions/);
  const chosen = applyAction(state, [], 1, { type: 'selectOmnissiahBenediction', mode: 'Panegyric Procession' }).state;
  const clearShock = applyAction(chosen, [], 1, { type: 'useMoraleAbility', id: locum.id, rule: 'Mechanicus Locum', target: '1-3' }).state;
  assert.equal(clearShock.models?.find(model => model.id === guard.id)?.battleShocked, false);
  const autosermon = { type: 'useOmnissiahAutosermon', id: cantor.id } as const;
  const granted = applyAction(clearShock, [], 1, autosermon).state;
  assert.throws(() => applyAction(granted, [], 1, autosermon));
  const shoot: Snapshot = { ...granted, phase: 2, phaseOpening: undefined };
  const shot = applyAction(shoot, [], 1, { type: 'proposeShot', attacker: cantor.id, target: enemy.id, weapon: 0 }).state;
  const incoming = applyAction({ ...shoot, active: 2 }, [], 2, { type: 'proposeShot', attacker: enemy.id, target: mantle.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([6, 6, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  const protectedModel = withRecordedMatchRandom([6, 6, 1], () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
  assert.equal(protectedModel.models?.find(model => model.id === mantle.id)?.wounds, 5);
  const fight: Snapshot = { ...shoot, phase: 4, models: [locum, cantor, mantle, guard, { ...enemy, position: { x: 14, y: 16 } }],
    charges: { '1-1': { phase: '1:1:3', target: '2-0', dice: [6, 6], moved: true, movedModels: [cantor.id], successful: true } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const melee = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: cantor.id, target: enemy.id, weapon: 1 }).state;
  const rolls = withRecordedMatchRandom([1, 6, 1], () => applyAction(melee, [], 2, { type: 'approve' })).state;
  assert.equal(rolls.lastShot?.dicePools?.[0]?.hit.rolls.length, 2);
  assert.equal(rolls.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Luminen Auto-Choir adds lethal shooting, heals after fighting and protects enhanced units', () => {
  const priest = { ...ravener, wounds: 6, keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Luminen Auto-Choir'], roster: [
    { name: 'Corpuscarii', models: [{ ...priest, keywords: ['Adeptus Mechanicus', 'Corpuscarii', 'Infantry'] }] },
    { name: 'Fulgurite', models: [{ ...priest, keywords: ['Adeptus Mechanicus', 'Fulgurite', 'Infantry'] }] },
    { name: 'Brazier', models: [priest], enhancements: ['Electromiasmic Brazier'] },
    { name: 'Reliquary', models: [priest], enhancements: ['Voltagheist Reliquary'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [ravener] }] }).state;
  const [corpuscarii, fulgurite, brazier, reliquary, enemy] = roster.models!;
  corpuscarii.position = { x: 12, y: 12 };
  fulgurite.position = { x: 12, y: 20 };
  brazier.position = { x: 12, y: 24 };
  reliquary.position = { x: 12, y: 28 };
  enemy.position = { x: 18, y: 12 };
  fulgurite.wounds = 2;
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  assert.ok(boardModelProfile(state, brazier)?.rules?.includes('Stealth'));
  assert.equal(overwatchTargetProtection(state, reliquary.id), 'Voltagheist Reliquary');
  const shot = applyAction(state, [], 1, { type: 'proposeShot', attacker: corpuscarii.id, target: enemy.id, weapon: 0 }).state;
  const rolls = withRecordedMatchRandom([6, 6], () => applyAction(shot, [], 2, { type: 'approve' })).state;
  assert.equal(rolls.lastShot?.dicePools?.[0]?.automaticWounds, 1);
  const fight: Snapshot = { ...state, phase: 4, models: [...state.models!.slice(0, 4), { ...enemy, position: { x: 14, y: 20 } }] };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const healed = withRecordedMatchRandom([5], () => applyAction(fight, [], 1, { type: 'recordFight', id: fulgurite.id, note: 'Атаки разыграны' }));
  assert.equal(healed.state.models?.find(model => model.id === fulgurite.id)?.wounds, 5);
  assert.match(healed.label, /Cyber-static Canticles.*D3: 3/);
});

test('Lords of the Forge wire defensive mantles, a weapon upgrade, a first-round keyword and both Screed modes', () => {
  const priest = { ...ravener, keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Infantry', 'Character'], rules: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Lords of the Forge'], roster: [
    { name: 'Kastelan Robots', models: [{ ...priest, keywords: ['Adeptus Mechanicus', 'Kastelan Robots', 'Vehicle'] }] },
    { name: 'Cybernetica Datasmith', models: [{ ...priest, name: 'Cybernetica Datasmith' }], attachedTo: 0, enhancements: ['Vingh’s Wafers of Dynamism'] },
    { name: 'Priest', models: [priest], enhancements: ['TL-4ø9'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy vehicle', models: [{ ...ravener, keywords: ['Vehicle'], wounds: 8 }] },
  ] }).state;
  const [robot, smith, gunner, enemy] = roster.models!;
  robot.position = { x: 12, y: 12 };
  smith.position = { x: 12, y: 13.8 };
  gunner.position = { x: 12, y: 18 };
  enemy.position = { x: 20, y: 18 };
  const area = [{ x: 10, y: 16 }, { x: 14, y: 16 }, { x: 14, y: 20 }, { x: 10, y: 20 }];
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 1, phase: 0, preBattle: { next: 2, passes: 1 },
    layout: layout.parse({ id: 'forge', name: 'Forge', objectives: [], terrainAreas: [area],
      terrain: [{ name: 'Cover', category: 'light', polygon: area, solids: [], height: 2 }] }) };
  const started = applyAction(state, [], 2, { type: 'passPreBattle' });
  const ready = started.state;
  assert.match(started.label, /Vingh.*MOBILE/);
  assert.ok(ready.models?.find(model => model.id === robot.id)?.keywords?.includes('MOBILE'));
  assert.equal(boardModelProfile(ready, gunner)?.invulnerable, 4);
  assert.equal(feelNoPainThreshold(ready, gunner), 5);
  assert.equal(boardModelProfile(ready, gunner)?.weapons?.[1]?.damage, 'D3+2');
  const shoot = applyAction({ ...ready, phase: 2 }, [], 1, { type: 'selectShootingUnit', id: gunner.id }).state;
  const resolve = { type: 'markForTimedEffect', id: gunner.id, rule: 'Baffling Data Screed' } as const;
  const shocked = withRecordedMatchRandom([2, 3, 4], () => applyAction(shoot, [], 1, { ...resolve, target: '2-0' })).state;
  assert.equal(shocked.models?.find(model => model.id === enemy.id)?.battleShocked, true);
  const hidden = withRecordedMatchRandom([2], () => applyAction(shoot, [], 1, { ...resolve, target: 'hidden' })).state;
  const fired = { '1-1': cpTurn(hidden) };
  assert.equal(isHidden({ ...shoot, lastRangedAttackTurn: fired }, gunner), false);
  assert.equal(isHidden({ ...hidden, lastRangedAttackTurn: fired }, gunner), true);
});

test('Cohort Cybernetica improves Legio Cybernetica and resolves all four Tech-Priest upgrades', () => {
  const weapon = { ...ravener.weapons![0], ap: -4, damage: 3 };
  const priest = { ...ravener, keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Infantry', 'Character'], weapons: [weapon] };
  const walker = { ...priest, wounds: 8, rules: ['Deadly Demise 2'], keywords: ['Adeptus Mechanicus', 'Legio Cybernetica', 'Vehicle'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Cohort Cybernetica'], roster: [
    { name: 'Walker', models: [walker] },
    { name: 'Mechanic', models: [priest], enhancements: ['Necromechanic'] },
    { name: 'Lord', models: [priest], enhancements: ['Lord of Machines'] },
    { name: 'Clarity', models: [priest], enhancements: ['Emotionless Clarity'] },
    { name: 'Negator', models: [priest], enhancements: ['Arch-negator'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ravener, wounds: 8, weapons: [weapon], keywords: ['Vehicle'] }] },
  ] }).state;
  const [robot, mechanic, lord, clarity, negator, enemy] = roster.models!;
  robot.position = { x: 12, y: 12 };
  mechanic.position = { x: 12, y: 18 };
  lord.position = { x: 12, y: 20 };
  clarity.position = { x: 12, y: 22 };
  negator.position = { x: 12, y: 24 };
  enemy.position = { x: 18, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 2, phase: 2,
    layout: layout.parse({ id: 'cybernetica', name: 'Cybernetica', terrain: [], objectives: [{ name: 'Marker', marker: robot.position }] }) };
  assert.equal(movementCharacteristic(state, robot), robot.movement + 2);
  assert.equal(objectiveControlForState(state)[0]?.oc[1], 2);
  assert.ok(boardModelProfile(state, negator)?.weapons?.[0]?.keywords?.includes('Anti-Vehicle 4+'));
  const opening = { ...state, phaseOpening: movementPhaseKey(state) };
  const jammed = withRecordedMatchRandom([1, 1], () => applyAction(opening, [], 1,
    { type: 'markForTimedEffect', rule: 'Lord of Machines', id: lord.id, target: '2-0', visible: true })).state;
  const attack = { type: 'proposeShot', attacker: enemy.id, target: robot.id, weapon: 0 } as const;
  assert.throws(() => applyAction(jammed, [], 2, attack), /Lord of Machines/);
  const incoming = applyAction(state, [], 2, attack).state;
  const failedSave = withEvaluationSeed(1550, () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(failedSave.attackRollWindow?.rule, 'Necromechanic');
  assert.equal(failedSave.attackRollWindow?.source, mechanic.id);
  const survived = withEvaluationSeed(1550, () => applyAction(failedSave, [], 1,
    { type: 'resolveAttackRoll', choice: 'change' })).state;
  assert.equal(survived.models?.find(model => model.id === robot.id)?.wounds, 8);
  assert.equal(survived.attackAbilityUses?.[mechanic.id + ':Necromechanic'], '2');
  const removed = applyAction(state, [], 1, { type: 'setWounds', id: robot.id, wounds: 0 }).state;
  const blast = applyAction(removed, [], 1, { type: 'resolveDeadlyDemise', id: robot.id, emotionlessClarity: clarity.id });
  assert.match(blast.label, /автоматически.*Emotionless Clarity/);
  assert.equal(blast.state.models?.find(model => model.id === enemy.id)?.wounds, 6);
});

test('Explorator Maniple marks an objective and resolves the four Tech-Priest enhancements', () => {
  const priest = { ...ravener, wounds: 6, keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Infantry', 'Character'] };
  const bodyguard = { ...ravener, wounds: 6, keywords: ['Adeptus Mechanicus', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Explorator Maniple'], roster: [
    { name: 'Logis unit', models: [bodyguard] },
    { name: 'Logis', models: [priest], attachedTo: 0, enhancements: ['Logis'] },
    { name: 'Artisan unit', models: [bodyguard] },
    { name: 'Artisan', models: [priest], attachedTo: 2, enhancements: ['Artisan'] },
    { name: 'Genetor unit', models: [bodyguard] },
    { name: 'Genetor', models: [priest], attachedTo: 4, enhancements: ['Genetor'] },
    { name: 'Magos', models: [priest], enhancements: ['Magos'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...ravener, weapons: [{ ...ravener.weapons![0], ap: -4 }] }] },
  ] }).state;
  roster.models!.forEach((model, index) => { model.position = { x: 10 + index * 2, y: 12 }; });
  const [logisUnit, , artisanUnit, artisan, genetorUnit, , magos, enemy] = roster.models!;
  const area = [{ x: 8, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 20 }, { x: 8, y: 20 }];
  enemy.position = { x: 20, y: 19 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 0,
    layout: layout.parse({ id: 'explorator', name: 'Explorator', terrain: [], objectives: [{ name: 'Acquisition', area }] }) };
  state.phaseOpening = movementPhaseKey(state);
  const pick = { type: 'selectAcquisitionObjective', index: 0 } as const;
  assert.throws(() => applyAction(state, [], 1, { type: 'request' }), /Acquisition objective/);
  const marked = applyAction(state, [], 1, pick).state;
  const completed = withRecordedMatchRandom([5], () => applyAction({ ...marked,
    pending: { type: 'transition', approvals: [1], reaction: null } }, [], 2, { type: 'approve' }));
  assert.equal(completed.state.scores?.[1]?.cp, 1);
  assert.match(completed.label, /Magos.*D6: 5.*\+1 CP/);
  const shooting = { ...marked, phase: 2, phaseOpening: undefined };
  const logis = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: logisUnit.id, target: enemy.id, weapon: 0 }).state;
  const rerolled = withEvaluationSeed(1542, () => applyAction(logis, [], 2, { type: 'approve' })).state;
  assert.equal(rerolled.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  assert.equal(rerolled.lastShot?.dicePools?.[0]?.woundRerolls[0]?.source, 'Acquisition at any Cost');
  const craft = applyAction(shooting, [], 1, { type: 'proposeShot', attacker: artisanUnit.id, target: enemy.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(2305, () => applyAction(craft, [], 2, { type: 'approve' })).state;
  assert.equal(offered.attackRollWindow?.rule, 'Artisan');
  assert.equal(offered.attackRollWindow?.source, artisan.id);
  const changed = withEvaluationSeed(2305, () => applyAction(offered, [], 1, { type: 'resolveAttackRoll', choice: 'change' })).state;
  assert.equal(changed.attackAbilityUses?.[artisan.id + ':Artisan'], movementPhaseKey(shooting));
  const defence = applyAction({ ...shooting, active: 2 }, [], 2, {
    type: 'proposeShot', attacker: enemy.id, target: genetorUnit.id, weapon: 0,
  }).state;
  const defended = withEvaluationSeed(1562, () => applyAction(defence, [], 1, { type: 'approve' })).state;
  assert.equal(defended.lastShot?.dicePools?.[0]?.saves[0]?.threshold, 4);
  assert.ok(magos.position);
});

test('Rad-Zone Corps resolves both bombardment postures and applies Fallout with Radial Suffusion', () => {
  const priest = { ...ravener, name: 'Tech-Priest', keywords: ['Adeptus Mechanicus', 'Tech-Priest', 'Character', 'Infantry'] };
  const bodyguard = { ...ravener, name: 'Skitarii', keywords: ['Adeptus Mechanicus', 'Skitarii', 'Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Rad-Zone Corps'], roster: [
    { name: 'Radial', models: [priest], enhancements: ['Radial Suffusion'] },
    { name: 'Stealth unit', models: [bodyguard] },
    { name: 'Susurrus', models: [priest], attachedTo: 1, enhancements: ['Malphonic Susurrus'] },
    { name: 'Peerless unit', models: [bodyguard] },
    { name: 'Eradicator', models: [priest], attachedTo: 3, enhancements: ['Peerless Eradicator'] },
    { name: 'Autoclavic', models: [priest], enhancements: ['Autoclavic Denunciation'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: ['Cover unit', 'Firm unit', 'Extended unit'].map(name =>
    ({ name, models: [{ ...ravener, wounds: 8 }] })) }).state;
  const [radial, stealth, , sustained, , autoclavic, cover, firm, extended] = roster.models!;
  roster.models!.slice(0, 6).forEach((model, index) => { model.position = { x: 10, y: 10 + index * 3 }; });
  cover.position = { x: 48, y: 10 };
  firm.position = { x: 48, y: 18 };
  extended.position = { x: 36, y: 21 };
  const zone = (left: number, right: number) => [{ x: left, y: 0 }, { x: right, y: 0 }, { x: right, y: 44 }, { x: left, y: 44 }];
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 1, phase: 0,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2] },
    layout: layout.parse({ id: 'rad-zone', name: 'Rad Zone', terrain: [], objectives: [],
      zones: { defender: zone(0, 12), attacker: zone(40, 60) } }) };
  state.phaseOpening = movementPhaseKey(state);
  assert.ok(boardModelProfile(state, stealth)?.rules?.includes('Stealth'));
  assert.ok(boardModelProfile(state, sustained)?.weapons?.[0]?.keywords?.includes('Sustained Hits 1'));
  assert.deepEqual(boardModelProfile(state, autoclavic)?.weapons?.[0]?.keywords, ['Anti-Infantry 2+', 'Anti-Monster 4+']);
  assert.throws(() => applyAction(state, [], 1, { type: 'request' }), /Rad-Bombardment/);
  const hit = withRecordedMatchRandom([4, 3, 6], () => applyAction(state, [], 2, { type: 'resolveRadBombardment', cover: ['2-0'] })).state;
  assert.equal(hit.models?.find(model => model.id === cover.id)?.battleShocked, true);
  assert.equal(hit.models?.find(model => model.id === cover.id)?.wounds, 8);
  assert.equal(hit.models?.find(model => model.id === firm.id)?.wounds, 5);
  assert.equal(hit.models?.find(model => model.id === extended.id)?.wounds, 8);
  const end: Snapshot = { ...hit, active: 2, phase: 4, phaseOpening: undefined,
    pending: { type: 'transition', endTurn: true, reaction: null, approvals: [2] } };
  const fallout = withRecordedMatchRandom([1, 1, 3, 3, 4], () => applyAction(end, [], 1, { type: 'approve' }));
  assert.equal(fallout.state.models?.find(model => model.id === extended.id)?.wounds, 7);
  assert.match(fallout.label, /Fallout.*Extended unit/);
  const disabled = { ...end, models: end.models?.map(model => model.id === radial.id ? { ...model, wounds: 0 } : model) };
  const ordinary = withRecordedMatchRandom([1, 1], () => applyAction(disabled, [], 1, { type: 'approve' }));
  assert.equal(ordinary.state.models?.find(model => model.id === extended.id)?.wounds, 8);
});

test('Pantheon of Woe applies distortion and binds the C’tan-specific upgrades', () => {
  const rifle = { ...ravener.weapons![0], range: 24, hit: 4, ap: -1, keywords: [] };
  const shard = { ...ravener, name: 'Shard', keywords: ['Necrons', 'Monster', 'Character'], weapons: [rifle], wounds: 12, rules: [] };
  const transcendent = { name: 'Transcendent C’tan', enhancements: ['Reletavistic Tether'], models: [
    { ...shard, rules: ['Deep Strike', 'Transdimensional Displacement'] },
  ] };
  assert.throws(() => applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Pantheon of Woe'], roster: [
    transcendent, { ...transcendent, enhancements: [] },
  ] }), /Reletavistic Tether/);
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Pantheon of Woe'], roster: [
    { name: 'C’tan Shard of the Nightbringer', enhancements: ['Quantum Goad'], models: [shard] },
    { name: 'C’tan Shard of the Deceiver', enhancements: ['Singularity Matrix'], models: [shard] },
    { name: 'C’tan Shard of the Void Dragon', enhancements: ['Animus Damper'], models: [shard] },
    transcendent,
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Tank', models: [{ ...shard, name: 'Tank', keywords: ['Vehicle'], leadership: 7 }] },
  ] }).state;
  const [night, deceiver, dragon, tether, tank] = roster.models!;
  night.position = { x: 12, y: 15 };
  deceiver.position = { x: 12, y: 22 };
  dragon.position = { x: 14, y: 27 };
  tank.position = { x: 21, y: 15 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2, round: 2 };
  state.phaseOpening = movementPhaseKey(state);
  assert.equal(distortionFieldsApplies(state, night, [tank]), false);
  const expanded = withRecordedMatchRandom([1, 1, 1], () => applyAction(state, [], 1, { type: 'expandDistortionFields', id: night.id })).state;
  assert.equal(expanded.models?.find(model => model.id === night.id)?.wounds, 9);
  assert.equal(distortionFieldsApplies(expanded, night, [tank]), true);
  const attack = applyAction(expanded, [], 1, { type: 'proposeShot', attacker: night.id, target: tank.id, weapon: 0 }).state;
  const fire = withRecordedMatchRandom([6, 6, 1], () => applyAction(attack, [], 2, { type: 'approve' })).state;
  assert.equal(fire.lastShot?.dicePools?.[0]?.saves[0].ap, -2);
  assert.equal(canChargeAfterAdvance(state, 1, [night]), true);
  assert.equal(displacementClearance(state, tether), 6);
  const enemyTurn: Snapshot = { ...state, active: 2 };
  enemyTurn.phaseOpening = movementPhaseKey(enemyTurn);
  assert.throws(() => applyAction(enemyTurn, [], 2, { type: 'request' }), /Animus Damper/);
  const chosen = withRecordedMatchRandom([1, 1], () => applyAction(enemyTurn, [], 1,
    { type: 'resolveAnimusDamper', id: dragon.id, target: '2-0' })).state;
  const shot = applyAction(chosen, [], 2, { type: 'proposeShot', attacker: tank.id, target: night.id, weapon: 0 }).state;
  const failed = withRecordedMatchRandom([6, 1], () => applyAction(shot, [], 1, { type: 'approve' })).state;
  assert.equal(failed.lastShot?.dicePools?.[0]?.hit.threshold, 5);
  assert.equal(failed.lastShot?.dicePools?.[0]?.wound.threshold, 5);
  const reserve: Snapshot = { ...state, phase: 1,
    layout: layout.parse({ id: 'test', name: 'Test', objectives: [], terrain: [] }),
    setup: { sideWinner: 1, defender: 1, ready: [], formations: { 1: { reserves: [3], deepStrike: [3], passengers: [] },
      2: { reserves: [], passengers: [] } } } };
  assert.ok(closeDeepStrikeOptions(reserve, 1, tether.id).includes('Reletavistic Tether'));
  const arrived = applyAction(reserve, [], 1, { type: 'arriveUnit', id: tether.id, closeDeepStrike: 'Reletavistic Tether',
    placements: [{ id: tether.id, position: { x: 21, y: 23.5 } }] }).state;
  assert.equal(arrived.arrivals?.['1-3']?.closeDeepStrike, 'Reletavistic Tether');
  const charge: Snapshot = { ...state, active: 2, phase: 3, scores: { 2: { cp: 2, primary: 0, secondary: 0 } } };
  const failedCharge = withRecordedMatchRandom([1, 1], () => applyAction(charge, [], 2,
    { type: 'rollCharge', id: tank.id, targets: ['1-0'] })).state;
  const tax = applyAction(failedCharge, [], 2, { type: 'rerollCharge', id: tank.id }).state;
  assert.equal(tax.stratagemTaxWindow?.sources[0]?.name, 'Lord of Deceit');
});

test('Command Protocols and Nether-realm Casket only apply while the Necron Character leads living bodyguards', () => {
  const { state, bodyguard, bearer, enemy } = awakenedBattle('Nether-realm Casket');
  function hit(current: Snapshot) {
    const pending = applyAction(current, [], 1,
      { type: 'proposeShot', attacker: bearer.id, target: enemy.id, weapon: 0 }).state;
    return withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.hit.threshold;
  }
  assert.equal(hit(state), 3);
  assert.ok(boardModelProfile(state, bodyguard)?.rules?.includes('Stealth'));
  assert.ok(boardModelProfile(state, bearer)?.rules?.includes('Stealth'));
  const incoming = applyAction({ ...state, active: 2 }, [], 2,
    { type: 'proposeShot', attacker: enemy.id, target: bodyguard.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([1], () => applyAction(incoming, [], 1, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.hit.threshold, 5);
  const alone = { ...state, models: state.models?.map(model => model.id === bodyguard.id ? { ...model, wounds: 0 } : model) };
  assert.equal(hit(alone), 4);
  assert.equal(boardModelProfile(alone, bearer)?.rules?.includes('Stealth'), false);
});

test('Phasal Subjugator improves Hit rolls for nearby friendly non-Character units', () => {
  const { state, bodyguard, near, far, character, enemy } = awakenedBattle('Phasal Subjugator (Aura)');
  function hit(attacker: typeof near) {
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: attacker.id, target: enemy.id, weapon: 0 }).state;
    return withRecordedMatchRandom([1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0]?.hit.threshold;
  }
  assert.equal(hit(near), 3);
  assert.equal(hit(far), 4);
  assert.equal(hit(character), 4);
  assert.equal(phasalSubjugatorApplies(state, bodyguard), false);
});

test('Enaegic Dermal Bond prevents damage only on its own bearer', () => {
  const { state, bodyguard, bearer, enemy } = awakenedBattle('Enaegic Dermal Bond');
  assert.equal(feelNoPainThreshold(state, bodyguard), undefined);
  assert.equal(feelNoPainThreshold(state, bearer, true), 4);
  const injured: Snapshot = { ...state, active: 2,
    models: state.models?.map(model => model.id === bodyguard.id ? { ...model, wounds: 0 } : model) };
  const pending = applyAction(injured, [], 2, { type: 'proposeShot', attacker: enemy.id, target: bearer.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 6, 1, 4, 3], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.models?.find(model => model.id === bearer.id)?.wounds, 5);
  assert.deepEqual(resolved.lastShot?.dicePools?.[0]?.feelNoPain.map(roll => roll.threshold), [4, 4]);
});

for (const [detachment, enhancement, bearer, keyword, freeIngress] of [
  ['Hypercrypt Legion', 'Osteoclave Fulcrum', 'Overlord', 'Necrons', false],
  ['Hearthfyre Arsenal', 'F\u00e2rstrydr Node', 'Memnyr Strategist', 'Memnyr Strategist', false],
  ['Kabalite Cartel', 'Webway Awl', 'Archon', 'Archon', true],
  ['Ordo Xenos, Alien Hunters', 'Beacon Angelis', 'Watch Master', 'Imperium', true],
] as const) test(enhancement + ' grants the entire bearer unit Deep Strike', () => {
  const leader = { ...ravener, name: bearer, sourceUnit: bearer, keywords: [keyword, 'Character'] };
  const bodyguard = { ...ravener, keywords: ['Infantry'] };
  const unit = { name: 'Bodyguards', models: [bodyguard, leader], enhancements: [enhancement] };
  assert.equal(hasDeepStrike(unit, [detachment]), true);
  assert.equal(hasDeepStrike(unit, []), false);
  assert.equal(hasDeepStrike({ ...unit, models: [bodyguard] }, [detachment]), false);
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [unit] }).state;
  const models = roster.models!;
  const reactive: Snapshot = { ...roster, active: 2, firstPlayer: 1, round: 2, phase: 1,
    pending: { type: 'transition', approvals: [], reaction: 1 },
    setup: { sideWinner: 1, defender: 1, ready: [], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  assert.equal(hasDeepStrike({ models: models.map(model => boardModelProfile(reactive, model)!) }), true);
  const options = rapidIngressOptions(reactive, 1, models[0].id);
  assert.equal(options.some(option => option.rule === 'normal' && option.cost === 0), freeIngress);
  if (freeIngress) {
    const result = applyAction(reactive, [], 1, { type: 'arriveUnit', id: models[0].id, rapidIngress: { rule: 'normal' },
      placements: models.map((model, index) => ({ id: model.id, position: { x: 20 + 1.75 * index, y: 20 } })) });
    assert.equal(result.state.arrivals?.['1-0']?.method, 'reserve');
    assert.equal(result.state.arrivals?.['1-0']?.active, 2);
    assert.equal(result.state.scores?.[1]?.cp, 0);
    assert.match(result.label, new RegExp(enhancement));
  }
  const withoutBearer = { ...reactive, models: models.map((model, index) => index === 1 ? { ...model, wounds: 0 } : model) };
  assert.equal(rapidIngressOptions(withoutBearer, 1, models[0].id).some(option => option.cost === 0), false);
});

for (const detachment of ['Black Spear Task Force', 'Deathwatch Support']) {
  test(detachment + ' limits Beacon Angelis to Kill Teams with an Adeptus Astartes bearer', () => {
    const leader = { ...ravener, name: 'Captain', sourceUnit: 'Captain', keywords: ['Adeptus Astartes', 'Character'] };
    const bodyguard = { ...ravener, keywords: ['Adeptus Astartes', 'Kill Team'] };
    const unit = { name: 'Fortis Kill Team', models: [bodyguard, leader], enhancements: ['Beacon Angelis'] };
    assert.equal(hasDeepStrike(unit, [detachment]), true);
    assert.equal(hasDeepStrike({ ...unit, models: [leader] }, [detachment]), false);
    assert.equal(hasDeepStrike({ ...unit, models: [bodyguard, { ...leader, keywords: ['Character'] }] }, [detachment]), false);
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [unit] }).state;
    const state: Snapshot = { ...roster, active: 2, firstPlayer: 1, round: 2, phase: 1,
      pending: { type: 'transition', approvals: [], reaction: 1 },
      setup: { sideWinner: 1, defender: 1, ready: [], formations: {
        1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
    const models = roster.models!;
    assert.equal(rapidIngressOptions(state, 1, models[0].id).some(option => option.cost === 0), true);
    const result = applyAction(state, [], 1, { type: 'arriveUnit', id: models[0].id, rapidIngress: { rule: 'normal' },
      placements: models.map((model, index) => ({ id: model.id, position: { x: 20 + 1.75 * index, y: 20 } })) });
    assert.equal(result.state.arrivals?.['1-0']?.method, 'reserve');
    assert.equal(result.state.scores?.[1]?.cp, 0);
    assert.match(result.label, /Beacon Angelis/);
  });
}

for (const [rule, detachment, keywords] of [
  ['On Gilded Wings', 'Lions of the Emperor', ['Adeptus Custodes', 'Terminator']],
  ['Enemy Within', 'Purestrain Broodswarm', ['Genestealer Cults', 'Purestrain Genestealers']],
] as const) test(rule + ' returns an unengaged unit to Strategic Reserves at the end of the opposing turn', () => {
  const profile = { ...ravener, keywords: [...keywords], rules: ['Deep Strike'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Eligible', models: [profile] }, { name: 'Ineligible', models: [rule === 'Enemy Within' ?
      { ...guard, keywords: ['Genestealer Cults', 'Infantry', 'Neophyte Hybrids'] } : guard] },
  ] }).state;
  const army = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, ineligible, enemy] = army.models!;
  source.position = { x: 12, y: 12 };
  ineligible.position = { x: 20, y: 12 };
  enemy.position = { x: 40, y: 12 };
  const state: Snapshot = { ...army, firstPlayer: 2, active: 2, phase: 4,
    pending: { type: 'transition', endTurn: true, reaction: null, approvals: [] },
    setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  const action = { type: 'returnToReserves', id: source.id, mode: 'reserve',
    source: { kind: 'datasheet', rule } } as const;
  const changed = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.deepEqual(changed.setup?.formations?.[1]?.reserves, [0]);
  assert.equal(changed.models?.[0]?.position, null);
  assert.throws(() => applyAction(state, [], 1, { ...action, id: ineligible.id }));
  assert.throws(() => applyAction(state, [], 1, { ...action, mode: 'deepStrike' }));
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
  assert.throws(() => applyAction({ ...state, active: 1 }, [], 1, action));
  enemy.position = { x: 13.75, y: 12 };
  assert.throws(() => applyAction(state, [], 1, action));
});

for (const [rule, detachment, keywords, once] of [
  ['Clarion of Urgency', 'Chorus of Condemnation', ['Adepta Sororitas', 'Canoness', 'Jump Pack'], false],
  ['Warp-Fuelled Thrusters', 'Dread Talons', ['Chaos Lord', 'Jump Pack'], false],
  ['Warp-fuelled Thrusters', 'Nightmare Hunt', ['Chaos Lord', 'Jump Pack'], false],
  ['Warprot Talisman', 'Death Lord\u2019s Chosen', ['Terminator'], true],
  ['Starflare Ignition System', 'Retaliation Cadre', ['Battlesuit'], false],
] as const) test(rule + ' requires its equipped bearer in ' + detachment, () => {
  const unit = { name: 'Bearer', enhancements: [rule], models: [
    { ...ravener, keywords: ['Character', ...keywords] },
  ] };
  const prepare = (equipped: boolean, eligible: boolean) => {
    const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [{
      ...unit, enhancements: equipped ? unit.enhancements : [],
      models: eligible ? unit.models : [{ ...ravener, keywords: ['Character'] }],
    }] }).state;
    roster.models![0].position = { x: 12, y: 12 };
    return { ...roster, round: 2, firstPlayer: 2, active: 2, phase: 4,
      pending: { type: 'transition', endTurn: true, reaction: null, approvals: [] },
      setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
        1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } } as Snapshot;
  };
  const state = prepare(true, true);
  const action = { type: 'returnToReserves', id: state.models![0].id, mode: 'reserve',
    source: { kind: 'datasheet', rule } } as const;
  const result = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.deepEqual(result.setup?.formations?.[1]?.reserves, [0]);
  assert.equal(result.reserveReturnsUsed?.includes('1-0:' + rule) ?? false, once);
  assert.throws(() => applyAction(prepare(false, true), [], 1, action));
  assert.throws(() => applyAction(prepare(true, false), [], 1, action));
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
  if (once) assert.throws(() => applyAction({ ...state, reserveReturnsUsed: result.reserveReturnsUsed }, [], 1, action));
});

for (const [rule, detachment, keywords] of [
  ['Hyperphasing', 'Hypercrypt Legion', ['Necrons']],
  ['Warp Portals', 'Warpstrike Champions', ['Heretic Astartes', 'Terminator']],
] as const) test(rule + ' applies the battle-size limit to an atomic reserve return', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    ...[0, 1, 2].map(index => ({ name: 'Eligible ' + index, models: [{ ...ravener,
      keywords: rule === 'Warp Portals' && index > 0 ? [['Obliterators'], ['Mutilators']][index - 1] : [...keywords] }] })),
    { name: 'Other', models: [guard] },
  ] }).state;
  const army = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  army.models!.forEach((model, index) => { model.position = { x: 12 + index * 9, y: 12 }; });
  function opening(pointLimit: number): Snapshot {
    return { ...army, round: 2, firstPlayer: 2, active: 2, phase: 4,
      pending: { type: 'transition', endTurn: true, approvals: [2], reaction: null },
      setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
        1: { pointLimit, reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
      } } };
  }
  const action = (units: string[]) => ({ type: 'useDetachmentReserveExit' as const, rule, units });
  for (const limit of [1, 2, 3]) {
    const state = opening(limit * 1000);
    const units = ['1-0', '1-1', '1-2'].slice(0, limit);
    assert.throws(() => applyAction(state, [], 1, action(['1-0', '1-3'])));
    assert.throws(() => applyAction(state, [], 1, action(['1-0', '1-0'])));
    if (limit < 3) assert.throws(() => applyAction(state, [], 1, action([...units, '1-' + limit])));
    assert.deepEqual(state.setup?.formations?.[1]?.reserves, []);
    const changed = snapshot.parse(applyAction(state, [], 1, action(units)).state);
    assert.deepEqual(changed.setup?.formations?.[1]?.reserves, units.map((_, index) => index));
    assert.deepEqual(changed.scores, state.scores);
    assert.equal(changed.pending?.type === 'transition' && changed.pending.approvals.length, 0);
    if (limit < 3) assert.throws(() => applyAction(changed, [], 1, action(['1-' + limit])));
  }
  const engaged = opening(2000);
  engaged.models![4].position = { x: 13.75, y: 12 };
  assert.throws(() => applyAction(engaged, [], 1, action(['1-0'])));
});

test('Dimensional Overseer increases the Hyperphasing limit from the battlefield or Strategic Reserves', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hypercrypt Legion'], roster: [
    { name: 'Overlord', enhancements: ['Dimensional Overseer'], models: [
      { ...ravener, keywords: ['Necrons', 'Character'] },
    ] },
    ...[1, 2, 3, 4].map(index => ({ name: 'Unit ' + index, models: [{ ...ravener, keywords: ['Necrons'] }] })),
  ] }).state;
  roster.models!.forEach((model, index) => { model.position = { x: 10 + index * 6, y: 10 }; });
  const state: Snapshot = { ...roster, firstPlayer: 2, active: 2, phase: 4, round: 2,
    pending: { type: 'transition', endTurn: true, approvals: [], reaction: null },
    setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
      1: { pointLimit: 3000, reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  const action = { type: 'useDetachmentReserveExit' as const, rule: 'Hyperphasing' as const,
    units: ['1-1', '1-2', '1-3', '1-4'] };
  assert.equal(applyAction(state, [], 1, action).state.setup?.formations?.[1]?.reserves.length, 4);
  state.models![0].position = null;
  assert.throws(() => applyAction(state, [], 1, action));
  state.setup!.formations![1]!.reserves.push(0);
  assert.equal(applyAction(state, [], 1, action).state.setup?.formations?.[1]?.reserves.length, 5);
  state.setup!.formations![1]!.deepStrike = [0];
  assert.throws(() => applyAction(state, [], 1, action));
  state.setup!.formations![1]!.deepStrike = [];
  state.models![0].wounds = 0;
  assert.throws(() => applyAction(state, [], 1, action));
});

for (const [rule, detachment, faction, inCommand] of [
  ['Mysterious Guardian', 'Freeblade Company', 'Imperial Knights', false],
  ['Veil of Darkness', 'Awakened Dynasty', 'Necrons', false],
  ['Umbralefic Crystal', 'Grand Coven', 'Thousand Sons', true],
] as const) test(rule + ' requires ingress in the owner’s next Movement phase and spends its army use', () => {
  const roster = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: [detachment],
    roster: [0, 1].map(index => ({ name: 'Bearer ' + index, enhancements: [rule], models: [
      { ...ravener, keywords: ['Character', faction] },
    ] })),
  }).state;
  roster.models!.forEach((model, index) => { model.position = { x: 14 + 6 * index, y: 14 }; });
  const state: Snapshot = { ...roster, round: 1, firstPlayer: 2, active: inCommand ? 1 : 2, phase: inCommand ? 0 : 4,
    pending: inCommand ? null : { type: 'transition', endTurn: true, approvals: [], reaction: null },
    setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  const action = { type: 'returnToReserves', id: '1-0-0-0', mode: 'deepStrike',
    source: { kind: 'datasheet', rule } } as const;
  const exit = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.deepEqual(exit.setup?.formations?.[1]?.deepStrike, [0]);
  assert.equal(exit.requiredReserveIngress?.['1-0'], 3);
  assert.equal(exit.temporaryIngressDeepStrike?.['1-0'], 3);
  assert.throws(() => applyAction(exit, [], 1, { ...action, id: '1-1-0-0' }));
  const movement: Snapshot = { ...exit, active: 1, phase: 1, pending: null };
  assert.equal(mayEnterReserveInFirstRound(movement, action.id), true);
  assert.throws(() => applyAction(movement, [], 1, { type: 'request' }), /Ingress|резерв/i);
  const arrived = applyAction(movement, [], 1, { type: 'arriveUnit', id: action.id,
    placements: [{ id: action.id, position: { x: 24, y: 22 } }] }).state;
  assert.equal(arrived.arrivals?.['1-0']?.method, 'reserve');
  assert.equal(arrived.requiredReserveIngress?.['1-0'], undefined);
  assert.equal(hasDeepStrike({ models: [boardModelProfile(arrived, arrived.models![0])!] }), true);
  assert.equal(hasDeepStrike({ models: [boardModelProfile({ ...arrived, phase: 2 }, arrived.models![0])!] }), false);
});

test('Deathwing Assault permits an equipped Deathwing bearer’s unit to ingress in round one', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Wrath of the Rock'], roster: [
    { name: 'Captain', enhancements: ['Deathwing Assault'], models: [{
      ...ravener, keywords: ['Adeptus Astartes', 'Deathwing', 'Character'], rules: ['Deep Strike'],
    }] },
  ] }).state;
  const state: Snapshot = { ...roster, round: 1, firstPlayer: 1, active: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  const id = state.models![0].id;
  const action = { type: 'arriveUnit' as const, id, placements: [{ id, position: { x: 24, y: 22 } }] };
  assert.equal(mayEnterReserveInFirstRound(state, id), true);
  assert.equal(applyAction(state, [], 1, action).state.arrivals?.['1-0']?.method, 'reserve');
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
});

for (const [rule, detachment, name, keywords] of [
  ['Webway Pathstone', 'Corsair Coterie', 'Corsair Voidreavers', ['Anhrathe', 'Infantry']],
  ['Warp-borne Stalker', 'Lords of Dread', 'Knight Despoiler', ['Chaos Knights', 'Character']],
] as const) test(rule + ' grants Deep Strike and returns its equipped unit to reserves once', () => {
  const unit = { name, enhancements: [rule], models: [{ ...ravener, name, keywords: [...keywords],
    count: rule === 'Webway Pathstone' ? 2 : 1 }] };
  assert.equal(hasDeepStrike(unit, [detachment]), true);
  assert.equal(hasDeepStrike(unit, []), false);
  const mixed = { ...unit, models: [...unit.models, { ...guard, sourceUnit: 'Guest' }] };
  assert.equal(hasDeepStrike(mixed, [detachment]), rule === 'Webway Pathstone');
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [unit] }).state;
  roster.models!.forEach((model, index) => { model.position = { x: 12 + 1.75 * index, y: 12 }; });
  const state: Snapshot = { ...roster, round: 2, firstPlayer: 2, active: 2, phase: 4,
    pending: { type: 'transition', endTurn: true, approvals: [], reaction: null },
    setup: { sideWinner: 2, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  if (rule === 'Webway Pathstone') state.models![0].wounds = 0;
  const model = state.models!.at(-1)!;
  assert.equal(hasDeepStrike({ models: [boardModelProfile(state, model)!] }), true);
  const action = { type: 'returnToReserves', id: model.id, mode: 'reserve', source: { kind: 'datasheet', rule } } as const;
  const result = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.deepEqual(result.setup?.formations?.[1]?.reserves, [0]);
  assert.equal(result.reserveReturnsUsed?.includes('1-0:' + rule), true);
  assert.throws(() => applyAction({ ...state, reserveReturnsUsed: result.reserveReturnsUsed }, [], 1, action));
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
});

function arrivedAttackArmy(detachment: string, faction: string, enhancement?: string, deepStrike = true) {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [{
    name: 'Bearer Unit', models: [{ ...ravener, keywords: ['Character', faction], rules: ['Deep Strike'] }],
    enhancements: enhancement ? [enhancement] : [],
  }] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target] = roster.models!;
  target.position = { x: 21, y: 12 };
  const opening: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], deepStrike: deepStrike ? [0] : [], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  const state = snapshot.parse(applyAction(opening, [], 1, { type: 'arriveUnit', id: source.id,
    placements: [{ id: source.id, position: { x: 3, y: 12 } }] }).state);
  assert.equal(state.arrivals?.['1-0']?.deepStrike, deepStrike);
  return { state, source, target };
}

function fireIngressShot(input: ReturnType<typeof arrivedAttackArmy>, rolls: number[], round = 2) {
  const state: Snapshot = { ...input.state, phase: 2, round };
  const proposed = applyAction(state, [], 1,
    { type: 'proposeShot', attacker: input.source.id, target: input.target.id, weapon: 0 }).state;
  return withRecordedMatchRandom(rolls, () => applyAction(proposed, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
}

test('Fury of Titan rerolls hit and wound rolls of one on the Deep Strike turn only', () => {
  const deep = arrivedAttackArmy('Brotherhood Strike', 'Grey Knights');
  const ordinary = arrivedAttackArmy('Brotherhood Strike', 'Grey Knights', undefined, false);
  const combat = fireIngressShot(deep, [1, 5, 1, 5, 1]);
  assert.equal(combat?.hitRerolls?.[0]?.source, 'Fury of Titan');
  assert.equal(combat?.woundRerolls?.[0]?.source, 'Fury of Titan');
  assert.deepEqual(fireIngressShot(ordinary, [1])?.hitRerolls, []);
  assert.deepEqual(fireIngressShot(deep, [1], 3)?.hitRerolls, []);
});

test('Reaper’s Wager tracks enemy-unit kills, applies both standings and resolves its enhancements', () => {
  const dark = { ...guard, name: 'Archon', keywords: ['Drukhari', 'Character'] };
  const clown = { ...guard, name: 'Troupe Master', keywords: ['Harlequins', 'Aeldari', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Reaper’s Wager'], roster: [
    { name: 'Cowl', models: [clown], enhancements: ['Reaper’s Cowl'] },
    { name: 'Conductor', models: [dark], enhancements: ['Conductor of Torment'] },
    { name: 'Archraider', models: [dark], enhancements: ['Archraider'] },
    { name: 'Venom', models: [{ ...dark, keywords: ['Drukhari', 'Dedicated Transport'] }] },
    { name: 'Walker', models: [clown], enhancements: ['Webway Walker'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 1 }] },
  ] }).state;
  const [cowl, conductor, , venom, walker, enemy] = roster.models!;
  cowl.position = { x: 12, y: 12 };
  conductor.position = { x: 12, y: 18 };
  venom.position = { x: 12, y: 24 };
  enemy.position = { x: 17, y: 12 };
  const setup: Snapshot['setup'] = { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
    1: { reserves: [4], deepStrike: [4], passengers: [{ unit: 2, transport: venom.id }] },
    2: { reserves: [], passengers: [] },
  } };
  const shoot: Snapshot = { ...roster, setup, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  assert.ok(hasInfiltrators(shoot, [cowl]));
  assert.ok(boardModelProfile(shoot, cowl)?.rules?.includes('Stealth'));
  assert.equal(scoutRange({ ...shoot, preBattle: { next: 1, passes: 0 } }, 1, [venom]), 9);
  assert.equal(reaperWagerStanding(shoot, cowl.id), 'losing');
  assert.equal(reaperWagerStanding(shoot, conductor.id), 'winning');
  const proposed = applyAction(shoot, [], 1, { type: 'proposeShot', attacker: cowl.id, target: enemy.id, weapon: 0 }).state;
  const killed = withRecordedMatchRandom([1, 6, 1, 6, 1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(killed.lastShot?.dicePools?.[0]?.hitRerolls?.[0]?.source, 'Callous Competition');
  assert.equal(killed.lastShot?.dicePools?.[0]?.woundRerolls?.[0]?.source, 'Callous Competition');
  assert.equal(reaperWagerStanding(killed, cowl.id), 'winning');
  const command = { ...killed, round: 3, phase: 0, phaseOpening: '3:1:0', painTokens: { 1: 0 } };
  assert.equal(conductorOfTormentOption(command, 1)?.gain, true);
  const reversed = snapshot.parse(applyAction(command, [], 1, { type: 'resolveConductorOfTorment', use: true }).state);
  assert.equal(reaperWagerStanding(reversed, cowl.id), 'losing');
  assert.equal(reversed.painTokens?.[1], 1);
  assert.equal(conductorOfTormentOption(reversed, 1), undefined);
  const arrival = applyAction({ ...shoot, phase: 1 }, [], 1, { type: 'arriveUnit', id: walker.id,
    placements: [{ id: walker.id, position: { x: 3, y: 12 } }] }).state;
  assert.equal(freeChargeRerollRule({ ...arrival, phase: 3 }, 1, walker.id), 'Webway Walker');
  assert.equal(freeChargeRerollRule({ ...arrival, round: 3, phase: 3 }, 1, walker.id), undefined);
});

test('Drukhari Kabalite Agonysts, Tools of Torment and Exhibition of Slaughter apply scoped combat and enhancement effects', () => {
  const archon = { ...guard, name: 'Archon', keywords: ['Drukhari', 'Kabal', 'Archon', 'Character'] };
  const succubus = { ...guard, name: 'Succubus', keywords: ['Drukhari', 'Wych Cult', 'Succubus', 'Character'],
    weapons: [{ ...guard.weapons![0], range: null }] };
  const report = (detachment: string, attacker: ModelProfile, target: ModelProfile, rolls: number[], melee = false, enhancements?: string[]) => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: attacker.name, models: [attacker], enhancements },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: target.name, models: [target] }] }).state;
    const [source, victim] = roster.models!;
    source.position = { x: 10, y: 12 };
    victim.position = { x: melee ? 12 : 16, y: 12 };
    const start: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: melee ? 4 : 2 };
    if (melee) start.fightMovement = { phase: movementPhaseKey(start), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const action = { type: 'proposeShot' as const, attacker: source.id, target: victim.id, weapon: 0,
      mode: melee ? 'melee' as const : undefined };
    const proposed = applyAction(start, [], 1, action).state;
    return { start, source, pool: withRecordedMatchRandom(rolls, () => applyAction(proposed, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0] };
  };
  const sustained = report('Kabalite Agonysts', archon, guard, [6, 1, 1], false, ['Towering Arrogance']);
  assert.equal(sustained.pool?.wound.rolls.length, 2);
  assert.equal(boardModelProfile(sustained.start, sustained.source)?.leadership, 6);
  assert.equal(boardModelProfile(sustained.start, sustained.source)?.oc, 2);
  assert.equal(report('Kabalite Agonysts', archon, { ...guard, keywords: ['Vehicle'] }, [6, 1]).pool?.wound.rolls.length, 1);
  const lethal = report('Exhibition of Slaughter', succubus, guard, [6, 1], true, ['Hyperstimm Trafficker']);
  assert.equal(lethal.pool?.wound.rolls.length, 0);
  assert.equal(boardModelProfile(lethal.start, lethal.source)?.toughness, 5);
  const periapt = report('Exhibition of Slaughter', succubus, guard, [1], true, ['Periapt of Torments']);
  assert.equal(overwatchTargetProtection(periapt.start, periapt.source.id), 'Periapt of Torments');
  const talos = { ...guard, name: 'Talos', keywords: ['Drukhari', 'Talos'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: archon.name, models: [{ ...archon, weapons: [{ ...archon.weapons![0], strength: 5 }] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Tools of Torment'], roster: [
    { name: talos.name, models: [talos], enhancements: ['Elixir of the Corpse Courts (Upgrade)'] },
  ] }).state;
  const [source, target] = roster.models!;
  source.position = { x: 10, y: 12 };
  target.position = { x: 16, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, phase: 2, round: 2 };
  assert.equal(boardModelProfile(state, target)?.invulnerable, 5);
  const proposed = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([5, 3], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.wound.threshold, 4);
});

test('Spectacle of Spite selects distinct drugs, adds Pharmacophex and exposes a once-per-battle Chronoshard', () => {
  const succubus: ModelProfile = { ...guard, name: 'Succubus', keywords: ['Drukhari', 'Wych Cult', 'Succubus', 'Character'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], name: 'Blade', range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Spectacle of Spite'], roster: [
    { name: 'Pharmacophex', models: [succubus], enhancements: ['Pharmacophex'] },
    { name: 'Chronoshard', models: [succubus], enhancements: ['Chronoshard'] },
    { name: 'Curse', models: [succubus], enhancements: ['Morghenna’s Curse'] },
    { name: 'Periapt', models: [succubus], enhancements: ['Periapt of Torments'] },
  ] }).state;
  const [pharma, chrono, curse, periapt] = own.models!;
  for (const model of own.models!) model.position = { x: 10, y: 8 + Number(model.id.split('-')[1]) * 4 };
  const start: Snapshot = { ...own, firstPlayer: 1, active: 1, round: 1, phase: 0, phaseOpening: '1:1:0' };
  assert.throws(() => applyAction(start, [], 1, { type: 'request' }), /Combat Drugs/);
  const dosed = snapshot.parse(withRecordedMatchRandom([4], () => applyAction(start, [], 1,
    { type: 'selectCombatDrugs', mode: 'Hypex' })).state);
  assert.equal(movementCharacteristic(dosed, chrono), chrono.movement + 2);
  assert.equal(boardModelProfile(dosed, pharma)?.toughness, 5);
  assert.equal(boardModelProfile(dosed, chrono)?.toughness, 4);
  assert.equal(boardModelProfile(dosed, curse)?.weapons?.[1]?.damage, 2);
  assert.equal(boardModelProfile(dosed, curse)?.weapons?.[1]?.ap, -1);
  assert.equal(overwatchTargetProtection(dosed, periapt.id), 'Periapt of Torments');
  const fight: Snapshot = { ...dosed, phase: 4, phaseOpening: '1:1:4' };
  const fast = applyAction(fight, [], 1, { type: 'useChronoshard', id: chrono.id }).state;
  assert.ok(boardModelProfile(fast, chrono)?.rules?.includes('Fights First'));
  assert.throws(() => applyAction(fast, [], 1, { type: 'useChronoshard', id: chrono.id }));
  assert.equal(boardModelProfile({ ...fast, active: 2 }, chrono)?.rules?.includes('Fights First'), undefined);
  const next = { ...fast, round: 2, phase: 0, phaseOpening: '2:1:0' };
  assert.throws(() => applyAction(next, [], 1, { type: 'selectCombatDrugs', mode: 'Hypex' }));
  const random = withRecordedMatchRandom([6, 6, 6], () => applyAction(next, [], 1, { type: 'selectCombatDrugs', mode: 'random' })).state;
  assert.equal(boardModelProfile(random, pharma)?.leadership, 6);
  assert.deepEqual(random.combatDrugs?.[1]?.active, ['Splintermind']);
});

test('Realspace Raiders resolves its Pain enhancement actions and limits their scopes', () => {
  const drukhari = { ...guard, keywords: ['Drukhari', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Realspace Raiders'], roster: [
    { name: 'Archon', models: [{ ...drukhari, keywords: [...drukhari.keywords, 'Archon'] }], enhancements: ['Labyrinthine Cunning'] },
    { name: 'Haemonculus', models: [{ ...drukhari, keywords: [...drukhari.keywords, 'Haemonculus'] }], enhancements: ['Crucible of Malediction'] },
    { name: 'Succubus', models: [{ ...drukhari, keywords: [...drukhari.keywords, 'Succubus'],
      weapons: [{ ...guard.weapons![0], range: null }] }], enhancements: ['Eye of Spite'] },
    { name: 'Dark Vitality', models: [drukhari], enhancements: ['Dark Vitality'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Psyker', models: [{ ...guard, wounds: 5, keywords: ['Psyker'] }] },
  ] }).state;
  const [archon, haemonculus, succubus, empowered, psyker] = roster.models!;
  archon.position = { x: 8, y: 18 };
  haemonculus.position = { x: 12, y: 18 };
  succubus.position = { x: 18, y: 18 };
  empowered.position = { x: 8, y: 24 };
  psyker.position = { x: 20, y: 18 };
  const start: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 0, phaseOpening: '2:1:0', painTokens: { 1: 3 } };
  const cunning = applyAction(start, [], 1, { type: 'resolveLabyrinthineCunning', mode: 'pain' }).state;
  assert.equal(cunning.scores?.[1]?.cp, 1);
  assert.equal(cunning.painTokens?.[1], 2);
  assert.throws(() => applyAction(cunning, [], 1, { type: 'resolveLabyrinthineCunning', mode: 'roll' }));
  assert.equal(painEmpowered(cunning, empowered.id), true);
  assert.equal(painEmpowered(cunning, archon.id), false);
  const shoot = { ...cunning, phase: 2, phaseOpening: '2:1:2' };
  const crucible = snapshot.parse(withRecordedMatchRandom([3, 4], () => applyAction(shoot, [], 1,
    { type: 'useCrucibleOfMalediction', id: haemonculus.id, spend: true })).state);
  assert.equal(crucible.models!.find(model => model.id === psyker.id)?.wounds, 2);
  assert.equal(crucible.models!.find(model => model.id === psyker.id)?.battleShocked, true);
  assert.throws(() => applyAction(crucible, [], 1, { type: 'useCrucibleOfMalediction', id: haemonculus.id, spend: false }));
  const fight = { ...crucible, phase: 4, phaseOpening: undefined };
  const fightProfile = boardModelProfile(fight, succubus)?.weapons?.[0];
  assert.equal(fightProfile?.attacks, 2);
  const enhanced = applyAction(fight, [], 1, { type: 'useEyeOfSpite', id: succubus.id }).state;
  assert.equal(boardModelProfile(enhanced, succubus)?.weapons?.[0]?.attacks, 3);
  assert.equal(boardModelProfile(enhanced, succubus)?.weapons?.[0]?.ap, -2);
});

test('Alliance of Agony counts separate leader and bodyguard combinations at battle start', () => {
  const profiles = ['Archon', 'Kabalite Warriors', 'Succubus', 'Wyches', 'Haemonculus', 'Wracks'].map(name => ({
    name, models: [{ ...guard, name, keywords: ['Drukhari', name] }],
  }));
  function ready(roster: typeof profiles) {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Realspace Raiders'], roster }).state;
    const both = applyAction(own, [], 2, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [{ name: 'Enemy', models: [guard] }] }).state;
    const state: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [2] } };
    return withRecordedMatchRandom([1, 6], () => applyAction(state, [], 1, { type: 'readyForFirstTurn' }));
  }
  const all = ready(profiles);
  assert.match(all.label, /Alliance of Agony/);
  assert.equal(all.state.painTokens?.[1], 6);
  assert.equal(ready(profiles.slice(0, 5)).state.painTokens?.[1], 4);
});

test('Skysplinter Assault grants timely disembarkation effects and the nearby transport cover', () => {
  const dark = { ...guard, keywords: ['Drukhari', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Skysplinter Assault'], roster: [
    { name: 'Smoke', models: [dark], enhancements: ['Phantasmal Smoke'] },
    { name: 'Shroud', models: [{ ...dark, weapons: [{ ...guard.weapons![0], range: null }] }], enhancements: ['Nightmare Shroud'] },
    { name: 'Raider', models: [{ ...dark, keywords: ['Drukhari', 'Transport'] }] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [smoke, shroud, raider, enemy] = both.models!;
  smoke.position = { x: 12, y: 12 };
  shroud.position = { x: 12, y: 20 };
  raider.position = { x: 12, y: 16 };
  enemy.position = { x: 14, y: 20 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, round: 2,
    arrivals: { '1-1': { round: 2, active: 1, method: 'transport' } } };
  assert.equal(phantasmalSmoke(state, smoke.id), true);
  assert.ok(boardModelProfile(state, smoke)?.rules?.includes('Stealth'));
  assert.equal(overwatchTargetProtection(state, shroud.id), 'Nightmare Shroud');
  assert.equal(overwatchTargetProtection({ ...state, active: 2 }, shroud.id), undefined);
  raider.position = { x: 12, y: 22.5 };
  assert.equal(phantasmalSmoke(state, smoke.id), false);
  raider.position = { x: 12, y: 16 };
  const choosing: Snapshot = { ...state, sadisticFulcrum: { source: '1-0', phase: movementPhaseKey(state) } };
  assert.throws(() => applyAction(choosing, [], 1, { type: 'selectSadisticFulcrum', target: shroud.id }));
  const selected = applyAction(choosing, [], 1, { type: 'selectSadisticFulcrum', target: raider.id }).state;
  assert.equal(selected.sadisticFulcrumGrants?.['1-2'], movementPhaseKey(state));
  const fight: Snapshot = { ...state, phase: 4, charges: { '1-1': { phase: '2:1:3', target: '2-0',
    dice: [4, 4], successful: true, moved: true, movedModels: [shroud.id] } } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const proposed = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: shroud.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([5, 3, 4], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Kabalite Cartel selects contracts, pays the completion reward once and assigns Informant Network', () => {
  const dark = { ...guard, keywords: ['Drukhari', 'Kabal', 'Character', 'Archon'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Kabalite Cartel'], roster: [
    { name: 'Leechbite Archon', models: [dark], enhancements: ['Leechbite Plate'] },
    { name: 'Informant Archon', models: [dark], enhancements: ['Informant Network'] },
    { name: 'Kabalite Warriors', models: [{ ...guard, keywords: ['Drukhari', 'Kabal', 'Infantry'] }] },
    { name: 'Webway Archon', models: [dark], enhancements: ['Webway Awl'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Vehicle', models: [{ ...guard, keywords: ['Vehicle'] }] },
    { name: 'Infantry', models: [guard] },
  ] }).state;
  const forming: Snapshot = { ...roster, setup: { sideWinner: 1, defender: 1, ready: [] } };
  assert.throws(() => applyAction(forming, [], 1, { type: 'declareFormation',
    formation: { reserves: [], passengers: [], informantNetwork: [1] } }), /Informant Network/);
  const declared = applyAction(forming, [], 1, { type: 'declareFormation',
    formation: { reserves: [], passengers: [], informantNetwork: [2] } }).state;
  const formed = applyAction(declared, [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  const [archon, , warriors, walker, vehicle, infantry] = formed.models!;
  assert.equal(hasInfiltrators(formed, [warriors]), true);
  assert.ok(hasDeepStrike({ models: [boardModelProfile(formed, walker)!] }));
  archon.position = { x: 10, y: 12 };
  vehicle.position = { x: 16, y: 12 };
  infantry.position = { x: 18, y: 15 };
  archon.wounds = 1;
  const state: Snapshot = { ...formed, firstPlayer: 1, active: 1, round: 1, phase: 0, phaseOpening: '1:1:0', painTokens: { 1: 1 } };
  assert.equal(boardModelProfile(state, archon)?.save, 3);
  assert.throws(() => applyAction(state, [], 1, { type: 'selectMurderousAgenda', mode: 'Show of Strength', target: '2-1' }));
  const contracted = applyAction(state, [], 1, { type: 'selectMurderousAgenda', mode: 'Show of Strength', target: '2-0' }).state;
  const restored = applyAction(contracted, [], 1, { type: 'resolveLeechbitePlate', id: archon.id, use: true }).state;
  assert.equal(restored.models?.find(model => model.id === archon.id)?.wounds, archon.maxWounds);
  const proposed = applyAction({ ...restored, phase: 2, phaseOpening: undefined }, [], 1,
    { type: 'proposeShot', attacker: archon.id, target: vehicle.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([6, 4], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.wound.rolls.length, 0);
  attack.models!.find(model => model.id === vehicle.id)!.wounds = 0;
  const end: Snapshot = { ...attack, active: 2, phase: 4, phaseOpening: undefined,
    pending: { type: 'transition', endTurn: true, approvals: [2], reaction: null } };
  const rewarded = snapshot.parse(applyAction(end, [], 1, { type: 'approve' }).state);
  assert.equal(rewarded.murderousAgenda?.[1]?.completed, true);
  assert.equal(rewarded.painTokens?.[1], 4);
});

test('Covenite Coterie extends Fear Incarnate, awards Pain and changes stronger-attack and enhanced profiles', () => {
  const coven = { ...guard, name: 'Haemonculus', keywords: ['Drukhari', 'Haemonculus Covens', 'Haemonculus', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Covenite Coterie'], roster: [
    { name: 'Artisan', models: [coven], enhancements: ['Master Artisan'] },
    { name: 'Nemesine', models: [coven], enhancements: ['Master Nemesine'] },
    { name: 'Repugnomancer', models: [{ ...coven, rules: ['Fear Incarnate'] }], enhancements: ['Master Repugnomancer (Aura)'] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, weapons: [{ ...guard.weapons![0], strength: 7 }] }] },
  ] }).state;
  const [artisan, nemesine, aura, enemy] = roster.models!;
  artisan.position = { x: 10, y: 10 };
  nemesine.position = { x: 10, y: 18 };
  aura.position = { x: 10, y: 14 };
  enemy.position = { x: 19, y: 14 };
  enemy.wounds = 2;
  assert.equal(artisan.maxWounds, 4);
  assert.equal(boardModelProfile(roster, artisan)?.toughness, 5);
  assert.ok(boardModelProfile(roster, nemesine)?.weapons?.[0]?.keywords.includes('Anti-Beast 2+'));
  assert.ok(boardModelProfile(roster, nemesine)?.weapons?.[0]?.keywords.includes('Anti-Monster 4+'));
  const command: Snapshot = { ...roster, firstPlayer: 1, active: 2, round: 2, phase: 0, phaseOpening: '2:2:0' };
  const check = commandBattleShockTest(command, 2, enemy.id);
  assert.ok(check?.auras.some(item => item.name === 'Fear Incarnate'));
  const shoot = { ...command, phase: 2, phaseOpening: undefined };
  const proposed = applyAction(shoot, [], 2, { type: 'proposeShot', attacker: enemy.id, target: artisan.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([5, 3], () => applyAction(proposed, [], 1, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.wound.threshold, 4);
  const wounded = { ...shoot, models: shoot.models!.map(model => model.id === artisan.id ? { ...model, wounds: 1 } : model) };
  const lethal = applyAction(wounded, [], 2, { type: 'proposeShot', attacker: enemy.id, target: artisan.id, weapon: 0 }).state;
  const death = withRecordedMatchRandom([5, 6, 1, 4], () => applyAction(lethal, [], 1, { type: 'approve' })).state;
  assert.equal(death.models?.find(model => model.id === artisan.id)?.wounds, 0);
  assert.equal(death.painTokens?.[1], 1);
});

test('Harlequin detachments apply crossing only to charges and expose their deployment and combat bonuses', () => {
  const troupe = { ...guard, keywords: ['Aeldari', 'Harlequins', 'Infantry', 'Troupe Master'] };
  const trait = (detachment: string, name: string, enhancements: string[]) =>
    setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [{ name, models: [troupe], enhancements }] }).state;
  const fateful = trait('Fateful Performance', 'Troupe Master', ['A Foot in the Future']);
  const formed = applyAction(fateful, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [harlequin, enemy] = formed.models!;
  harlequin.position = { x: 10, y: 12 };
  enemy.position = { x: 14, y: 12 };
  const charge: Snapshot = { ...formed, firstPlayer: 1, active: 1, round: 1, phase: 3 };
  assert.equal(chargeMoveCrossesEnemy(charge, harlequin, { x: 18, y: 12 }, 0), false);
  assert.equal(chargeMoveCrossesEnemy({ ...charge, rosterDetachments: {} }, harlequin, { x: 18, y: 12 }, 0), true);
  assert.equal(freeChargeRerollRule(charge, 1, harlequin.id), 'A Foot in the Future');
  const twilight = trait('Twilight Flickers', 'Troupe', ['Shadowfall Masks (Upgrade)', 'Prelude Performer']);
  const dancer = twilight.models![0];
  dancer.position = { x: 10, y: 12 };
  const current: Snapshot = { ...twilight, preBattle: { next: 1, passes: 0 } };
  assert.ok(boardModelProfile(current, dancer)?.rules?.includes('Stealth'));
  assert.ok(boardModelProfile(current, dancer)?.rules?.includes('Fights First'));
  assert.equal(scoutRange(current, 1, [dancer]), 6);
  const ghosts = trait('Ghosts of the Webway', 'Troupe', ['Cegorach’s Coil', 'Mask of Secrets']);
  const both = applyAction(ghosts, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [master, escaping] = both.models!;
  master.position = { x: 11, y: 12 };
  escaping.position = { x: 13, y: 12 };
  const options = fallBackOptions({ ...both, firstPlayer: 1, active: 2, round: 1, phase: 1 }, 2, escaping.id);
  assert.ok(options?.rules.includes('Mask of Secrets'));
  assert.equal(options?.forcedTest, true);
  assert.ok(boardModelProfile(both, master)?.rules?.includes('Cegorach’s Coil'));
});

test('Armoured Warhost applies ranged Assault, grants nearby protection and guides visible vehicles', () => {
  const psyker = { ...guard, keywords: ['Aeldari', 'Psyker', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Armoured Warhost'], roster: [
    { name: 'Farseer', models: [psyker], enhancements: ['Spirit Stone of Raelyth'] },
    { name: 'Warlock', models: [psyker], enhancements: ['Guiding Presence'] },
    { name: 'Falcon', models: [{ ...guard, keywords: ['Aeldari', 'Vehicle'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [farseer, warlock, falcon, enemy] = roster.models!;
  farseer.position = { x: 12, y: 10 };
  warlock.position = { x: 12, y: 16 };
  falcon.position = { x: 16, y: 12 };
  enemy.position = { x: 21, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 2, phase: 2, phaseOpening: '2:1:2' };
  assert.equal(loneOperativeDistance(state, [farseer]), 12);
  assert.ok(boardModelProfile(state, falcon)?.weapons?.[0]?.keywords.includes('Assault'));
  assert.deepEqual([...guidingPresenceOptions(state, 1)[0].targets.keys()], ['1-2']);
  const guided = applyAction(state, [], 1, { type: 'selectGuidingPresence', id: warlock.id, target: '1-2' }).state;
  const proposed = applyAction(guided, [], 1, { type: 'proposeShot', attacker: falcon.id, target: enemy.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([3, 3], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.hit.threshold, 2);
});

test('Path of the Outcast detects farther and retains camouflage after a shot', () => {
  const ranger = { ...guard, keywords: ['Aeldari', 'Rangers', 'Infantry'] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Path of the Outcast'], roster: [
    { name: 'Rangers', models: [ranger], enhancements: ['Camouflaged Snipers (Upgrade)', "Assassins' Eye (Upgrade)"] },
    { name: 'Other', models: [guard] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, keywords: ['Infantry', 'Character'] }] },
  ] }).state;
  const [source, other, enemy] = both.models!;
  source.position = { x: 10, y: 12 };
  other.position = { x: 10, y: 15 };
  enemy.position = { x: 27, y: 12 };
  const shelter = (center: number) => [{ x: center - 2, y: 10 }, { x: center + 2, y: 10 }, { x: center + 2, y: 14 }, { x: center - 2, y: 14 }];
  const areas = [shelter(10), shelter(27)];
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, round: 2, phase: 2,
    layout: layout.parse({ id: 'outcast', name: 'Ruins', objectives: [], terrainAreas: areas,
      terrain: areas.map(polygon => ({ name: 'Low terrain', category: 'light', polygon, solids: [], height: 1 })) }),
  };
  assert.equal(hiddenBeyondDetection(state, other, enemy, undefined, other.id), true);
  assert.equal(hiddenBeyondDetection(state, source, enemy, undefined, source.id), false);
  const proposal = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([6, 6, 4], () => applyAction(proposal, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.saves[0]?.ap, -1);
  assert.equal(isHidden(shot, source), true);
  assert.equal(isHidden({ ...shot, rosterDetachments: {} }, source), false);
});

test('Aspect Host selects the reroll for the selected unit and Mantle of Wisdom applies both', () => {
  const aspect = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Aspect Warriors', 'Infantry'] };
  const autarch = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Autarch', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Aspect Host'], roster: [
    { name: 'Dire Avengers', models: [aspect] },
    { name: 'Striking Scorpions', models: [aspect] },
    { name: 'Autarch', models: [autarch], attachedTo: 1, enhancements: ['Mantle of Wisdom'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [first, second, leader, enemy] = both.models!;
  first.position = { x: 12, y: 12 };
  second.position = { x: 12, y: 16 };
  leader.position = { x: 12, y: 18 };
  enemy.position = { x: 18, y: 13 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, round: 2 };
  const selected = applyAction(state, [], 1, { type: 'selectPathOfTheWarrior', id: first.id, mode: 'wound' }).state;
  const shoot = (snapshot: Snapshot, source: string, rolls: number[]) => {
    const proposed = applyAction(snapshot, [], 1, { type: 'proposeShot', attacker: source, target: enemy.id, weapon: 0 }).state;
    return withRecordedMatchRandom(rolls, () => applyAction(proposed, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  const wounds = shoot(selected, first.id, [5, 1, 6, 4]);
  assert.equal(wounds?.hitRerolls?.length, 0);
  assert.equal(wounds?.woundRerolls?.[0]?.source, 'Path of the Warrior');
  const mantle = shoot(state, second.id, [1, 5, 1, 6, 4]);
  assert.equal(mantle?.hitRerolls?.[0]?.source, 'Path of the Warrior');
  assert.equal(mantle?.woundRerolls?.[0]?.source, 'Path of the Warrior');
});

test('Guardian Battlehost improves objective attacks and discounts its enhanced Overwatch once a round', () => {
  const guardian = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Guardians', 'Infantry'] };
  const seer = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Psyker', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Guardian Battlehost'], roster: [
    { name: 'Guardian Defenders', models: [guardian] },
    { name: 'Farseer', models: [seer], attachedTo: 0, enhancements: ['Protector of the Paths'] },
    { name: 'Autarch', models: [seer], enhancements: ['Craftworld’s Champion'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, leader, champion, enemy] = both.models!;
  source.position = { x: 12, y: 12 };
  leader.position = { x: 12, y: 14 };
  champion.position = { x: 10, y: 14 };
  enemy.position = { x: 20, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, round: 2,
    layout: layout.parse({ id: 'guardian', name: 'Objective', terrain: [], objectives: [{ name: 'Centre', marker: { x: 12, y: 13 } }] }) };
  assert.equal(boardModelProfile(state, champion)?.oc, 5);
  assert.equal(objectiveControlForState(state)[0].oc[1], 7);
  const proposed = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const attack = withRecordedMatchRandom([5, 6, 4], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(attack.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  const reacting: Snapshot = { ...state, active: 2, phase: 1, pending: { type: 'transition', approvals: [], reaction: 1 } };
  assert.ok(availableOverwatchAbilities(reacting, 1, source.id).includes('protectorOfThePaths'));
  assert.equal(overwatchHitThreshold(reacting, 1, source.id, 'protectorOfThePaths'), 4);
  const used = applyAction(reacting, [], 1, { type: 'declareOverwatch', id: source.id, externalTarget: '2-0',
    overwatchAbility: 'protectorOfThePaths' }).state;
  assert.equal(used.manualOverwatch?.hit, 4);
  assert.equal(used.stratagemDiscountUses?.['1:Protector of the Paths'], state.round);
  assert.ok(!availableOverwatchAbilities({ ...reacting, overwatchTurn: used.overwatchTurn }, 1, source.id).includes('protectorOfThePaths'));
  assert.ok(!availableOverwatchAbilities({ ...reacting, stratagemDiscountUses: used.stratagemDiscountUses }, 1, source.id).includes('protectorOfThePaths'));
  assert.ok(availableOverwatchAbilities({ ...reacting, round: reacting.round + 1, overwatchTurn: used.overwatchTurn,
    stratagemDiscountUses: used.stratagemDiscountUses }, 1, source.id).includes('protectorOfThePaths'));
});

test('Warhost adds Swift movement and enhancement resources, and Eldritch Raiders can charge after Advance', () => {
  const asuryani = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Psyker', 'Character'], rules: ['Battle Focus'],
    weapons: [{ ...guard.weapons![0], keywords: ['Psychic'] }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Warhost'], roster: [
    { name: 'Psychic', models: [asuryani], enhancements: ['Psychic Destroyer'] },
    { name: 'Foresight', models: [asuryani], enhancements: ['Gift of Foresight'] },
    { name: 'Timeless', models: [asuryani], enhancements: ['Timeless Strategist'] },
  ] }).state;
  own.models!.forEach((model, index) => { model.position = { x: 10, y: 12 + 3 * index }; });
  const [psychic, foresight] = own.models!;
  const state: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 1, round: 2,
    battleFocus: { 1: { round: 2, tokens: 3 } }, scores: { 1: { cp: 0, primary: 0, secondary: 0 } } };
  const swift = applyAction(state, [], 1, { type: 'useBattleFocusMovement', id: psychic.id, rule: 'Swift as the Wind' }).state;
  assert.equal(swift.battleFocus?.[1]?.tokens, 2);
  assert.equal(movementCharacteristic(swift, psychic), psychic.movement + 3);
  assert.equal(boardModelProfile(swift, psychic)?.weapons?.[0]?.damage, 2);
  assert.ok(commandRerollOffers(swift, 1, foresight.id).some(offer => offer.name === 'Gift of Foresight' && offer.cost === 0));
  const corsair = { ...guard, keywords: ['Aeldari', 'Anhrathe', 'Infantry'], rules: ['Battle Focus'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], range: null }] };
  const raiders = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Eldritch Raiders'], roster: [
    { name: 'Lance', models: [corsair], enhancements: ['Alacritous Assault'] },
    { name: 'Munitions', models: [corsair], enhancements: ['Exotic Munitions'] },
    { name: 'Infusions', models: [corsair], enhancements: ['Adrenal Infusions'] },
  ] }).state;
  raiders.models!.forEach((model, index) => { model.position = { x: 10, y: 12 + 3 * index }; });
  const [lance, munitions, infusions] = raiders.models!;
  const active: Snapshot = { ...raiders, firstPlayer: 1, active: 1, phase: 1, round: 2 };
  assert.equal(canChargeAfterAdvance(active, 1, [lance]), true);
  assert.equal(leaderAdvanceReroll(active, lance.id), 'Yriel’s Own');
  assert.ok(boardModelProfile(active, lance)?.weapons?.[1]?.keywords.includes('Lance'));
  assert.ok(boardModelProfile(active, munitions)?.weapons?.[0]?.keywords.includes('Anti-Monster 5+'));
  assert.equal(battleFocusReactionOption(active, 1, '1-2', 'Fade Back')?.free, 'Adrenal Infusions');
  assert.throws(() => applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Eldritch Raiders'], roster: [
    { name: 'One', models: [corsair], enhancements: ['Exotic Munitions'] },
    { name: 'Two', models: [corsair], enhancements: ['Exotic Munitions'] },
  ] }), /Veterans of the Void/);
  assert.ok(infusions.position);
});

test('Corsair Coterie protects a controlled marker when the enemy ends movement nearby', () => {
  const corsair = { ...guard, keywords: ['Aeldari', 'Anhrathe', 'Infantry'], oc: 3 };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Corsair Coterie'], roster: [
    { name: 'Corsair Voidreavers', models: [corsair], enhancements: ['Infamy (Aura)'] },
    { name: 'Voidstone', models: [corsair], enhancements: ['Voidstone'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 8, oc: 3 }] }] }).state;
  const [source, voidstone, enemy] = both.models!;
  source.position = { x: 20, y: 18 };
  voidstone.position = { x: 20, y: 12 };
  enemy.position = { x: 29, y: 20 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 2, phase: 1, round: 2,
    layout: layout.parse({ id: 'corsair', name: 'Marker', terrain: [], objectives: [{ name: 'Centre', marker: { x: 20, y: 20 } }] }) };
  assert.equal(boardModelProfile(state, voidstone)?.invulnerable, 5);
  assert.equal(objectiveControlForState(state)[0].controller, 1);
  const entered = withRecordedMatchRandom([2, 4], () => applyAction(state, [], 2,
    { type: 'moveUnit', id: enemy.id, position: { x: 23, y: 20 } }));
  assert.match(entered.label, /Relentless Raiders/);
  assert.equal(entered.state.models?.find(model => model.id === enemy.id)?.wounds, 6);
  assert.equal(objectiveControlForState(entered.state)[0].oc[2], 2);
});

test('Corsair Coterie lets the player choose a single Archraider Character', () => {
  const corsair = { ...guard, keywords: ['Aeldari', 'Anhrathe', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Corsair Coterie'], roster: [
    { name: 'Archraider', models: [{ ...corsair, name: 'First' }, { ...corsair, name: 'Second' }], enhancements: ['Archraider'] },
  ] }).state;
  const [first, second] = own.models!;
  first.position = { x: 10, y: 11 };
  second.position = { x: 10, y: 13 };
  const state: Snapshot = { ...own, firstPlayer: 2, active: 2, phase: 0, round: 1, phaseOpening: '1:2:0' };
  assert.throws(() => applyAction(state, [], 2, { type: 'request' }), /Archraider/);
  const chosen = snapshot.parse(applyAction(state, [], 1, { type: 'selectArchraider', id: second.id }).state);
  assert.ok(boardModelProfile(chosen, second)?.rules?.includes('Lord of Deceit'));
  assert.equal(boardModelProfile(chosen, first)?.rules?.includes('Lord of Deceit'), undefined);
  assert.throws(() => applyAction(chosen, [], 1, { type: 'selectArchraider', id: first.id }));
});

test('Spirit Conclave grants Wraith Battle Focus, enhances control and marks a Psyker’s killer', () => {
  const seer = { ...guard, wounds: 1, keywords: ['Asuryani', 'Aeldari', 'Psyker', 'Spiritseer', 'Character'] };
  const wraith = { ...guard, keywords: ['Asuryani', 'Aeldari', 'Wraith Construct', 'Infantry'] };
  const set = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Spirit Conclave'], roster: [
    { name: 'Spiritseer', models: [seer], enhancements: ['Light of Clarity'] },
    { name: 'Wraithguard', models: [wraith] },
  ] }).state;
  const both = applyAction(set, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, construct, enemy] = both.models!;
  source.position = { x: 10, y: 16 };
  construct.position = { x: 10, y: 20 };
  enemy.position = { x: 17, y: 16 };
  const start: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 0, round: 2,
    layout: layout.parse({ id: 'spirit', name: 'Objective', terrain: [], objectives: [{ name: 'Point', marker: { x: 10, y: 20 } }] }) };
  assert.ok(boardModelProfile(start, construct)?.rules?.includes('Battle Focus'));
  const granted = applyAction(start, [], 1, { type: 'selectSpiritConclaveGuide', id: source.id, guide: 'Light of Clarity', target: '1-1' }).state;
  assert.equal(objectiveControlForState(granted)[0].oc[1], objectiveControlForState(start)[0].oc[1] + 1);
  const returnFire: Snapshot = { ...granted, active: 2, phase: 2 };
  const pending = applyAction(returnFire, [], 2, { type: 'proposeShot', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const dead = snapshot.parse(withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state);
  assert.equal(dead.vengefulDead?.['2-0'], 1);
  const ready: Snapshot = { ...dead, active: 1, phase: 2, round: 3 };
  const reply = applyAction(ready, [], 1, { type: 'proposeShot', attacker: construct.id, target: enemy.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([3, 3, 4], () => applyAction(reply, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.hit.threshold, 2);
  assert.equal(shot.lastShot?.dicePools?.[0]?.wound.threshold, 3);
});

test('Windrider Host enters in round one and caps opponent-turn returns by the battle size', () => {
  const mounted = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Mounted', 'Psyker', 'Character'] };
  const set = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Windrider Host'], roster: [
    { name: 'Windriders', models: [mounted], enhancements: ['Firstdrawn Blade'] },
    { name: 'Vyper', models: [{ ...guard, keywords: ['Aeldari', 'Vyper', 'Vehicle'] }] },
    { name: 'Warlock', models: [{ ...mounted, weapons: [{ ...guard.weapons![0], keywords: ['Psychic'] }] }], enhancements: ['Seersight Strike'] },
  ] }).state;
  const both = applyAction(set, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [rider, vyper, seer, enemy] = both.models!;
  rider.position = { x: 10, y: 12 };
  vyper.position = { x: 10, y: 16 };
  seer.position = { x: 10, y: 20 };
  enemy.position = { x: 30, y: 13 };
  const setup: Snapshot['setup'] = { sideWinner: 1, defender: 1, ready: [1, 2],
    formations: { 1: { pointLimit: 1000, reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } } };
  const start: Snapshot = { ...both, setup, firstPlayer: 1, active: 1, phase: 1, round: 1 };
  assert.equal(reserveIngressRound(start, rider.id), 2);
  assert.equal(mayEnterReserveInFirstRound(start, vyper.id), true);
  assert.ok(boardModelProfile(start, rider)?.keywords.includes('BATTLELINE'));
  assert.ok(boardModelProfile(start, seer)?.weapons?.[0]?.keywords.includes('Anti-Vehicle 2+'));
  assert.equal(scoutRange({ ...start, preBattle: { next: 1, passes: 0 } }, 1, [rider]), 9);
  const turn: Snapshot = { ...start, active: 2, phase: 4, pending: { type: 'transition', approvals: [], reaction: null, endTurn: true } };
  assert.ok(reserveReturnOptions(turn, 1, rider.id).some(option => option.rule === 'Ride the Wind'));
  const used = applyAction(turn, [], 1, { type: 'returnToReserves', id: rider.id, mode: 'reserve',
    source: { kind: 'datasheet', rule: 'Ride the Wind' } }).state;
  assert.equal(used.models?.find(model => model.id === rider.id)?.position, null);
  assert.equal(used.windriderReturns?.[1]?.count, 1);
  assert.equal(reserveReturnOptions(used, 1, vyper.id).length, 0);
});

test('Serpent’s Brood combines Cruel Amusement modes and grants Sustained Hits after disembarking', () => {
  const clown = { ...guard, keywords: ['Aeldari', 'Harlequins', 'Infantry', 'Character'] };
  const set = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Serpent’s Brood'], roster: [
    { name: 'Death Jester', models: [{ ...clown, keywords: [...clown.keywords, 'Death Jester'], rules: ['Cruel Amusement'],
      weapons: [{ ...guard.weapons![0], name: 'Shrieker cannon' }] }], enhancements: ['Fanged Leer'] },
    { name: 'Troupe Master', models: [{ ...clown, keywords: [...clown.keywords, 'Troupe Master'],
      weapons: [guard.weapons![0], { ...guard.weapons![0], range: null }] }], enhancements: ["Weavers' Wail"] },
    { name: 'Ghosts', models: [clown], enhancements: ['Key of Ghosts'] },
    { name: 'Shadowseer', models: [{ ...clown, keywords: [...clown.keywords, 'Shadowseer'] }], enhancements: ['Shedskin Raiment'] },
  ] }).state;
  const both = applyAction(set, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [jester, master, ghosts, shadowseer, enemy] = both.models!;
  both.models!.forEach((model, index) => { model.position = { x: 12 + 3 * index, y: 12 }; });
  enemy.position = { x: 25, y: 12 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, round: 2, phase: 2,
    arrivals: { '1-1': { round: 2, active: 1, method: 'transport' } } };
  assert.deepEqual(weaponModeOptions(state, 1, jester.id, false)[0]?.modes,
    ['coverAndPrecision', 'coverAndSustained3', 'precisionAndSustained3']);
  assert.equal(boardModelProfile(state, master)?.weapons?.[1]?.strength, 7);
  assert.equal(boardModelProfile(state, master)?.weapons?.[1]?.attacks, 2);
  assert.equal(scoutRange({ ...state, preBattle: { next: 1, passes: 0 } }, 1, [ghosts]), 6);
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: master.id, weapon: 0, target: enemy.id }).state;
  const shot = withRecordedMatchRandom([6, 1, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(shot.lastShot?.dicePools?.[0]?.wound.rolls.length, 2);
  const deploying: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [], formations: {
    1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  }, redeployment: { next: 1, passes: 0 } } };
  const opened = applyAction(deploying, [], 1, { type: 'beginDatasheetRedeploy', rule: 'Shedskin Raiment', id: shadowseer.id }).state;
  const reserve = applyAction(opened, [], 1, { type: 'datasheetRedeployToReserves', id: jester.id }).state;
  assert.deepEqual(reserve.setup?.formations?.[1]?.reserves, [0]);
});

test('Devoted of Ynnead offers a single end-of-shooting redeployment and grants Lethal Reprisal', () => {
  const ynnari = { ...guard, keywords: ['Aeldari', 'Asuryani', 'Ynnari', 'Infantry'], rules: ['Battle Focus'] };
  const open = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Devoted of Ynnead'], roster: [
    { name: 'Fallen', models: [{ ...ynnari, wounds: 1 }] },
    { name: 'Avengers', models: [ynnari] },
    { name: 'Guardians', models: [ynnari] },
  ] }).state;
  const both = applyAction(open, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [fallen, one, two, enemy] = both.models!;
  fallen.position = { x: 12, y: 12 };
  one.position = { x: 12, y: 17 };
  two.position = { x: 12, y: 8 };
  enemy.position = { x: 20, y: 12 };
  const shooting: Snapshot = { ...both, firstPlayer: 1, active: 2, phase: 2, round: 2 };
  const pending = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: fallen.id, weapon: 0 }).state;
  const killed = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  const end = applyAction(killed, [], 2, { type: 'request' }).state;
  assert.deepEqual(end.proximityMove?.options.map(option => option.unit), ['1-1', '1-2']);
  const moved = withRecordedMatchRandom([4], () => applyAction(end, [], 1,
    { type: 'acceptProximityMove', unit: '1-2' })).state;
  assert.deepEqual(moved.proximityMove?.options.map(option => [option.unit, option.limit]), [['1-2', 5]]);
  const damaged: Snapshot = { ...shooting, phase: 4, phaseOpening: '2:2:4',
    models: shooting.models!.map(model => model.id === one.id ? { ...model, wounds: 2 } : model) };
  const first = applyAction(damaged, [], 1, { type: 'selectLethalReprisal', target: '1-1' }).state;
  assert.ok(boardModelProfile(first, one)?.rules?.includes('Fights First'));
  const fade: Snapshot = { ...shooting, battleFocus: { 1: { round: 2, tokens: 1 } },
    proximityMove: { owner: 1, trigger: '2-0', options: [{ unit: '1-1', rule: 'Fade Back' }] } };
  assert.equal(lethalSurgeOption(fade, 1, '1-1'), true);
  const surge = applyAction(fade, [], 1, { type: 'useLethalSurge', unit: '1-1' }).state;
  const staged = withRecordedMatchRandom([3], () => applyAction(surge, [], 1,
    { type: 'acceptProximityMove', unit: '1-1', surgeTarget: '2-0' })).state;
  assert.equal(staged.proximityMove?.options[0]?.limit, 4);
  assert.equal(staged.proximityMove?.options[0]?.surgeTarget, '2-0');
});

test('Seer Council rolls the format Fate pool and consumes the matching die for a stratagem', () => {
  const psyker = { ...guard, keywords: ['Asuryani', 'Aeldari', 'Infantry', 'Psyker', 'Character'],
    weapons: [{ ...guard.weapons![0], keywords: ['Psychic'] }] };
  const set = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Seer Council'], roster: [
    { name: 'Farseer', models: [{...psyker, keywords: [...psyker.keywords, 'Warlord']}], enhancements: ['Lucid Eye'] },
    { name: 'Warlock', models: [psyker], enhancements: ['Runes of Warding'] },
    { name: 'Warlock 2', models: [psyker], enhancements: ['Stone of Eldritch Fury'] },
  ] }).state;
  const both = applyAction(set, [], 2, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [{ name: 'Enemy', models: [{...guard, keywords: ['Tyranids', 'Infantry', 'Character', 'Warlord']}] }] }).state;
  both.models!.forEach((model, index) => { model.position = { x: 12 + 3 * index, y: 12 }; });
  const [farseer, warded, stone] = both.models!;
  const ready: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [2], formations: {
    1: { pointLimit: 1000, reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] },
  } } };
  const started = withRecordedMatchRandom([6, 1, 1, 3, 5], () => applyAction(ready, [], 1, { type: 'readyForFirstTurn' })).state;
  assert.deepEqual(started.fateDice?.[1], [1, 3, 5]);
  assert.equal(feelNoPainThreshold(started, warded, false, true), 4);
  assert.equal(boardModelProfile(started, stone)?.weapons?.[0]?.range, 30);
  const swapped = snapshot.parse(applyAction(started, [], 1, { type: 'useLucidEye', id: farseer.id, die: 1, change: 1 }).state);
  assert.deepEqual(swapped.fateDice?.[1], [1, 4, 5]);
  const shooting: Snapshot = { ...swapped, phase: 2, phaseOpening: undefined, scores: { 1: { cp: 0, primary: 0, secondary: 0 } } };
  assert.deepEqual(rosterStratagemPayments(shooting, 1, ['1-1'], 'Fate Inescapable').map(option => option.discount), ['fate:4']);
  assert.throws(() => applyAction(shooting, [], 1, { type: 'useRosterStratagem', rule: 'Fate Inescapable', units: ['1-1'], discount: 'fate:5' }));
  const paid = applyAction(shooting, [], 1, { type: 'useRosterStratagem', rule: 'Fate Inescapable', units: ['1-1'], discount: 'fate:4' }).state;
  assert.deepEqual(paid.fateDice?.[1], [1, 5]);
  assert.equal(paid.scores?.[1]?.cp, 0);
});

test('T’au engagement rules distinguish Retaliation range, Mont’ka Assault, Kauyon fire and Kroot hunting', () => {
  const tau = { ...guard, keywords: ["T'au Empire", 'Battlesuit', 'Character'] };
  const fire = (detachment: string, round: number, distance: number, rolls: number[], model = tau, targetWounds = 3, enhancements?: string[]) => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [{ name: 'Shas', models: [model], enhancements }] }).state;
    const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 6 }] }] }).state;
    const [shooter, enemy] = both.models!;
    shooter.position = { x: 10, y: 12 };
    enemy.position = { x: 10 + distance, y: 12 };
    enemy.wounds = targetWounds;
    const state: Snapshot = { ...both, firstPlayer: 1, active: 1, round, phase: 2 };
    const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: shooter.id, weapon: 0, target: enemy.id }).state;
    const shot = withRecordedMatchRandom(rolls, () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
    return { state, shooter, pool: shot?.dicePools?.[0] };
  };
  const close = fire('Retaliation Cadre', 1, 7, [5, 4, 4]);
  assert.equal(close.pool?.wound.threshold, 3);
  assert.equal(close.pool?.saves[0]?.ap, -1);
  const far = fire('Retaliation Cadre', 1, 16, [5, 4, 4]);
  assert.equal(far.pool?.wound.threshold, 4);
  assert.equal(far.pool?.saves[0]?.ap, 0);
  const montka = fire('Mont’ka', 2, 10, [1]);
  assert.ok(boardModelProfile(montka.state, montka.shooter)?.weapons?.[0]?.keywords.includes('Assault'));
  assert.equal(fire('Kauyon', 3, 10, [6, 1, 1]).pool?.wound.rolls.length, 2);
  const hunter = fire('Kroot Hunting Pack', 2, 10, [3, 3, 4],
    { ...tau, keywords: ["T'au Empire", 'Kroot', 'Infantry'] }, 2);
  assert.equal(hunter.pool?.hit.threshold, 2);
  assert.equal(hunter.pool?.wound.threshold, 3);
});

test('T’au prototypes improve one equipped weapon copy and formation students gain Deep Strike', () => {
  const tau = { ...guard, keywords: ["T'au Empire", 'Battlesuit', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Experimental Prototype Cadre'], roster: [
    { name: 'Commander', models: [{ ...tau, weapons: [{ ...guard.weapons![0], name: 'Plasma Rifle', count: 2 }] }],
      enhancements: ['Plasma Accelerator Rifle'] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [commander] = both.models!;
  const paired: Snapshot = { ...both, setup: { sideWinner: 1, defender: 1, ready: [] } };
  assert.equal(tauPrototypeOptions(paired, 1)[0]?.weapons[0]?.rule, 'Plasma Accelerator Rifle');
  assert.throws(() => applyAction(paired, [], 1, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }), /прототипа/);
  const declared = applyAction(paired, [], 1, { type: 'declareFormation',
    formation: { reserves: [], passengers: [], tauPrototypes: { [commander.id]: 0 } } }).state;
  const configured = applyAction(declared, [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  const weapons = boardModelProfile(configured, commander)?.weapons!;
  assert.equal(weapons.length, 2);
  assert.deepEqual(weapons.map(weapon => [weapon.count, weapon.strength, weapon.range, weapon.ap, weapon.damage]),
    [[1, 6, 24, -1, 2], [1, 4, 24, 0, 1]]);

  const aux = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Auxiliary Cadre'], roster: [
    { name: 'Shaper', models: [{ ...guard, keywords: ["T'au Empire", 'Kroot', 'Kroot Shaper', 'Character'] }], enhancements: ['Student of Kauyon'] },
    { name: 'Kroot Carnivores', points: 100, models: [{ ...guard, keywords: ["T'au Empire", 'Kroot', 'Infantry'] }] },
  ] }).state;
  const ready: Snapshot = { ...aux, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const selected = applyAction(ready, [], 1, { type: 'declareFormation',
    formation: { pointLimit: 1000, reserves: [1], deepStrike: [1], passengers: [], tauStudent: [1] } }).state;
  const declaredStudent = applyAction(selected, [], 2, { type: 'declareFormation', formation: { reserves: [], passengers: [] } }).state;
  assert.ok(boardModelProfile(declaredStudent, declaredStudent.models![1])?.rules?.includes('Deep Strike'));
});

test('T’au support assigns Scouts and objective bonuses and preserves Hidden under advanced acquisition', () => {
  const tau = { ...guard, keywords: ["T'au Empire", 'Infantry', 'Character'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Mont’ka'], roster: [
    { name: 'Cadre', models: [tau], enhancements: ['Strike Swiftly'] },
    { name: 'Ethereal', models: [tau], enhancements: ['Strategic Conqueror'] },
    { name: 'Breachers', models: [tau] },
  ] }).state;
  const [cadre, ethereal, breacher] = own.models!;
  cadre.position = { x: 10, y: 10 };
  ethereal.position = { x: 5, y: 5 };
  breacher.position = { x: 14, y: 10 };
  const preBattle: Snapshot = { ...own, firstPlayer: 1, active: 1, phase: 0, round: 1, preBattle: { next: 1, passes: 0 } };
  const swift = tauSupportOptions(preBattle, 1)[0];
  assert.ok(swift?.targets.has('1-2'));
  const scouts = applyAction(preBattle, [], 1, { type: 'selectTauSupport', id: cadre.id, rule: 'Strike Swiftly', targets: ['1-2'] }).state;
  assert.equal(scoutRange(scouts, 1, [breacher]), 6);
  const command: Snapshot = { ...scouts, preBattle: undefined, phaseOpening: '1:1:0',
    layout: layout.parse({ id: 'montka', name: 'Marker', terrain: [], objectives: [{ name: 'Point', marker: { x: 14, y: 10 } }] }) };
  const conquered = applyAction(command, [], 1, { type: 'selectTauSupport', id: ethereal.id, rule: 'Strategic Conqueror', objective: 0 }).state;
  assert.equal(objectiveControlForState(conquered)[0].oc[1], objectiveControlForState(command)[0].oc[1] + 2);
  ethereal.position = null;
  const recon = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Advanced Acquisition Cadre'], roster: [
    { name: 'Pathfinder Team', models: [tau], enhancements: ['Unmasking Suite (Upgrade)'] },
  ] }).state;
  const both = applyAction(recon, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [pathfinder, enemy] = both.models!;
  pathfinder.position = { x: 14, y: 15 };
  enemy.position = { x: 22, y: 15 };
  const pad = [{ x: 12, y: 13 }, { x: 16, y: 13 }, { x: 16, y: 17 }, { x: 12, y: 17 }];
  const shooting: Snapshot = { ...both, firstPlayer: 1, active: 1, phase: 2, round: 2,
    layout: layout.parse({ id: 'hidden', name: 'Ruins', objectives: [], terrainAreas: [pad],
      terrain: [{ name: 'Low terrain', category: 'light', polygon: pad, height: 1, solids: [] }] }) };
  const chosen = applyAction(shooting, [], 1, { type: 'selectShootingUnit', id: pathfinder.id }).state;
  const marked = applyAction(chosen, [], 1, { type: 'markForTimedEffect', id: pathfinder.id, rule: 'Unmasking Suite', target: '2-0' }).state;
  assert.equal(increasedDetectionRange(marked, 1, enemy), 9);
  const proposed = applyAction(marked, [], 1, { type: 'proposeShot', attacker: pathfinder.id, target: enemy.id, weapon: 0 }).state;
  const fired = withRecordedMatchRandom([1], () => applyAction(proposed, [], 2, { type: 'approve' })).state;
  assert.equal(increasedDetectionRange(fired, 1, enemy), 0);
  assert.equal(isHidden(fired, pathfinder), true);
});

test('Arisen Tyrant lets the attacker choose successful or failed hits after setup and falls back to rerolling ones', async () => {
  const army = arrivedAttackArmy('Hypercrypt Legion', 'Necrons', 'Arisen Tyrant', false);
  const profile = boardModelProfile(army.state, army.source)!;
  const state: Snapshot = { ...army.state, phase: 2, spawnedProfiles: { [army.source.id]: {
    ...profile, weapons: profile.weapons?.map(weapon => ({ ...weapon, attacks: 3 })),
  } } };
  const proposed = applyAction(state, [], 1,
    { type: 'proposeShot', attacker: army.source.id, target: army.target.id, weapon: 0 }).state;
  const waiting = snapshot.parse((await withExactMatchRandom([2,3,6], () => applyAction(proposed, [], 2, { type: 'approve' }))).state);
  assert.deepEqual(waiting.attackRollWindow?.rerollDice, [
    { index: 0, value: 2, failed: true }, { index: 1, value: 3, failed: false }, { index: 2, value: 6, failed: false },
  ]);
  assert.throws(() => applyAction(waiting, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndices: [0, 0] } }));
  assert.throws(() => applyAction(waiting, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndices: [4] } }));
  assert.throws(() => applyAction(waiting, [], 2, { type: 'resolveAttackRoll', choice: { rerollIndices: [0] } }));
  assert.deepEqual(waiting.attackRollWindow?.trace,[2,3,6]);
  // Same original semantic rerolls 5,3; then wounds 2,6,6 and saves 4,6.
  const decided = (await withExactMatchRandom([5,3,2,6,6,4,6], () =>
    applyAction(waiting, [], 1, { type: 'resolveAttackRoll', choice: { rerollIndices: [0, 1] } }))).state;
  assert.deepEqual(decided.lastShot?.dicePools?.[0]?.hitRerolls, [
    { index: 0, value: 5, source: 'Arisen Tyrant' }, { index: 1, value: 3, source: 'Arisen Tyrant' },
  ]);
  const kept = (await withExactMatchRandom([5,3,2], () =>
    applyAction(waiting, [], 1, { type: 'resolveAttackRoll', choice: 'keep' }))).state;
  assert.deepEqual(kept.lastShot?.dicePools?.[0]?.hitRerolls, []);
  assert.deepEqual(fireIngressShot(army, [2], 3)?.hitRerolls, []);
  assert.equal(fireIngressShot(army, [1, 5, 5, 1], 3)?.hitRerolls?.[0]?.source, 'Arisen Tyrant');
});

test('Purity of Purpose enables the bearer unit’s free charge reroll only after Deep Strike this turn', () => {
  const deep = arrivedAttackArmy('Brotherhood Strike', 'Grey Knights', 'Purity of Purpose');
  const ordinary = arrivedAttackArmy('Brotherhood Strike', 'Grey Knights', 'Purity of Purpose', false);
  assert.equal(freeChargeRerollRule({ ...deep.state, phase: 3 }, 1, deep.source.id), 'Purity of Purpose');
  assert.equal(freeChargeRerollRule({ ...deep.state, phase: 3, round: 3 }, 1, deep.source.id), undefined);
  assert.equal(freeChargeRerollRule({ ...ordinary.state, phase: 3 }, 1, ordinary.source.id), undefined);
  deep.state.models![1].position = { x: 12, y: 12 };
  const charged = withRecordedMatchRandom([1, 1], () => applyAction({ ...deep.state, phase: 3 }, [], 1,
    { type: 'rollCharge', id: deep.source.id, targets: [deep.target.id] })).state;
  const rerolled = withRecordedMatchRandom([6, 6], () => applyAction(charged, [], 1,
    { type: 'rerollCharge', id: deep.source.id }));
  assert.match(rerolled.label, /Purity of Purpose/);
  assert.deepEqual(rerolled.state.scores, charged.scores);
  assert.equal(rerolled.state.charges?.['1-0']?.rerolled, true);
});

for (const [rule, detachment, anchorName, faction, keywords, enhancement] of [
  ['Warp Rifts', 'Daemonic Incursion', 'Bloodthirster', 'Legiones Daemonica', ['Legiones Daemonica', 'Khorne'], undefined],
  ['Beckoning Blight', 'Tallyband Summoners', 'Lord of Contagion', 'Death Guard', ['Death Guard', 'Plague Legions'], 'Beckoning Blight'],
] as const) test(rule + ' permits a qualifying unit to Deep Strike between 6 and 8 inches', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
    { name: 'Reserve Unit', models: [{ ...ravener, count: 2, keywords: [...keywords], rules: ['Deep Strike'] }] },
    { name: anchorName, enhancements: enhancement ? [enhancement] : [], models: [
      { ...ravener, name: anchorName, keywords: [faction, 'Character', 'Khorne'] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [first, second, anchor, enemy] = roster.models!;
  anchor.position = { x: 16, y: 12 };
  enemy.position = { x: 13.5, y: 21 };
  const state: Snapshot = { ...roster, round: 2, active: 1, firstPlayer: 1, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } } };
  const placements = [{ id: first.id, position: { x: 12, y: 12 } }, { id: second.id, position: { x: 14, y: 12 } }];
  const action = { type: 'arriveUnit', id: first.id, placements } as const;
  assert.ok(closeDeepStrikeOptions(state, 1, first.id).includes(rule));
  assert.equal(closeDeepStrikeRegionIssue(state, 1, rule, placements), undefined);
  assert.throws(() => applyAction(state, [], 1, action));
  const extended = applyAction(state, [], 1, { ...action, closeDeepStrike: rule });
  assert.equal(extended.state.arrivals?.['1-0']?.closeDeepStrike, rule);
  assert.equal(closeDeepStrikeStopsCharge(rule), false);
  const charge = withRecordedMatchRandom([6, 6], () => applyAction({ ...extended.state, phase: 3 }, [], 1,
    { type: 'rollCharge', id: first.id, targets: [enemy.id] })).state;
  assert.deepEqual(charge.charges?.['1-0']?.dice, [6, 6]);
  anchor.position = { x: 31, y: 12 };
  assert.throws(() => applyAction(state, [], 1, { ...action, closeDeepStrike: rule }), new RegExp(rule));
  anchor.position = { x: 16, y: 12 };
  if (rule === 'Warp Rifts') {
    const original = state.armies![1]![1].models[0];
    original.keywords = [faction, 'Character', 'Nurgle'];
    assert.ok(closeDeepStrikeRegionIssue(state, 1, rule, placements));
    const zone = (left: number, right: number) => [
      { x: left, y: 0 }, { x: right, y: 0 }, { x: right, y: 44 }, { x: left, y: 44 },
    ];
    const shadow = { ...state, layout: layout.parse({ id: 'shadow', name: 'Shadow', objectives: [], terrain: [],
      zones: { defender: zone(0, 18), attacker: zone(42, 60) } }) };
    assert.equal(closeDeepStrikeRegionIssue(shadow, 1, rule, placements), undefined);
    assert.equal(applyAction(shadow, [], 1, { ...action, closeDeepStrike: rule }).state.arrivals?.['1-0']?.closeDeepStrike, rule);
    assert.ok(closeDeepStrikeRegionIssue(shadow, 1, rule, [{ id: first.id, position: { x: 17.75, y: 12 } }]));
  }
});

test('Gift of the Prescient grants one free close Rapid Ingress while the Inquisitor is on the battlefield', () => {
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Ordo Malleus, Daemon Hunters'], roster: [
    { name: 'Grey Knights Terminator Squad', models: [{ ...ravener, keywords: ['Grey Knights Terminator Squad'] }] },
    { name: 'Inquisitor', enhancements: ['Gift of the Prescient'], models: [
      { ...ravener, keywords: ['Character', 'Inquisitor'] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [target, bearer, enemy] = roster.models!;
  bearer.position = { x: 6, y: 6 };
  enemy.position = { x: 20, y: 22 };
  const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: 1,
    pending: { type: 'transition', reaction: 1, approvals: [] }, setup: {
      sideWinner: 1, defender: 1, ready: [1, 2],
      formations: { 1: { reserves: [0], passengers: [] }, 2: { reserves: [], passengers: [] } },
    } };
  const action = { type: 'arriveUnit', id: target.id, rapidIngress: { rule: 'prescient' },
    placements: [{ id: target.id, position: { x: 28.5, y: 22 } }] } as const;
  const result = applyAction(state, [], 1, { ...action, placements: [...action.placements] });
  assert.equal(result.state.arrivals?.['1-0']?.method, 'reserve');
  assert.equal(result.state.scores?.[1]?.cp, 0);
  assert.equal(result.state.rapidIngressUses?.['1:Gift of the Prescient'], 'battle');
  assert.throws(() => applyAction(state, [], 1, { ...action, placements: [{ id: target.id, position: { x: 27, y: 22 } }] }));
  assert.throws(() => applyAction({ ...state, rapidIngressUses: result.state.rapidIngressUses }, [], 1,
    { ...action, placements: [...action.placements] }));
  bearer.position = null;
  assert.equal(rapidIngressOptions(state, 1, target.id).some(option => option.rule === 'prescient'), false);
});

test('Skyborne Loons exempts Orks Aircraft points while counting other reserve units', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Flyboyz'], roster: [
    { name: 'Dakkajet', points: 450, models: [{ ...ravener, keywords: ['Orks', 'Aircraft'] }] },
    { name: 'Deffkoptas', points: 450, models: [{ ...ravener, keywords: ['Orks', 'Deffkoptas'] }] },
    { name: 'Boyz', points: 100, models: [{ ...ravener, keywords: ['Orks', 'Infantry'] }] },
  ] }).state;
  const state: Snapshot = { ...roster, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const action = { type: 'declareFormation' as const, formation: { pointLimit: 1000, reserves: [0, 1], passengers: [] } };
  assert.deepEqual(applyAction(state, [], 1, action).state.setup?.declared, [1]);
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
  assert.throws(() => applyAction(state, [], 1, { ...action, formation: { ...action.formation, reserves: [0, 1, 2] } }));
});

for (const [keyword, eligible] of [['Aircraft', true], ['Deffkoptas', true], ['Infantry', false]] as const) {
  test('Skyborne Loons shooting modifier checks Riled Up and ' + keyword, () => {
    const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Flyboyz'], roster: [
      { name: 'Ork Unit', models: [{ ...ravener, keywords: ['Orks', keyword] }] },
    ] }).state;
    const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
    const [source, target] = roster.models!;
    source.position = { x: 10, y: 12 };
    target.position = { x: 21, y: 12 };
    function fire(riledUp: string[], detachments = ['Flyboyz']) {
      const state: Snapshot = { ...roster, phase: 2, active: 1, firstPlayer: 1, riledUp, rosterDetachments: { 1: detachments } };
      const proposal = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: target.id, weapon: 0 }).state;
      return withRecordedMatchRandom([5, 5, 1], () => applyAction(proposal, [], 2, { type: 'approve' }))
        .state.lastShot?.dicePools?.[0]?.hit.threshold;
    }
    assert.equal(fire(['1-0']), eligible ? 2 : 3);
    assert.equal(fire([]), 3);
    assert.equal(fire(['1-0'], []), 3);
  });
}

test('Dakka! Dakka! Dakka! permits Advance and Shoot and extends only Riled Up ranged weapons', () => {
  const melee = { name: 'Choppa', range: null, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Shoota Boyz'], roster: [
    { name: 'Boyz', models: [{ ...ravener, keywords: ['Orks', 'Infantry'], weapons: [...ravener.weapons!, melee] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [source, target] = roster.models!;
  source.position = { x: 12, y: 12 };
  target.position = { x: 23, y: 12 };
  const state: Snapshot = { ...roster, round: 1, phase: 2, active: 1, firstPlayer: 1,
    advances: { '1-0': { turn: 3, roll: 3 } } };
  const action = { type: 'proposeShot' as const, attacker: source.id, target: target.id, weapon: 0 };
  const active = boardModelProfile(state, source)!;
  assert.ok(active.weapons?.[0].keywords.includes('Assault'));
  assert.equal(active.weapons?.[0].range, 18);
  assert.deepEqual(active.weapons?.[1], melee);
  assert.doesNotThrow(() => applyAction(state, [], 1, action));
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
  target.position = { x: 33, y: 12 };
  assert.throws(() => applyAction(state, [], 1, action));
  const riled = { ...state, riledUp: ['1-0'] };
  assert.equal(boardModelProfile(riled, source)?.weapons?.[0].range, 21);
  assert.doesNotThrow(() => applyAction(riled, [], 1, action));
});

test('’Ard as Nails retains only an eligible Warboss and improves its roll while Riled Up', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Brute Bosses'], roster: [
    { name: 'Warboss', models: [{ ...ravener, keywords: ['Orks', 'Warboss', 'Character'] }] },
    { name: 'Boyz', models: [{ ...ravener, keywords: ['Orks', 'Infantry'] }] },
  ] }).state;
  const [boss, boy] = roster.models!;
  boss.position = { x: 12, y: 12 };
  boy.position = { x: 20, y: 12 };
  const state: Snapshot = { ...roster, round: 2, active: 2, firstPlayer: 1, phase: 4 };
  const destroy = (snapshot: Snapshot, roll: number, id = boss.id) =>
    withRecordedMatchRandom([roll], () => applyAction(snapshot, [], 1, { type: 'setWounds', id, wounds: 0 }));
  assert.equal(destroy(state, 2).state.retainedFighters?.[boss.id], undefined);
  assert.equal(destroy(state, 3).state.retainedFighters?.[boss.id], '’Ard as Nails');
  const retained = snapshot.parse(destroy({ ...state, riledUp: ['1-0'] }, 2).state);
  assert.equal(retained.retainedFighters?.[boss.id], '’Ard as Nails');
  assert.deepEqual(retained.models?.[0].position, boss.position);
  assert.equal(destroy(state, 6, boy.id).state.retainedFighters, undefined);
  assert.equal(destroy({ ...state, fightActivation: { unit: '1-0', phase: movementPhaseKey(state) } }, 6).state.retainedFighters, undefined);
  const phase = movementPhaseKey(retained);
  const ready: Snapshot = { ...retained, fighting: { phase, eligible: ['1-0'], used: ['2-0'] },
    fightMovement: { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const fought = applyAction(ready, [], 1, { type: 'recordFight', id: boss.id, note: 'Fight resolved' }).state;
  assert.equal(fought.models?.[0].position, null);
  assert.equal(fought.retainedFighters, undefined);
  const pending = { ...retained, pending: { type: 'transition', reaction: null, approvals: [2] } } as Snapshot;
  const ended = applyAction(pending, [], 1, { type: 'approve' }).state;
  assert.equal(ended.models?.[0].position, null);
});

test('High Kâhl retains the bearer’s unit casualties in the Fight phase only', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hearthguard Covenant'], roster: [
    { name: 'Hearthguard', enhancements: ['High K\u00e2hl'], models: [
      { ...ravener, keywords: ['Leagues of Votann', 'Infantry'] },
      { ...ravener, name: 'K\u00e2hl', sourceUnit: 'K\u00e2hl', keywords: ['Leagues of Votann', 'Character', 'K\u00e2hl'] },
    ] },
  ] }).state;
  roster.models!.forEach((model, index) => { model.position = { x: 12 + index * 2, y: 12 }; });
  const [victim] = roster.models!;
  const state: Snapshot = { ...roster, round: 2, firstPlayer: 1, active: 2, phase: 4 };
  const destroy = (snapshot: Snapshot, roll: number) => withRecordedMatchRandom([roll], () =>
    applyAction(snapshot, [], 1, { type: 'setWounds', id: victim.id, wounds: 0 })).state;
  assert.equal(destroy(state, 3).retainedFighters?.[victim.id], undefined);
  const retained = snapshot.parse(destroy(state, 4));
  assert.equal(retained.retainedFighters?.[victim.id], 'High K\u00e2hl');
  const phase = movementPhaseKey(retained);
  const ready: Snapshot = { ...retained, fighting: { phase, eligible: ['1-0'], used: ['2-0'] },
    fightMovement: { phase, pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } };
  const fought = applyAction(ready, [], 1, { type: 'recordFight', id: victim.id, note: 'Fight resolved' }).state;
  assert.equal(fought.models?.[0].position, null);
  assert.equal(fought.retainedFighters, undefined);
  assert.equal(destroy({ ...state, phase: 2 }, 6).retainedFighters, undefined);
  assert.equal(destroy({ ...state, rosterDetachments: {} }, 6).retainedFighters, undefined);
});

function penitentOpening() {
  const weapon = { name: 'Blade', range: null, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
    { name: 'Repentia', models: [{ ...ravener, keywords: ['Adepta Sororitas', 'Penitent'], weapons: [weapon] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, weapons: [{ ...weapon, strength: 10, damage: 3 }] }] },
  ] }).state;
  const [source, enemy] = roster.models!;
  source.position = { x: 12, y: 12 };
  enemy.position = { x: 14, y: 12 };
  const state: Snapshot = { ...roster, round: 1, active: 1, firstPlayer: 2, phase: 0 };
  state.phaseOpening = movementPhaseKey(state);
  return { state, source, enemy };
}

test('The Path of the Penitent lasts until the next own Command phase and cannot be repeated', () => {
  const { state, source } = penitentOpening();
  const action = { type: 'selectAtonementVow', vow: 'The Path of the Penitent' } as const;
  const chosen = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.equal(movementCharacteristic(chosen, source), ravener.movement! + 3);
  assert.equal(activeAtonementVow({ ...chosen, round: 2, active: 2 }, 1), action.vow);
  const next: Snapshot = { ...chosen, round: 2 };
  next.phaseOpening = movementPhaseKey(next);
  assert.equal(activeAtonementVow(next, 1), undefined);
  assert.throws(() => applyAction(next, [], 1, action));
  assert.throws(() => applyAction(chosen, [], 1, { ...action, vow: 'Absolution in Battle' }));
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 1, action));
});

test('Absolution in Battle improves melee attacks only after the unit made a Charge move', () => {
  const { state, source, enemy } = penitentOpening();
  const chosen = applyAction(state, [], 1, { type: 'selectAtonementVow', vow: 'Absolution in Battle' }).state;
  const fight: Snapshot = { ...chosen, phase: 4, charges: {
    '1-0': { phase: '1:1:3', target: '2-0', dice: [6, 6], moved: true, movedModels: [source.id], successful: true },
  } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const propose = (snapshot: Snapshot) => applyAction(snapshot, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const roll = (snapshot: Snapshot) => withRecordedMatchRandom([6, 6, 6, 6, 1, 1], () =>
    applyAction(propose(snapshot), [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  assert.equal(roll(fight)?.hit.rolls.length, 2);
  assert.equal(roll(fight)?.wound.threshold, 3);
  assert.equal(roll({ ...fight, charges: {} })?.hit.rolls.length, 1);
});

test('Death Before Disgrace queues an immediate attack on a roll of two', () => {
  const { state, source, enemy } = penitentOpening();
  const chosen = applyAction(state, [], 1, { type: 'selectAtonementVow', vow: 'Death Before Disgrace' }).state;
  const fight: Snapshot = { ...chosen, phase: 4, active: 2, round: 2 };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const pending = applyAction(fight, [], 2, { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: source.id, weapon: 0 }).state;
  const killed = (die: number) => withRecordedMatchRandom([6, 6, 1, die], () =>
    applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(killed(1).fightOnDeath, undefined);
  const triggered = snapshot.parse(killed(2));
  assert.equal(triggered.fightOnDeathRules?.[source.id], 'Death Before Disgrace');
  assert.equal(triggered.retainedFighters?.[source.id], undefined);
  const done = applyAction(triggered, [], 1, { type: 'skipFightOnDeath', id: source.id }).state;
  assert.equal(done.models?.[0].position, null);
});

test('Catechism of Divine Penitence grants Penitent only to its eligible bearer', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
    { name: 'Canoness', enhancements: ['Catechism of Divine Penitence'], models: [
      { ...ravener, keywords: ['Adepta Sororitas', 'Canoness', 'Character'] },
    ] },
    { name: 'Other', models: [{ ...ravener, keywords: ['Adepta Sororitas', 'Infantry'] }] },
  ] }).state;
  const [canoness, other] = roster.models!;
  assert.ok(boardModelProfile(roster, canoness)?.keywords.includes('Penitent'));
  assert.equal(boardModelProfile(roster, other)?.keywords.includes('Penitent'), false);
  assert.equal(boardModelProfile({ ...roster, rosterDetachments: {} }, canoness)?.keywords.includes('Penitent'), false);
  const opening: Snapshot = { ...roster, firstPlayer: 1 };
  opening.phaseOpening = movementPhaseKey(opening);
  const vow = applyAction(opening, [], 1, { type: 'selectAtonementVow', vow: 'The Path of the Penitent' }).state;
  assert.equal(movementCharacteristic(vow, canoness), ravener.movement! + 3);
  assert.equal(movementCharacteristic(vow, other), ravener.movement);
});

test('Refrain of Enduring Faith protects the unit only while its Penitent bearer leads it', () => {
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
    { name: 'Repentia', models: [
      { ...ravener, keywords: ['Adepta Sororitas', 'Penitent'] },
    ] },
    { name: 'Priest', attachedTo: 0, enhancements: ['Refrain of Enduring Faith'], models: [
      { ...ravener, name: 'Priest', invulnerable: 4, keywords: ['Adepta Sororitas', 'Character', 'Penitent'] },
    ] },
  ] }).state;
  const [bodyguard, bearer] = roster.models!;
  assert.equal(boardModelProfile(roster, bodyguard)?.invulnerable, 5);
  assert.equal(boardModelProfile(roster, bearer)?.invulnerable, 4);
  bearer.wounds = 0;
  assert.equal(boardModelProfile(roster, bodyguard)?.invulnerable, undefined);
  bearer.wounds = 3;
  bodyguard.wounds = 0;
  assert.equal(boardModelProfile({ ...roster, armies: { 1: [{
    ...roster.armies![1]![0], models: roster.armies![1]![0].models.map(model => ({ ...model, invulnerable: undefined })),
  }] } }, bearer)?.invulnerable, undefined);
});

test('Verse of Holy Piety grants a previously used vow to the bearer’s unit for one battle round', () => {
  const penitent = { ...ravener, keywords: ['Adepta Sororitas', 'Penitent', 'Character'] };
  const roster = applyAction(initial, [], 2, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
    { name: 'Bearer', enhancements: ['Verse of Holy Piety'], models: [penitent, penitent] },
    { name: 'Other', models: [penitent] },
  ] }).state;
  const [bearer, ally, other] = roster.models!;
  const vow = 'The Path of the Penitent';
  const state: Snapshot = { ...roster, round: 3, active: 1, firstPlayer: 1, phase: 0,
    atonement: { 2: { round: 1, vow, used: [vow] } } };
  state.phaseOpening = movementPhaseKey(state);
  const action = { type: 'selectHolyPietyVow', bearer: bearer.id, vow } as const;
  assert.throws(() => applyAction(state, [], 2, { ...action, bearer: ally.id }));
  assert.throws(() => applyAction({ ...state, phaseOpening: undefined }, [], 2, action));
  const chosen = snapshot.parse(applyAction(state, [], 2, action).state);
  assert.equal(movementCharacteristic(chosen, bearer), ravener.movement! + 3);
  assert.equal(movementCharacteristic(chosen, ally), ravener.movement! + 3);
  assert.equal(movementCharacteristic(chosen, other), ravener.movement);
  const command = { ...chosen, active: 2 as const };
  command.phaseOpening = movementPhaseKey(command);
  const both = applyAction(command, [], 2, { type: 'selectAtonementVow', vow: 'Absolution in Battle' }).state;
  assert.equal(activeAtonementVow(both, 2), 'Absolution in Battle');
  assert.equal(movementCharacteristic(both, ally), ravener.movement! + 3);
  const next = { ...both, round: 4, active: 1 as const };
  next.phaseOpening = movementPhaseKey(next);
  assert.equal(movementCharacteristic(next, bearer), ravener.movement);
  assert.throws(() => applyAction(next, [], 2, action));
});

test('Psalm of Righteous Judgement lets an on-board bearer exchange a Miracle Die after another Penitent unit kills', () => {
  const { state, source, enemy } = penitentOpening();
  const bearer = { ...source, id: '1-1-0-0', keywords: [...source.keywords ?? [], 'CHARACTER'], position: { x: 20, y: 20 } };
  const profile = state.armies![1]![0];
  enemy.wounds = 1;
  const fight: Snapshot = { ...state, phase: 4, models: [source, enemy, bearer], rosterSources: undefined,
    armies: { ...state.armies, 1: [profile, { ...profile, enhancements: ['Psalm of Righteous Judgement'], models: profile.models.map(m => ({ ...m, keywords: [...m.keywords, 'CHARACTER'] })) }] },
    miracleDice: { 1: [{ id: 1, value: 3 }, { id: 2, value: 5 }] }, miracleSerial: 2 };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const kill = (battle: Snapshot) => {
    const pending = applyAction(battle, [], 1, { type: 'proposeShot', mode: 'melee', attacker: source.id, target: enemy.id, weapon: 0 }).state;
    return snapshot.parse(withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state);
  };
  const killed = kill(fight);
  const action = { type: 'resolveRighteousJudgement', target: '2-0', miracle: 1 } as const;
  assert.deepEqual(killed.righteousJudgement?.[1], ['2-0']);
  assert.throws(() => applyAction(killed, [], 2, action));
  assert.throws(() => applyAction(killed, [], 1, { ...action, miracle: 99 }));
  const used = applyAction(killed, [], 1, action).state;
  assert.deepEqual(used.miracleDice?.[1], [{ id: 2, value: 5 }, { id: 3, value: 6 }]);
  assert.throws(() => applyAction(used, [], 1, action));
  const declined = applyAction(killed, [], 1, { ...action, miracle: undefined }).state;
  assert.deepEqual(declined.miracleDice, killed.miracleDice);
  assert.equal(kill({ ...fight, models: [source, enemy, { ...bearer, position: null }] }).righteousJudgement, undefined);
});

test('Refrain of Enduring Faith changes the authoritative save roll against AP while the leader lives', () => {
  const repentia = { ...ravener, name: 'Repentia', keywords: ['Adepta Sororitas', 'Penitent'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Penitent Host'], roster: [
    { name: 'Repentia', models: [repentia] },
    { name: 'Priest', attachedTo: 0, enhancements: ['Refrain of Enduring Faith'], models: [
      { ...repentia, name: 'Priest', keywords: [...repentia.keywords, 'Character'] },
    ] },
  ] }).state;
  const weapon = { name: 'Rifle', range: 24, attacks: 1, hit: 3, strength: 8, ap: -3, damage: 1, count: 1, keywords: [] };
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, weapons: [weapon] }] },
  ] }).state;
  const [bodyguard, leader, attacker] = roster.models!;
  bodyguard.position = { x: 12, y: 12 };
  leader.position = { x: 12, y: 13 };
  attacker.position = { x: 18, y: 12 };
  const state: Snapshot = { ...roster, phase: 2, firstPlayer: 2, active: 2 };
  const resolve = (battle: Snapshot) => {
    const pending = applyAction(battle, [], 2, { type: 'proposeShot', attacker: attacker.id, target: bodyguard.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 5], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  };
  const saved = resolve(state);
  assert.equal(saved.lastShot?.dicePools?.[0]?.saves?.[0]?.threshold, 5);
  assert.equal(saved.models?.find(model => model.id === bodyguard.id)?.wounds, bodyguard.wounds);
  const lost = resolve({ ...state, models: [bodyguard, { ...leader, position: null, wounds: 0 }, attacker] });
  assert.equal(lost.models?.find(model => model.id === bodyguard.id)?.wounds, bodyguard.wounds - 1);
});

function hallowedMartyrsBattle(enhancement?: string) {
  const blade = { name: 'Blade', range: null, attacks: 1, hit: 4, strength: 4, ap: 0, damage: 3, count: 1, keywords: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Hallowed Martyrs'], roster: [
    { name: 'Canoness', enhancements: enhancement ? [enhancement] : [], models: [
      { ...ravener, name: 'Canoness', wounds: 4, keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], weapons: [blade] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 8, toughness: 5, weapons: [blade] }] },
  ] }).state;
  const [canoness, enemy] = roster.models!;
  canoness.position = { x: 12, y: 12 };
  enemy.position = { x: 13, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phase: 4 };
  state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  return { state, canoness, enemy };
}

test('The Blood of Martyrs improves hit when wounded and wound strictly below half', () => {
  const { state, canoness, enemy } = hallowedMartyrsBattle();
  const roll = (wounds: number) => {
    const battle = { ...state, models: [{ ...canoness, wounds }, enemy] };
    const pending = applyAction(battle, [], 1, { type: 'proposeShot', mode: 'melee', attacker: canoness.id, target: enemy.id, weapon: 0 }).state;
    const resolved = withRecordedMatchRandom([6, 6, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state;
    const pool = resolved.lastShot?.dicePools?.[0];
    return [pool?.hit.threshold, pool?.wound.threshold];
  };
  assert.deepEqual(roll(4), [4, 5]);
  assert.deepEqual(roll(2), [3, 5]);
  assert.deepEqual(roll(1), [3, 4]);
});

test('Through Suffering, Strength increases melee attacks, strength and damage of its wounded bearer', () => {
  const { state, canoness, enemy } = hallowedMartyrsBattle('Through Suffering, Strength');
  const pending = applyAction({ ...state, models: [{ ...canoness, wounds: 3 }, enemy] }, [], 1,
    { type: 'proposeShot', mode: 'melee', attacker: canoness.id, target: enemy.id, weapon: 0 }).state;
  const pool = withRecordedMatchRandom([6, 6, 6, 6, 6, 6, 1, 1, 1], () =>
    applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  assert.equal(pool?.hit.rolls.length, 3);
  assert.equal(pool?.wound.threshold, 3);
  assert.equal(pool?.damage?.[0].rolled, 5);
});

test('Mantle of Ophelia sets the damage of attacks allocated to the bearer to one', () => {
  const { state, canoness, enemy } = hallowedMartyrsBattle('Mantle of Ophelia');
  const battle: Snapshot = { ...state, firstPlayer: 2, active: 2 };
  battle.fightMovement = { phase: movementPhaseKey(battle), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const pending = applyAction(battle, [], 2, { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: canoness.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1, { type: 'approve' })).state;
  assert.equal(resolved.lastShot?.dicePools?.[0].damage?.[0].rolled, 1);
  assert.equal(resolved.models?.find(model => model.id === canoness.id)?.wounds, 3);
});

test('Saintly Example adds D3 Miracle Dice on the bearer’s destruction only once', () => {
  const { state, canoness } = hallowedMartyrsBattle('Saintly Example');
  const resolved = withRecordedMatchRandom([4, 4, 5, 6], () =>
    applyAction(state, [], 1, { type: 'setWounds', id: canoness.id, wounds: 0 }));
  assert.deepEqual(resolved.state.miracleDice?.[1]?.map(die => die.value), [4, 5, 6]);
  assert.match(resolved.label, /Saintly Example/);
  const updated = applyAction(resolved.state, [], 1, { type: 'setWounds', id: canoness.id, wounds: 0 }).state;
  assert.deepEqual(updated.miracleDice, resolved.state.miracleDice);
});

test('Chaplet of Sacrifice rerolls up to three dice at Command end only below Starting Strength', () => {
  const { state, canoness, enemy } = hallowedMartyrsBattle('Chaplet of Sacrifice');
  const command: Snapshot = { ...state, phase: 0, fightMovement: undefined,
    miracleDice: { 1: [{ id: 1, value: 1 }, { id: 2, value: 2 }, { id: 3, value: 3 }, { id: 4, value: 4 }] } };
  const action = { type: 'resolveChapletOfSacrifice', miracles: [1, 3, 4] } as const;
  const selection = { ...action, miracles: [...action.miracles] };
  assert.throws(() => applyAction(command, [], 1, selection));
  const full = applyAction(command, [], 1, { type: 'request' }).state;
  assert.throws(() => applyAction(full, [], 1, selection));
  const injured = { ...command, models: [{ ...canoness, wounds: 3 }, enemy] };
  const offered = snapshot.parse(applyAction(injured, [], 1, { type: 'request' }).state);
  assert.throws(() => applyAction(offered, [], 2, selection));
  assert.throws(() => applyAction(offered, [], 1, { ...selection, miracles: [1, 1] }));
  const rerolled = withRecordedMatchRandom([6, 5, 2], () => applyAction(offered, [], 1, selection)).state;
  assert.deepEqual(rerolled.miracleDice?.[1], [{ id: 1, value: 6 }, { id: 2, value: 2 }, { id: 3, value: 5 }, { id: 4, value: 2 }]);
  assert.equal(rerolled.pending?.type, 'transition');
  const cancelled = applyAction(rerolled, [], 1, { type: 'cancel' }).state;
  const requestedAgain = applyAction(cancelled, [], 1, { type: 'request' }).state;
  assert.equal(requestedAgain.pending?.type, 'transition');
  const skipped = applyAction(offered, [], 1, { ...selection, miracles: [] }).state;
  assert.deepEqual(skipped.miracleDice, offered.miracleDice);
  const absent = { ...command, models: [{ ...canoness, position: null }, enemy] };
  assert.equal(applyAction(absent, [], 1, { type: 'request' }).state.pending?.type, 'transition');
});

function bringersOfFlameBattle() {
  const rifle = { name: 'Rifle', range: 24, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const flamer = { ...rifle, name: 'Flamer', hit: null, keywords: ['Torrent'] };
  const blade = { ...rifle, name: 'Blade', range: null };
  const battleSister = { ...ravener, name: 'Battle Sister', keywords: ['ADEPTA SORORITAS', 'INFANTRY'], weapons: [rifle, flamer, blade] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Bringers of Flame'], roster: [
    { name: 'Battle Sisters', models: [battleSister] },
    { name: 'Palatine', attachedTo: 0, enhancements: ['Fire and Fury'], models: [
      { ...battleSister, name: 'Palatine', keywords: [...battleSister.keywords, 'CHARACTER', 'PALATINE'] },
    ] },
    { name: 'Canoness', enhancements: ['Iron Surplice of Saint Istalela'], models: [
      { ...battleSister, name: 'Canoness', keywords: [...battleSister.keywords, 'CHARACTER', 'CANONESS'] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, wounds: 8, toughness: 5, weapons: [rifle] }] },
  ] }).state;
  const [sister, leader, canoness, enemy] = roster.models!;
  sister.position = { x: 12, y: 12 };
  leader.position = { x: 12, y: 14 };
  canoness.position = { x: 12, y: 17 };
  enemy.position = { x: 17, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phase: 2 };
  return { state, sister, leader, canoness, enemy };
}

test('Fervent Purgation grants Assault and adds Strength only within six inches', () => {
  const { state, sister, leader, canoness, enemy } = bringersOfFlameBattle();
  const advanced: Snapshot = { ...state, advances: { '1-0': { turn: 3, roll: 3 } } };
  const profile = boardModelProfile(advanced, sister);
  assert.ok(profile?.weapons?.[0].keywords.includes('Assault'));
  assert.equal(profile?.weapons?.[2].keywords.includes('Assault'), false);
  const attack = { type: 'proposeShot', attacker: sister.id, target: enemy.id, weapon: 0 } as const;
  const roll = (battle: Snapshot) => {
    const pending = applyAction(battle, [], 1, attack).state;
    return withRecordedMatchRandom([4, 6, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0].wound.threshold;
  };
  assert.throws(() => applyAction({ ...advanced, rosterDetachments: {} }, [], 1, attack));
  assert.equal(roll(advanced), 4);
  assert.equal(roll({ ...advanced, models: [sister, leader, canoness, { ...enemy, position: { x: 21, y: 12 } }] }), 5);
});

test('Fire and Fury increases Torrent attacks and grants Sustained Hits while its bearer leads', () => {
  const { state, sister, leader, canoness, enemy } = bringersOfFlameBattle();
  const detached: Snapshot = { ...state, models: [sister, { ...leader, wounds: 0, position: null }, canoness, enemy] };
  const flame = (battle: Snapshot) => {
    const pending = applyAction(battle, [], 1, { type: 'proposeShot', attacker: sister.id, target: enemy.id, weapon: 1 }).state;
    return withRecordedMatchRandom([6, 6, 6, 6], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0].attackCounts;
  };
  assert.deepEqual(flame(state), [2]);
  assert.deepEqual(flame(detached), [1]);
  assert.ok(boardModelProfile(state, sister)?.weapons?.[0].keywords.includes('Sustained Hits 1'));
  assert.equal(boardModelProfile(detached, sister)?.weapons?.[0].keywords.includes('Sustained Hits 1'), false);
  assert.equal(boardModelProfile(state, sister)?.weapons?.[1].keywords.includes('Sustained Hits 1'), false);
});

test('Iron Surplice grants the bearer a 2+ Save and Feel No Pain 5+ in combat', () => {
  const { state, canoness, enemy, sister } = bringersOfFlameBattle();
  assert.equal(boardModelProfile(state, sister)?.save, ravener.save);
  const shooting: Snapshot = { ...state, active: 2, firstPlayer: 2 };
  const pending = applyAction(shooting, [], 2, { type: 'proposeShot', attacker: enemy.id, target: canoness.id, weapon: 0 }).state;
  const pool = withRecordedMatchRandom([6, 6, 1, 5], () => applyAction(pending, [], 1, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  assert.equal(pool?.saves[0].threshold, 2);
  assert.equal(pool?.feelNoPain[0].threshold, 5);
  assert.equal(pool?.damage[0].lost, 0);
});

test('Manual of Saint Griselda combines distinct Miracle Dice once at the start of Command', () => {
  const { state, sister, leader, canoness, enemy } = bringersOfFlameBattle();
  const army = state.armies![1]!.map(unit => unit.name === 'Canoness'
    ? { ...unit, enhancements: ['Manual of Saint Griselda'] } : unit);
  const command: Snapshot = { ...state, phase: 0, rosterSources: undefined, armies: { ...state.armies, 1: army },
    miracleDice: { 1: [{ id: 1, value: 3 }, { id: 2, value: 5 }, { id: 3, value: 2 }] }, miracleSerial: 3 };
  command.phaseOpening = movementPhaseKey(command);
  const action = { type: 'useManualOfSaintGriselda', miracles: [1, 2] } as const;
  const combine = { ...action, miracles: [...action.miracles] };
  assert.throws(() => applyAction(command, [], 2, combine));
  assert.throws(() => applyAction(command, [], 1, { ...action, miracles: [1, 1] }));
  assert.throws(() => applyAction({ ...command, phaseOpening: undefined }, [], 1, combine));
  assert.throws(() => applyAction({ ...command, models: [sister, leader, { ...canoness, position: null }, enemy] }, [], 1, combine));
  const used = snapshot.parse(applyAction(command, [], 1, combine).state);
  assert.deepEqual(used.miracleDice?.[1], [{ id: 3, value: 2 }, { id: 4, value: 6 }]);
  assert.equal(used.phaseOpening, command.phaseOpening);
  assert.throws(() => applyAction(used, [], 1, { ...action, miracles: [3] }));
});

test('Righteous Rage consumes distinct Miracle Dice and boosts only its bearer’s melee attacks', () => {
  const { state, sister, leader, canoness, enemy } = bringersOfFlameBattle();
  const army = state.armies![1]!.map(unit => unit.name === 'Canoness'
    ? { ...unit, enhancements: ['Righteous Rage'] } : unit);
  const fight: Snapshot = { ...state, phase: 4, rosterSources: undefined, armies: { ...state.armies, 1: army },
    models: [sister, leader, { ...canoness, position: { x: 17, y: 13 } }, enemy],
    miracleDice: { 1: [{ id: 1, value: 1 }, { id: 2, value: 3 }, { id: 3, value: 4 }, { id: 4, value: 5 }] } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const action = { type: 'proposeShot', mode: 'melee', attacker: canoness.id, target: enemy.id, weapon: 2, righteousRage: [1, 2, 3] } as const;
  const attack = { ...action, righteousRage: [...action.righteousRage] };
  assert.throws(() => applyAction(fight, [], 1, { ...attack, righteousRage: [1, 1] }));
  assert.throws(() => applyAction(fight, [], 1, { ...attack, righteousRage: [1, 2, 3, 4] }));
  const pending = snapshot.parse(applyAction(fight, [], 1, attack).state);
  assert.equal(pending.miracleDice?.[1]?.length, 4);
  const resolved = withRecordedMatchRandom([6, 6, 6, 6, 6, 6, 6, 6, 1, 1, 1, 1], () =>
    applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.deepEqual(resolved.miracleDice?.[1], [{ id: 4, value: 5 }]);
  assert.deepEqual(resolved.lastShot?.dicePools?.[0].attackCounts, [4]);
  assert.equal(resolved.lastShot?.dicePools?.[0].wound.threshold, 3);
  const manual = applyAction(fight, [], 1, { type: 'declareManualAttack', id: canoness.id, melee: true,
    targets: ['2-0'], righteousRage: [1, 2] }).state;
  assert.deepEqual(manual.manualAttack?.righteousRage, { bearer: canoness.id, bonus: 2 });
  assert.deepEqual(manual.miracleDice?.[1]?.map(die => die.id), [3, 4]);
});

test('Sacred Champions grants skill, movement and control to the eligible joined unit', () => {
  const rifle = { ...guard.weapons![0], hit: 4 };
  const blade = { ...rifle, name: 'Blade', range: null };
  const profile = { ...guard, keywords: ['ADEPTA SORORITAS', 'CELESTIAN', 'CELESTIAN SACRESANTS'], weapons: [rifle, blade] };
  const own = setRosterForSyntheticEnhancementFixture(initial, [], 1, { type: 'setRoster', detachments: ['Sacred Champions'], roster: [
    { name: 'Celestian Sacresants', enhancements: ['Writ of Compunction (Upgrade)'], models: [profile] },
    { name: 'Palatine', attachedTo: 0, enhancements: ['Perfervid Haste'], models: [
      { ...profile, keywords: ['ADEPTA SORORITAS', 'CHARACTER', 'PALATINE'] },
    ] },
    { name: 'Battle Sister', models: [{ ...profile, keywords: ['ADEPTA SORORITAS'] }] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [guard] }] }).state;
  const [sacresant, leader, other, enemy] = roster.models!;
  sacresant.position = { x: 12, y: 12 };
  leader.position = { x: 12, y: 13 };
  other.position = { x: 9, y: 20 };
  enemy.position = { x: 17, y: 12 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phase: 2, layout: {
    id: 'sacred', name: 'Sacred test', terrain: [], objectives: [{ name: 'Marker', marker: sacresant.position }],
  } };
  assert.deepEqual(boardModelProfile(state, leader)?.weapons?.map(weapon => weapon.hit), [3, 3]);
  assert.deepEqual(boardModelProfile(state, other)?.weapons?.map(weapon => weapon.hit), [4, 4]);
  assert.equal(movementCharacteristic(state, sacresant), guard.movement! + 1);
  assert.equal(movementCharacteristic(state, other), guard.movement);
  assert.equal(objectiveControlForState(state)[0].oc[1], 2 * (guard.oc! + 1));
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: sacresant.id, target: enemy.id, weapon: 0 }).state;
  const shot = withRecordedMatchRandom([3, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' })).state.lastShot;
  assert.equal(shot?.dicePools?.[0]?.hit.threshold, 3);
  const fallen = { ...state, models: [sacresant, { ...leader, wounds: 0, position: null }, other, enemy] };
  assert.equal(movementCharacteristic(fallen, sacresant), guard.movement);
  assert.equal(objectiveControlForState(fallen)[0].oc[1], guard.oc! + 1);
});

test('the GDC catalogue rejects two detachment selections sharing Reverend', async () => {
  const roster = [{ name: 'Battle Sisters', models: [{ ...guard, keywords: ['ADEPTA SORORITAS'] }] }];
  const conflict = await detachmentSelection(roster, ['Sacred Champions', 'Champions of Faith']);
  assert.equal(conflict.ready, false);
  assert.deepEqual(conflict.invalid, []);
  assert.match(conflict.conflicts?.[0] ?? '', /Reverend.*Champions of Faith.*Sacred Champions/);
  assert.equal((await detachmentSelection(roster, ['Sacred Champions', 'Bringers of Flame'])).ready, true);
});

function championsOfFaithBattle() {
  const blade = { ...guard.weapons![0], range: null, attacks: 1, hit: 4, strength: 5, damage: 1 };
  const profile = { ...guard, keywords: ['ADEPTA SORORITAS', 'BATTLE SISTERS SQUAD', 'CHARACTER'], weapons: [blade] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Champions of Faith'], roster: [
    { name: 'Sisters', enhancements: ['Mark of Devotion'], models: [profile] },
    { name: 'Embarked Sisters', models: [profile] },
    { name: 'Rhino', models: [{ ...profile, keywords: ['ADEPTA SORORITAS', 'TRANSPORT'] }] },
    { name: 'Allied unit', models: [guard] },
  ] }).state;
  const battle = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 8 }] }] }).state;
  const [sister, passenger, rhino, ally, enemy] = battle.models!;
  sister.position = { x: 12, y: 12 };
  rhino.position = { x: 14, y: 14 };
  ally.position = { x: 22, y: 20 };
  enemy.position = { x: 13, y: 12 };
  const state: Snapshot = { ...battle, round: 2, firstPlayer: 2, active: 1, phase: 0,
    setup: { sideWinner: 1, defender: 2, ready: [1, 2], formations: {
      1: { reserves: [], deepStrike: [], passengers: [{ unit: 1, transport: rhino.id }] },
      2: { reserves: [], deepStrike: [], passengers: [] },
    } } };
  return { state, sister, passenger, rhino, ally, enemy };
}

test('Righteous Purpose selects eligible units including passengers and expires at the next own Command', () => {
  const { state, sister, passenger, rhino, ally } = championsOfFaithBattle();
  const choose = { type: 'selectRighteousUnits', units: ['1-0', '1-1', '1-2'] } as const;
  const action = { ...choose, units: [...choose.units] };
  assert.throws(() => applyAction(state, [], 2, action));
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-0', '1-0'] }));
  assert.throws(() => applyAction(state, [], 1, { ...action, units: ['1-3'] }));
  assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, action));
  const chosen = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.throws(() => applyAction(chosen, [], 1, action));
  for (const model of [sister, passenger, rhino]) {
    assert.equal(movementCharacteristic(chosen, model), guard.movement! + 1);
    assert.equal(boardModelProfile(chosen, model)?.leadership, guard.leadership! - 1);
  }
  assert.equal(boardModelProfile(chosen, sister)?.weapons?.[0]?.hit, 3);
  assert.equal(boardModelProfile(chosen, rhino)?.weapons?.[0]?.hit, 4);
  assert.equal(movementCharacteristic(chosen, ally), guard.movement);
  assert.equal(movementCharacteristic({ ...chosen, round: 3, active: 2 }, sister), guard.movement! + 1);
  assert.equal(movementCharacteristic({ ...chosen, round: 3, active: 1 }, sister), guard.movement);
});

test('Mark of Devotion boosts the bearer’s melee Attacks and adds Damage only when Righteous', () => {
  const { state, sister, enemy } = championsOfFaithBattle();
  const attack = (battle: Snapshot, dice: number[]) => {
    const fight: Snapshot = { ...battle, phase: 4 };
    fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
    const pending = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee', attacker: sister.id, target: enemy.id, weapon: 0 }).state;
    return withRecordedMatchRandom(dice, () =>
      applyAction(pending, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0];
  };
  const base = attack(state, [6, 6, 6, 6, 1, 1]);
  assert.deepEqual(base?.attackCounts, [2]);
  assert.equal(base?.damage[0]?.rolled, 1);
  const chosen = applyAction(state, [], 1, { type: 'selectRighteousUnits', units: ['1-0'] }).state;
  const righteous = attack(chosen, [6, 6, 6, 6, 6, 6, 1, 1, 1]);
  assert.deepEqual(righteous?.attackCounts, [3]);
  assert.equal(righteous?.damage[0]?.rolled, 2);
});

test('Sanctified Amulet blocks enemy reserve placement around the living bearer', () => {
  const { state, sister, enemy } = championsOfFaithBattle();
  const army = state.armies![1]!.map((unit, index) => index === 0
    ? { ...unit, enhancements: ['Sanctified Amulet'] } : unit);
  const battle: Snapshot = { ...state, rosterSources: undefined, armies: { ...state.armies, 1: army } };
  const destination = { x: 23, y: 12 };
  assert.match(reservePlacementDenial(battle, enemy, destination, 0) ?? '', /Sanctified Amulet/);
  assert.equal(reservePlacementDenial(battle, enemy, { x: 27, y: 12 }, 0), undefined);
  sister.wounds = 0;
  assert.equal(reservePlacementDenial(battle, enemy, destination, 0), undefined);
});

test('Eyes of the Oracle grants Precision and extra CP when its unit destroys a Character', () => {
  const { state, sister, enemy } = championsOfFaithBattle();
  const army = state.armies![1]!.map((unit, index) => index === 0
    ? { ...unit, enhancements: ['Eyes of the Oracle'] } : unit);
  const battle: Snapshot = { ...state, phase: 4, rosterSources: undefined, armies: { ...state.armies, 1: army } };
  battle.fightMovement = { phase: movementPhaseKey(battle), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  enemy.wounds = 1;
  const kill = (character: boolean) => {
    enemy.keywords = character ? ['CHARACTER'] : ['INFANTRY'];
    const pending = applyAction(battle, [], 1, { type: 'proposeShot', mode: 'melee', attacker: sister.id, target: enemy.id, weapon: 0 }).state;
    return withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 2, { type: 'approve' }));
  };
  assert.ok(boardModelProfile(battle, sister)?.weapons?.[0]?.keywords.includes('Precision'));
  const result = kill(true);
  assert.equal(result.state.scores?.[1]?.cp, (state.scores?.[1]?.cp ?? 0) + 1);
  assert.match(result.label, /Eyes of the Oracle/);
  assert.equal(kill(false).state.scores?.[1]?.cp ?? 0, state.scores?.[1]?.cp ?? 0);
});

test('Triptych of Judgement ignores selected Skill and Hit modifiers independently', () => {
  const { state, sister, enemy } = championsOfFaithBattle();
  enemy.position = { x: 18, y: 12 };
  const rifle = { ...guard.weapons![0], hit: 4 };
  const own = state.armies![1]!.map((unit, index) => index === 0
    ? { ...unit, enhancements: ['Triptych of Judgement'], models: unit.models.map(model => ({ ...model, weapons: [rifle] })) } : unit);
  const opponent = state.armies![2]!.map(unit => ({ ...unit, models: unit.models.map(model => ({ ...model, rules: ['Stealth'] })) }));
  const command: Snapshot = { ...state, rosterSources: undefined, armies: { 1: own, 2: opponent },
    repairBuffs: { [sister.id]: { owner: 1, hit: 1 } } };
  const battle = { ...applyAction(command, [], 1, { type: 'selectRighteousUnits', units: ['1-0'] }).state, phase: 2 };
  const attack = { type: 'proposeShot', attacker: sister.id, target: enemy.id, weapon: 0 } as const;
  const threshold = (triptych?: ('Stealth' | 'Righteous Purpose' | 'Repair Hit bonus')[]) => {
    const declared = snapshot.parse(applyAction(battle, [], 1, { ...attack, triptych }).state);
    return withRecordedMatchRandom([6, 6, 1], () => applyAction(declared, [], 2, { type: 'approve' })).state.lastShot?.dicePools?.[0].hit.threshold;
  };
  assert.equal(threshold(), 3);
  assert.equal(threshold(['Stealth']), 2);
  assert.equal(threshold(['Righteous Purpose']), 4);
  assert.equal(threshold(['Repair Hit bonus']), 4);
  assert.equal(threshold(['Stealth', 'Righteous Purpose', 'Repair Hit bonus']), 4);
  assert.throws(() => applyAction({ ...battle, rosterDetachments: {} }, [], 1, { ...attack, triptych: ['Stealth'] }));
  const external = applyAction(battle, [], 1, { type: 'declareManualAttack', id: sister.id, targets: ['2-0'], triptych: ['Stealth'] });
  assert.deepEqual(snapshot.parse(external.state).manualAttack?.triptych, ['Stealth']);
});

function armyOfFaithBattle(enhancement: string) {
  const blade = { name: 'Blade', range: null, attacks: 2, hit: 3, strength: 4, ap: 0, damage: 1, count: 1, keywords: [] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Army of Faith'], roster: [
    { name: 'Canoness', enhancements: [enhancement], models: [
      { ...ravener, name: 'Canoness', keywords: ['ADEPTA SORORITAS', 'CANONESS', 'CHARACTER'], rules: ['Acts of Faith'], weapons: [blade] },
    ] },
  ] }).state;
  const roster = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Enemy', models: [{ ...guard, count: 2, wounds: 1, weapons: [{ ...blade, attacks: 1 }] }] },
  ] }).state;
  const [bearer, enemy, second] = roster.models!;
  bearer.position = { x: 12, y: 12 };
  enemy.position = { x: 13, y: 12 };
  second.position = { x: 13, y: 13 };
  const state: Snapshot = { ...roster, firstPlayer: 1, phase: 4 };
  state.fightMovement = { phase: movementPhaseKey(state), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  return { state, bearer, enemy };
}

test('Blade of Saint Ellynor grants Precision and one Miracle Die even after multiple kills', () => {
  const { state, bearer, enemy } = armyOfFaithBattle('Blade of Saint Ellynor');
  const weapon = boardModelProfile(state, bearer)?.weapons?.[0];
  assert.equal(weapon?.strength, 5);
  assert.equal(weapon?.ap, -1);
  assert.ok(weapon?.keywords.includes('Precision'));
  const pending = applyAction(state, [], 1, { type: 'proposeShot', mode: 'melee', attacker: bearer.id, target: enemy.id, weapon: 0 }).state;
  const resolved = withRecordedMatchRandom([6, 6, 6, 6, 1, 1, 4], () => applyAction(pending, [], 2, { type: 'approve' }));
  assert.equal(resolved.state.lastShot?.destroyed?.length, 2);
  assert.deepEqual(resolved.state.miracleDice?.[1]?.map(die => die.value), [4]);
  assert.match(resolved.label, /Blade of Saint Ellynor/);
});

test('Litanies of Faith grants a Miracle Die when its bearer passes Leadership at Command opening', () => {
  const { state, bearer } = armyOfFaithBattle('Litanies of Faith');
  const closing: Snapshot = { ...state, firstPlayer: 2, active: 2, pending: { type: 'transition', approvals: [2], reaction: null } };
  const enter = (battle: Snapshot, dice: number[]) =>
    withRecordedMatchRandom(dice, () => applyAction(battle, [], 1, { type: 'approve' }));
  const passed = enter(closing, [4, 3, 5, 5]);
  assert.equal(passed.state.phase, 0);
  assert.equal(passed.state.active, 1);
  assert.deepEqual(passed.state.miracleDice?.[1]?.map(die => die.value), [4, 5]);
  assert.match(passed.label, /Litanies of Faith/);
  assert.deepEqual(enter(closing, [4, 1, 1]).state.miracleDice?.[1]?.map(die => die.value), [4]);
  bearer.position = null;
  assert.doesNotMatch(enter(closing, [4, 3, 5]).label, /Litanies of Faith/);
});

test('Triptych of the Macharian Crusade saves on a substituted one but not a rolled one', () => {
  const { state, bearer, enemy } = armyOfFaithBattle('Triptych of the Macharian Crusade');
  const fight: Snapshot = { ...state, firstPlayer: 2, active: 2, miracleDice: { 1: [{ id: 1, value: 1 }] } };
  fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } };
  const pending = applyAction(fight, [], 2, { type: 'proposeShot', mode: 'melee', attacker: enemy.id, target: bearer.id, weapon: 0 }).state;
  const resolve = (substitute: boolean) => withRecordedMatchRandom([6, 6, 1], () => applyAction(pending, [], 1,
    { type: 'approve', miracleSave: substitute ? { die: 1, unit: '1-0' } : undefined })).state;
  const faith = resolve(true);
  assert.equal(faith.lastShot?.dicePools?.[0]?.saves?.[0]?.final, 1);
  assert.equal(faith.lastShot?.dicePools?.[0]?.saves?.[0]?.saved, true);
  assert.deepEqual(faith.miracleDice?.[1], []);
  assert.equal(resolve(false).lastShot?.dicePools?.[0]?.saves?.[0]?.saved, false);
  const declared = applyAction(fight, [], 2, { type: 'declareManualAttack', id: enemy.id, melee: true, targets: ['1-0'] }).state;
  const saved = applyAction(declared, [], 1, { type: 'useManualAttackMiracle', id: bearer.id, roll: 'save', die: 1 }).state;
  assert.equal(snapshot.parse(saved).manualAttack?.miracles?.[0].automaticSave, true);
});

test('Sacred Rites allows two Acts of Faith per unit and phase', () => {
  const { state, bearer } = armyOfFaithBattle('Litanies of Faith');
  const pool = [{ id: 1, value: 2 }, { id: 2, value: 3 }, { id: 3, value: 4 }];
  const battle: Snapshot = { ...state, miracleDice: { 1: pool } };
  const declare = { type: 'declareManualAttack', id: bearer.id, melee: true, targets: ['2-0'] } as const;
  const use = { type: 'useManualAttackMiracle', id: bearer.id, die: 1, roll: 'hit' } as const;
  const run = (snapshot: Snapshot) => applyAction(snapshot, [], 1, { ...declare, targets: [...declare.targets] }).state;
  const active = run(battle);
  const one = applyAction(active, [], 1, use).state;
  const two = applyAction(one, [], 1, { ...use, die: 2, roll: 'wound' }).state;
  assert.deepEqual(two.miracleDice?.[1], [pool[2]]);
  assert.throws(() => applyAction(two, [], 1, { ...use, die: 3, roll: 'damage' }));
  const ordinary = applyAction(run({ ...battle, rosterDetachments: {} }), [], 1, use).state;
  assert.throws(() => applyAction(ordinary, [], 1, { ...use, die: 2, roll: 'wound' }));
});

test('Divine Aspect forces Battle-shock within 12 inches and rewards only a failed test', () => {
  const { state, bearer, enemy } = armyOfFaithBattle('Divine Aspect');
  const movement: Snapshot = { ...state, phase: 1, fightMovement: undefined };
  const action = { type: 'useMoraleAbility', id: bearer.id, rule: 'Divine Aspect', target: '2-0' } as const;
  const failed = withRecordedMatchRandom([1, 1, 4], () => applyAction(movement, [], 1, action));
  assert.deepEqual(failed.state.miracleDice?.[1]?.map(die => die.value), [4]);
  assert.ok(failed.state.models?.find(model => model.id === enemy.id)?.battleShocked);
  assert.throws(() => applyAction(failed.state, [], 1, action));
  const passed = withRecordedMatchRandom([6, 6], () => applyAction(movement, [], 1, action)).state;
  assert.equal(passed.miracleDice?.[1], undefined);
  const prompted = snapshot.parse(applyAction(movement, [], 1, { ...action, external: true }).state);
  assert.equal(prompted.forcedMoraleWindow?.tests[0]?.miracleOnFailure, 1);
  const resolved = withRecordedMatchRandom([5], () =>
    applyAction(prompted, [], 2, { type: 'resolveForcedMorale', dice: [1, 1] })).state;
  assert.deepEqual(resolved.miracleDice?.[1]?.map(die => die.value), [5]);
  assert.equal(resolved.forcedMoraleWindow, undefined);
  assert.throws(() => applyAction(state, [], 1, action));
  const far = { ...movement, models: movement.models!.map(model => model.owner === 2
    ? { ...model, position: { x: 28, y: 12 } } : model) };
  assert.throws(() => applyAction(far, [], 1, action));
});

function chorusBattle(enhancement?: 'Symphonic Payload (Upgrade)' | 'Clarion of Urgency') {
  const exorcist = enhancement === 'Symphonic Payload (Upgrade)';
  const name = exorcist ? 'Exorcist' : 'Canoness with Jump Pack';
  const profile = { ...guard, name, keywords: exorcist ? ['ADEPTA SORORITAS', 'VEHICLE', 'EXORCIST'] :
    ['ADEPTA SORORITAS', 'INFANTRY', 'FLY', 'CANONESS', 'JUMP PACK', 'CHARACTER'],
    weapons: [{ ...guard.weapons![0], name: 'Launcher', attacks: '2D6' as const, range: 36, strength: 9 }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Chorus of Condemnation'], roster: [
    { name, models: [profile], enhancements: enhancement ? [enhancement] : [] },
  ] }).state;
  const battle = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Enemy', models: [{ ...guard, wounds: 50 }] }] }).state;
  const [source, enemy] = battle.models!;
  source.position = { x: 12, y: 12 };
  enemy.position = { x: 20, y: 12 };
  const state: Snapshot = { ...battle, round: 2, firstPlayer: 1, phase: 2 };
  return { state, source, enemy };
}

test('Condemnatory Psalms marks a visible unit once in Shooting and adds three inches of detection', () => {
  const { state, source, enemy } = chorusBattle();
  const action = { type: 'markForTimedEffect', id: source.id, rule: 'Condemnatory Psalms', target: '2-0', visible: true } as const;
  const marked = snapshot.parse(applyAction(state, [], 1, action).state);
  assert.equal(increasedDetectionRange(state, 1, enemy), 0);
  assert.equal(increasedDetectionRange(marked, 1, enemy), 3);
  assert.throws(() => applyAction(marked, [], 1, action));
  assert.throws(() => applyAction({ ...state, phase: 1 }, [], 1, action));
  assert.throws(() => applyAction({ ...state, rosterDetachments: {} }, [], 1, action));
  assert.throws(() => applyAction({ ...state, models: [source, { ...enemy, position: { x: 27, y: 12 } }] }, [], 1, action));
});

test('Symphonic Payload rerolls the full attack count when the Exorcist chooses to use it', () => {
  const { state, source, enemy } = chorusBattle('Symphonic Payload (Upgrade)');
  const pending = applyAction(state, [], 1, { type: 'proposeShot', attacker: source.id, target: enemy.id, weapon: 0 }).state;
  const offered = withEvaluationSeed(290, () => applyAction(pending, [], 2, { type: 'approve' })).state;
  assert.equal(offered.attackRollWindow?.rule, 'Symphonic Payload');
  assert.equal(offered.attackRollWindow?.stage, 'attacks');
  const rerolled = withEvaluationSeed(290, () => applyAction(offered, [], 1,
    { type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })).state;
  assert.deepEqual(rerolled.lastShot?.dicePools?.[0]?.attackDice?.[0].rerolls.map(die => die.source), ['Symphonic Payload', 'Symphonic Payload']);
  const passed = withEvaluationSeed(290, () => applyAction(offered, [], 1,
    { type: 'resolveAttackRoll', choice: 'keep' })).state;
  assert.deepEqual(passed.lastShot?.dicePools?.[0]?.attackDice?.[0].rerolls, []);
});

test('Clarion of Urgency returns its unengaged bearer to Strategic Reserves at the end of the opponent’s Fight', () => {
  const { state, source } = chorusBattle('Clarion of Urgency');
  const fight: Snapshot = { ...state, active: 2, phase: 4, pending: { type: 'transition', endTurn: true, approvals: [], reaction: null },
    setup: { sideWinner: 1, defender: 1, ready: [1, 2], formations: {
      1: { reserves: [], deepStrike: [], passengers: [] }, 2: { reserves: [], deepStrike: [], passengers: [] },
    } } };
  const action = { type: 'returnToReserves', id: source.id, mode: 'reserve', source: { kind: 'datasheet', rule: 'Clarion of Urgency' } } as const;
  assert.throws(() => applyAction({ ...fight, active: 1 }, [], 1, action));
  assert.throws(() => applyAction(fight, [], 1, { ...action, mode: 'deepStrike' }));
  const returned = applyAction(fight, [], 1, action).state;
  assert.equal(returned.models?.[0]?.position, null);
  assert.deepEqual(returned.setup?.formations?.[1].reserves, [0]);
});

test('Tripwires reacts to actual Charge completion, not to ending a charge without movement', () => {
  const scout = { ...guard, keywords: ['Astra Militarum', 'Infantry', 'Officer', 'Character'] };
  const enemyProfile = { ...guard, name: 'Moving enemy' };
  const defender = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Recon Element'], roster: [
    { name: 'Recon Officer', models: [scout], enhancements: ['Tripwires'] },
  ] }).state;
  const both = applyAction(defender, [], 2, { type: 'setRoster', roster: [
    { name: 'Moving enemy', models: [enemyProfile] },
  ] }).state;
  both.models![0].position = { x: 20, y: 19 };
  const enemy = both.models![1];
  enemy.position = { x: 27, y: 19 };
  const state = { ...both, firstPlayer: 2 as const, active: 2 as const, round: 2, phase: 3 as const,
    phaseOpening: '2:2:3', lastMovement: { phase: '2:2:1', units: ['2-0'], serial: 1 },
    layout: { id: 'tripwires', name: 'Empty board', objectives: [], terrain: [] } };
  const rolled = withRecordedMatchRandom([6, 6], () => applyAction(state, [], 2,
    { type: 'rollCharge', id: enemy.id, targets: ['1-0'] })).state;
  const move = withRecordedMatchRandom([4], () => applyAction(rolled, [], 2,
    { type: 'moveUnit', id: enemy.id, position: { x: 20 + (scout.footprint!.shape === 'round' ? scout.footprint!.diameter : 40)/25.4, y: 19 } }));
  assert.match(move.label, /Tripwires .*D6: 4/);
  assert.equal(move.state.tripwires?.['2-0'], battleTurnIndex(move.state) + 1);
  const skipped = applyAction({ ...rolled, lastMovement: undefined }, [], 2, { type: 'finishCharge', id: enemy.id });
  assert.doesNotMatch(skipped.label, /Tripwires/);
  assert.equal(skipped.state.tripwires?.['2-0'], undefined);
});

test('Final Day Darting Attacks can select a live army reserve unit, with the ordinary phase and CP limits', () => {
  const ally = { ...guard, name: 'Gargoyles', keywords: ['Tyranids', 'Vanguard Invader', 'Infantry'], rules: ['Deep Strike'] };
  const army = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Final Day'],
    roster: [{ name: ally.name, models: [ally] }, { name: ally.name, models: [ally] }] }).state;
  army.models![1].position = { x: 18, y: 15 };
  const plan: Snapshot = { ...army, firstPlayer: 1, active: 1, round: 2, phase: 2, phaseOpening: '2:1:2',
    setup: { sideWinner: 1, defender: 1, ready: [1, 2],
      formations: { 1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] } } },
    startingReserves: ['1-0'], scores: { 1: { primary: 0, secondary: 0, cp: 2 } } };
  const card = { type: 'useRosterStratagem' as const, rule: 'Darting Attacks' as const, units: ['1-0'] };
  const decline = (s: Snapshot) => applyAction(s, [], 1, { type: 'declineOpeningRosterStratagem', rule: 'Psi Surge' }).state;
  const chosen = applyAction(decline(plan), [], 1, card).state;
  assert.equal(chosen.scores?.[1]?.cp, 1);
  assert.equal(chosen.models?.[0]?.position, null);
  assert.equal(chosen.rosterStratagemEffects?.['Combat after movement retreatShoot:1-0'], '2:1:2');
  assert.throws(() => applyAction(chosen, [], 1, { ...card, units: ['1-1'] }), /цели|стратагем/i);
  const chargePhase = decline({ ...chosen, phase: 3, phaseOpening: '2:1:3' });
  assert.equal(applyAction(chargePhase, [], 1, card).state.scores?.[1]?.cp, 0);
  const dead = { ...plan, models: plan.models!.map((model, i) => i === 0 ? { ...model, wounds: 0 } : model) };
  assert.throws(() => applyAction(decline(dead), [], 1, card), /цели|стратагем/i);
});

test('Nexus of Devotion grants protection to the attached unit and surviving Iconward (Core 19.04)', () => {
  for (const [name,threshold] of [['Acolyte Hybrids with Autopistols',5],['Hybrid Metamorphs',4]] as const) {
    const cult = { ...guard, name, keywords: ['GENESTEALER CULTS', 'INFANTRY', name.startsWith('Hybrid') ? 'HYBRID METAMORPHS' : 'ACOLYTE HYBRIDS'] };
    const icon = { ...cult, name: 'Acolyte Iconward', sourceUnit: 'Acolyte Iconward', keywords: ['GENESTEALER CULTS', 'CHARACTER', 'ACOLYTE ICONWARD'] };
    const state = applyAction(initial, [], 1, { type:'setRoster', detachments:['Host of Ascension'], roster:[{name,models:[cult,icon]}]}).state;
    const [body,leader] = state.models!;
    assert.equal(feelNoPainThreshold(state,body),threshold);
    assert.equal(feelNoPainThreshold(state,leader),threshold);
    leader.wounds=0;
    assert.equal(feelNoPainThreshold(state,body),undefined);
    leader.wounds=leader.maxWounds;body.wounds=0;
    assert.equal(feelNoPainThreshold(state,leader),5);
  }
});

test('Locus Bodyguard protects other attached characters, not itself or non-characters, and Xenocreed stacks by best threshold', () => {
  const body = {...guard,name:'Acolyte Hybrid',keywords:['GENESTEALER CULTS','INFANTRY','ACOLYTE HYBRIDS']};
  const character = (name:string)=>({...body,name,sourceUnit:name,keywords:['GENESTEALER CULTS','CHARACTER',name.toUpperCase()]});
  const state = applyAction(initial,[],1,{type:'setRoster',detachments:['Host of Ascension'],roster:[{name:'Acolyte Hybrids with Autopistols',models:[body,character('Primus'),character('Locus')]}]}).state;
  const [a,p,l] = state.models!;
  assert.equal(feelNoPainThreshold(state,p),4);
  assert.equal(feelNoPainThreshold(state,l),undefined);
  assert.equal(feelNoPainThreshold(state,a),undefined);
  state.rosterDetachments={1:['Xenocreed Congregation']};
  assert.equal(feelNoPainThreshold(state,p),3);
  state.rosterDetachments={1:['Host of Ascension']};
  l.wounds=0;assert.equal(feelNoPainThreshold(state,p),undefined);
  l.wounds=l.maxWounds;a.wounds=0;assert.equal(feelNoPainThreshold(state,p),4);
});

test('A Perfect Ambush projects effective weapons until the next own Fight without stacking or leaking to other units', () => {
  const cult = { ...guard, name: 'Magus', keywords: ['Genestealer Cults', 'Infantry', 'Character', 'Magus'],
    weapons: [guard.weapons![0], { ...guard.weapons![0], name: 'Force stave', range: null },
      { ...guard.weapons![0], name: 'Existing sustained weapon', keywords: ['Sustained Hits 2', 'Ignores Cover'] }] };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Host of Ascension'], roster: [
    { name: cult.name, models: [cult], enhancements: ['A Chink In Their Armour'] },
    { name: cult.name, models: [cult] },
  ] }).state;
  const [unit, control] = roster.models!;
  const during: Snapshot = { ...roster, firstPlayer: 1, active: 1, round: 3, phase: 2,
    arrivals: { '1-0': { round: 2, active: 2, method: 'reserve', rapid: true } } };
  const profiles = (state: Snapshot, model = unit) => boardModelProfile(state, model)!.weapons!.map(weapon => weapon.keywords);
  const affected = [['Sustained Hits 1', 'Ignores Cover', 'Lethal Hits'], ['Sustained Hits 1', 'Ignores Cover'],
    ['Sustained Hits 2', 'Ignores Cover', 'Lethal Hits']];
  const base = [[], [], ['Sustained Hits 2', 'Ignores Cover']];
  assert.deepEqual(profiles(during), affected);
  assert.equal(supportsAutomaticMelee(boardModelProfile(during, unit)!.weapons![1]), true);
  assert.deepEqual(profiles({ ...during, phase: 4 }), affected);
  assert.deepEqual(profiles(during, control), base);
  assert.deepEqual(profiles({ ...during, active: 2 }), base);
  assert.deepEqual(profiles({ ...during, arrivals: { '1-0': { round: 3, active: 1, method: 'transport' } } }), base);
});

test('GSC Sudden Assault and Twisted Science project each living attached source to all members, also after loss of original bodyguards', () => {
  const body={...guard,name:'Acolyte Hybrid',keywords:['GENESTEALER CULTS','INFANTRY','ACOLYTE HYBRIDS'],
    weapons:[guard.weapons![0],{...guard.weapons![0],range:null}]};
  const char=(name:string)=>({...body,name,sourceUnit:name,keywords:['GENESTEALER CULTS','CHARACTER',name.toUpperCase()]});
  const locus={...char('Locus'),rules:['Fights First','Sudden Assault']};
  const bio={...char('Biophagus'),rules:['Twisted Science']};
  const state=applyAction(initial,[],1,{type:'setRoster',detachments:['Host of Ascension'],roster:[
    {name:'Acolyte Hybrids with Autopistols',models:[body,char('Primus'),locus]},
    {name:'Acolyte Hybrids with Autopistols',models:[body,char('Primus'),bio]},
    {name:'Locus',models:[{...locus,sourceUnit:undefined}]},
    {name:'Biophagus',models:[{...bio,sourceUnit:undefined}]}
  ]}).state;
  const [a,p,l,b,q,c,soloL,soloB]=state.models!;
  const first=(m:typeof a)=>hasModelRule(boardModelProfile(state,m)!, 'Fights First');
  const lethal=(m:typeof a,melee=true)=>boardModelProfile(state,m)!.weapons!.find(w=>(w.range===null)===melee)!.keywords.includes('Lethal Hits');
  assert.equal(first(a),true);assert.equal(first(p),true);assert.equal(first(l),true);
  assert.equal(first(b),false);assert.equal(first(soloL),true);
  assert.equal(lethal(b),true);assert.equal(lethal(q),true);assert.equal(lethal(c),true);
  assert.equal(lethal(c,false),false);assert.equal(lethal(a),false);assert.equal(lethal(soloB),false);
  a.wounds=0;b.wounds=0;assert.equal(first(p),true);assert.equal(lethal(q),true);assert.equal(lethal(c),true);
  l.wounds=0;c.wounds=0;assert.equal(first(p),false);assert.equal(lethal(q),false);
});

test('December Cult Demagogue grants full hit rerolls to originally attached models, not a standalone or dead Primus', async () => {
  const {gscCultDemagogueApplies, choosesMultipleRerolls} = await import('@techlab/protocol');
  const body={...guard,name:'Acolyte Hybrid',keywords:['GENESTEALER CULTS','INFANTRY','ACOLYTE HYBRIDS'],
    weapons:[{...guard.weapons![0],name:'Autopistol'}]};
  const primus={...body,name:'Primus',sourceUnit:'Primus',keywords:['GENESTEALER CULTS','CHARACTER','PRIMUS'],rules:['Cult Demagogue']};
  const state=applyAction(initial,[],1,{type:'setRoster',detachments:['Host of Ascension'],roster:[
    {name:'Acolyte Hybrids with Autopistols',models:[body,primus]}, {name:'Primus',models:[{...primus,sourceUnit:undefined}]},
    {name:'Acolyte Hybrids with Autopistols',models:[body]}
  ]}).state;
  const [a,p,solo,other]=state.models!;
  assert.equal(gscCultDemagogueApplies(state,a),true);assert.equal(gscCultDemagogueApplies(state,p),true);
  assert.equal(gscCultDemagogueApplies(state,solo),false);assert.equal(gscCultDemagogueApplies(state,other),false);
  assert.ok(boardModelProfile(state,a)!.rules!.includes('Cult Demagogue (Hit re-rolls)'));
  assert.equal(choosesMultipleRerolls('Cult Demagogue'),true);
  a.wounds=0;assert.equal(gscCultDemagogueApplies(state,p),true);
  p.wounds=0;a.wounds=a.maxWounds;assert.equal(gscCultDemagogueApplies(state,a),false);
  assert.equal(boardModelProfile(state,a)!.rules?.includes('Cult Demagogue (Hit re-rolls)')??false,false);
});
