import { boardModelProfile, hasKeyword, hasModelRule, movementPhaseKey, normalizeKeyword, retainedOnBattlefield, stratagemTargetAvailable,
  type Command, type Seat, type Snapshot } from '@techlab/protocol';

type AttackAction = Extract<Command['action'], { type: 'proposeShot' }>;
type Stratagem = NonNullable<AttackAction['detachmentStratagem']>;
const sustainedByUnit = new WeakMap<Snapshot, Set<string>>();

export function unitSustainedHits(state: Snapshot, id: string, cache = true) {
  let units = cache ? sustainedByUnit.get(state) : undefined;
  if (!units) {
    const models = state.models ?? [];
    units = new Set(models.flatMap(model => {
      const profile = model.position && (model.wounds > 0 || retainedOnBattlefield(state, model)) && boardModelProfile(state, model);
      if (!profile || !hasModelRule(profile, 'Alpha Warrior')) return [];
      const unit = model.id.split('-').slice(0, 2).join('-');
      // Winged Prime grants the rule only while leading. The Lash Whip Prime's
      // identically named rule applies to its own unit even when unattached.
      if ((hasKeyword(profile.keywords, 'Winged Tyranid Prime') ||
          normalizeKeyword(profile.name) === 'winged tyranid prime') &&
          (!profile.sourceUnit || model.wounds <= 0 || !models.some(member => {
            if (member.owner !== model.owner || !member.id.startsWith(unit + '-') ||
                !member.position || member.wounds <= 0) return false;
            const bodyguard = boardModelProfile(state, member);
            return !!bodyguard && !bodyguard.sourceUnit;
          }))) return [];
      return [unit];
    }));
    if (cache) sustainedByUnit.set(state, units);
  }
  return units.has(id.split('-').slice(0, 2).join('-')) ? 1 : 0;
}
type AttackStratagem = {
  title: string;
  detachment: string;
  faction: string;
  mode: 'melee' | 'ranged' | 'either';
  keyword?: string;
  datasheets?: readonly string[];
  strength?: number;
  rerollHits?: boolean;
  lethalHits?: boolean;
};

export const attackStratagems: Record<Stratagem, AttackStratagem> = {
  rampagingMonstrosities: { title: 'Rampaging Monstrosities', detachment: 'Crusher Stampede',
    faction: 'Tyranids', mode: 'melee', keyword: 'Monster', rerollHits: true },
  lesserPrey: { title: 'Lesser Prey', detachment: 'Talons of the Norn Queen',
    faction: 'Tyranids', mode: 'melee', datasheets: ['norn assimilator', 'norn emissary'], strength: 2 },
  psychedelicSoulflame: { title: 'Psychedelic Soulflame', detachment: 'Elegant Brutes',
    faction: "Emperor's Children", mode: 'either', keyword: 'Terminator', strength: 2 },
  vowOfRetribution: { title: 'Vow of Retribution', detachment: 'Valourstrike Lance',
    faction: 'Imperial Knights', mode: 'ranged', lethalHits: true },
};

export function detachmentAttackKey(player: Seat, id: Stratagem) {
  return player + ':' + id;
}

export function detachmentAttackOptions(state: Snapshot, player: Seat, id: string, melee: boolean): Stratagem[] {
  if (!state.firstPlayer || state.preBattle || state.finished || state.finalScoring ||
      state.fightOnDeath?.length || state.proximityMove || (state.scores?.[player]?.cp ?? 0) < 1 ||
      !stratagemTargetAvailable(state, id) || (melee ? state.phase !== 4 : state.phase !== 2 || state.active !== player)) return [];
  const selected = state.rosterDetachments?.[player];
  if (!selected?.length) return [];
  const unit = id.split('-').slice(0, 2).join('-');
  const members = (state.models ?? []).filter(model =>
    model.owner === player && model.id.startsWith(unit + '-') && model.position && (model.wounds > 0 || melee && retainedOnBattlefield(state, model)));
  if (members.some(model => normalizeKeyword(model.name) === 'sir hekhtur')) return [];
  if (!members.length || members.some(model => model.battleShocked)) return [];
  const phase = movementPhaseKey(state);
  return (Object.keys(attackStratagems) as Stratagem[]).filter(key => {
    const rule = attackStratagems[key];
    if (key === 'rampagingMonstrosities' && (state.detachmentStratagemUses?.[player + ':Rampaging Monstrosities'] === phase ||
        state.manualStratagemUses?.[player + ':rampaging monstrosities'] === phase ||
        state.fightActivation?.phase === phase && state.fightActivation.unit === unit ||
        state.fighting?.phase === phase && state.fighting.used.includes(unit))) return false;
    if (key === 'lesserPrey' && state.detachmentStratagemUses?.[player + ':Lesser Prey'] === phase) return false;
    return (rule.mode === 'either' || rule.mode === (melee ? 'melee' : 'ranged')) &&
      hasKeyword(selected, rule.detachment) && state.detachmentStratagemUses?.[detachmentAttackKey(player, key)] !== phase &&
      members.some(model => {
        const profile = boardModelProfile(state, model);
        const keywords = [...(model.keywords ?? []), ...(profile?.keywords ?? [])];
        return hasKeyword(keywords, rule.faction) && (!rule.keyword || hasKeyword(keywords, rule.keyword)) &&
          (!rule.datasheets || rule.datasheets.includes(normalizeKeyword(profile?.sourceUnit ?? model.unit)));
      });
  });
}
