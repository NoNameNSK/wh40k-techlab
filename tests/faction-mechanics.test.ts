import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeBondsmanGrant, armyFactionKeyword, bondsmanOptions, canChargeAfterAdvance, canGainExtraCp, commandCpEnhancementOptions, factionWarlordOptions, freeChargeRerollRule, initial,
  leaderAdvanceReroll, moraleAbilityOptions, normalizeKeyword, objectiveControlForState, repairOptions, replay, rosterFactionOptions, transportSeats, unitRangedAssault, votannUnitDoctrine, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { armyReference } from '../apps/server/army-reference.ts';
import { normalizeRoster, prepareRoster } from '../apps/server/roster.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

test('Da Boss grants a living Ork Warlord one additional CP at each battle-round opening', () => {
  const roster = normalizeRoster({ armyData: { boss: {
    name: 'Warboss', warlord: true, keywords: ['ORKS', 'CHARACTER'], abilities: { boss: { name: 'Da Boss' } },
    models: { models: { boss: { name: 'Warboss', number: 1, base: { shape: 'round', w: 40, h: 40 } } } },
    modelProfiles: { Warboss: { m: 6, w: 6, oc: 1 } },
  } } });
  assert.ok(roster[0].models[0].keywords.some(keyword => normalizeKeyword(keyword) === 'warlord'));

  const setup = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const missingWarlord = { ...setup, models: setup.models?.map(model => ({
    ...model, keywords: model.keywords?.filter(keyword => normalizeKeyword(keyword) !== 'warlord'),
  })) };
  const [candidate] = factionWarlordOptions(missingWarlord, 1);
  assert.ok(candidate);
  assert.throws(() => applyAction(missingWarlord, [], 2, { type: 'selectFactionWarlord', id: candidate.id }));
  const selected = applyAction(missingWarlord, [], 1, { type: 'selectFactionWarlord', id: candidate.id }).state;
  assert.deepEqual(factionWarlordOptions(selected, 1), []);
  const start: Snapshot = { ...setup, firstPlayer: 2, active: 2, preBattle: { next: 1, passes: 1 } };
  const opening = applyAction(start, [], 1, { type: 'passPreBattle' });
  assert.equal(opening.state.scores?.[1]?.cp, 2);
  assert.equal(opening.state.scores?.[2]?.cp, 1);
  assert.match(opening.label, /Da Boss.*Warboss/);

  const nextTurn = (state: Snapshot) => applyAction({
    ...state, phase: 4, pending: { type: 'transition', endTurn: true, approvals: [2], reaction: null },
  }, [], 1, { type: 'approve' });
  const ownTurn = nextTurn(opening.state);
  assert.equal(ownTurn.state.scores?.[1]?.cp, 3);
  assert.doesNotMatch(ownTurn.label, /Da Boss/);
  const nextRound = nextTurn(ownTurn.state);
  assert.equal(nextRound.state.round, 2);
  assert.equal(nextRound.state.scores?.[1]?.cp, 5);
  assert.match(nextRound.label, /Da Boss.*Warboss/);

  const deadBoss = { ...ownTurn.state, models: ownTurn.state.models?.map(model => ({ ...model, wounds: 0 })) };
  assert.equal(nextTurn(deadBoss).state.scores?.[1]?.cp, 4);
});

test('Transhuman Strategist shares the Warlord timing and additional CP limit', () => {
  const roster = normalizeRoster({ armyData: { marshal: {
    name: 'Marshal', warlord: true, keywords: ['ADEPTUS ASTARTES', 'BLACK TEMPLARS', 'CHARACTER'],
    abilities: { strategist: { name: 'Transhuman Strategist' } },
    models: { models: { marshal: { name: 'Marshal', number: 1, base: { shape: 'round', w: 40, h: 40 } } } },
    modelProfiles: { Marshal: { m: 6, w: 5, oc: 1 } },
  } } });
  const setup = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const start: Snapshot = { ...setup, firstPlayer: 1, active: 1, preBattle: { next: 2, passes: 1 } };
  const opening = applyAction(start, [], 2, { type: 'passPreBattle' });
  assert.match(opening.label, /Transhuman Strategist.*Marshal/);
  assert.equal(opening.state.extraCpTurn?.[1], 3);
  const capped = applyAction({ ...start, extraCpTurn: { 1: 3 } }, [], 2, { type: 'passPreBattle' });
  assert.equal(capped.state.scores?.[1]?.cp, 1);
});

test('Strategic Commander is loaded from GDC and shares the battle-round CP limit', async () => {
  const roster = await prepareRoster({ units: { lord: {
    name: 'Lord of Contagion', warlord: true,
    models: { models: { lord: { name: 'Lord of Contagion', number: 1 } } },
  } } });
  const setup = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const start: Snapshot = { ...setup, firstPlayer: 1, active: 1, preBattle: { next: 2, passes: 1 } };
  const opening = applyAction(start, [], 2, { type: 'passPreBattle' });
  assert.match(opening.label, /Strategic Commander.*Lord of Contagion/);
  assert.equal(canGainExtraCp({ ...opening.state, active: 2 }, 1), false);
  assert.equal(canGainExtraCp({ ...opening.state, round: 2, active: 2 }, 1), true);
});

test('Curse of the Wulfen boosts OC near friendly Space Wolves characters and doubles transport seats', () => {
  const profile = { count: 1, movement: 6, wounds: 4, oc: 2, footprint: { shape: 'round' as const, diameter: 40 } };
  const roster = [
    { name: 'Wulfen', models: [{ ...profile, name: 'Wulfen', keywords: ['SPACE WOLVES', 'WULFEN', 'INFANTRY'], rules: ['Curse of the Wulfen'] }] },
    { name: 'Wulfen Dreadnought', models: [{ ...profile, name: 'Wulfen Dreadnought', keywords: ['SPACE WOLVES', 'WULFEN', 'VEHICLE'], rules: ['Curse of the Wulfen'] }] },
    { name: 'Wolf Priest', models: [{ ...profile, name: 'Wolf Priest', keywords: ['SPACE WOLVES', 'CHARACTER', 'INFANTRY'] }] },
  ];
  const setup = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const state: Snapshot = { ...setup, layout: {
    id: 'wulfen', name: 'Wulfen test', terrain: [], objectives: [{ name: 'Marker', marker: { x: 10, y: 10 } }],
  }, models: setup.models?.map((model, index) => ({ ...model, position: { x: [10, 12, 20][index], y: 10 } })) };
  const oc = (value: Snapshot) => objectiveControlForState(value)[0];
  assert.equal(oc(state).contributing.length, 2);
  assert.equal(oc(state).controller, 1);
  assert.equal(oc(state).oc[1], 8);
  const normalCharacter = { ...state, models: state.models?.map((model, index) =>
    index === 2 ? { ...model, name: 'Battle Leader' } : model) };
  assert.equal(oc(normalCharacter).oc[1], 4);
  const shocked = { ...state, models: state.models?.map((model, index) => ({ ...model, battleShocked: index === 0 })) };
  assert.equal(oc(shocked).oc[1], 5);
  assert.equal(transportSeats(undefined, 'Wulfen', 'Wulfen', ['WULFEN']), 2);
  assert.equal(transportSeats(undefined, 'Gretchin', 'Gretchin', []), .5);
});

test('Veteran Recruits prohibits the three ordinary Astartes squads in Deathwatch rosters', () => {
  const unit = (name: string, keywords: string[]) => ({ name, models: [{
    name, count: 1, movement: 6, wounds: 2, oc: 1, keywords,
    footprint: { shape: 'round' as const, diameter: 32 },
  }] });
  const veterans = unit('Deathwatch Veterans', ['ADEPTUS ASTARTES', 'DEATHWATCH']);
  for (const name of ['Scout Squad', 'Terminator Squad', 'Terminator Assault Squad']) {
    const forbidden = unit(name, ['ADEPTUS ASTARTES', 'INFANTRY']);
    assert.throws(() => applyAction(initial, [], 1, {
      type: 'setRoster', roster: [veterans, forbidden], armyFaction: 'Deathwatch',
    }), /Veteran Recruits/);
    const generic = applyAction(initial, [], 1, { type: 'setRoster', roster: [veterans, forbidden], armyFaction: 'Adeptus Astartes' });
    assert.throws(() => applyAction(generic.state, [], 1, {
      type: 'setRosterDetachments', detachments: ['Black Spear Task Force'],
    }), /Veteran Recruits/);
    assert.doesNotThrow(() => applyAction(initial, [], 1, {
      type: 'setRoster', roster: [forbidden], armyFaction: 'Adeptus Astartes',
    }));
  }
  assert.doesNotThrow(() => applyAction(initial, [], 1, {
    type: 'setRoster', roster: [veterans, unit('Deathwatch Terminator Squad', ['ADEPTUS ASTARTES', 'DEATHWATCH'])],
    armyFaction: 'Deathwatch',
  }));
});

