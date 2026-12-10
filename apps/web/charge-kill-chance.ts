import { automaticWeaponAbilities, boardModelProfile, canFightAircraft, feelNoPainThreshold, hasModelRule,
  resolveOrderedAttackPool, unitBelowHalfStrength, woundThreshold, type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];

export function chargeKillChance(state: Snapshot, attackers: Model[], targetUnit: string) {
  const targets = (state.models ?? []).filter(model => model.position && model.wounds > 0 && model.id.startsWith(targetUnit + '-'));
  if (!targets.length) return;
  const profiles = targets.map(model => ({ model, profile: boardModelProfile(state, model) }))
    .sort((a, b) => Number(!!a.profile?.sourceUnit) - Number(!!b.profile?.sourceUnit) ||
      Number(b.model.wounds < b.model.maxWounds) - Number(a.model.wounds < a.model.maxWounds));
  const toughness = profiles[0].profile?.toughness;
  if (!toughness || profiles.some(({ profile }) => !profile?.save)) return;
  const defenders = profiles.map(({ model, profile }) => ({
    remainingWounds: model.wounds, save: profile!.save!, invulnerable: profile!.invulnerable,
    feelNoPain: feelNoPainThreshold(state, model), mortalFeelNoPain: feelNoPainThreshold(state, model, true),
  }));
  const average = (value: number | string) => {
    if (typeof value === 'number') return value;
    const [count, dice] = value.split('D');
    const [sides, modifier] = dice.split('+').map(Number);
    return Number(count || 1) * (sides + 1) / 2 + (modifier || 0);
  };
  const keywords = targets.flatMap(model => model.keywords ?? []);
  const half = unitBelowHalfStrength(state, targets[0].id);
  const attacks = attackers.flatMap(model => {
    const profile = boardModelProfile(state, model);
    if (!profile || !targets.some(target => canFightAircraft(model, target))) return [];
    const damaged = profile.rules?.some(rule => {
      const limit = /^damaged (\d+)$/i.exec(rule)?.[1];
      return limit !== undefined && model.wounds <= Number(limit);
    });
    const hitBonus = Number(!half && hasModelRule(profile, 'Revel in Desecration')) - Number(!!damaged);
    const weapons = (profile.weapons ?? []).flatMap(weapon => {
      if (weapon.range !== null) return [];
      const abilities = automaticWeaponAbilities(weapon, keywords) ?? {};
      const pool = { ...weapon, weapons: abilities.extraAttacks ? weapon.count : 1 };
      const save = Math.min(defenders[0].save - weapon.ap, defenders[0].invulnerable ?? 7);
      const damage = Math.min(average(weapon.damage), defenders[0].remainingWounds);
      const hit = Math.max(2, Math.min(6, (weapon.hit ?? 2) - hitBonus));
      const wound = Math.max(2, woundThreshold(weapon.strength, toughness) - Number(!!abilities.lance));
      const value = average(weapon.attacks) * (7 - hit) * (7 - wound) * Math.min(6, save - 1) * damage;
      return [{ pool, abilities, hitBonus, value }];
    });
    const main = weapons.filter(weapon => !weapon.abilities.extraAttacks)
      .sort((a, b) => b.value - a.value)[0];
    return main ? [main, ...weapons.filter(weapon => weapon.abilities.extraAttacks)] : weapons;
  });
  if (!attacks.length) return;
  let seed = 827;
  const roll = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 1 + Math.floor(seed / 4294967296 * 6);
  };
  const trials = Math.max(50, Math.min(300, Math.floor(4800 / attacks.length)));
  let destroyed = 0;
  for (let trial = 0; trial < trials; trial++) {
    let remaining = defenders;
    for (const { pool, abilities, hitBonus } of attacks) {
      const result = resolveOrderedAttackPool(pool, toughness, remaining, roll, abilities,
        { hitBonus, woundBonus: Number(!!abilities.lance), criticalWound: abilities.anti?.threshold ?? 6 });
      remaining = remaining.flatMap((model, index) => result.remainingWounds[index] > 0
        ? [{ ...model, remainingWounds: result.remainingWounds[index] }] : []);
      if (!remaining.length) { destroyed++; break; }
    }
  }
  return Math.round(destroyed / trials * 100);
}
