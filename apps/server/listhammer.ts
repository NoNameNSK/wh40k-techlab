import { randomInt } from 'node:crypto';
import { z } from 'zod';
import { command, initial, normalizeKeyword, officialDisposition, rosterFactionOptions, weaponProfileGroup } from '@techlab/protocol';
import { detachmentSelection, gscDetachmentIssue } from './army-reference.ts';
import { gdcFaction, gdcManifest } from './gdc-files.ts';
import { applyAction, MatchError } from './match.ts';
import { compositionModelKey, declaredCompositionModels, prepareRoster, weaponFromStats } from './roster.ts';

const origin = 'https://listhammer.info/';
const strikeForceLimit = 2000;
const practiceMinimum = 1900;
export const listFactions = [
  'Adepta Sororitas', 'Adeptus Custodes', 'Adeptus Mechanicus', 'Aeldari', 'Astra Militarum', 'Black Templars', 'Blood Angels',
  'Chaos Daemons', 'Chaos Knights', 'Chaos Space Marines', 'Dark Angels', 'Death Guard', 'Deathwatch', 'Drukhari',
  "Emperor's Children", 'Genestealer Cult', 'Grey Knights', 'Imperial Agents', 'Imperial Knights', 'Leagues of Votann',
  'Necrons', 'Orks', 'Space Marines (Astartes)', 'Space Wolves', "T'au Empire", 'Thousand Sons', 'Tyranids', 'World Eaters',
];
const listSchema = z.object({
  listUid: z.string().min(1), eventUid: z.string().min(1), faction: z.string().min(1),
  detachment: z.string(), disposition: z.string(), listText: z.string().min(1),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
type List = z.infer<typeof listSchema>;

export async function listhammerRows(faction?: string, includeRtt = false, signal = AbortSignal.timeout(10_000)) {
  const url = new URL('api/recentLists?page=0&gameType=40k', origin);
  if (faction) url.searchParams.set('faction', faction);
  if (includeRtt) url.searchParams.set('includeRtt', 'true');
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) throw Error('Listhammer HTTP ' + response.status);
  const { result } = z.object({ result: z.array(z.unknown()) }).parse(await response.json());
  return result.flatMap(entry => {
    const parsed = listSchema.safeParse(entry);
    return parsed.success ? [parsed.data] : [];
  });
}

export function rosterDateWindow(now: Date, maxAgeDays?: number) {
  const today = now.toISOString().slice(0, 10);
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
  const lastDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)).getUTCDate();
  cutoff.setUTCDate(Math.min(lastDay, now.getUTCDate()));
  const earliest = (maxAgeDays === undefined ? cutoff : new Date(now.getTime() - maxAgeDays * 86_400_000)).toISOString().slice(0, 10);
  return { today, earliest };
}

export const validTrainingPoints = (points: number) =>
  Number.isInteger(points) && points >= practiceMinimum && points <= strikeForceLimit;

export async function practiceList(ids: readonly string[], lastFaction?: string, warn?: (error:unknown)=>void) {
  try {
    const result=await randomRecentListhammerRoster(new Date(),ids,lastFaction);
    if(result) return result;
  } catch (error) {
    warn?.(error);
    throw new MatchError('Не удалось загрузить свежие ростеры с Listhammer. Попробуйте ещё раз.',503);
  }
  throw new MatchError('Среди свежих ростеров Listhammer не нашлось списка, который удалось сверить с GDC.',503);
}