test('Pacts of Decay, Excess and Sorcery cannot promote the subsidiary keywords to Army Faction', () => {
  for (const [faction, subsidiary] of [
    ['Death Guard', 'Plague Legions'],
    ['Emperor’s Children', 'Legions of Excess'],
    ['Thousand Sons', 'Scintillating Legions'],
  ] as const) {
    const roster = [{ name: 'Unit', models: [{
      name: 'Unit', count: 1, movement: 6, wounds: 2, oc: 1, keywords: [faction, subsidiary],
      footprint: { shape: 'round' as const, diameter: 32 },
    }] }];
    assert.deepEqual(rosterFactionOptions(roster), [faction]);
    assert.equal(armyFactionKeyword.safeParse(subsidiary).success, false);
    assert.equal(applyAction(initial, [], 1, { type: 'setRoster', roster, armyFaction: faction }).state.armyFactions?.[1], faction);
  }
});

test('Freeblades and Dreadblades enforce allegiance, model slots and Warlord/enhancement restrictions during import', () => {
  const unit = (name: string, keywords: string[], count = 1) => ({ name, models: [{
    name, count, movement: 8, wounds: 12, oc: 3, keywords,
    footprint: { shape: 'round' as const, diameter: 100 },
  }] });
  for (const [rule, allegiance, faction, alliedFaction, smallKeyword] of [
    ['Freeblades', 'IMPERIUM', 'Astra Militarum', 'Imperial Knights', 'ARMIGER'],
    ['Dreadblades', 'CHAOS', 'Heretic Astartes', 'Chaos Knights', 'WAR DOG'],
  ] as const) {
    const host = unit('Host squad', [faction, allegiance]);
    const titanic = unit('Large knight', [alliedFaction, allegiance, 'TITANIC', 'CHARACTER']);
    const small = (count: number) => unit('Small knight', [alliedFaction, allegiance, smallKeyword], count);
    const add = (...allies: (ReturnType<typeof unit> & { enhancements?: string[] })[]) =>
      applyAction(initial, [], 1, { type: 'setRoster', roster: [host, ...allies], armyFaction: faction });
    assert.doesNotThrow(() => add(titanic));
    assert.doesNotThrow(() => add(small(3)));
    assert.throws(() => add(small(4)), new RegExp(rule));
    assert.throws(() => add(titanic, small(1)), new RegExp(rule));
    assert.throws(() => add(titanic, titanic), new RegExp(rule));
    assert.throws(() => add(unit('Unknown class', [alliedFaction, allegiance])), new RegExp(rule));
    assert.throws(() => add(unit('Warlord', [alliedFaction, allegiance, 'TITANIC', 'WARLORD'])), new RegExp(rule));
    assert.throws(() => add({ ...titanic, enhancements: ['Enhancement'] }), new RegExp(rule));
    assert.throws(() => add(titanic, unit('Xenos', ['Tyranids'])), new RegExp(rule));
    assert.doesNotThrow(() => applyAction(initial, [], 1, {
      type: 'setRoster', roster: [titanic, small(3)], armyFaction: alliedFaction,
    }));
  }
});

test('Assigned Agents enforces allegiance at import and published limits before deployment', () => {
  const unit = (name: string, keywords: string[]) => ({ name, points: 75, models: [{
    name, count: 1, movement: 6, wounds: 4, oc: 1, keywords,
    footprint: { shape: 'round' as const, diameter: 32 },
  }] });
  const host = unit('Host squad', ['ASTRA MILITARUM', 'IMPERIUM']);
  const ally = (name: string, category: string) => unit(name, ['AGENTS OF THE IMPERIUM', 'IMPERIUM', category]);
  const first = ally('Agent 1', 'CHARACTER');
  const second = ally('Agent 2', 'CHARACTER');
  const declare = (pointLimit: number, ...allies: ReturnType<typeof unit>[]) => {
    const { state } = applyAction(initial, [], 1, {
      type: 'setRoster', roster: [host, ...allies], armyFaction: 'Astra Militarum',
    });
    return applyAction({
      ...state, setup: { sideWinner: 1, defender: 1, ready: [] },
    }, [], 1, { type: 'declareFormation', formation: { pointLimit, reserves: [], passengers: [] } });
  };
  assert.throws(() => applyAction(initial, [], 1, {
    type: 'setRoster', roster: [unit('Xenos', ['TYRANIDS']), first], armyFaction: 'Tyranids',
  }), /Assigned Agents.*IMPERIUM/);
  assert.doesNotThrow(() => declare(1000, first));
  assert.throws(() => declare(1000, first, second), /Assigned Agents.*CHARACTER 1/);
  assert.doesNotThrow(() => declare(2000, first, second));
  assert.throws(() => declare(2000, ally('Retinue 1', 'RETINUE'), ally('Retinue 2', 'RETINUE'), ally('Retinue 3', 'RETINUE')),
    /Assigned Agents.*RETINUE 2/);
  assert.throws(() => declare(2000, ally('Requisition 1', 'REQUISITIONED'), ally('Requisition 2', 'REQUISITIONED')),
    /Assigned Agents.*REQUISITIONED 1/);
  assert.doesNotThrow(() => declare(3000, ally('Requisition 1', 'REQUISITIONED'), ally('Requisition 2', 'REQUISITIONED')));
  for (const [format, retinue, characters, requisitioned] of [[1000, 1, 1, 1], [2000, 2, 2, 1], [3000, 3, 3, 2]]) {
    for (const [category, slots] of [['RETINUE', retinue], ['CHARACTER', characters], ['REQUISITIONED', requisitioned]] as const) {
      const candidates = Array.from({ length: slots + 1 }, (_, index) => ally(category + ' ' + (index + 1), category));
      assert.doesNotThrow(() => declare(format, ...candidates.slice(0, slots)));
      assert.throws(() => declare(format, ...candidates), new RegExp('Assigned Agents.*' + category + ' ' + slots));
    }
  }
  const transport = ally('Allied Dedicated Transport', 'DEDICATED TRANSPORT');
  const ready = applyAction(applyAction(initial, [], 1, {
    type: 'setRoster', armyFaction: 'Astra Militarum', roster: [host, first, {
      ...transport, models: [{ ...transport.models[0], transport: { capacity: 6, accepts: ['AGENTS OF THE IMPERIUM'] } }],
    }],
  }).state, [], 2, { type: 'setRoster', armyFaction: 'Imperial Knights',
    roster: [unit('Knight opponent', ['IMPERIAL KNIGHTS', 'TITANIC'])] }).state;
  const setup: Snapshot = { ...ready, setup: { sideWinner: 1, defender: 1, ready: [] },
    chivalricOaths: { 2: { deed: 'tally', quality: 'valour' } } };
  const finished = (passengers: { unit: number; transport: string }[]) => applyAction(applyAction(setup, [], 1, {
    type: 'declareFormation', formation: { pointLimit: 2000, reserves: [], passengers },
  }).state, [], 2, { type: 'declareFormation', formation: { pointLimit: 2000, reserves: [], passengers: [] } });
  assert.match(finished([]).label, /Dedicated Transport/);
  assert.equal(finished([]).state.models?.find(model => model.id === '1-2-0-0')?.wounds, 0);
  // The transport is lost in Declare Battle Formations, before the first battle round.
  assert.deepEqual(finished([]).state.chivalricOaths?.[2]?.destroyed ?? {}, {});
  assert.equal(finished([{ unit: 1, transport: '1-2-0-0' }]).state.models?.find(model => model.id === '1-2-0-0')?.wounds, 4);
});

