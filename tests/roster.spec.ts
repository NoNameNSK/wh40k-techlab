import { expect, test } from '@playwright/test';
import { enrichGdcRoster, normalizeRoster, prepareRoster } from '../apps/server/roster.ts';

test('combat import preserves per-model assignments and flags unresolved weapon profiles', () => {
  const [unit] = normalizeRoster({ units: { squad: {
    name: 'Squad',
    modelProfiles: { Infantry: { t: '5', sv: '3+', insv: '4+' } },
    weapons: { Blaster: { a: 'D6+1', bsws: '3+', s: '5', ap: '−2', d: '2', range: '18"', abilities: 'Lethal Hits' } },
    models: { models: {
      armed: { name: 'Infantry', number: 2, weapons: [{ name: 'Blaster', number: 2 }, { name: 'Unlisted' }] },
      other: { name: 'Crew', number: 1 },
    } },
  } } });
  expect(unit.models[0]).toMatchObject({ toughness: 5, save: 3, invulnerable: 4,
    weapons: [{ name: 'Blaster', count: 2, attacks: 'D6+1', hit: 3, strength: 5, ap: -2, damage: 2, range: 18,
      rulesText: 'Lethal Hits' }],
    unresolvedWeapons: ['Unlisted'],
  });
  expect(unit.models[1].weapons).toBeUndefined();
});

test('catalogue resolves an assigned weapon without granting alternative equipment', () => {
  const stats = { range: 'Melee', attacks: '2', skill: '3+', strength: '4', ap: '-1', damage: '1', keywords: ['Lethal Hits'] };
  const catalogue = new Map([['squad', [{
    name: { en: 'Squad' },
    meleeWeapons: [{ profiles: [{ ...stats, name: { en: 'Blade' } }, { ...stats, name: { en: 'Axe' } }] }],
  }]]]);
  const [unit] = normalizeRoster({ units: { squad: {
    name: 'Squad', models: { models: { infantry: { name: 'Infantry', number: 1, weapons: [{ name: 'Blade' }] } } },
  } } }, catalogue);
  expect(unit.models[0].weapons).toEqual([
    { name: 'Blade', count: 1, range: null, attacks: 2, hit: 3, strength: 4, ap: -1, damage: 1, keywords: ['Lethal Hits'] },
  ]);
});

test('catalogue imports every mode of one selected plasma gun without adding weapons', () => {
  const stats = { range: '24"', attacks: '1', skill: '3+', strength: '6', ap: '-2', damage: '1', keywords: [] };
  const profiles = [
    { ...stats, name: { en: 'Plasma gun – Standard' } },
    { ...stats, name: { en: 'Plasma gun – Supercharge' }, strength: '8', damage: '2', keywords: ['Hazardous'] },
  ];
  const catalogue = new Map([['squad', [{ name: { en: 'Squad' },
    rangedWeapons: [{ profiles }, { profiles: [{ ...stats, name: { en: 'Lasgun' } }] }],
  }]]]);
  for (const name of ['Plasma gun', 'Plasma gun – Standard']) {
    const [unit] = normalizeRoster({ units: { squad: {
      name: 'Squad', models: { models: { infantry: { name: 'Infantry', number: 1, weapons: [{ name, number: 2 }] } } },
    } } }, catalogue);
    const weapons = unit.models[0].weapons!;
    expect(weapons.map(profile => [profile.name, profile.count])).toEqual(profiles.map(profile => [profile.name.en, 2]));
    expect(weapons[0].modeGroup).toBeTruthy();
    expect(weapons[1].modeGroup).toBe(weapons[0].modeGroup);
    expect(unit.models[0].unresolvedWeapons).toBeUndefined();
  }
});

test('Torrent imports without a BS and preserves only the equipped weapon', () => {
  const [unit] = normalizeRoster({ units: { tyrannofex: {
    name: 'Tyrannofex', models: { models: { tank: { name: 'Tyrannofex', number: 1, weapons: [{ name: 'Acid spray' }] } } },
  } } }, new Map([['tyrannofex', [{
    name: { en: 'Tyrannofex' }, rangedWeapons: [{ profiles: [
      { name: { en: 'Acid spray' }, range: '18"', a: 'D6+6', bsws: 'N/A', s: '6', ap: '-2', d: '2', keywords: ['Torrent'] },
      { name: { en: 'Rupture cannon' }, range: '48"' },
    ] }],
  }]]]));
  expect(unit.models[0].weapons).toEqual([{ name: 'Acid spray', count: 1, range: 18, attacks: 'D6+6',
    hit: null, strength: 6, ap: -2, damage: 2, keywords: ['Torrent'], rulesText: undefined }]);
  expect(unit.models[0].unresolvedWeapons).toBeUndefined();
});