export async function randomRecentListhammerRoster(now = new Date(), recentIds: readonly string[] = [], lastFaction?: string,
    excludedFactions: readonly string[] = [], maxAgeDays?: number) {
  const { earliest, today } = rosterDateWindow(now, maxAgeDays);
  const seen = new Set<string>();
  const excluded = new Set(recentIds);
  const repeats: List[] = [];
  const excludedNames = new Set(excludedFactions.map(normalizeKeyword));
  const allowed = (name: string) => !excludedNames.has(normalizeKeyword(name));
  const pool = listFactions.filter(name => name !== lastFaction && allowed(name));
  const queue: (string | undefined)[] = [];
  while (pool.length) queue.push(...pool.splice(randomInt(pool.length), 1));
  if (lastFaction && listFactions.includes(lastFaction) && allowed(lastFaction)) queue.push(lastFaction);
  queue.push(undefined);

  async function tryRoster(entry: List) {
    try {
      const imported = await importListhammerList(entry, practiceMinimum);
      if (imported.action.armyFaction && allowed(imported.action.armyFaction) && allowed(imported.source.faction) && imported.action.detachments?.length &&
          validTrainingPoints(imported.source.points)) {
        applyAction(initial, [], 2, imported.action);
        return imported;
      }
    } catch { /* The next exported list may match the local catalogue. */ }
  }

  // Bound the whole search, even if several batches of faction requests time out.
  const deadline = AbortSignal.timeout(10_000);
  let failedBatches = 0;
  for (let index = 0; index < queue.length; index += 4) {
    deadline.throwIfAborted();
    const signal = AbortSignal.any([deadline, AbortSignal.timeout(3_000)]);
    const pages = await Promise.allSettled(queue.slice(index, index + 4).map(faction => listhammerRows(faction, true, signal)));
    if (pages.every(page => page.status === 'rejected')) {
      if (++failedBatches >= 2) throw pages[0].reason;
      continue;
    }
    failedBatches = 0;
    for (const page of pages) {
      if (page.status === 'rejected') continue;
      const candidates = page.value.filter(({ startDate }) => startDate >= earliest && startDate <= today);
      while (candidates.length) {
        deadline.throwIfAborted();
        const [entry] = candidates.splice(randomInt(candidates.length), 1);
        const id = entry.listUid;
        if (seen.has(id)) continue;
        seen.add(id);
        if (excluded.has(id)) { repeats.push(entry); continue; }
        const imported = await tryRoster(entry);
        if (imported) return imported;
      }
    }
  }
  for (const id of maxAgeDays === undefined ? [...recentIds].reverse() : []) {
    deadline.throwIfAborted();
    const entry = repeats.find(candidate => candidate.listUid === id);
    if (!entry) continue;
    const imported = await tryRoster(entry);
    if (imported) return imported;
  }
}

type Equipment = { name: string; number: number };
type ImportedWeapon = Equipment | NonNullable<ReturnType<typeof weaponFromStats>>;
type ModelGroup = { name: string; number: number; weapons: Equipment[] };
type Replacement = { model?: string; from: string; to: string[]; per: number; limit?: number; bundle?: boolean;
  alsoRemoves?: string; copiesPerGroup?: number };
const equipmentName = (name: string) => normalizeKeyword(name).replace(/[‐‑–]/g, '-');

