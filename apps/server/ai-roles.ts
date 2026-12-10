import { automaticWeaponAbilities, hasKeyword, hasModelRule, woundThreshold, type ModelProfile, type Snapshot } from '@techlab/protocol';

type Model = NonNullable<Snapshot['models']>[number];
export type TargetClass = 'infantry' | 'elite' | 'armour';
const targets = {
  infantry: { toughness: 3, save: 5, wounds: 1, models: 10 },
  elite: { toughness: 5, save: 2, wounds: 3, models: 5 },
  armour: { toughness: 10, save: 3, wounds: 12, models: 1 },
};

export const rolePrompts = {
  trade: 'Выбирай размен, который срывает план соперника: выбей отряд с цели, лиши его экшена или вынуди потратить ресурсы. Учитывай очки обеих сторон и ожидаемые VP.',
  action: 'Держи дешёвый или мобильный отряд в безопасной позиции до окна миссии. Займи цель или выполни экшен ради VP. Учитывай ответ соперника и не трать отряд на обмен с малой выгодой.',
  support: 'Прикрывай тыл и сохраняй дальнюю поддержку. Вступай в ближний бой только для защиты тыла или решающего результата по миссии.',
  infantry: 'Ищи пехоту, против которой массовые атаки дают высокий ожидаемый эффект. Выходи на огневую позицию, сравни результат с риском ответного размена.',
  elite: 'Ищи элитные отряды с несколькими ранами на модель и атакуй профилями с подходящим уроном и пробитием. Сохраняй отряд, если атака открывает сильный ответ без выигрыша по VP.',
  armour: 'Подводи противотанковое оружие к линии огня по технике и монстрам. Проверь дальность, ответный огонь и ценность размена; резервируй подходящий профиль для брони.',
} as const;

export const roleNames: Record<keyof typeof rolePrompts, string> = {
  trade: 'размен', action: 'экшен', support: 'поддержка тыла', infantry: 'антипехота', elite: 'антиэлита', armour: 'антитехника',
};

export function meanCharacteristic(value: number | string) {
  if (typeof value === 'number') return value;
  const dice = /^(\d*)D(\d+)([+-]\d+)?$/i.exec(value.trim());
  return dice ? Number(dice[1] || 1) * (Number(dice[2]) + 1) / 2 + Number(dice[3] ?? 0) : Number(value) || 0;
}

function weaponMatch(profile: ModelProfile, kind: TargetClass) {
  const target = targets[kind];
  return (profile.weapons ?? []).reduce((sum, weapon) => {
    const rules = automaticWeaponAbilities(weapon) ?? {};
    const attacks = meanCharacteristic(weapon.attacks) + (rules.blast ? Math.floor(target.models / 5) : 0);
    const hit = rules.torrent || weapon.hit === null ? 1 : (7 - weapon.hit) / 6;
    const wound = (7 - woundThreshold(weapon.strength, target.toughness)) / 6;
    const save = (Math.min(7, Math.max(2, target.save - weapon.ap)) - 1) / 6;
    const criticalWound = rules.anti && ((kind === 'armour' && /vehicle|monster/i.test(rules.anti.keyword)) ||
      (kind !== 'armour' && /infantry/i.test(rules.anti.keyword))) ? (7 - rules.anti.threshold) / 6 : 1 / 6;
    const damage = Math.min(target.wounds, meanCharacteristic(weapon.damage));
    const ranged = weapon.range === null ? .75 : 1;
    const ordinaryWound = Math.max(wound, criticalWound);
    const effectiveWound = rules.twinLinked ? ordinaryWound * (2 - ordinaryWound) : ordinaryWound;
    const criticalHit = rules.torrent ? 0 : 1 / 6;
    const lethal = rules.lethalHits ? criticalHit : 0;
    const rolledHits = hit + criticalHit * (rules.sustainedHits ?? 0) - lethal;
    const unsaved = (lethal + rolledHits * effectiveWound) * save +
      (rules.devastatingWounds ? rolledHits * criticalWound * (1 - save) : 0);
    return sum + weapon.count * attacks * unsaved * damage * ranged;
  }, 0) * profile.count;
}

const cache = new WeakMap<Snapshot, Map<string, UnitRole>>();
const rosterRoleCache = new Map<string, Map<string, UnitRole>>();
export type UnitRole = { name: string; points?: number; action: boolean; trade: boolean;
  support: boolean; control: boolean; melee: boolean; specialist: TargetClass; matchup: Record<TargetClass, number> };