test('a measured unit hull is only a fallback for a single model name', () => {
  const roster = normalizeRoster({ units: {
    renamed: { name: 'Rhino', models: { models: { vehicle: { name: 'Transport', number: 1 } } } },
    mixed: { name: 'Rhino', models: { models: {
      vehicle: { name: 'Rhino', number: 1 },
      crew: { name: 'Crew', number: 1 },
    } } },
  } });

  const hull = { shape: 'hull', length: 115, width: 75 };
  expect(roster[0].models[0].footprint).toEqual(hull);
  expect(roster[1].models[0].footprint).toEqual(hull);
  expect(roster[1].models[1].footprint).toBeNull();
  expect(roster[1].models[1].footprintHint).toBeUndefined();
});

test('a listed hull without measurements gets a shape hint and still needs dimensions', () => {
  const [unit] = normalizeRoster({ units: {
    kratos: { name: 'Kratos', models: { models: { kratos: { name: 'Kratos', number: 1 } } } },
  } });
  expect(unit.models[0]).toMatchObject({ footprint: null, footprintHint: 'hull' });
});

test('import keeps explicitly supplied transport capacity and eligibility', () => {
  const transport = { capacity: 12, accepts: [], requires: ['INFANTRY', 'EMPEROR’S CHILDREN'], excludes: ['TERMINATOR', 'FLAWLESS BLADE'] };
  const [unit] = normalizeRoster({ units: {
    carrier: { name: 'Rhino', models: { models: { carrier: { name: 'Rhino', number: 1, transport } } } },
  } });
  expect(unit.models[0].transport).toEqual(transport);
});

test('a new catalogue hull gives a hint only to the matching model in a mixed unit', () => {
  const name = 'New vehicle';
  const catalogue = new Map([[name.toLowerCase(), [{ name: { en: name }, baseSize: { en: 'Hull' } }]]]);
  const [unit] = normalizeRoster({ units: {
    mixed: { name, models: { models: { vehicle: { name, number: 1 }, crew: { name: 'Crew', number: 1 } } } },
  } }, catalogue);
  expect(unit.models[0]).toMatchObject({ footprint: null, footprintHint: 'hull' });
  expect(unit.models[1].footprintHint).toBeUndefined();
});

test('import fills missing movement keywords from matching catalogue cards', () => {
  const name = 'Knight Paladin';
  const catalogue = new Map([[name.toLowerCase(), [{ name: { en: name }, keywords: [{ en: 'Titanic' }, { en: 'Vehicle' }] }]]]);
  const [unit] = normalizeRoster({ units: { mixed: { name, models: { models: {
    knight: { name, number: 1 }, crew: { name: 'Crew', number: 1, keywords: ['INFANTRY'] },
  } } } } }, catalogue);
  expect(unit.models.map(model => model.keywords)).toEqual([['TITANIC', 'VEHICLE'], ['INFANTRY']]);
});

test('mixed unit models do not inherit an unrelated unit footprint or stat line', () => {
  const name = 'Gun platform';
  const catalogue = new Map([
    [name.toLowerCase(), [{ name: { en: name }, baseSize: { en: '80mm' }, stats: [{ m: 4, w: 8, oc: 2 }] }]],
    ['spotter', [{ name: { en: 'Spotter' }, baseSize: { en: '25mm' }, stats: [{ m: 6, w: 1, oc: 1 }] }]],
  ]);
  const [unit] = normalizeRoster({ units: { mixed: { name, models: { models: {
    platform: { name, number: 1 }, spotter: { name: 'Spotter', number: 1 }, crew: { name: 'Crew', number: 1 },
  } } } } }, catalogue);
  expect(unit.models).toMatchObject([
    { movement: 4, wounds: 8, oc: 2, footprint: { shape: 'round', diameter: 80 } },
    { movement: 6, wounds: 1, oc: 1, footprint: { shape: 'round', diameter: 25 } },
    { movement: null, wounds: null, oc: null, footprint: null },
  ]);
});