function splitEquipment(unit: string, group: ModelGroup, unitSize: number, equipmentTotals: Map<string, number>,
    rules: Replacement[], additions: ReadonlyMap<string, ReadonlySet<string>> | undefined): ModelGroup[] | undefined {
  const mixed = group.weapons.filter(item => item.number % group.number !== 0);
  if (!mixed.length) return [group];
  const shared = group.weapons.filter(item => !mixed.includes(item));
  // The datasheet assigns the ranged weapon to exactly one of the four non-Prime models.
  if (unit === 'hyperadapted raveners' && /^(ravener|raveners)$/.test(normalizeKeyword(group.name)) &&
      group.number === 4 && mixed.length === 1 && mixed[0].number === 1 && equipmentName(mixed[0].name) === 'venom bolt' &&
      shared.length === 1 && shared[0].number === 4 && equipmentName(shared[0].name) === 'ravener heavy claws and talons') {
    return [
      { ...group, number: 1, weapons: [{ ...shared[0], number: 1 }, mixed[0]] },
      { ...group, number: 3, weapons: [{ ...shared[0], number: 3 }] },
    ];
  }
  const mixedByName = new Map(mixed.map(item => [equipmentName(item.name), item]));
  const model = normalizeKeyword(group.name);
  // The export aggregates nine Farstalkers. Only a firearm bearer can have Pech'ra;
  // the model replacing its firearm with a special weapon cannot take that wargear.
  if (unit === 'kroot farstalkers' && model === 'kroot farstalker' && group.number === 9 &&
      mixed.length === 3 && shared.length === 2 &&
      shared.every(w => w.number === 9 && ['close combat weapon', 'kroot pistol'].includes(equipmentName(w.name)))) {
    const bird = mixedByName.get("pech'ra"), firearm = mixedByName.get('farstalker firearm');
    const special = mixedByName.get('dvorgite skinner') ?? mixedByName.get('londaxi tribalest');
    if (bird?.number === 1 && firearm?.number === 8 && special?.number === 1) {
      const each = (number: number, items: Equipment[]) => ({ ...group, number,
        weapons: [...shared.map(item => ({ ...item, number })), ...items] });
      return [each(1, [special]), each(1, [{ ...firearm, number: 1 }, bird]), each(7, [{ ...firearm, number: 7 }])];
    }
  }
  for (const rule of rules) {
    if (!rule.alsoRemoves || rule.model && rule.model !== model) continue;
    const heavy = mixed.find(item => equipmentName(item.name) === rule.to[0]);
    const companion = mixed.find(item => equipmentName(item.name) === rule.alsoRemoves);
    const small = mixed.find(item => item !== heavy && item !== companion);
    const limit = Math.floor(unitSize / rule.per) * (rule.copiesPerGroup ?? 1);
    if (mixed.length !== 3 || !heavy || !small || !companion || heavy.number + small.number !== group.number ||
        companion.number !== small.number || (equipmentTotals.get(rule.to[0]) ?? 0) > limit ||
        !rules.some(other => !other.alsoRemoves && other.from === rule.from && other.to.includes(equipmentName(small.name)) &&
          (!other.model || other.model === model) && (equipmentTotals.get(equipmentName(small.name)) ?? 0) <=
          (other.limit ?? Math.floor(unitSize / other.per)))) continue;
    return [[heavy], [small, companion]].map(items => ({ ...group, number: items[0].number,
      weapons: [...items, ...shared.map(item => ({ ...item, number: item.number / group.number * items[0].number }))] }));
  }
  if (mixed.length === 1 && group.number > 1 && mixed[0].number === group.number + 1 &&
      additions?.get(model)?.has(equipmentName(mixed[0].name))) {
    return [[1, 2], [group.number - 1, group.number - 1]].map(([number, copies]) => ({
      ...group, number, weapons: [{ ...mixed[0], number: copies },
        ...shared.map(weapon => ({ ...weapon, number: weapon.number / group.number * number }))],
    }));
  }
  const bundled = rules.flatMap(rule => {
    if (!rule.bundle || mixed.length !== rule.to.length + 1) return [];
    const replacement = rule.to.map(name => mixedByName.get(name)).filter(item => item !== undefined);
    const original = mixed.find(item => !replacement.includes(item));
    if (!original || replacement.length !== rule.to.length || !replacement.length) return [];
    const name = equipmentName(original.name);
    if (name !== rule.from && !rules.some(other => !other.bundle && (!other.model || other.model === model) &&
        other.from === rule.from && other.to.includes(name) &&
        other.to.reduce((count, option) => count + (equipmentTotals.get(option) ?? 0), 0) <= Math.floor(unitSize / other.per))) return [];
    const number = replacement[0].number;
    if (number < 1 || original.number < 1 || original.number + number !== group.number ||
        replacement.some(item => item.number !== number)) return [];
    return [{ original, replacement }];
  });
  if (bundled.length === 1) {
    const { original, replacement } = bundled[0];
    return [[original], replacement].map(items => ({
      ...group, number: items[0].number, weapons: [...items,
        ...shared.map(weapon => ({ ...weapon, number: weapon.number / group.number * items[0].number }))],
    }));
  }
  if (mixed.length < 2 || mixed.some(item => item.number < 1) ||
      mixed.reduce((total, item) => total + item.number, 0) !== group.number) return;
  const names = mixed.map(item => equipmentName(item.name));
  const possibleSources = [...new Set([...names, ...rules.map(rule => rule.from)])];
  const sources = possibleSources.filter(from => names.every(to => to === from || rules.some(rule =>
    !rule.bundle && !rule.alsoRemoves && (!rule.model || rule.model === model) && rule.from === from && rule.to.includes(to) &&
    rule.to.reduce((count, option) => count + (equipmentTotals.get(option) ?? 0), 0) <= (rule.limit ?? Math.floor(unitSize / rule.per)))));
  if (sources.length !== 1) return;
  return mixed.map(item => ({ name: group.name, number: item.number, weapons: [item,
    ...shared.map(weapon => ({ ...weapon, number: weapon.number / group.number * item.number }))] }));
}

// Ratlings exports can aggregate identical model names even when their rifles differ.
function ratlingGroups(group: ModelGroup): ModelGroup[] {
  const is = (item: Equipment, name: string) => equipmentName(item.name) === name;
  const demolition = group.weapons.filter(item => is(item, 'demolition gear'));
  const rifles = group.weapons.filter(item => is(item, 'sniper rifle') || is(item, 'tankstopper rifle'));
  if (demolition.length && rifles.length > 1) {
    throw Error('Ratlings Demolition Gear needs individual assignment: specify its bearer in a separate model group');
  }
  const shared = group.weapons.filter(item => !demolition.includes(item) && !rifles.includes(item));
  if (shared.some(item => item.number % group.number !== 0)) {
    throw Error('Ratlings has mixed equipment that needs individual assignment');
  }
  const resize = (number: number, rifle: Equipment, gear: Equipment[] = []) => ({
    ...group, number, weapons: [{ ...rifle, number },
      ...shared.map(item => ({ ...item, number: item.number / group.number * number })), ...gear],
  });
  return rifles.flatMap(rifle => demolition.length && rifle.number > 1
    ? [resize(1, rifle, demolition), resize(rifle.number - 1, rifle)]
    : [resize(rifle.number, rifle, demolition)]);
}

