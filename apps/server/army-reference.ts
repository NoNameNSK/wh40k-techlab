import { z } from 'zod';
import { alliedRosterRule, hasKeyword, normalizeDetachmentName, normalizeKeyword, type ArmyReference, type ReferenceCard, type Roster } from '@techlab/protocol';
import { inferRosterFaction, referenceProfiles } from './roster.ts';
import { gdcCore, gdcFaction } from './gdc-files.ts';
import { coreStratagemSource, fillCoreStratagems } from './core-stratagems.ts';

const sources = 'https://github.com/game-datacards/datasources/blob/main/11th/gdc/';
const ids = new Set(('adeptasororitas adeptuscustodes adeptusmechanicus aeldari agents astramilitarum blacktemplar bloodangels ' +
  'chaos_spacemarines chaosdaemons chaosknights darkangels deathguard deathwatch drukhari emperors_children greyknights gsc ' +
  'imperialknights necrons orks space_marines spacewolves tau thousandsons titan tyranids votann worldeaters').split(' '));
const aliases: Record<string, string> = {
  agentsoftheimperium: 'agents', imperialagents: 'agents', adeptusastartes: 'space_marines', spacemarines: 'space_marines',
  blacktemplars: 'blacktemplar', hereticastartes: 'chaos_spacemarines', chaosspacemarines: 'chaos_spacemarines',
  legionesdaemonica: 'chaosdaemons', emperorschildren: 'emperors_children', genestealercults: 'gsc',
  tauempire: 'tau', leaguesofvotann: 'votann', titanlegions: 'titan',
};
const localized = z.object({ en: z.string().min(1) });
const title = z.object({ name: localized });
const detachmentTitle = title.extend({
  detachmentPoints: z.number().int().nonnegative().optional().catch(undefined),
  forceDispositions: z.array(title).optional().catch(undefined),
  uniqueTags: z.array(z.object({ id: z.string(), name: localized })).optional().catch(undefined),
});
const catalogue = z.object({
  name: z.string().optional(),
  parent_name: z.string().nullable().optional(),
  rules: z.object({
    army: z.array(title).catch([]),
    detachment: z.array(z.object({ detachment: z.string(), rules: z.array(title) })).catch([]),
  }).optional(),
  detachments: z.array(detachmentTitle).catch([]),
  stratagems: z.array(z.unknown()).default([]),
  enhancements: z.array(title).catch([]),
});
const stratagem = title.extend({
  cost: z.number().optional().catch(undefined),
  phase: z.array(z.string()).optional().catch(undefined),
  turn: z.enum(['your', 'opponents', 'either']).optional().catch(undefined),
  when: localized.optional().catch(undefined),
  target: localized.optional().catch(undefined),
  effect: localized.optional().catch(undefined),
  restrictions: localized.optional().catch(undefined),
  detachment: z.string().nullable().optional().catch(undefined),
});

const cache = new Map<string, { until: number; result: Promise<z.infer<typeof catalogue>> }>();
function load(id: string) {
  const previous = cache.get(id);
  if (previous && previous.until > Date.now()) return previous.result;
  const result = (id === 'core' ? gdcCore() : gdcFaction(id)).then(value => catalogue.parse(value)).catch(error => {
    cache.delete(id);
    throw error;
  });
  cache.set(id, { until: Date.now() + 3600_000, result });
  return result;
}

function factionIds(roster: Roster | undefined) {
  const factions = new Set<string>();
  for (const unit of roster ?? []) {
    for (const model of unit.models) {
      for (const keyword of model.keywords) {
        const normalized = normalizeKeyword(keyword).replace(/[^a-z]/g, '');
        const candidate = aliases[normalized] ?? normalized;
        if (ids.has(candidate)) factions.add(candidate);
      }
    }
  }
  return [...factions];
}

async function mainFactionFor(roster: Roster | undefined, factions = factionIds(roster), preferred?: string) {
  const key = preferred && normalizeKeyword(preferred).replace(/[^a-z]/g, '');
  const id = key && (aliases[key] ?? key);
  if (id && factions.includes(id)) return id;
  return factions.length === 1 ? factions[0] : roster ? inferRosterFaction(roster, ids) : undefined;
}

