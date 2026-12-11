import { normalizeKeyword, transportProfile } from '@techlab/protocol';

export const transportKeyword = (word: string) => normalizeKeyword(word).toUpperCase();

export function readGdcTransport(text: string, known: ReadonlySet<string>, equipped: readonly string[] = []) {
  const normalized = text.replace(/<[^>]+>|\*\*/g, '').replace(/\s+/g, ' ').trim();
  const defencePlatform = /\bIf this model is equipped with a Tidewall defence platform, it has a transport capacity of (\d+) T[’']au Infantry models instead\./i.exec(normalized);
  const plain = defencePlatform ? normalized.replace(defencePlatform[0], '').trim() : normalized;
  const split = (value: string) => value.replace(/\bmodels?\b/gi, '').replace(/[.,]+$/g, '').split(/\s*(?:,|\/|\band\b|\bor\b)\s*/gi)
    .map(transportKeyword).filter(Boolean);
  const splitSelection = /\byou can select one (.+?) from your army[^.]*\. If you do, that unit is split into two units\b/i.exec(plain);
  const splitUnits = splitSelection && /\bmust start the battle embarked within this (?:TRANSPORT|model)\b/i.test(plain)
    ? split(splitSelection[1].replace(/\s+unit$/i, '')) : undefined;
  const splitCherub = splitUnits && /\bthe Cherub ability\b/i.test(plain) ? true : undefined;
  const named = /\btransport capacity of (\d+) models? from the following units:\s*(.+?)(?:\.|(?=\s+Before the battle\b)|$)/i.exec(plain);
  if (named) {
    const result = transportProfile.safeParse({ capacity: Number(named[1]), accepts: [], eligibleUnits: split(named[2]), splitUnits, splitCherub });
    return result.success ? result.data : undefined;
  }
  function requirements(value: string): string[] | undefined {
    const words = transportKeyword(value).replace(/\bBEAST SNAGGAS\b/g, 'BEAST SNAGGA').split(' ');
    const build = (start: number): string[] | undefined => {
      if (start === words.length) return [];
      for (let end = words.length; end > start; end--) {
        const phrase = words.slice(start, end).join(' ');
        const keyword = known.has(phrase) ? phrase : known.has(phrase + 'S') ? phrase + 'S' : undefined;
        if (keyword) {
          const tail = build(end);
          if (tail) return [keyword, ...tail];
        }
      }
    };
    return build(0);
  }
  const manta = /\btransport capacity of all of the following:\s*■\s*(\d+) (.+?) models?\s*■\s*(\d+) (.+?) models?\s*■\s*(\d+) (.+?) models? with a Wounds characteristic of (\d+) or less\.?$/i.exec(plain);
  if (manta) {
    const infantry = split(manta[2]).flatMap(word => word === 'TACTICAL DRONE' ? [['TACTICAL DRONE'], ['TACTICAL DRONES']] : [requirements(word)]);
    const vehicles = split(manta[4]).map(word => requirements(word === 'HAMMERHEAD' ? 'HAMMERHEAD GUNSHIP' : word));
    const battlesuits = requirements(manta[6]);
    if (!infantry.every(group => group?.length) || !vehicles.every(group => group?.length) || !battlesuits?.length) return undefined;
    const result = transportProfile.safeParse({
      capacity: Number(manta[1]), accepts: [], requiresAny: infantry,
      additionalBays: [
        { capacity: Number(manta[3]), requiresAny: vehicles },
        { capacity: Number(manta[5]), requiresAny: [battlesuits], maxWounds: Number(manta[7]) },
      ],
    });
    return result.success ? result.data : undefined;
  }
  const capacity = /\btransport capacity of (\d+) ([^.]+?) (models?|units?)\b(?:\s*\(excluding (.*?)\))?(?=\s*\.|\s+and \d)/i.exec(plain);
  if (!capacity) return undefined;
  let rest = plain.slice(capacity.index + capacity[0].length).replace(/^\s*\.\s*/, '').trim();
  const alternative = /^Or (?!\d)([^.]*) models?\./i.exec(rest);
  if (alternative) rest = rest.slice(alternative[0].length).trim();
  const additionalBays: { capacity: number; requiresAny: string[][]; baseSeats?: number | 'wounds' }[] = [];
  const extra = /^(and|or) (\d+) ([^.]+?) models?\s*\./i.exec(rest);
  if (extra) {
    const required = requirements(extra[3]);
    if (!required?.length) return undefined;
    const bay: typeof additionalBays[number] = { capacity: Number(extra[2]), requiresAny: [required] };
    rest = rest.slice(extra[0].length).trim();
    if (extra[1].toLowerCase() === 'or') {
      const shared = /^While transporting (\d+) (.+?) units?, this unit also has a transport capacity of (\d+) (.+?) models?\./i.exec(rest);
      if (!shared || Number(shared[1]) !== bay.capacity || transportKeyword(shared[2]) !== transportKeyword(extra[3])
        || transportKeyword(shared[4]) !== transportKeyword(capacity[2]) || Number(shared[3]) >= Number(capacity[1])) return undefined;
      bay.baseSeats = Number(capacity[1]) - Number(shared[3]);
      rest = rest.slice(shared[0].length).trim();
    }
    additionalBays.push(bay);
  }
  if (/^(or|and) \d|\btransport capacity of\b/i.test(rest)) return undefined;
  const groups = [...capacity[2].split(/\s+(?:or|and)\s+/i), ...(alternative ? [alternative[1]] : [])].map(requirements);
  if (groups.some(group => !group?.length)) return undefined;
  const excludes = capacity[4] ? split(capacity[4]) : [];
  const conditionalExclusions: { keyword: string; unless: string[] }[] = [];
  const seatCosts: { keyword: string; requires?: string[]; seats: number }[] = [];
  let woundedModelSeats: { above: number; seats: number } | undefined;
  for (const sentence of rest.split('.')) {
    const excluded = /^(?:This model|It) cannot transport (.+)$/i.exec(sentence.trim());
    if (excluded) {
      const targets = excluded[1].replace(/\b(?:and|or) (?:it|this model) cannot transport /gi, 'and ');
      const conditional = /^([^()]+)\(excluding ([^()]+)\)$/i.exec(targets);
      if (conditional) {
        const keywords = split(conditional[1]);
        const keyword = keywords.pop();
        const unless = split(conditional[2]);
        if (!keyword || !unless.length) return undefined;
        conditionalExclusions.push({ keyword, unless });
        excludes.push(...keywords);
      } else {
        const flying = /^models? that can FLY$/i.test(excluded[1]);
        if (!flying && /\bexcluding\b|\bexcept\b|\bthat\b|\(/i.test(excluded[1])) return undefined;
        excludes.push(...(flying ? ['FLY'] : split(targets)));
      }
    }
    const weight = /^Each (.+?) models? takes? (?:up )?the space of (\d+) models?$/i.exec(sentence.trim());
    const woundedWeight = /^(?:Each )?models? with a Wounds characteristic (?:of more than|greater than) (\d+) takes? (?:up )?the space of (\d+) models?$/i.exec(sentence.trim());
    const bayWeight = /^Each (.+?) models? takes? (?:up )?the space of a number of models equal to their (?:W|Wounds) characteristic$/i.exec(sentence.trim());
    if (weight) seatCosts.push(...split(weight[1]).map(keyword => {
      const group = requirements(keyword);
      return { keyword, requires: group && group.length > 1 ? group : undefined, seats: Number(weight[2]) };
    }));
    else if (woundedWeight) woundedModelSeats = { above: Number(woundedWeight[1]), seats: Number(woundedWeight[2]) };
    else if (bayWeight && extra && transportKeyword(bayWeight[1]) === transportKeyword(extra[3])) additionalBays[0].baseSeats = 'wounds';
    else if (/takes? (?:up )?the space|\bWounds characteristic\b/i.test(sentence)) return undefined;
  }
  const result = transportProfile.safeParse({
    capacity: Number(defencePlatform && equipped.some(item => transportKeyword(item) === 'TIDEWALL DEFENCE PLATFORM') ? defencePlatform[1] : capacity[1]),
    accepts: [], requires: groups.length === 1 ? groups[0] : undefined,
    requiresAny: groups.length > 1 ? groups : undefined, excludes: excludes.length ? [...new Set(excludes)] : undefined,
    conditionalExclusions: conditionalExclusions.length ? conditionalExclusions : undefined,
    splitUnits, splitCherub,
    seatCosts: seatCosts.length ? seatCosts : undefined,
    wholeUnits: /^unit/i.test(capacity[3]) ? true : undefined,
    additionalBays: additionalBays.length ? additionalBays : undefined,
    woundedModelSeats,
  });
  return result.success ? result.data : undefined;
}