test('Daemonic Pact and Corsairs validate allied requirements and points at formation', () => {
  const unit = (name: string, keywords: string[], points = 75) => ({ name, points, models: [{
    name, count: 1, movement: 6, wounds: 4, oc: 1, keywords,
    footprint: { shape: 'round' as const, diameter: 32 },
  }] });
  type Unit = ReturnType<typeof unit> & { enhancements?: string[] };
  const roster = (faction: 'Heretic Astartes' | 'Drukhari' | 'World Eaters', ...allies: Unit[]) =>
    applyAction(initial, [], 1, { type: 'setRoster', roster: [unit('Host', [faction]), ...allies], armyFaction: faction }).state;
  const formation = (state: Snapshot, pointLimit: number) => applyAction({
    ...state, setup: { sideWinner: 1, defender: 1, ready: [] },
  }, [], 1, { type: 'declareFormation', formation: { pointLimit, reserves: [], passengers: [] } });
  const daemon = unit('Bloodthirster', ['LEGIONES DAEMONICA', 'KHORNE'], 300);
  const battleline = unit('Bloodletters', ['LEGIONES DAEMONICA', 'KHORNE', 'BATTLELINE'], 110);
  const wrongGod = unit('Daemonettes', ['LEGIONES DAEMONICA', 'SLAANESH', 'BATTLELINE']);
  assert.throws(() => roster('World Eaters', daemon, battleline), /Daemonic Pact.*Heretic Astartes/);
  assert.throws(() => roster('Heretic Astartes', daemon, wrongGod), /Daemonic Pact.*KHORNE/);
  assert.throws(() => roster('Heretic Astartes', { ...daemon, enhancements: ['Enhancement'] }, battleline), /Daemonic Pact.*Enhancement/);
  assert.throws(() => formation(roster('Heretic Astartes', daemon, battleline), 1000), /Daemonic Pact.*250/);
  assert.doesNotThrow(() => formation(roster('Heretic Astartes', daemon, battleline), 2000));
  const harlequin = unit('Harlequins', ['HARLEQUINS'], 225);
  const corsair = unit('Corsairs', ['ASURYANI', 'ANHRATHE'], 100);
  assert.throws(() => roster('Drukhari', { ...harlequin, enhancements: ['Enhancement'] }), /Corsairs.*Enhancement/);
  assert.throws(() => formation(roster('Drukhari', harlequin, corsair), 1000), /Corsairs.*250/);
  assert.doesNotThrow(() => formation(roster('Drukhari', harlequin, corsair), 2000));
  for (const [format, cap] of [[1000, 250], [2000, 500], [3000, 750]]) {
    const daemonsAt = (total: number) => roster('Heretic Astartes', { ...daemon, points: total - battleline.points }, battleline);
    const corsairsAt = (total: number) => roster('Drukhari', harlequin, { ...corsair, points: total - harlequin.points });
    assert.doesNotThrow(() => formation(daemonsAt(cap), format));
    assert.doesNotThrow(() => formation(corsairsAt(cap), format));
    assert.throws(() => formation(daemonsAt(cap + 1), format), new RegExp('Daemonic Pact.*' + cap));
    assert.throws(() => formation(corsairsAt(cap + 1), format), new RegExp('Corsairs.*' + cap));
  }
});

test('Cults of the Dark Gods replaces faction keywords and applies a combined cult points limit', async () => {
  const unit = (name: string, faction: string, points = 150) => ({ name, points, models: [{
    name, count: 1, movement: 6, wounds: 2, oc: 1, keywords: [faction, 'INFANTRY', 'CHAOS'],
    footprint: { shape: 'round' as const, diameter: 32 },
  }] });
  const roster = [
    unit('Legionaries', 'HERETIC ASTARTES'), unit('Khorne Berzerkers', 'WORLD EATERS'),
    unit('Rubric Marines', 'THOUSAND SONS'), unit('Plague Marines', 'DEATH GUARD'), unit('Noise Marines', "EMPEROR'S CHILDREN"),
  ];
  const imported = applyAction(initial, [], 1, { type: 'setRoster', roster, armyFaction: 'Heretic Astartes' }).state;
  for (const cult of imported.armies?.[1]?.slice(1) ?? []) {
    assert.deepEqual(cult.models[0].keywords, ['INFANTRY', 'CHAOS', 'HERETIC ASTARTES']);
  }
  assert.equal(imported.armies?.[1]?.length, 5);
  const army = await armyReference(imported.armies?.[1], [], imported.armyFactions?.[1]);
  assert.equal(army.factions[0]?.name, 'Heretic Astartes');
  assert.ok(army.profiles.some(profile => profile.unit === 'Noise Marines' && profile.abilities?.length));
  const state: Snapshot = { ...imported, setup: { sideWinner: 1, defender: 1, ready: [] } };
  const formation = (pointLimit: number) =>
    applyAction(state, [], 1, { type: 'declareFormation', formation: { pointLimit, reserves: [], passengers: [] } });
  assert.throws(() => formation(2000), /Cults of the Dark Gods.*500/);
  assert.doesNotThrow(() => formation(3000));
  for (const [format, cap] of [[1000, 250], [2000, 500], [3000, 750]]) {
    const alliesAt = (total: number): Snapshot => ({
      ...applyAction(initial, [], 1, {
        type: 'setRoster', roster: [roster[0], { ...roster[1], points: total - roster[2].points }, roster[2]],
        armyFaction: 'Heretic Astartes',
      }).state,
      setup: state.setup,
    });
    const parameters = { type: 'declareFormation' as const, formation: { pointLimit: format, reserves: [], passengers: [] } };
    assert.doesNotThrow(() => applyAction(alliesAt(cap), [], 1, parameters));
    assert.throws(() => applyAction(alliesAt(cap + 1), [], 1, parameters), new RegExp('Cults of the Dark Gods.*' + cap));
  }
  assert.throws(() => applyAction(initial, [], 1, {
    type: 'setRoster', roster: [roster[0], unit('Eightbound', 'WORLD EATERS')], armyFaction: 'Heretic Astartes',
  }), /Cults of the Dark Gods.*Eightbound/);
});