export function rosterRoles(state: Snapshot) {
  const cached = cache.get(state);
  if (cached) return cached;
  const key = JSON.stringify(state.armies ?? {});
  const existing = rosterRoleCache.get(key);
  if (existing) {
    cache.set(state, existing);
    return existing;
  }
  const roles = new Map<string, UnitRole>();
  for (const seat of [1, 2] as const) {
    const army = state.armies?.[seat] ?? [];
    for (const [index, unit] of army.entries()) {
      if (unit.attachedTo !== undefined) continue;
      const attached = army.filter(entry => entry.attachedTo === index);
      const profiles = [unit, ...attached].flatMap(entry => entry.models);
      const points = unit.points === undefined ? undefined : unit.points + attached.reduce((sum, entry) => sum + (entry.points ?? 0), 0);
      const matchup = {
        infantry: profiles.reduce((sum, p) => sum + weaponMatch(p, 'infantry'), 0),
        elite: profiles.reduce((sum, p) => sum + weaponMatch(p, 'elite'), 0) * 1.35,
        armour: profiles.reduce((sum, p) => sum + weaponMatch(p, 'armour'), 0) * 1.2,
      };
      const antiArmour = profiles.some(profile => profile.weapons?.some(weapon =>
        weapon.strength >= 11 && weapon.ap <= -2 && meanCharacteristic(weapon.damage) >= 3));
      const specialist = antiArmour ? 'armour' :
        (Object.keys(matchup) as TargetClass[]).sort((a, b) => matchup[b] - matchup[a])[0];
      const bodies = unit.models.reduce((sum, p) => sum + p.count, 0);
      const mobile = unit.models.some(p => (p.movement ?? 0) >= 8 || hasModelRule(p, 'Infiltrators') ||
        hasModelRule(p, 'Deep Strike') || hasModelRule(p, 'Lone Operative'));
      const action = (points ?? Infinity) <= 95 && unit.models.some(p => (p.oc ?? 0) > 0) &&
        (mobile || bodies <= 5) && !unit.models.some(p => hasKeyword(p.keywords, 'VEHICLE', 'MONSTER'));
      const trade = !action && ((points ?? Infinity) <= 165 ||
        mobile && (bodies >= 8 || (unit.points ?? Infinity) <= 150) && (points ?? Infinity) <= 220) &&
        Math.max(...Object.values(matchup)) >= 2;
      const support = profiles.some(profile => hasModelRule(profile, 'Seed Spore Mines') || hasModelRule(profile, 'Seed Mucolids')) ||
        profiles.some(profile => profile.weapons?.some(weapon => (weapon.range ?? 0) >= 36 &&
          automaticWeaponAbilities(weapon)?.indirectFire)) && !mobile;
      const control = profiles.some(profile => hasModelRule(profile, 'Lone Operative') &&
        (profile.rules ?? []).some(rule => /\b(aura|disruption|saboteur)\b/i.test(rule)));
      const output = (ranged: boolean) => profiles.reduce((sum, profile) => sum + weaponMatch({ ...profile,
        weapons: profile.weapons?.filter(weapon => (weapon.range !== null) === ranged),
      }, specialist), 0);
      const melee = !support && !control && output(false) >= Math.max(1, output(true) * 1.35);
      const names = new Set([unit.name, ...attached.map(entry => entry.name),
        ...profiles.flatMap(profile => profile.sourceUnit ? [profile.sourceUnit] : [])]);
      roles.set(seat + '-' + index, { name: [...names].join(' + '), points, action, trade, support, control, melee, specialist, matchup });
    }
  }
  cache.set(state, roles);
  if (key.length <= 600_000) {
    if (rosterRoleCache.size >= 16) rosterRoleCache.delete(rosterRoleCache.keys().next().value!);
    rosterRoleCache.set(key, roles);
  }
  return roles;
}

export function targetClass(models: Model[]): TargetClass {
  if (models.some(model => hasKeyword(model.keywords, 'VEHICLE', 'MONSTER'))) return 'armour';
  const elite = models.filter(model => model.maxWounds >= 3).length;
  return elite * 2 >= models.length ? 'elite' : 'infantry';
}

export function roleLabel(role: UnitRole | undefined) {
  if (!role) return '';
  if (role.control) return role.action ? 'контроль / дебафы / экшен' : 'контроль / дебафы';
  return [role.support && roleNames.support, role.action && !role.support && roleNames.action, role.trade && roleNames.trade,
    role.matchup[role.specialist] >= 1 && roleNames[role.specialist]].filter(Boolean).join(' / ');
}

export function instructionsForRole(role: UnitRole) {
  return [...(role.support ? [rolePrompts.support] : role.action ? [rolePrompts.action] : []), ...(role.trade ? [rolePrompts.trade] : []),
    ...(role.matchup[role.specialist] >= 1 ? [rolePrompts[role.specialist]] : [])];
}
