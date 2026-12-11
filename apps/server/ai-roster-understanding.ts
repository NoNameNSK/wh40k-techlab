import { automaticWeaponAbilities, hasDeepStrike, hasKeyword, normalizeKeyword, transportAcceptsRoster, transportCapacityAvailable,
  type ReferenceCard, type Seat, type Snapshot } from '@techlab/protocol';
import { armyReference } from './army-reference.ts';
import { meanCharacteristic, rosterRoles, type UnitRole } from './ai-roles.ts';

export type RosterStratagem = ReferenceCard & { id: string; detachment?: string };
export type UnderstoodUnit = {
  id: string;
  name: string;
  points?: number;
  movement: number;
  oc: number;
  keywords: string[];
  melee: boolean;
  mission: boolean;
  support: boolean;
  specialist: UnitRole['specialist'];
  weaponRange: number;
  leaders: string[];
  transports: string[];
  aircraft: boolean;
  deepStrike: boolean;
  stratagems: string[];
  rules: string[];
  abilities: { name: string; description?: string }[];
  weapons: { assault: boolean; indirect: boolean; rangedPower: number; meleePower: number };
};

export type UnderstoodRoster = Awaited<ReturnType<typeof understandRoster>>;

const requirements: Record<string, string[]> = {
  'epic challenge': ['CHARACTER'],
  explosives: ['EXPLOSIVES', 'GRENADES'],
  'crushing impact': ['MONSTER', 'VEHICLE'],
  smokescreen: ['SMOKE'],
};
const targetKeywords = /\b(?:INFANTRY|VEHICLE|MONSTER|CHARACTER|TITANIC|MOUNTED|TERMINATOR|WALKER|BATTLELINE|AIRCRAFT|TACTICUS|GRENADES|SMOKE)\b/g;

function matchesTargetTags(target: string, keywords: string[]) {
  const tags = [...target.matchAll(/<k>([^<]+)<\/k>/gi)].map(match => normalizeKeyword(match[1]));
  if (!tags.length || /^one enemy\b/i.test(target.trim())) return true;
  const normalized = keywords.map(normalizeKeyword).sort((a, b) => b.length - a.length);
  const matches = (tag: string) => {
    let rest = tag;
    while (rest) {
      const prefix = normalized.find(keyword => keyword && (rest === keyword || rest.startsWith(keyword + ' ')));
      if (!prefix) return false;
      rest = rest.slice(prefix.length).trim();
    }
    return true;
  };
  return /<\/k>\s*(?:,\s*)?or\s*<k>/i.test(target) ? tags.some(matches) : tags.every(matches);
}

export async function understandRoster(state: Snapshot, actor: Seat) {
  const army = state.armies?.[actor] ?? [];
  const dets = state.rosterDetachments?.[actor] ?? [];
  const faction = state.armyFactions?.[actor];
  const reference = await armyReference(army, dets, faction);
  const stratagems: RosterStratagem[] = [
    ...reference.core.map(card => ({ ...card, id: 'core:' + normalizeKeyword(card.name) })),
    ...reference.factions.flatMap(entry => entry.detachments.flatMap(detachment => detachment.stratagems.map(card =>
      ({ ...card, id: detachment.name + ':' + normalizeKeyword(card.name), detachment: detachment.name })))),
  ];
  const roles = rosterRoles(state);
  const units: UnderstoodUnit[] = army.flatMap((unit, index) => {
    const id = actor + '-' + index;
    const role = roles.get(id);
    if (!role) return [];
    const models = unit.models;
    const keywords = [...new Set(models.flatMap(model => model.keywords ?? []))];
    const aircraft = hasKeyword(keywords, 'AIRCRAFT');
    const transports = army.flatMap((carrier, carrierIndex) => {
      if (carrierIndex === index || carrier.attachedTo !== undefined) return [];
      const loads = models.map(model => ({ group: id, unit: model.sourceUnit ?? unit.name,
        name: model.name, keywords: model.keywords, wounds: model.wounds, count: model.count }));
      return carrier.models.some(model => model.transport &&
        transportAcceptsRoster(model.transport, model.keywords ?? [], unit.name, models) &&
        transportCapacityAvailable(model.transport, loads)) ? [actor + '-' + carrierIndex] : [];
    });
    const relevant = stratagems.filter(card => {
      const name = normalizeKeyword(card.name);
      const required = requirements[name] ?? (card.detachment ? card.target?.match(targetKeywords) : undefined);
      return (!required?.length || hasKeyword(keywords, ...required)) &&
        (!card.detachment || !card.target || matchesTargetTags(card.target, keywords)) &&
        !(aircraft && ['rapid ingress', 'heroic intervention'].includes(name)) &&
        !(hasKeyword(keywords, 'TITANIC') && name === 'fire overwatch');
    });
    const names = new Set([unit.name, ...models.flatMap(model => model.sourceUnit ? [model.sourceUnit] : [])].map(normalizeKeyword));
    const profiles = reference.profiles.filter(profile => names.has(normalizeKeyword(profile.unit)));
    const rules = [...new Set([...models.flatMap(model => model.rules ?? []), ...profiles.flatMap(profile => profile.rules ?? [])])];
    const abilities = [...new Map(profiles.flatMap(profile => profile.abilities ?? []).map(ability => [ability.name, ability])).values()];
    const weapons = models.flatMap(model => (model.weapons ?? []).map(weapon => ({ weapon, count: model.count,
      rules: automaticWeaponAbilities(weapon) })));
    const power = (melee: boolean) => weapons.filter(({ weapon }) => (weapon.range === null) === melee)
      .reduce((sum, { weapon, count }) => sum + count * weapon.count * meanCharacteristic(weapon.attacks) * meanCharacteristic(weapon.damage), 0);
    return [{
      id, name: role.name, points: role.points, keywords, melee: role.melee, mission: role.action || role.control,
      support: role.support, specialist: role.specialist, aircraft, deepStrike: hasDeepStrike(unit, dets),
      movement: Math.min(...models.map(model => model.movement ?? 0)),
      oc: models.reduce((sum, model) => sum + (model.oc ?? 0) * model.count, 0),
      weaponRange: Math.max(0, ...models.flatMap(model => (model.weapons ?? []).filter(weapon =>
        meanCharacteristic(weapon.attacks) > 0).map(weapon => weapon.range ?? 0))),
      leaders: [...new Set(models.flatMap(model => model.sourceUnit && normalizeKeyword(model.sourceUnit) !== normalizeKeyword(unit.name) ?
        [model.sourceUnit] : []).concat(army.filter(other => other.attachedTo === index).map(other => other.name)))],
      transports, stratagems: relevant.map(card => card.id), rules, abilities,
      weapons: { assault: weapons.some(profile => profile.rules?.assault), indirect: weapons.some(profile => profile.rules?.indirectFire),
        rangedPower: power(false), meleePower: power(true) },
    }];
  });
  return { actor, faction, detachments: dets, units, stratagems,
    factionRules: reference.factions.flatMap(entry => [...entry.rules, ...entry.detachments.flatMap(detachment => detachment.rules)]),
    capabilities: { meleeUnits: units.filter(unit => unit.melee).map(unit => unit.id),
      rangedUnits: units.filter(unit => unit.weaponRange > 0 && !unit.melee).map(unit => unit.id),
      missionUnits: units.filter(unit => unit.mission).map(unit => unit.id),
      reserveOptions: units.filter(unit => unit.deepStrike || unit.aircraft).map(unit => unit.id) },
    coreUnavailable: reference.coreUnavailable, factionUnavailable: reference.factionUnavailable,
    unmatchedDetachments: reference.unmatchedDetachments };
}