test('later imports retry missing sections and refresh stale catalogue data', async () => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  let clock = originalNow();
  Date.now = () => clock;
  const root = 'https://raw.githubusercontent.com/game-datacards/datasources/main/11th/gdc/';
  const payload = { units: {
    available: { name: 'Available', models: { models: { a: { name: 'Available', number: 1 } } } },
    recovered: { name: 'Recovered', models: { models: { b: { name: 'Recovered', number: 1 } } } },
  } };
  let attempts = 0;
  globalThis.fetch = async input => {
    const url = String(input);
    if (url.startsWith('https://api.github.com/')) {
      return Response.json(['Available', 'Recovered'].map(name => ({ download_url: root + name + '.json' })));
    }
    const name = url === root + 'Available.json' ? 'Available' : 'Recovered';
    if (name === 'Recovered' && ++attempts === 1) return new Response(null, { status: 503 });
    const size = name === 'Recovered' && attempts === 3 ? '40mm' : '32mm';
    return Response.json({ datasheets: [{ name: { en: name }, baseSize: { en: size } }] });
  };
  try {
    const first = await prepareRoster(payload);
    expect(first[0].models[0].footprint).toEqual({ shape: 'round', diameter: 32 });
    expect(first[1].models[0].footprint).toBeNull();
    const second = await prepareRoster(payload);
    expect(second[1].models[0].footprint).toEqual({ shape: 'round', diameter: 32 });
    await prepareRoster(payload);
    expect(attempts).toBe(2);
    clock += 60 * 60 * 1000;
    const refreshed = await prepareRoster(payload);
    expect(refreshed[1].models[0].footprint).toEqual({ shape: 'round', diameter: 40 });
    expect(attempts).toBe(3);
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
  }
});

test('explicit faction keywords are retained for passenger eligibility', () => {
  const [unit] = normalizeRoster({ units: {
    infantry: { name: 'Infractors', factionKeywords: ['EMPEROR’S CHILDREN'],
      models: { models: { model: { name: 'Infractor', number: 1, keywords: ['INFANTRY'] } } } },
  } });
  expect(unit.models[0].keywords).toEqual(['INFANTRY', 'EMPEROR’S CHILDREN']);
});

test('imports declared and catalogue abilities for models regardless of their names', () => {
  const [unit] = normalizeRoster({ units: { scouts: {
    name: 'Scouts', abilities: { ability: { name: 'Scouts 6"' } },
    models: { models: { model: { name: 'Scout', number: 1 } } },
  } } }, new Map([['scouts', [{
    name: { en: 'Scouts' }, abilities: { core: [{ name: { en: 'Deep Strike' } }] },
  }]]]));
  expect(unit.models[0].rules).toEqual(['Scouts 6"', 'Deep Strike']);
});

test('transport capacity comes from the imported profile, regardless of name or faction', () => {
  const rhino = { name: 'Chaos Rhino', number: 1 };
  const entry = (faction: string, model: typeof rhino & { transport?: { capacity: number; accepts: string[] } }) => ({
    name: 'Chaos Rhino', factionKeywords: [faction], models: { models: { rhino: model } },
  });
  const override = { capacity: 10, accepts: ['INFANTRY'] };
  const units = normalizeRoster({ units: {
    children: entry("Emperor's Children", rhino),
    other: entry('Death Guard', rhino),
    explicit: entry('Emperor’s Children', { ...rhino, transport: override }),
  } });
  expect(units.map(unit => unit.models[0].transport)).toEqual([
    undefined,
    undefined,
    override,
  ]);
});