async function parentFactionFor(id: string) {
  const parent = (await load(id)).parent_name;
  if (!parent) return;
  const key = normalizeKeyword(parent).replace(/[^a-z]/g, '');
  const parentId = aliases[key] ?? key;
  return ids.has(parentId) && parentId !== id ? parentId : undefined;
}

export async function detachmentSelection(roster: Roster | undefined, selected: string[] = [], preferredFaction?: string) {
  const id = await mainFactionFor(roster, undefined, preferredFaction);
  if (!id) return { options: [], selected: [], invalid: selected, ready: false };
  try {
    const data = await load(id);
    const parentId = await parentFactionFor(id);
    const inherited = parentId ? (await load(parentId)).detachments : [];
    const detachments = [...data.detachments, ...inherited];
    const options = [...new Set(detachments.map(detachment => detachment.name.en))];
    const canonical = new Map(options.map(name => [normalizeDetachmentName(name), name]));
    const names = new Set<string>(), invalid: string[] = [];
    for (const name of selected) {
      const match = canonical.get(normalizeDetachmentName(name));
      if (match && id === 'gsc' && names.has(match)) invalid.push(name);
      else if (match) names.add(match);
      else invalid.push(name);
    }
    const tags = new Map<string, { name: string; detachments: Set<string> }>();
    for (const detachment of detachments) {
      if (!names.has(detachment.name.en)) continue;
      for (const tag of [...detachment.uniqueTags ?? [], ...(id === 'gsc' && detachment.name.en === 'Purestrain Broodswarm' ? [{ id: 'official-purestrain', name: { en: 'Purestrain' } }] : [])]) {
        // Astra Militarum Faction Pack v1.4 (9 December 2026), p. 1, explicitly removes
        // Unique: Recon from Designation Force. MFM v1.7 and this pinned catalogue still show it.
        if (id === 'astramilitarum' && detachment.name.en === 'Designation Force' && tag.name.en === 'Recon') continue;
        const entry = tags.get(tag.id) ?? { name: tag.name.en, detachments: new Set<string>() };
        entry.detachments.add(detachment.name.en);
        tags.set(tag.id, entry);
      }
    }
    const conflicts = [...tags.values()].filter(entry => entry.detachments.size > 1)
      .map(entry => entry.name + ' · ' + [...entry.detachments].join(', '));
    return { faction: data.name, options, selected: [...names], invalid, conflicts,
      ready: names.size > 0 && !invalid.length && !conflicts.length };
  } catch {
    return { options: [], selected: [], invalid: selected, ready: false, unavailable: true };
  }
}

// Validate the normal GSC catalogue at every roster/formation entry point.
// Do not infer battle size from a partly built roster; the explicit format
// is authoritative, and Incursion permits a lone 3-DP detachment.
export async function gscDetachmentIssue(roster: Roster | undefined, names: string[] = [], faction?: string,
  pointLimit?: number, dispositions: readonly string[] = []) {
  if (!names.length || await mainFactionFor(roster, undefined, faction) !== 'gsc') return;
  const selection = await detachmentSelection(roster, names, faction);
  if (selection.unavailable) return 'Каталог детачментов GSC временно недоступен';
  if (selection.conflicts?.length) return 'Повторяются уникальные теги детачментов: ' + selection.conflicts.join('; ');
  if (selection.invalid.length) return 'Недопустимый или повторный детачмент GSC: ' + selection.invalid.join(', ');
  const cards = (await load('gsc')).detachments.filter(card => selection.selected.includes(card.name.en));
  if (cards.length !== selection.selected.length) return 'Не удалось проверить детачменты GSC';
  const limit = pointLimit === 1000 ? 2 : pointLimit === 2000 ? 3 : undefined;
  if (limit !== undefined && cards.every(card => card.detachmentPoints !== undefined)) {
    const dp = cards.reduce((sum, card) => sum + card.detachmentPoints!, 0);
    if (dp > limit && !(pointLimit === 1000 && cards.length === 1 && dp === 3))
      return 'Лимит Detachment Points: ' + dp + ' из ' + limit;
  }
  const available = new Set(cards.flatMap(card => card.forceDispositions?.map(choice => choice.name.en) ?? []));
  if (available.size && dispositions.some(choice => !available.has(choice)))
    return 'Force Disposition недоступна для выбранных детачментов GSC';
}

