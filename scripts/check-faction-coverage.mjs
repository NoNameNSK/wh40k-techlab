import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';

const root = resolve(import.meta.dirname, '..');
const read = path => readFileSync(resolve(root, path), 'utf8');
const manifest = JSON.parse(read('data/gdc-11th/manifest.json'));
const legends = JSON.parse(read('playtest/ability-coverage/legends-exclusions.json'));
assert.equal(legends.commit, manifest.commit, 'Legends exclusions must match the checked GDC catalog');
const ledgerPath = 'playtest/ability-coverage/faction-rules.tsv';
const columns = ['catalog', 'file', 'pointer', 'rule', 'variant', 'status', 'trigger', 'client', 'gap', 'implementation', 'test'];
const variantTypes = new Set(['header', 'accordion', 'triggerEffectAccordion']);
const inlineChoices = {
  'Martial Ka’tah': ['Conversai', 'Calistus', 'Salvus', 'Dacatarai', 'Kaptaris', 'Rendax', "Favoured Ka'tah"],
  'Combat Doctrines': ['Assault Doctrine', 'Devastator Doctrine', 'Tactical Doctrine'],
  'Dark Pacts': ['LETHAL HITS', 'SUSTAINED HITS 1'],
  'Cults of the Dark Gods': ['KHORNE BERZERKERS', 'RUBRIC MARINES', 'PLAGUE MARINES', 'NOISE MARINES', 'Incursion', 'Strike Force', 'Onslaught'],
  'Assigned Agents': ['DEDICATED TRANSPORT'],
  'Daemonic Pact': ['Incursion', 'Strike Force', 'Onslaught', 'KHORNE', 'TZEENTCH', 'NURGLE', 'SLAANESH'],
  'Dreadblades': ['TITANIC CHAOS KNIGHTS', 'WAR DOG'],
  'Freeblades': ['TITANIC IMPERIAL KNIGHTS', 'ARMIGER'],
  'Corsairs and Travelling Players': ['HARLEQUINS', 'ANHRATHE', 'Incursion', 'Strike Force', 'Onslaught'],
  'Cult Ambush': ['Incursion', 'Strike Force', 'Onslaught'],
  'Cabal of Sorcerers': ['Channel the Warp'],
  'Curse of the Wulfen': ['Bestial Forms'],
};
const imageTables = {
  // This pinned catalog leaves the image text as "-"; the faction publication labels its three rows.
  'Assigned Agents': ['Incursion', 'Strike Force', 'Onslaught'],
  'Battle Focus': ['Incursion', 'Strike Force', 'Onslaught'],
  'Gate of Infinity': ['Incursion', 'Strike Force', 'Onslaught'],
};
const rows = [];
const keys = new Set();

function append(row) {
  const key = row.slice(0, 5).join('\t');
  assert(!keys.has(key), 'Duplicate catalog row ' + key);
  keys.add(key);
  rows.push(row);
}

for (const { id } of manifest.files) {
  const file = id + '.json';
  const faction = JSON.parse(read('data/gdc-11th/' + manifest.commit + '/' + file));
  for (const [index, rule] of (faction.rules?.army ?? []).entries()) {
    assert.equal(rule.source, '40k-11e');
    assert.equal(rule.cardType, 'armyRule');
    const pointer = '/rules/army/' + index;
    const name = rule.name.en;
    append([manifest.commit, file, pointer, name, '']);
    for (const [partIndex, part] of rule.rules.entries()) {
      const partPointer = pointer + '/rules/' + partIndex;
      if (variantTypes.has(part.type)) {
        append([manifest.commit, file, partPointer, name, part.title?.en ?? part.text.en]);
      }
      if (part.type === 'image') {
        for (const row of imageTables[name] ?? []) append([manifest.commit, file, partPointer, name, row]);
      }
    }
    for (const choice of inlineChoices[name] ?? []) {
      const partIndex = rule.rules.findIndex(part => part.text?.en.toLowerCase().includes(choice.toLowerCase()));
      assert(partIndex >= 0, 'Inline source mismatch for ' + choice);
      append([manifest.commit, file, pointer + '/rules/' + partIndex + '/text/en', name, choice]);
    }
    if (name === 'Bondsman') for (const [dataIndex, sheet] of faction.datasheets.entries()) {
      if (sheet.isLegends || sheet.legends || sheet.isCombatPatrol || legends.excluded[id]?.[sheet.id]) continue;
      for (const [abilityIndex, ability] of (sheet.abilities?.other ?? []).entries()) {
        if (ability.isBondsman) append([manifest.commit, file,
          '/datasheets/' + dataIndex + '/abilities/other/' + abilityIndex, name, ability.name.en]);
      }
    }
  }
}

const statuses = new Set(['text', 'partial', 'implemented-unverified', 'verified']);
const supplied = new Map();
if (existsSync(resolve(root, ledgerPath))) {
  const [header, ...entries] = read(ledgerPath).trimEnd().split(/\r?\n/);
  assert.equal(header, columns.join('\t'));
  for (const line of entries) {
    const fields = line.split('\t');
    const key = fields.slice(0, 5).join('\t');
    assert(!supplied.has(key), 'Duplicate ledger row ' + key);
    assert(keys.has(key), 'Stale ledger row ' + key);
    supplied.set(key, fields);
  }
}

if (process.argv.includes('--sync')) {
  const output = rows.map(row => supplied.get(row.join('\t')) ??
    [...row, 'text', 'unclassified', 'army-reference', 'Evidence pending catalog review', '-', '-']);
  writeFileSync(resolve(root, ledgerPath), [columns, ...output].map(row => row.join('\t')).join('\n') + '\n');
} else {
  assert.equal(supplied.size, rows.length, 'Ledger must cover all rows. Run with --sync to add missing entries.');
  for (const [key, fields] of supplied) {
    assert.equal(fields.length, columns.length, 'Missing columns in ' + key);
    assert(statuses.has(fields[5]), 'Invalid status in ' + key);
    assert(fields.slice(6).every(Boolean), 'Empty evidence field in ' + key);
    assert.notEqual(fields[6], 'unclassified', 'Unclassified trigger in ' + key);
    for (const entry of fields.slice(9).filter(value => value !== '-')) {
      const [file, symbol] = entry.split('#');
      assert(existsSync(resolve(root, file)), 'Evidence file missing in ' + key);
      if (symbol) assert(read(file).includes(symbol), 'Evidence symbol missing for ' + file + '#' + symbol);
    }
    if (fields[5] === 'verified') {
      assert(fields[9] !== '-' && fields[10] !== '-', 'Verified row requires implementation and test in ' + key);
    }
  }
}

const rules = rows.filter(row => !row[4]).length;
console.log(rules + ' faction rules, ' + (rows.length - rules) + ' subsections and choices, ' + rows.length + ' ledger rows');