test('Guardian Drone protects the unit while its bearer lives and Shield Drone adds bearer wounds', async () => {
  const roster = await prepareRoster({ armyData: { strike: {
    name: 'Strike Team',
    keywords: ['T’AU EMPIRE', 'INFANTRY'],
    models: { models: { leader: {
      name: 'Fire Warrior Shas’ui', number: 1, base: { shape: 'round', w: 25, h: 25 },
      weapons: [{ name: 'Guardian Drone', number: 1 }, { name: 'Shield Drone', number: 1 }, { name: 'Gun Drone', number: 1 }],
    }, warrior: { name: 'Fire Warrior', number: 1, base: { shape: 'round', w: 25, h: 25 } } } },
    modelProfiles: {
      'Fire Warrior Shas’ui': { m: 6, w: 2, oc: 1, t: 3, sv: 4, ld: 7 },
      'Fire Warrior': { m: 6, w: 2, oc: 1, t: 3, sv: 4, ld: 7 },
    },
  } } });
  assert.equal(roster[0].models[0].guardianDrone, true);
  assert.equal(roster[0].models[0].shieldDrones, 1);
  assert.ok(!roster[0].models[0].unresolvedWeapons?.length);
  assert.deepEqual(roster[0].models[0].weapons?.[0], {
    name: 'Gun Drone (Twin pulse carbine)', count: 1, range: 20, attacks: 2,
    hit: 5, strength: 5, ap: 0, damage: 1, keywords: ['Assault', 'Twin-linked'],
  });
  const gun = { name: 'Test gun', count: 1, range: 24, attacks: 24, hit: null, strength: 3, ap: 0, damage: 1, keywords: ['TORRENT'] };
  const attacker = { name: 'Enemy', models: [{ ...roster[0].models[1], name: 'Enemy', keywords: ['INFANTRY'], weapons: [gun] }] };
  const defender = applyAction(initial, [], 2, { type: 'setRoster', roster }).state;
  const ready = applyAction(defender, [], 1, { type: 'setRoster', roster: [attacker] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, phase: 2, models: ready.models?.map(model => ({
    ...model, position: { x: model.owner === 1 ? 12 : 20, y: model.id === '2-0-1-0' ? 26 : 25 },
  })) };
  const bearer = state.models!.find(model => model.id === '2-0-0-0')!;
  assert.equal(roster[0].models[0].wounds, 1);
  assert.equal(bearer.wounds, 2);
  assert.equal(bearer.maxWounds, 2);
  const shoot = (input: Snapshot) => withEvaluationSeed(63, () => {
    const proposal = applyAction(input, [], 1, {
      type: 'proposeShot', attacker: '1-0-0-0', target: '2-0-1-0', weapon: 0,
    }).state;
    return applyAction(proposal, [], 2, { type: 'approve' }).state.lastShot!;
  });
  const guarded = shoot(state);
  assert.ok(guarded.woundRolls.includes(4));
  assert.equal(guarded.saveRolls.length, guarded.woundRolls.filter(roll => roll >= 5).length);
  const unguarded = shoot({ ...state, models: state.models?.map(model =>
    model.id === bearer.id ? { ...model, wounds: 0 } : model) });
  assert.equal(unguarded.saveRolls.length, unguarded.woundRolls.filter(roll => roll >= 4).length);
});

test('Marker Drone and Missile Drone import from the equipped Broadside wargear', async () => {
  const roster = await prepareRoster({ armyData: { broadside: {
    name: 'Broadside Battlesuits',
    keywords: ['T’AU EMPIRE', 'VEHICLE'],
    models: { models: { broadside: {
      name: 'Broadside Shas’ui', number: 1, base: { shape: 'round', w: 60, h: 60 },
      weapons: [{ name: 'Marker Drone', number: 1 }, { name: 'Missile Drone', number: 1 }],
    } } },
    modelProfiles: { 'Broadside Shas’ui': { m: 5, w: 8, oc: 2, t: 6, sv: 2, ld: 7 } },
  } } });
  const [model] = roster[0].models;
  assert.equal(model.markerDrone, true);
  assert.ok(!model.unresolvedWeapons?.length);
  assert.deepEqual(model.weapons?.[0], {
    name: 'Missile Drone (Missile pod)', count: 1, range: 30, attacks: 2,
    hit: 5, strength: 7, ap: -1, damage: 2, keywords: [],
  });
  const enemy = { name: 'Enemy', models: [{ ...model, name: 'Enemy', keywords: ['INFANTRY'], rules: [] }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const match = applyAction(own, [], 2, { type: 'setRoster', roster: [enemy] }).state;
  const state: Snapshot = {
    ...match, firstPlayer: 1, phase: 2, phaseOpening: '1:1:2', advances: { '1-0': { turn: 3, roll: 2 } },
    models: match.models?.map(token => ({ ...token, position: { x: token.owner === 1 ? 10 : 28, y: 20 } })),
  };
  const select = { type: 'setTauObserver' as const, id: '1-0-0-0', observe: true };
  assert.throws(() => applyAction({ ...state, armyFactions: { 1: 'Adeptus Astartes' } }, [], 1, select), /Observer/);
  const chosen = applyAction(state, [], 1, select).state;
  const mark = { type: 'markTauSpotted' as const, id: '1-0-0-0', target: '2-0', visible: true as const };
  const building = [{ x: 17, y: 12 }, { x: 20, y: 12 }, { x: 20, y: 28 }, { x: 17, y: 28 }];
  const obscured: Snapshot = { ...chosen, layout: {
    id: 'obscured', name: 'Obscuring test', objectives: [],
    terrainAreas: [building],
    terrain: [{ name: 'Ruin', category: 'dense', height: 4, polygon: building, platforms: [] }],
  } };
  assert.throws(() => applyAction(obscured, [], 1, mark), /видимую цель/);
  const spotted = applyAction(chosen, [], 1, mark).state.tauGuidance?.spots['2-0'];
  assert.equal(spotted?.markerlight, true);
});

test('Prioritised Efficiency accrues Yield before choosing a doctrine and updates at the owner Command boundary', () => {
  const unit = (name: string) => ({ name, models: [{
    name, count: 1, movement: 6, wounds: 4, oc: 2, keywords: ['LEAGUES OF VOTANN'],
    footprint: { shape: 'round' as const, diameter: 32 },
  }] });
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [unit('Home'), unit('Flank'), unit('Center')] }).state;
  const both = applyAction(first, [], 2, { type: 'setRoster', roster: [unit('Rival')] }).state;
  const rectangle = (x1: number, x2: number) =>
    [{ x: x1, y: 0 }, { x: x2, y: 0 }, { x: x2, y: 44 }, { x: x1, y: 44 }];
  const state: Snapshot = {
    ...both, firstPlayer: 1, phase: 0, setup: { sideWinner: 1, defender: 1, ready: [] },
    layout: {
      id: 'yield', name: 'Yield test', terrain: [],
      zones: { defender: rectangle(0, 12), attacker: rectangle(48, 60) },
      objectives: [8, 20, 36, 52].map((x, index) => ({ name: 'Objective ' + index, marker: { x, y: 20 } })),
    },
    models: both.models?.map((model, index) => ({ ...model, position: { x: [8, 20, 36, 52][index], y: 20 } })),
  };
  const closeCommand = (input: Snapshot, active: 1 | 2) => applyAction({
    ...input, phase: 0, active, pending: { type: 'transition', approvals: [active], reaction: null },
  }, [], active === 1 ? 2 : 1, { type: 'approve' });
  assert.equal(votannUnitDoctrine(state, '1-0-0-0'), 'Hostile Acquisition');
  const opening = closeCommand(state, 1);
  assert.deepEqual(opening.state.yieldPoints, { 1: 1, 2: 1 });
  assert.match(opening.label, /Prioritised Efficiency.*Hostile Acquisition/);
  const second = closeCommand({ ...opening.state, round: 2, yieldPoints: { 1: 3, 2: 1 } }, 1);
  assert.deepEqual(second.state.yieldPoints, { 1: 7, 2: 2 });
  assert.equal(votannUnitDoctrine(second.state, '1-0-0-0'), 'Fortify Takeover');
  const afterSpend: Snapshot = { ...second.state, yieldPoints: { 1: 4, 2: 2 } };
  assert.equal(votannUnitDoctrine(afterSpend, '1-0-0-0'), 'Fortify Takeover');
  assert.equal(votannUnitDoctrine(closeCommand(afterSpend, 2).state, '1-0-0-0'), 'Fortify Takeover');
  assert.equal(votannUnitDoctrine({ ...afterSpend, armyFactions: { 1: 'Adeptus Astartes' } }, '1-0-0-0'), undefined);
});

test('Bondsman reads the full set of GDC duties and limits each grant to one eligible Armiger', async () => {
  const knights = await prepareRoster([
    'Cerastus Knight Acheron', 'Cerastus Knight Atrapos', 'Cerastus Knight Castigator', 'Cerastus Knight Lancer',
    'Knight Crusader', 'Knight Defender', 'Knight Errant', 'Knight Gallant', 'Knight Paladin', 'Knight Preceptor',
    'Knight Warden', 'Questoris Knight Magaera', 'Questoris Knight Styrix',
    'Armiger Helverin', 'Armiger Warglaive',
  ].map(name => ({ name, models: [{
    name, count: 1, movement: 8, wounds: 20, oc: 3,
    keywords: ['IMPERIAL KNIGHTS', name.startsWith('Armiger') ? 'ARMIGER' : 'TITANIC'],
    footprint: { shape: 'round' as const, diameter: 80 },
  }] })));
  const imported = applyAction(initial, [], 1, { type: 'setRoster', roster: knights }).state;
  const state: Snapshot = { ...imported, firstPlayer: 1, models: imported.models?.map(model => ({
    ...model, position: { x: 20, y: 20 },
  })) };
  const owners = state.models!.slice(0, 13);
  const [armiger, spare] = state.models!.slice(13);
  assert.equal(new Set(owners.map(model => bondsmanOptions(state, 1, model.id)?.rule).filter(Boolean)).size, 13);
  const use = (name: string) => {
    const source = owners.find(model => model.unit === name)!;
    return applyAction(state, [], 1, { type: 'assignBondsman', id: source.id, target: armiger.id });
  };
  const lancer = use('Cerastus Knight Lancer');
  assert.match(lancer.label, /Lancer’s Duty.*Bondsman.*Armiger/);
  const recorded = replay.parse(JSON.parse(JSON.stringify({
    format: 1, initial: state, events: [{ version: 1, actor: 1, label: lancer.label, after: lancer.state, voided: false }],
  })));
  assert.equal(activeBondsmanGrant(recorded.events[0].after, armiger.id)?.rule, 'Lancer’s Duty');
  const rollback = applyAction(lancer.state, recorded.events, 2, { type: 'rollback', target: 1 });
  assert.equal(rollback.voidFrom, 1);
  assert.equal(activeBondsmanGrant(recorded.initial, armiger.id), undefined);
  assert.equal(canChargeAfterAdvance(lancer.state, 1, [armiger]), true);
  assert.equal(canChargeAfterAdvance(lancer.state, 1, [spare]), false);
  assert.equal(activeBondsmanGrant({ ...lancer.state, active: 2 }, armiger.id)?.rule, 'Lancer’s Duty');
  assert.equal(activeBondsmanGrant({ ...lancer.state, round: 2 }, armiger.id), undefined);
  const errant = use('Knight Errant').state;
  assert.equal(leaderAdvanceReroll(errant, armiger.id.split('-').slice(0, 2).join('-')), 'Errant’s Duty');
  assert.equal(unitRangedAssault(errant, armiger), true);
  const gallant = use('Knight Gallant').state;
  assert.equal(freeChargeRerollRule(gallant, 1, armiger.id), 'Gallant’s Duty');
  for (const source of owners.filter(model => model.unit !== 'Knight Gallant')) {
    assert.throws(() => applyAction(gallant, [], 1, { type: 'assignBondsman', id: source.id, target: armiger.id }));
  }
});

test('Bondsman uses the selected duty and quarry during ordinary Armiger attacks', () => {
  const gun = { name: 'Test gun', count: 1, range: 36, attacks: 20, hit: 4, strength: 4, ap: 0, damage: 2, keywords: [] };
  const unit = (name: string, keywords: string[], rules?: string[]) => ({ name, models: [{
    name, count: 1, movement: 8, wounds: 100, oc: 3, keywords, rules, toughness: 5, save: 5, leadership: 7,
    footprint: { shape: 'round' as const, diameter: 40 }, weapons: [gun, { ...gun, name: 'Test blade', range: null }],
  }] });
  const attack = (duty?: string, defending = false, melee = false) => {
    const knights = applyAction(initial, [], 1, { type: 'setRoster', roster: [
      unit('Source', ['IMPERIAL KNIGHTS', 'TITANIC'], duty ? [duty] : []),
      unit('Armiger', ['IMPERIAL KNIGHTS', 'ARMIGER']),
    ] }).state;
    const both = applyAction(knights, [], 2, { type: 'setRoster', roster: [unit('Enemy', ['TITANIC'])] }).state;
    const state: Snapshot = { ...both, firstPlayer: 1, models: both.models?.map((model, index) => ({
      ...model, position: { x: [9, 14, melee ? 16 : 29][index], y: 20 },
    })) };
    const ready = duty ? applyAction(state, [], 1, { type: 'assignBondsman', id: '1-0-0-0', target: '1-1-0-0' }).state : state;
    const fought = withEvaluationSeed(63, () => {
      const shooter = defending ? 2 : 1;
      const proposal = applyAction({ ...ready, active: shooter, phase: melee ? 4 : 2, smokescreenUnits: { '2-0': '1:1:2' },
        huntedUnits: { '1-0-0-0': { rule: 'Exemplar of the Code', target: '2-0' } },
        charges: melee ? { '1-1': { phase: '1:1:3', target: '2-0', dice: [3, 4], successful: true, moved: true } } : undefined,
        fightMovement: melee ? { phase: '1:1:4', pileIn: { passes: [1, 2], moved: [] }, consolidate: { passes: [], moved: [] } } : undefined,
      }, [], shooter, { type: 'proposeShot', attacker: defending ? '2-0-0-0' : '1-1-0-0',
        target: defending ? '1-1-0-0' : '2-0-0-0', mode: melee ? 'melee' : undefined, weapon: melee ? 1 : 0 }).state;
      return applyAction(proposal, [], defending ? 1 : 2, { type: 'approve' }).state.lastShot!.dicePools![0];
    });
    return fought;
  };
  const baseline = attack();
  assert.equal(baseline.hit.threshold, 5);
  assert.equal(baseline.wound.threshold, 5);
  assert.equal(baseline.saves[0].threshold, 5);
  assert.equal(attack('Crusader’s Duty').hit.threshold, 4);
  assert.ok(attack('Paladin’s Duty').automaticWounds > 0);
  const warden = attack('Warden’s Duty');
  assert.ok(warden.extraHits > 0);
  assert.equal(warden.hit.threshold, 4);
  assert.equal(warden.saves[0].threshold, 5);
  const castigator = attack('Castigator’s Duty');
  assert.ok(castigator.extraHits > 0);
  assert.equal(castigator.saves[0].ap, -1);
  const magaera = attack('Magaera’s Duty');
  assert.equal(magaera.wound.threshold, 4);
  assert.equal(magaera.saves[0].ap, -1);
  const atrapos = attack('Atrapos’ Duty');
  assert.ok(atrapos.hitRerolls.some(die => die.source === 'Atrapos’ Duty'));
  assert.ok(atrapos.woundRerolls.some(die => die.source === 'Atrapos’ Duty'));
  assert.ok(attack('Mentor').woundRerolls.some(die => die.source === 'Mentor'));
  const ordinaryDamage = attack(undefined, true).damage;
  const reducedDamage = attack('Defender’s Duty', true).damage;
  assert.ok(ordinaryDamage.length > 0 && ordinaryDamage.every(damage => damage.rolled === 2));
  assert.equal(reducedDamage.length, ordinaryDamage.length);
  assert.ok(reducedDamage.every(damage => damage.rolled === 1));
  assert.ok(attack('Gallant’s Duty', false, true).hitRerolls.some(die => die.source === 'Gallant’s Duty'));
  assert.equal(attack(undefined, false, true).wound.threshold, 5);
  assert.equal(attack('Paladin’s Duty', false, true).wound.threshold, 4);
});

test('Cult Ambush starts Resurgence and Battle Focus pools at the correct battle size', () => {
  const unit = { name: 'Neophyte Hybrids', models: [{
    name: 'Neophyte Hybrid', count: 10, movement: 6, wounds: 1, oc: 1, keywords: ['GENESTEALER CULTS'],
    footprint: { shape: 'round' as const, diameter: 25 },
  }] };
  const cult = applyAction(initial, [], 1, { type: 'setRoster', roster: [unit] }).state;
  const eldar = { name: 'Guardians', models: [{
    ...unit.models[0], name: 'Guardian', keywords: ['ASURYANI'], rules: ['Battle Focus'],
  }] };
  const compiled = applyAction(cult, [], 2, { type: 'setRoster', roster: [eldar] }).state;
  const scenario = (pointLimit: number): Snapshot => ({
    ...compiled, firstPlayer: 1, preBattle: { next: 2, passes: 1 },
    setup: { sideWinner: 1, defender: 1, ready: [], formations: {
      1: { reserves: [], passengers: [] },
      2: { pointLimit, reserves: [], passengers: [] },
    } },
  });
  for (const [size, resurgence, battleFocus] of [[1000, 6, 2], [2000, 10, 4], [3000, 14, 6]]) {
    const opening = applyAction(scenario(size), [], 2, { type: 'passPreBattle' });
    assert.equal(opening.state.cultAmbush?.points[1], resurgence);
    assert.match(opening.label, new RegExp(resurgence + ' Resurgence'));
    assert.equal(opening.state.battleFocus?.[2]?.tokens, battleFocus);
  }
  const guest = { ...scenario(2000), armyFactions: { 1: 'Astra Militarum' as const } };
  assert.equal(applyAction(guest, [], 2, { type: 'passPreBattle' }).state.cultAmbush, undefined);
});

test('Fight-opening Battle-shock enhancements share bearer timing, penalties and target validation', () => {
  const profile = (name: string, keywords: string[]) => ({
    name, count: 1, movement: 6, wounds: 5, oc: 2, leadership: 7, keywords,
    footprint: { shape: 'round' as const, diameter: 25 },
  });
  for (const [rule, detachment, model, keywords, affected] of [
    ['Nightmare’s Master', 'Traitoris Lance', 'Knight', ['CHAOS KNIGHTS', 'CHARACTER'], ['2-0']],
    ['Face of Death', 'Death Lord’s Chosen', 'Lord', ['DEATH GUARD', 'TERMINATOR', 'CHARACTER'], ['2-0', '2-1']],
    ['Eldritch Nightmare', 'Annihilation Legion', 'Destroyer', ['NECRONS', 'DESTROYER CULT', 'CHARACTER'], ['2-0']],
    ['Howlmaw', 'Saga of the Great Wolf', 'Wolf Priest', ['SPACE WOLVES', 'CHARACTER'], ['2-0', '2-1']],
  ] as const) {
    const source = { name: model, enhancements: [rule], models: [profile(model, [...keywords]), profile('Escort', ['INFANTRY'])] };
    const enemy = { name: 'Enemy', models: [profile('Enemy', ['INFANTRY'])] };
    const left = applyAction(initial, [], 1, { type: 'setRoster', roster: [source], detachments: [detachment] }).state;
    const both = applyAction(left, [], 2, { type: 'setRoster', roster: [enemy, enemy] }).state;
    const state: Snapshot = { ...both, firstPlayer: 1, phase: 4, phaseOpening: '1:1:4', models: both.models?.map((entry, i) => ({
      ...entry, position: { x: [20, 25, 21.8, 26.8][i], y: 20 },
    })) };
    const options = (input: Snapshot, id = '1-0-0-0') => moraleAbilityOptions(input, 1, id).find(entry => entry.rule === rule);
    assert.equal(options({ ...state, phaseOpening: undefined }), undefined);
    assert.equal(options({ ...state, rosterDetachments: { 1: ['Other detachment'] } }), undefined);
    assert.equal(options(state, '1-0-1-0'), undefined);
    assert.deepEqual(options(state)?.targets.flatMap(target => target.units), [...affected]);
    const optional = rule === 'Howlmaw';
    if (optional) {
      const waived = applyAction(state, [], 1, { type: 'useMoraleAbility', id: '1-0-0-0', rule, target: 'skip' }).state;
      assert.equal(options(waived), undefined);
      assert.equal(waived.battleShockResults, undefined);
    }
    const resolved = withEvaluationSeed(63, () => applyAction(state, [], 1, {
      type: 'useMoraleAbility', id: '1-0-0-0', rule, target: optional ? '2-1' : 'all',
    }));
    assert.match(resolved.label, new RegExp(rule));
    assert.deepEqual(resolved.state.battleShockResults?.map(test => test.unit), optional ? ['2-1'] : [...affected]);
    assert.ok(resolved.state.battleShockResults?.every(test => test.penalty === Number(optional)));
    assert.equal(options(resolved.state), undefined);
  }
});

test('Command CP enhancements share the roll, count their own bonuses and respect the additional CP cap', () => {
  const model = (name: string, keywords: string[], count = 1) => ({
    name, count, movement: 6, wounds: 5, oc: 2, leadership: 7, keywords,
    footprint: { shape: 'round' as const, diameter: 25 },
  });
  const home = [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 12, y: 44 }, { x: 0, y: 44 }];
  const hostile = home.map(point => ({ ...point, x: point.x + 48 }));
  for (const [rule, detachment, keywords, bonus, minimum] of [
    ['Eater of Dread', 'Dread Talons', ['HERETIC ASTARTES', 'CHARACTER'], 2, 5],
    ['Wyredjinn', 'Cult of the Arkifane', ['HERETIC ASTARTES', 'CHARACTER'], 1, 4],
    ['Echoes of Ulthanesh', 'Windrider Host', ['ASURYANI', 'CHARACTER', 'MOUNTED'], 2, 5],
  ] as const) {
    const source = { name: 'Bearer', enhancements: [rule], models: [model('Bearer', [...keywords])] };
    const enemy = { name: 'Enemy', models: [model('Enemy', ['INFANTRY'], 2)] };
    const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [source], detachments: [detachment] }).state;
    const both = applyAction(own, [], 2, { type: 'setRoster', roster: [enemy, enemy] }).state;
    const state: Snapshot = {
      ...both, firstPlayer: 1, preBattle: { next: 2, passes: 1 }, setup: { sideWinner: 1, defender: 1, ready: [] },
      layout: { id: 'cp-bonus', name: 'CP test', terrain: [], zones: { defender: home, attacker: hostile },
        objectives: [{ name: 'Marker', marker: { x: 55, y: 20 } }] },
      models: both.models?.map((entry, index) => ({ ...entry, position: { x: index ? 32 + index : 55, y: 20 },
        battleShocked: index > 0 })),
    };
    assert.equal(commandCpEnhancementOptions(state, 1)[0]?.bonus, bonus);
    const opening = (input: Snapshot) => withEvaluationSeed(63, () => applyAction(input, [], 2, { type: 'passPreBattle' }));
    const awarded = opening(state);
    const roll = Number(/D6: ([1-6])/.exec(awarded.label)?.[1]);
    assert.match(awarded.label, new RegExp(rule + ' · Bearer · D6:'));
    assert.equal(awarded.state.scores?.[1]?.cp, 1 + Number(roll + bonus >= minimum));
    assert.equal(opening({ ...state, extraCpTurn: { 1: 3 } }).state.scores?.[1]?.cp, 1);
    const offboard = { ...state, models: state.models?.map(entry => entry.owner === 1 ? { ...entry, position: null } : entry) };
    assert.equal(commandCpEnhancementOptions(offboard, 1).length, 0);
    assert.equal(commandCpEnhancementOptions({ ...state, rosterDetachments: { 1: ['Other'] } }, 1).length, 0);
    if (rule === 'Wyredjinn') {
      const damned = { ...state, models: state.models?.map(entry => entry.owner === 1
        ? { ...entry, keywords: [...entry.keywords ?? [], 'DAMNED'] } : entry) };
      assert.equal(commandCpEnhancementOptions(damned, 1).length, 0);
    }
    if (rule === 'Echoes of Ulthanesh') {
      for (const [x, modifier] of [[10, 0], [30, 1]]) {
        const moved = { ...state, models: state.models?.map(entry => entry.owner === 1
          ? { ...entry, position: { x, y: 20 } } : entry) };
        assert.equal(commandCpEnhancementOptions(moved, 1)[0]?.bonus, modifier);
      }
    }
  }
});

