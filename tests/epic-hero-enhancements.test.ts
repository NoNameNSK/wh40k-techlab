import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';
import { initial, type Roster } from '@techlab/protocol';

const direct = 'Miniaturised Nebuloscope';
const upgrade = 'Enlivened Sentinels (Upgrade)';
const setup = (roster: Roster, detachment: string) => applyAction(initial, [], 1, {
  type: 'setRoster', roster, armyFaction: 'Necrons', detachments: [detachment],
}).state;

test('an Epic Hero may join a roster unit with an upgrade but cannot take an enhancement himself', async () => {
  const entry = (name: string, model: string, number = 1) => ({ name, models: { models: { m: { name: model, number } } } });
  const [warriors, imotekh, overlord] = await prepareRoster({ armyData: {
    warriors: entry('Necron Warriors', 'Necron Warrior', 10),
    imotekh: entry('Imotekh the Stormlord', 'Imotekh the Stormlord'),
    overlord: entry('Overlord', 'Overlord'),
  } });
  assert.ok(imotekh.models[0].keywords.includes('EPIC HERO'));
  assert.throws(() => setup([{ ...imotekh, enhancements: [direct] }], 'Starshatter Arsenal'), /EPIC HERO.*улучшение/);
  assert.throws(() => setup([warriors, { ...imotekh, attachedTo: 0, enhancements: [direct] }], 'Starshatter Arsenal'), /EPIC HERO.*улучшение/);
  assert.deepEqual(setup([{ ...overlord, enhancements: [direct] }], 'Starshatter Arsenal').armies?.[1]?.[0].enhancements, [direct]);
  const joined = setup([{ ...warriors, enhancements: [upgrade] }, { ...imotekh, attachedTo: 0 }], 'Hand of the Dynasty');
  assert.deepEqual(joined.rosterSources?.[1]?.map(unit => unit.enhancements), [[upgrade], undefined]);
  assert.deepEqual(joined.armies?.[1]?.[0].enhancements, [upgrade]);
  assert.equal(joined.models?.length, 11);
});