export async function armyReference(roster: Roster | undefined, selected: string[] = [], preferredFaction?: string): Promise<ArmyReference> {
  const factions = factionIds(roster);
  const mainFaction = await mainFactionFor(roster, factions, preferredFaction);
  const parent = mainFaction ? await parentFactionFor(mainFaction).catch(() => undefined) : undefined;
  const allySources = new Map([
    ['Freeblades', 'imperialknights'], ['Dreadblades', 'chaosknights'], ['Daemonic Pact', 'chaosdaemons'],
    ['Assigned Agents', 'agents'],
  ]);
  const alliedRules = new Map<string, string>();
  if (preferredFaction) for (const unit of roster ?? []) for (const model of unit.models) {
    const rule = alliedRosterRule(preferredFaction, model.keywords) ??
      (!hasKeyword([preferredFaction], 'AGENTS OF THE IMPERIUM') && hasKeyword(model.keywords, 'AGENTS OF THE IMPERIUM')
        ? 'Assigned Agents' : undefined);
    const source = rule && allySources.get(rule);
    if (source && source !== mainFaction && source !== parent) alliedRules.set(source, rule);
  }
  const files = [...new Set(['core', ...(mainFaction ? [mainFaction] : []), ...(parent ? [parent] : []), ...alliedRules.keys()])];
  const requested = new Map(selected.map(name => [normalizeDetachmentName(name), name]));
  const results = await Promise.allSettled(files.map(load));
  const reference: ArmyReference = { core: fillCoreStratagems([]), factions: [], coreUnavailable: false, factionUnavailable: false,
    unmatchedDetachments: [],
    profiles: roster ? await referenceProfiles(roster, [...new Set([...factions, ...(mainFaction ? [mainFaction] : [])])], preferredFaction) : [] };
  for (const [index, result] of results.entries()) {
    const id = files[index];
    if (result.status === 'rejected') {
      if (id !== 'core') reference.factionUnavailable = true;
      continue;
    }
    const { name, rules, detachments, stratagems, enhancements } = result.value;
    const url = sources + id + '.json';
    const card = (data: z.infer<typeof title>): ReferenceCard => ({ name: data.name.en, url });
    const allied = alliedRules.get(id);
    if (name && allied) {
      reference.factions.push({ name, rules: rules?.army.filter(entry => entry.name.en === allied).map(card) ?? [], detachments: [] });
      continue;
    }
    if (id !== 'core') reference.enhancementNames = [
      ...new Set([...(reference.enhancementNames ?? []), ...enhancements.map(entry => entry.name.en)]),
    ];
    const cards = stratagems.flatMap(value => {
      const parsed = stratagem.safeParse(value);
      return parsed.success ? [parsed.data] : [];
    });
    const stratagemCard = (data: z.infer<typeof stratagem>): ReferenceCard => ({
      ...card(data), cost: data.cost, phases: data.phase, turn: data.turn,
      when: data.when?.en, target: data.target?.en, effect: data.effect?.en, restrictions: data.restrictions?.en,
      url: id === 'core' ? coreStratagemSource : url,
    });
    if (id === 'core') {
      reference.core = fillCoreStratagems(cards.map(stratagemCard));
    }
    else if (name) reference.factions.push({
      name,
      rules: rules?.army.map(card) ?? [],
      detachments: detachments.flatMap(detachment => {
        const name = detachment.name.en;
        const normalized = normalizeDetachmentName(name);
        if (!requested.delete(normalized)) return [];
        return [{
          name,
          rules: rules?.detachment.filter(entry => normalizeDetachmentName(entry.detachment) === normalized)
            .flatMap(entry => entry.rules.map(card)) ?? [],
          stratagems: cards.filter(entry => entry.detachment && normalizeDetachmentName(entry.detachment) === normalized)
            .map(stratagemCard),
        }];
      }),
    });
  }
  if (!reference.factionUnavailable) reference.unmatchedDetachments = [...requested.values()];
  return reference;
}