test('Repair enhancements share timing, target eligibility, restoration caps and one use per turn', () => {
  const model = (name: string, keywords: string[], rules?: string[]) => ({
    name, count: 1, movement: 6, wounds: 12, oc: 2, keywords, rules,
    footprint: { shape: 'round' as const, diameter: 25 },
  });
  for (const [rule, detachment, faction] of [
    ['Biomechanical Mutation', 'Warpforged Cabal', 'THOUSAND SONS'],
    ['Bearer of the Iron Chalice', 'Valourstrike Lance', 'IMPERIAL KNIGHTS'],
    ['Signature Restoration', 'Brandfast Oathband', 'LEAGUES OF VOTANN'],
  ] as const) {
    const forge = rule === 'Signature Restoration';
    const chalice = rule === 'Bearer of the Iron Chalice';
    const source = { name: 'Medic', enhancements: [rule], models: [
      model('Medic', [faction, 'CHARACTER', ...(forge ? ['IRON-MASTER'] : [])], forge ? ['Forgewrought Expertise'] : undefined),
      ...(forge ? [model('Ironkin Assistant', [faction])] : []),
    ] };
    const unit = (name: string) => ({ name, models: [model(name, [faction, 'VEHICLE'])] });
    const ready = applyAction(initial, [], 1, {
      type: 'setRoster', roster: [source, unit('Target'), unit('Distant')], detachments: [detachment],
    }).state;
    const turn: Snapshot = { ...ready, firstPlayer: 1, phase: chalice || forge ? 1 : 0,
      pending: chalice || forge ? { type: 'transition', approvals: [1], reaction: null } : null,
      chivalricOaths: chalice ? { 1: { deed: 'realm', quality: 'valour', honoured: true } } : undefined,
      models: ready.models?.map(token => ({
        ...token, position: { x: token.unit === 'Distant' ? 47 : token.unit === 'Target' ? 23 : 20, y: 20 },
        wounds: token.unit === 'Medic' ? 12 : 4,
      })),
    };
    const sourceId = '1-0-0-0';
    const target = '1-1-0-0';
    const far = '1-2-0-0';
    assert.ok(repairOptions(turn, 1, sourceId)?.targets.has(target));
    assert.ok(!repairOptions(turn, 1, sourceId)?.targets.has(far));
    assert.throws(() => applyAction(turn, [], 1, { type: 'repairModel', id: sourceId, target: far }));
    const action = { type: 'repairModel' as const, id: sourceId, target };
    const repaired = withEvaluationSeed(63, () => applyAction(turn, [], 1, action));
    const wounded = repaired.state.models!.find(token => token.id === target)!;
    assert.match(repaired.label, new RegExp(rule));
    assert.equal(wounded.wounds, forge ? 8 : chalice ? 7 : 4 + Number(/D3: ([1-3])/.exec(repaired.label)?.[1]));
    assert.throws(() => applyAction(repaired.state, [], 1, action));
  }
});