test('ordinary GDC transports retain each faction’s printed capacity, restrictions and seat costs', async () => {
  const astartes = ['ADEPTUS ASTARTES'];
  const templars = [...astartes, 'BLACK TEMPLARS'];
  const orks = ['ORKS'];
  const examples = [
    ['Coronus Grav‑Carrier', ['ADEPTUS CUSTODES'], 8, ['JUMP PACK'], []],
    ['Impulsor', templars, 7, ['TERMINATOR', 'JUMP PACK'], [['GRAVIS', 2]]],
    ['Repulsor', templars, 14, [], [['TERMINATOR', 2], ['GRAVIS', 2], ['JUMP PACK', 2], ['WULFEN', 2]]],
    ['Repulsor Executioner', templars, 7, [], [['TERMINATOR', 2], ['GRAVIS', 2], ['JUMP PACK', 2], ['WULFEN', 2]]],
    ['Battlewagon', orks, 22, [], [['MEGA ARMOUR', 2], ['JUMP PACK', 2], ['GHAZGHKULL THRAKA', 4]]],
    ['Big’Ed Bossbunka', orks, 11, ['GHAZGHKULL THRAKA'], [['MEGA ARMOUR', 2], ['JUMP PACK', 2]]],
    ['Gorkanaut', orks, 12, ['GHAZGHKULL THRAKA'], [['MEGA ARMOUR', 2], ['JUMP PACK', 2]]],
    ['Gunwagon', orks, 12, [], [['MEGA ARMOUR', 2], ['JUMP PACK', 2], ['GHAZGHKULL THRAKA', 4]]],
    ['Hunta Rig', orks, 22, [], []], ['Kill Rig', orks, 12, [], []],
    ['Morkanaut', orks, 12, ['GHAZGHKULL THRAKA'], [['MEGA ARMOUR', 2], ['JUMP PACK', 2]]],
    ['Stompa', orks, 22, [], [['MEGA ARMOUR', 2], ['JUMP PACK', 2], ['GHAZGHKULL THRAKA', 4]]],
    ['Trukk', orks, 12, ['GHAZGHKULL THRAKA', 'JUMP PACK'], [['MEGA ARMOUR', 2]]],
    ['Drop Pod', astartes, 12, ['GRAVIS', 'JUMP PACK', 'TERMINATOR'], []],
    ['Impulsor', astartes, 7, ['TERMINATOR', 'JUMP PACK'], [['GRAVIS', 2]]],
    ['Land Raider', astartes, 14, ['JUMP PACK'], [['GRAVIS', 2], ['TERMINATOR', 2]]],
    ['Land Raider Crusader', astartes, 16, ['JUMP PACK'], [['GRAVIS', 2], ['TERMINATOR', 2]]],
    ['Land Raider Redeemer', astartes, 14, ['JUMP PACK'], [['GRAVIS', 2], ['TERMINATOR', 2]]],
    ['Repulsor', astartes, 14, ['JUMP PACK'], [['GRAVIS', 2], ['TERMINATOR', 2]]],
    ['Repulsor Executioner', astartes, 7, ['JUMP PACK'], [['GRAVIS', 2], ['TERMINATOR', 2]]],
    ['Rhino', astartes, 12, ['GRAVIS', 'JUMP PACK', 'TERMINATOR'], []],
  ] as const;
  for (const [name, keywords, capacity, excludes, seatCosts] of examples) {
    const [vehicle] = await enrichGdcRoster([{ name, models: [{ name, count: 1, oc: 2, wounds: 10, movement: 6,
      footprint: { shape: 'round', diameter: 32 }, keywords: [...keywords] }] }]);
    const transport = vehicle.models[0].transport;
    expect(transport, name + ' · ' + keywords.join(', ')).toBeDefined();
    expect(transport!.capacity, name).toBe(capacity);
    expect([...(transport!.excludes ?? [])].sort(), name).toEqual([...excludes].sort());
    expect((transport!.seatCosts ?? []).map(entry => [entry.keyword, entry.seats]), name).toEqual(seatCosts);
    if (name === 'Hunta Rig' || name === 'Kill Rig') expect(transport!.requires).toEqual(['BEAST SNAGGA', 'INFANTRY']);
  }
});

test('catalogue faction consensus enriches exports and preserves ambiguity', () => {
  const name = 'Chaos Rhino';
  const payload = { units: { rhino: { name, keywords: ['TRANSPORT'],
    models: { models: { rhino: { name, number: 1 } } } } } };
  const children = { name: { en: name }, factions: ['Emperor’s Children'], keywords: [{ en: 'TRANSPORT' }, { en: 'SLAANESH' }] };
  const other = { name: { en: name }, factions: ['Heretic Astartes'], keywords: [{ en: 'TRANSPORT' }] };
  expect(normalizeRoster(payload, new Map([['chaos rhino', [children]]]))[0].models[0].keywords).toContain('EMPEROR’S CHILDREN');
  expect(normalizeRoster(payload, new Map([['chaos rhino', [children, other]]]))[0].models[0].keywords).toEqual(['TRANSPORT']);
  payload.units.rhino.keywords.push('Slaanesh');
  expect(normalizeRoster(payload, new Map([['chaos rhino', [children, other]]]))[0].models[0].keywords).toContain('EMPEROR’S CHILDREN');
});