function parseExport(list: string, faction: string, minimumPoints: number, detachments: string[]) {
  type Unit = { name: string; points: number; group?: number; role?: 'Leader' | 'Support' | 'Bodyguard'; enhancements: string[]; warlord?: true; trygonCharacterMarker?: true;
    lines: string[] };
  const units: Unit[] = [];
  let group: number | undefined, unit: Unit | undefined;
  let started = false;
  for (const raw of list.split(/\r?\n/)) {
    const line = raw.trim();
    if (/^(?:exported with\b|end of roster\b)/i.test(line)) break;
    const attached = /^Attached Unit (\d+)$/i.exec(line);
    if (attached) { started = true; group = Number(attached[1]); unit = undefined; continue; }
    if (/^(?:attached units|characters|battleline|dedicated transports|other datasheets|allied units|fortifications)$/i.test(line)) {
      started = true; group = undefined; unit = undefined; continue;
    }
    if (!started) continue;
    const header = /^(.+?)\s*\(([\d,]+) points\)(?:\s+(?:"[^"]+"|“[^”]+”))?$/i.exec(line);
    if (header && !/^strike force$/i.test(header[1])) {
      const exportedName = header[1].trim();
      const nameKey = normalizeKeyword(exportedName);
      // Plain-text New Recruit exports can use an ASCII quote; roster catalogue keys preserve punctuation.
      const canonicalCtan = faction === 'necrons' && /^c'tan shard of the (deceiver|nightbringer|void dragon)$/.test(nameKey)
        ? profileNames.get(nameKey)?.get(nameKey) : undefined;
      unit = { name: canonicalCtan ?? exportedName, points: Number(header[2].replaceAll(',', '')), group, enhancements: [], lines: [] };
      units.push(unit);
      continue;
    }
    if (!unit || !line) continue;
    const body = line.replace(/^[•◦]\s*/, '');
    const role = /^Attached as:\s*(Leader|Support|Bodyguard)\b/.exec(body);
    const enhancement = /^Enhancements?:\s*(.+)$/i.exec(body);
    if (role) unit.role = role[1] as Unit['role'];
    else if (enhancement) unit.enhancements.push(enhancement[1]);
    else if (/^\d+x\s+/.test(body)) unit.lines.push(line);
    else if (/^warlord$/i.test(body)) unit.warlord = true;
    else if (faction === 'tyranids' && normalizeKeyword(unit.name) === 'trygon' &&
        detachments.some(name => normalizeKeyword(name) === 'subterranean assault') &&
        /^Subterranean Assault Keywords:\s*Character$/i.test(body)) unit.trygonCharacterMarker = true;
    else throw Error(unit.name + ' has an unsupported export line: ' + body);
  }
  const points = units.reduce((sum, entry) => sum + entry.points, 0);
  if (points < minimumPoints || points > strikeForceLimit) {
    throw Error('Expected ' + (minimumPoints === strikeForceLimit ? strikeForceLimit : minimumPoints + '–' + strikeForceLimit) + ' roster points');
  }
  return { armyData: Object.fromEntries(units.map((entry, index) => {
    // Required Trygons are promoted by the normal formation rules. The export marker is descriptive.
    if (entry.trygonCharacterMarker && !entry.warlord &&
        !entry.enhancements.some(name => normalizeKeyword(name) === 'trygon prime'))
      throw Error('Trygon Character export lacks a supported enhancement or Warlord assignment');
    const modelGroups: ModelGroup[] = [];
    const unitGear: Equipment[] = [];
    let model: typeof modelGroups[number] | undefined;
    for (const [i, line] of entry.lines.entries()) {
      const [, amount, rawName] = /^[•◦]?\s*(\d+)x\s+(.+)$/.exec(line)!;
      const name = normalizeKeyword(entry.name) === 'nekrosor ammentar' &&
        normalizeKeyword(rawName) === 'nullstone field generator' ? 'Nullstone Field Generator (Aura)' : rawName;
      const number = Number(amount);
      const next = entry.lines[i + 1];
      const datasheet = normalizeKeyword(entry.name);
      const profiles = profileNames.get(datasheet);
      const listedName = normalizeKeyword(name);
      const equipmentLabel = /^(.+?) with (.+)$/.exec(listedName);
      const describedModel = equipmentLabel && equipmentLabel[2].split(/\s*&\s*/).every(weapon =>
        weaponNames.get(datasheet)?.has(weapon) || weaponModes.get(datasheet)?.has(weapon))
        ? profiles?.get(equipmentLabel[1]) : undefined;
      const explicitName = profiles?.get(listedName) ??
        (datasheet === 'canoptek wraiths' && listedName === 'wraith' ? profiles?.get('canoptek wraiths') : undefined) ??
        (datasheet === 'necron warriors' && listedName === 'warrior' ||
          datasheet === 'lokhust heavy destroyers' && listedName === 'destroyer' ? profiles?.get(datasheet) : undefined) ??
        (datasheet === 'carnifexes' && listedName === 'carnifex' ? profiles?.get('carnifexes') : undefined) ??
        (datasheet === "von ryan's leapers" && listedName === "von ryan's leaper" ? profiles?.get(datasheet) : undefined) ??
        (datasheet === 'hyperadapted raveners' && listedName === 'ravener' ? profiles?.get('raveners') : undefined) ??
        describedModel ??
        (compositionModels.get(datasheet)?.has(compositionModelKey(name)) ? name : undefined) ??
        (profiles?.size === 1 && listedName.endsWith(' sergeant') ? profiles.get(listedName.slice(0, -' sergeant'.length)) : undefined);
      const head = normalizeKeyword(name).split(' ')[0].replace(/s$/, '');
      const sameModelFamily = normalizeKeyword(entry.name).split(' ')[0].replace(/s$/, '') === head;
      const declaresModels = line.startsWith('•') && (next?.startsWith('◦') ||
        !!next && next.startsWith('•') && explicitName !== undefined ||
        number > 1 && !!next && new RegExp(`^•\\s*${number}x\\s+`).test(next) &&
          sameModelFamily);
      if (declaresModels) {
        const modelName = explicitName ?? (profiles?.size === 1 ? profiles.values().next().value : undefined);
        if (!modelName) throw Error(entry.name + ' has an unknown model profile: ' + name);
        model = { name: modelName, number, weapons: [] };
        modelGroups.push(model);
        continue;
      }
      if (!model && wargear.get(normalizeKeyword(entry.name))?.has(listedName)) {
        unitGear.push({ name, number });
        continue;
      }
      if (!model) { model = { name: entry.name, number: 1, weapons: [] }; modelGroups.push(model); }
      model.weapons.push({ name, number });
    }
    if (!modelGroups.length || modelGroups.some(member => !member.weapons.length)) throw Error(entry.name + ' needs manual profile assignment');
    const unitKey = normalizeKeyword(entry.name);
    const unitTokens: Equipment[] = [];
    const removeUnitToken = (gear: Equipment) => {
      const name = equipmentName(gear.name);
      if (!(name === 'plasmacyte' && wargear.get(unitKey)?.has(name) ||
          unitKey === 'ratlings' && name === 'ratling battlemutt')) return true;
      unitTokens.push(gear);
      return false;
    };
    // One token belongs to the unit, regardless of whether the export lists it before its models.
    const modelGear = unitGear.filter(removeUnitToken);
    if (modelGear.length) {
      if (unitKey === 'ratlings') throw Error('Ratlings Demolition Gear needs individual assignment: specify its bearer in a separate model group');
      const carrier = modelGroups.find(member => member.number === 1);
      if (!carrier) throw Error(entry.name + ' has unit equipment with no identifiable carrier');
      carrier.weapons.push(...modelGear);
    }
    for (const group of modelGroups) group.weapons = group.weapons.filter(removeUnitToken);
    const unitSize = modelGroups.reduce((count, group) => count + group.number, 0);
    const equipmentTotals = new Map<string, number>();
    for (const { name, number } of modelGroups.flatMap(group => group.weapons)) {
      const key = equipmentName(name);
      equipmentTotals.set(key, (equipmentTotals.get(key) ?? 0) + number);
    }
    if (unitKey === 'ratlings') {
      const optional = ['tankstopper rifle', 'demolition gear'];
      const totals = [...optional.map(name => equipmentTotals.get(name) ?? 0),
        unitTokens.reduce((count, item) => count + item.number, 0)];
      if (totals.some(total => total > 1 || total > 0 && unitSize !== 10) ||
          [...unitTokens, ...modelGroups.flatMap(group => group.weapons.filter(item => optional.includes(equipmentName(item.name))))]
            .some(item => item.number < 1)) {
        throw Error('Ratlings Tankstopper rifle, Demolition Gear and Battlemutt each require exactly 10 models and at most one copy');
      }
      const isRifle = (item: Equipment) => ['sniper rifle', 'tankstopper rifle'].includes(equipmentName(item.name));
      if (modelGroups.some(group => {
        const rifles = group.weapons.filter(isRifle);
        return group.number < 1 || !rifles.length || rifles.some(item => item.number < 1) ||
          new Set(rifles.map(item => equipmentName(item.name))).size !== rifles.length ||
          rifles.reduce((count, item) => count + item.number, 0) !== group.number;
      })) throw Error('Ratlings must have exactly one rifle per Ratling Sniper');
    }
    const mixed = modelGroups.filter(group => group.weapons.some(item => item.number % group.number !== 0));
    if (unitKey !== 'ratlings' && mixed.length > 1) throw Error(entry.name + ' has mixed equipment across model groups');
    const resolvedModels = modelGroups.flatMap(group => {
      const resolved = unitKey === 'ratlings' ? ratlingGroups(group) :
        splitEquipment(unitKey, group, unitSize, equipmentTotals, replacements.get(unitKey) ?? [], extraCopies.get(unitKey));
      if (!resolved) throw Error(entry.name + ' has mixed equipment that needs individual assignment');
      return resolved.map(member => ({ ...member, weapons: member.weapons.flatMap<ImportedWeapon>(({ name, number }) => {
        const weaponKey = normalizeKeyword(name);
        const copies = number / member.number;
        const modes = weaponModes.get(unitKey)?.get(weaponKey);
        if (!modes) {
          const namedProfiles = weaponProfiles.get(unitKey);
          const paired = ['ranged', 'melee'].map(suffix => namedProfiles?.get(weaponKey + ' – ' + suffix)?.filter(mode => mode.faction === faction) ?? []);
          if (paired.every(group => group.length === 1)) {
            const profiles = paired.map(([mode]) => weaponFromStats(mode.raw, mode.name, copies));
            const [ranged, melee] = profiles;
            if (ranged && ranged.range !== null && melee && melee.range === null) return [ranged, melee];
          }
          const byName = weaponProfiles.get(unitKey);
          const articleVariant = weaponKey.startsWith('the ') ? weaponKey.slice(4) : 'the ' + weaponKey;
          const bladeOfDestruction = unitKey === 'jain zar' && weaponKey.replace(/^the /, '') === 'blade of destruction';
          const bladeTail = unitKey === 'nekrosor ammentar' && weaponKey === 'blade tail and whip coils';
          const screamerTalons = unitKey === 'screamer-killer' && weaponKey === 'screamer-killer talons';
          const exact = byName?.get(weaponKey) ?? byName?.get(articleVariant) ??
            (screamerTalons ? byName?.get('scream-killer talons') : undefined) ??
            (bladeTail ? byName?.get('blade tail') : undefined) ??
            (bladeOfDestruction ? byName?.get('strike') : undefined) ?? [];
          const preferred = exact.filter(mode => mode.faction === faction);
          const inherited = exact.filter(mode => mode.faction === parentFactions.get(faction));
          const resolved = (preferred.length ? preferred : inherited.length ? inherited : exact)
            .map(mode => weaponFromStats(mode.raw, bladeOfDestruction ? 'Blade of Destruction' : screamerTalons ? name : mode.name, copies));
          if (resolved.length && resolved[0] && resolved.every(profile => JSON.stringify(profile) === JSON.stringify(resolved[0]))) {
            return [resolved[0]];
          }
          return [{ name: weaponNames.get(unitKey)?.get(weaponKey) ?? name, number: copies }];
        }
        const preferred = modes.filter(mode => mode.faction === faction);
        const inherited = modes.filter(mode => mode.faction === parentFactions.get(faction));
        const selected = preferred.length ? preferred : inherited.length ? inherited : modes.filter(mode => mode.faction === modes[0].faction);
        return selected.map(mode => {
          const profile = weaponFromStats(mode.raw, mode.name, copies);
          if (!profile) throw Error(entry.name + ' has an incomplete weapon profile group: ' + name);
          return { ...profile, modeGroup: weaponKey };
        });
      }) }));
    });
    if (unitTokens.length) resolvedModels[0].weapons.push(...unitTokens);
    const requiresBodyguard = entry.role === 'Leader' || entry.role === 'Support';
    const bodyguard = requiresBodyguard ? units.findIndex(other => entry.group !== undefined &&
      entry.group === other.group && other.role === 'Bodyguard') : -1;
    if (requiresBodyguard && bodyguard < 0) throw Error(entry.name + ' has no bodyguard');
    return [String(index), { name: entry.name, points: entry.points, enhancements: entry.enhancements, warlord: entry.warlord,
      attachedTo: bodyguard >= 0 ? String(bodyguard) : undefined,
      models: { models: Object.fromEntries(resolvedModels.map((member, number) => [String(number), member])) } }];
  })) };
}

type WeaponGroup = { profiles: { name?: string | { en: string } }[] };
type Datasheet = { name: { en: string }; stats?: { name: { en: string } }[]; composition?: { en: string }[];
  abilities?: { wargear?: { name: { en: string } }[] };
  rangedWeapons?: WeaponGroup[]; meleeWeapons?: WeaponGroup[]; wargearOptions?: { instruction: { en: string } }[] };
const wargear = new Map<string, Set<string>>();
const profileNames = new Map<string, Map<string, string>>();
const compositionModels = new Map<string, Set<string>>();
const parentFactions = new Map<string, string>();
const weaponNames = new Map<string, Map<string, string>>();
type FactionWeapon = { name: string; raw: unknown; faction: string };
const weaponModes = new Map<string, Map<string, FactionWeapon[]>>();
const weaponProfiles = new Map<string, Map<string, FactionWeapon[]>>();
const replacements = new Map<string, Replacement[]>();
const extraCopies = new Map<string, Map<string, Set<string>>>();
for (const { id } of (await gdcManifest()).files) {
  const { datasheets = [], name = '', parent_name } = await gdcFaction(id) as {
    datasheets?: Datasheet[]; name?: string; parent_name?: string | null;
  };
  const faction = normalizeKeyword(name);
  if (parent_name) parentFactions.set(faction, normalizeKeyword(parent_name));
  for (const card of Object.values(datasheets)) {
    const key = normalizeKeyword(card.name.en);
    for (const option of card.wargearOptions ?? []) {
      const added = /^1 (.+?) model can be equipped with one of the following:\s*(.+)$/is.exec(option.instruction.en);
      if (added) {
        const model = normalizeKeyword(added[1]);
        const names = added[2].split(/\s*▫\s*|\r?\n/).flatMap(item => {
          const match = /^1 ([^\n]+?)\.?$/i.exec(item.trim());
          return match ? [equipmentName(match[1])] : [];
        });
        const byModel = extraCopies.get(key) ?? new Map<string, Set<string>>();
        byModel.set(model, new Set([...(byModel.get(model) ?? []), ...names]));
        extraCopies.set(key, byModel);
      }
      const bundle = /^Any number of models can each have their (.+?) replaced with 1 (.+?) and 1 (.+?)\.$/i.exec(option.instruction.en);
      if (bundle) {
        const [, from, first, second] = bundle;
        const alternatives = replacements.get(key) ?? [];
        if (!alternatives.some(entry => entry.bundle && entry.from === equipmentName(from) &&
            entry.to.join() === [first, second].map(equipmentName).join())) {
          alternatives.push({ from: equipmentName(from), to: [first, second].map(equipmentName), per: 1, bundle: true });
          replacements.set(key, alternatives);
        }
        continue;
      }
      const unlimited = /^Any number of models can each have their (.+?) replaced with 1 (.+?)\.$/i.exec(option.instruction.en);
      if (unlimited) {
        const [, from, to] = unlimited;
        const alternatives = replacements.get(key) ?? [];
        alternatives.push({ from: equipmentName(from), to: [equipmentName(to)], per: 1 });
        replacements.set(key, alternatives);
        continue;
      }
      const once = /^(?:One|1) (.+?)['’]s (.+?) can be replaced with 1 (.+?)\.$/i.exec(option.instruction.en);
      if (once) {
        const [, model, from, to] = once;
        const alternatives = replacements.get(key) ?? [];
        alternatives.push({ model: normalizeKeyword(model), from: equipmentName(from), to: [equipmentName(to)], per: 1, limit: 1 });
        replacements.set(key, alternatives);
        continue;
      }
      const replacePair = /^For every (\d+) models in this unit, up to (\d+) (.+?) can each have their (.+?) and (.+?) replaced with 1 (.+?)\.$/i.exec(option.instruction.en);
      if (replacePair) {
        const [, per, count, model, from, companion, to] = replacePair;
        const alternatives = replacements.get(key) ?? [];
        alternatives.push({ model: normalizeKeyword(model).replace(/s$/, ''), from: equipmentName(from),
          alsoRemoves: equipmentName(companion), to: [equipmentName(to)], per: Number(per), copiesPerGroup: Number(count) });
        replacements.set(key, alternatives);
        continue;
      }
      const rule = /^For every (\d+) models in this unit, 1 (?:(.+?) )?model can have their (.+?) replaced with (.+)$/is.exec(option.instruction.en) ??
        /^For every (\d+) models in this unit, (?:one|1) (.+?)['’]s (.+?) can be replaced with (.+)$/is.exec(option.instruction.en);
      if (!rule || Number(rule[1]) < 1) continue;
      const [, per, model, from, text] = rule;
      const single = /^1 ([^\n]+)\.$/i.exec(text);
      const listed = /^one of the following:\s*(.+)$/is.exec(text);
      const choices = single ? [single[1]] : listed?.[1].split(/\s*▫\s*/).filter(Boolean)
        .map(item => /^1 ([^\n]+?)\.?$/i.exec(item.trim())?.[1]);
      if (!choices?.length || choices.some(item => !item)) continue;
      const alternatives = replacements.get(key) ?? [];
      alternatives.push({ per: Number(per), model: model && normalizeKeyword(model), from: equipmentName(from),
        to: choices.map(item => equipmentName(item!)) });
      replacements.set(key, alternatives);
    }
    const items = wargear.get(key) ?? new Set<string>();
    card.abilities?.wargear?.forEach(item => items.add(normalizeKeyword(item.name.en)));
    wargear.set(key, items);
    const profiles = profileNames.get(key) ?? new Map<string, string>();
    card.stats?.forEach(stat => {
      if (stat.name?.en) profiles.set(normalizeKeyword(stat.name.en), stat.name.en);
    });
    profileNames.set(key, profiles);
    const composition = compositionModels.get(key) ?? new Set<string>();
    for (const entry of declaredCompositionModels(card.composition)) composition.add(compositionModelKey(entry.name));
    compositionModels.set(key, composition);
    const weapons = weaponNames.get(key) ?? new Map<string, string>();
    const exactProfiles = weaponProfiles.get(key) ?? new Map<string, FactionWeapon[]>();
    const modes = weaponModes.get(key) ?? new Map<string, FactionWeapon[]>();
    for (const group of [...(card.rangedWeapons ?? []), ...(card.meleeWeapons ?? [])]) {
      const options = group.profiles.flatMap(raw => {
        const name = typeof raw.name === 'string' ? raw.name : raw.name?.en;
        return name ? [{ name, raw }] : [];
      });
      const names = options.map(profile => profile.name);
      for (const profile of options) {
        const name = normalizeKeyword(profile.name);
        exactProfiles.set(name, [...(exactProfiles.get(name) ?? []), { ...profile, faction }]);
      }
      for (const name of names) weapons.set(normalizeKeyword(name), name);
      const families = new Set(names.map(name => weaponProfileGroup({ name })));
      if (names.length > 1 && families.size === 1) {
        const family = weaponProfileGroup({ name: names[0] });
        const existing = modes.get(family) ?? [];
        const distinct = options.filter(option => !existing.some(profile => profile.faction === faction &&
          profile.name === option.name && JSON.stringify(profile.raw) === JSON.stringify(option.raw)));
        modes.set(family, [...existing, ...distinct.map(option => ({ ...option, faction }))]);
      }
    }
    weaponNames.set(key, weapons);
    weaponModes.set(key, modes);
    weaponProfiles.set(key, exactProfiles);
  }
}
export async function importListhammerList(entry: List, minimumPoints = strikeForceLimit) {
  const { listUid: id, faction } = entry;
  const disposition = officialDisposition(entry.disposition);
  if (!disposition) throw Error('Missing force disposition for ' + id);
  const catalogFaction = faction === 'Space Marines (Astartes)' ? 'Adeptus Astartes' : faction === 'Aeldari' ? 'Asuryani' : faction;
  const detachments = entry.detachment.split(/\s*\|\s*/);
  const roster = await prepareRoster(parseExport(entry.listText, normalizeKeyword(catalogFaction), minimumPoints, detachments));
  const armyFaction = rosterFactionOptions(roster).find(name => normalizeKeyword(name) === normalizeKeyword(catalogFaction));
  const issue = await gscDetachmentIssue(roster, detachments, armyFaction, 2000, [disposition]);
  if (issue) throw Error(issue);
  const selection = await detachmentSelection(roster, detachments, armyFaction);
  if (!selection.ready) throw Error(faction + ' detachments: ' + selection.invalid.join(', '));
  const problems = roster.flatMap(unit => unit.models.flatMap(model => {
    const missing = model.unresolvedWeapons?.filter(item => !wargear.get(normalizeKeyword(unit.name))?.has(normalizeKeyword(item))) ?? [];
    return missing.length || !model.weapons?.length ? [model.name + ' (' + missing.join(', ') + ')'] : [];
  }));
  if (problems.length) throw Error(faction + ' unmatched equipment: ' + problems.join('; '));
  const action = command.shape.action.parse({
    type: 'setRoster', roster, dispositions: [disposition], detachments: selection.selected, armyFaction,
  });
  if (action.type !== 'setRoster') throw Error('Invalid imported roster');
  return { action, source: { id, faction, disposition, event: new URL('events/' + entry.eventUid, origin).href,
    date: entry.startDate, points: roster.reduce((sum, unit) => sum + (unit.points ?? 0), 0), units: roster.length } };
}