test('Restoration upgrades change the actual reanimation allowance and preserve legal targets', () => {
  const model = (name: string, keywords: string[], count = 1, rules?: string[]) => ({
    name, count, movement: 6, wounds: 12, oc: 2, keywords, rules,
    footprint: { shape: 'round' as const, diameter: 25 },
  });
  const attached = (detachment: string, faction: string, leader: string, keyword: string, ability: string, enhancement?: string): Snapshot => {
    const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: [detachment], roster: [
      { name: 'Bodyguard', models: [model('Guard', [faction], 7)] },
      { name: leader, attachedTo: 0, enhancements: enhancement ? [enhancement] : undefined,
        models: [model(leader, [faction, 'CHARACTER', keyword], 1, [ability])] },
    ] }).state;
    return { ...ready, firstPlayer: 1, painTokens: { 1: 1 }, models: ready.models?.map((token, index) => ({
      ...token, position: index === 0 || index === 7 ? { x: index === 0 ? 20 : 23, y: 20 } : null,
      wounds: index === 0 || index === 7 ? 12 : 0,
    })) };
  };
  const fleshcraft = (enhancement?: string) => withEvaluationSeed(686, () => applyAction(attached(
    'Covenite Coterie', 'DRUKHARI', 'Haemonculus', 'HAEMONCULUS', 'Fleshcraft', enhancement,
  ), [], 1, { type: 'fleshcraft', id: '1-0-1-0' }));
  const normal = fleshcraft();
  const upgraded = fleshcraft('Master Regenesist');
  assert.equal(upgraded.state.reanimation!.queue[0].remaining, normal.state.reanimation!.queue[0].remaining + 2);
  assert.deepEqual(upgraded.state.reanimation?.queue[0].eligibleModels, normal.state.reanimation?.queue[0].eligibleModels);
  assert.match(upgraded.label, /Master Regenesist/);
  const narthecium = (enhancement?: string) => withEvaluationSeed(686, () => applyAction(attached(
    'Champions of Contagion', 'DEATH GUARD', 'Plague Surgeon', 'PLAGUE SURGEON', 'Tainted Narthecium', enhancement,
  ), [], 1, { type: 'restoreDestroyedModels', id: '1-0-1-0', rule: 'Tainted Narthecium', target: '1-0' }));
  assert.equal(narthecium().state.reanimation?.queue[0].remaining, 1);
  const needle = narthecium('Needle of Nurgle');
  assert.equal(needle.state.reanimation?.queue[0].remaining, 2);
  assert.match(needle.label, /Needle of Nurgle/);
  const recursive = (enhancement?: string) => {
    const ready = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Skyshroud Spearhead'], roster: [{
      name: 'Tomb Blades', enhancements: enhancement ? [enhancement] : undefined,
      models: [model('Tomb Blade', ['NECRONS', 'TOMB BLADES'], 1, ['Reanimation Protocols'])],
    }] }).state;
    return withEvaluationSeed(686, () => applyAction({
      ...ready, firstPlayer: 1, pending: { type: 'transition', approvals: [1], reaction: null },
      models: ready.models?.map(token => ({ ...token, position: { x: 20, y: 20 }, wounds: 1 })),
    }, [], 2, { type: 'approve' }));
  };
  const boosted = recursive('Recursive Reanimation (Upgrade)');
  assert.equal(boosted.state.models![0].wounds, recursive().state.models![0].wounds + 1);
  assert.match(boosted.label, /Recursive Reanimation/);
});

test('Patriarch Supreme Commander enforces one model and compulsory Warlord on real catalogue imports', async () => {
  const roster = await prepareRoster({units:{pat:{name:'Patriarch',models:{models:{pat:{name:'Patriarch',number:1}}}},prim:{name:'Primus',models:{models:{prim:{name:'Primus',number:1}}}}}});
  const [pat,prim]=roster;
  const impostor={...prim,models:prim.models.map(m=>({...m,keywords:[...m.keywords,'WARLORD']}))};
  const set=(roster:typeof pat[])=>applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  assert.throws(()=>set([pat,pat]),/Supreme Commander/);
  assert.throws(()=>set([{...pat,models:pat.models.map(m=>({...m,count:2}))}]),/Supreme Commander/);
  assert.throws(()=>set([pat,impostor]),/Supreme Commander/);
  const state=set([pat,prim]);
  assert.deepEqual(factionWarlordOptions(state,1).map(m=>m.name),['Patriarch']);
  const [patModel,primModel]=state.models!;
  assert.throws(()=>applyAction(state,[],1,{type:'selectFactionWarlord',id:primModel.id}));
  const selected=applyAction(state,[],1,{type:'selectFactionWarlord',id:patModel.id}).state;
  assert.deepEqual(selected.models!.filter(m=>m.keywords?.includes('WARLORD')).map(m=>m.name),['Patriarch']);
  assert.deepEqual(factionWarlordOptions(selected,1),[]);
});
test('Patriarch can correct a previously saved illegal Warlord before battle without affecting opponent', async () => {
  const [pat,prim,pure]=await prepareRoster({units:{pat:{name:'Patriarch',models:{models:{pat:{name:'Patriarch',number:1}}}},prim:{name:'Primus',models:{models:{prim:{name:'Primus',number:1}}}},pure:{name:'Purestrain Genestealers',models:{models:{pure:{name:'Purestrain Genestealer',number:5}}}}}});
  const state=applyAction(initial,[],1,{type:'setRoster',roster:[pure,{...pat,attachedTo:0},prim],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  const boss=state.models!.find(m=>m.name==='Patriarch')!,wrong=state.models!.find(m=>m.name==='Primus')!;
  wrong.keywords!.push('WARLORD');
  state.rosterSources![1]![2].models[0].keywords.push('WARLORD');
  const selected=applyAction(state,[],1,{type:'selectFactionWarlord',id:boss.id}).state;
  assert.deepEqual(selected.models!.filter(m=>m.keywords?.includes('WARLORD')).map(m=>m.name),['Patriarch']);
  assert.deepEqual(selected.rosterSources![1]!.flatMap(u=>u.models).filter(m=>m.keywords.includes('WARLORD')).map(m=>m.name),['Patriarch']);
});

test('Claimed for the Cult rolls once per controlled marker and respects Strategic Commander round cap', async () => {
  const [aco,prim]=await prepareRoster({units:{
    aco:{name:'Acolyte Hybrids with Autopistols',models:{models:{aco:{name:'Acolyte Hybrid',number:5}}}},
    prim:{name:'Primus',warlord:true,models:{models:{prim:{name:'Primus',number:1}}}}
  }});
  const testState=(withWarlord:boolean):Snapshot=>{
    const seeded=applyAction(initial,[],1,{type:'setRoster',roster:[aco,aco,...(withWarlord?[prim]:[])],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
    const models=seeded.models!.map((m,i)=>({...m,position:{x:i<5?20:i<10?40:10,y:15+(i%5-2)*1.3}}));
    return {...seeded,models,firstPlayer:1,active:1,phase:0,preBattle:{next:2,passes:1},
      layout:{id:'claimed',name:'Claimed',terrain:[],objectives:[{name:'A',marker:{x:20,y:15}},{name:'B',marker:{x:40,y:15}}]}};
  };
  let success=false,failure=false;
  for(let seed=1;seed<80&&!(success&&failure);seed++){
    const result=withEvaluationSeed(seed,()=>applyAction(testState(false),[],2,{type:'passPreBattle'}));
    const rolls=/Claimed for the Cult · D6: (\d), (\d)/.exec(result.label);
    assert.ok(rolls);
    const won=Number(rolls[1])>=4||Number(rolls[2])>=4;
    success||=won;failure||=!won;
    assert.equal(result.state.scores![1]!.cp,won?2:1);
    const capped=withEvaluationSeed(seed,()=>applyAction(testState(true),[],2,{type:'passPreBattle'}));
    assert.match(capped.label,/Strategic Commander/);
    assert.match(capped.label,/Claimed for the Cult · D6: \d, \d/);
    assert.equal(capped.state.scores![1]!.cp,2);
    assert.equal(canGainExtraCp(capped.state,1),false);
  }
  assert.ok(success&&failure);
});

test('Patriarch Might From Beyond grants real Purestrain melee Devastating Wounds only while leading', async () => {
  const {boardModelProfile,automaticWeaponAbilities}=await import('@techlab/protocol');
  const [pure,pat]=await prepareRoster({units:{
    pure:{name:'Purestrain Genestealers',models:{models:{pure:{name:'Purestrain Genestealer',number:5,weapons:[{name:'Cult claws and talons',number:1}]}}}},
    pat:{name:'Patriarch',warlord:true,models:{models:{pat:{name:'Patriarch',number:1,weapons:[{name:'Patriarch’s claws',number:1}]}}}}
  }});
  const set=(attached:boolean)=>applyAction(initial,[],1,{type:'setRoster',roster:[pure,attached?{...pat,attachedTo:0}:pat],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  const melee=(s:Snapshot,m:NonNullable<Snapshot['models']>[number])=>boardModelProfile(s,m)!.weapons!.find(w=>w.range===null)!;
  const joined=set(true);
  const leader=joined.models!.find(m=>m.name==='Patriarch')!;
  const bodies=joined.models!.filter(m=>m!==leader);
  assert.equal(melee(joined,bodies[0]).attacks,4);
  assert.ok(bodies.every(m=>automaticWeaponAbilities(melee(joined,m))?.devastatingWounds));
  assert.equal(melee(joined,leader).keywords.filter(k=>k==='Devastating Wounds').length,1);
  const dead=structuredClone(joined);dead.models!.find(m=>m.name==='Patriarch')!.wounds=0;
  assert.ok(dead.models!.filter(m=>m.name!=='Patriarch').every(m=>!automaticWeaponAbilities(melee(dead,m))?.devastatingWounds));
  const separate=set(false);
  assert.ok(separate.models!.filter(m=>m.name!=='Patriarch').every(m=>!automaticWeaponAbilities(melee(separate,m))?.devastatingWounds));
  assert.ok(automaticWeaponAbilities(melee(separate,separate.models!.find(m=>m.name==='Patriarch')!))?.devastatingWounds);
  // The leading rule only applies to melee weapon profiles.
  const extra=structuredClone(pure);extra.models[0].weapons!.push({name:'Ranged test control',range:12,count:1,attacks:1,hit:3,strength:3,ap:0,damage:1,keywords:[]});
  const synthetic=applyAction(initial,[],1,{type:'setRoster',roster:[extra,{...pat,attachedTo:0}],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  assert.equal(!!automaticWeaponAbilities(boardModelProfile(synthetic,synthetic.models![0])!.weapons!.find(w=>w.range!==null)!)?.devastatingWounds,false);
});

test('Swift and Deadly enables Advance and Charge for its living Purestrain unit, including its attached leader', async () => {
  const P=await import('@techlab/protocol');
  const [pure,pat,aco]=await prepareRoster({units:{
    pure:{name:'Purestrain Genestealers',models:{models:{pure:{name:'Purestrain Genestealer',number:5}}}},
    pat:{name:'Patriarch',warlord:true,models:{models:{pat:{name:'Patriarch',number:1}}}},
    aco:{name:'Acolyte Hybrids with Autopistols',models:{models:{aco:{name:'Acolyte Hybrid',number:5}}}}
  }});
  const joined=applyAction(initial,[],1,{type:'setRoster',roster:[pure,{...pat,attachedTo:0},aco],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  const bodies=joined.models!.filter(m=>m.name==='Purestrain Genestealer');
  const boss=joined.models!.find(m=>m.name==='Patriarch')!;
  const others=joined.models!.filter(m=>!m.id.startsWith('1-0-'));
  assert.ok(bodies.every(m=>P.hasModelRule(P.boardModelProfile(joined,m)!,'Swift and Deadly')));
  assert.equal(P.canChargeAfterAdvance(joined,1,[...bodies,boss]),true);
  assert.equal(P.canChargeAfterAdvance(joined,1,bodies),true);
  assert.equal(P.canChargeAfterAdvance(joined,1,[boss]),false);
  assert.equal(P.canChargeAfterAdvance(joined,1,others),false);
  assert.equal(P.canChargeAfterAdvance(joined,1,[others[0],...bodies]),false);
  assert.equal(P.canChargeAfterAdvance(joined,2,bodies),false);
  const dead=structuredClone(joined);dead.models!.filter(m=>m.name==='Purestrain Genestealer').forEach(m=>{m.wounds=0;m.position=null;});
  assert.equal(P.canChargeAfterAdvance(dead,1,dead.models!.filter(m=>m.id.startsWith('1-0-'))),false);
  // Forecast also recognizes the rule; this is permission, not a charge
  // declaration, and will not enable an off-board or engaged unit.
  assert.equal(P.canChargeAfterAdvance(joined,1,bodies,true),true);
});

test('Industrialised Destruction belongs to living Hand Flamer Acolytes and tests all living targets near any objective', async () => {
  const P=await import('@techlab/protocol');
  const [hand,auto,prim]=await prepareRoster({units:{
    hand:{name:'Acolyte Hybrids with Hand Flamers',models:{models:{a:{name:'Acolyte Hybrid',number:5}}}},
    auto:{name:'Acolyte Hybrids with Autopistols',models:{models:{a:{name:'Acolyte Hybrid',number:5}}}},
    prim:{name:'Primus',models:{models:{p:{name:'Primus',number:1}}}}
  }});
  let state=applyAction(initial,[],1,{type:'setRoster',roster:[hand,{...prim,attachedTo:0},auto],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  state=applyAction(state,[],2,{type:'setRoster',roster:[auto],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
  state.layout={id:'industrialised',name:'Industrialised',terrain:[],objectives:[{name:'Objective',marker:{x:30,y:22}}]};
  const own=state.models!.filter(m=>m.owner===1&&m.id.startsWith('1-0-'));
  const leader=own.find(m=>m.name==='Primus')!,body=own.find(m=>m.name==='Acolyte Hybrid')!,negative=state.models!.find(m=>m.id.startsWith('1-1-'))!;
  const enemies=state.models!.filter(m=>m.owner===2);enemies.forEach((m,i)=>m.position={x:40+i,y:22});
  assert.equal(P.gscIndustrialisedDestruction(state,body,enemies[0]),'ones');
  assert.equal(P.gscIndustrialisedDestruction(state,leader,enemies[0]),'ones');
  assert.equal(P.gscIndustrialisedDestruction(state,negative,enemies[0]),undefined);
  enemies[1].position={x:30,y:22,z:5};assert.equal(P.gscIndustrialisedDestruction(state,body,enemies[0]),'all');
  enemies[1].position.z=5.05;assert.equal(P.gscIndustrialisedDestruction(state,body,enemies[0]),'ones');
  enemies[1].position.z=0;enemies[1].wounds=0;assert.equal(P.gscIndustrialisedDestruction(state,body,enemies[0]),'ones');
  assert.ok(P.hasModelRule(P.boardModelProfile(state,leader)!,'Industrialised Destruction'));
  own.filter(m=>m!==leader).forEach(m=>{m.wounds=0;m.position=null;});assert.equal(P.gscIndustrialisedDestruction(state,leader,enemies[0]),undefined);
  assert.equal(P.choosesMultipleRerolls('Industrialised Destruction'),true);
});
