import { automaticWeaponAbilities, boardModelProfile, declareChargeIssue, eligibleChargeTargets, feelNoPainThreshold, resolveOrderedAttackPool, totalPoints, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';

export const hudPresets = {
  field: { label: 'Поле', compact: true, fullAuras: false, fullRanges: false },
  tactics: { label: 'Тактика', compact: false, fullAuras: true, fullRanges: true },
  measure: { label: 'Измерения', compact: true, fullAuras: false, fullRanges: true },
} as const;
export type HudPreset = keyof typeof hudPresets;

export function objectiveBadge(oc: Record<Seat, number>, controller: Seat | null, secured?: Seat, me?: Seat) {
  const player = (side: Seat) => 'Игрок ' + side;
  const control = controller ? me ? (controller === me ? 'Наша' : 'Врага') : player(controller) :
    oc[1] || oc[2] ? 'Спорная' : 'Пустая';
  const locked = secured ? 'Закреплена: ' + player(secured) : undefined;
  return { control, locked, oc: `И1 ${oc[1]} · И2 ${oc[2]}`, description:
    ['OC: игрок 1 — ' + oc[1] + ', игрок 2 — ' + oc[2], 'По OC: ' + control, locked].filter(Boolean).join(' · ') };
}

export type Shot = Extract<NonNullable<Snapshot['pending']>, { type: 'shot' }>;
export const hudUnit = (id: string) => id.split('-').slice(0, 2).join('-');

export function attackHudUnits(attack: Shot) {
  const packets = [attack, ...(attack.additionalWeapons ?? [])];
  return {
    attackers: [...new Set(packets.map(packet => hudUnit(packet.attacker)))],
    targets: [...new Set(packets.flatMap(packet =>
      [packet.target ?? attack.target, ...(packet.splitTargets ?? []).map(split => split.target)].map(hudUnit)))],
  };
}

// A reproducible profile-only estimate, not the match's random stream.
// Skip complex declarations rather than returning a misleading partial sum.
export function profileDamageEstimate(state: Snapshot, attack: Shot) {
  if (attack.additionalWeapons?.length || attack.splitTargets?.length || attack.passenger || attack.weaponModes?.length ||
    attack.overwatch || attack.indirect || attack.plasmaWarhead || attack.precisionTarget || attack.miracle || attack.darkPact ||
    attack.attackAbilities?.length || attack.novaCharge || attack.detachmentStratagem || attack.pain || attack.smokeCover ||
    attack.allocatePrecision || attack.daemonicPatrons || attack.spotter || attack.triptych) return;
  const source = state.models?.find(model => model.id === attack.attacker);
  const unit = hudUnit(attack.target);
  const targets = state.models?.filter(model => hudUnit(model.id) === unit && model.position && model.wounds > 0) ?? [];
  // Allocation and distance-dependent abilities are not part of this estimate.
  if (!source?.position || targets.length !== 1) return;
  const target = targets[0];
  const weapon = boardModelProfile(state, source)?.weapons?.[attack.weapon];
  const profile = boardModelProfile(state, target);
  if (!weapon || !profile?.toughness || !profile.save || weapon.modeGroup) return;
  const abilities = automaticWeaponAbilities(weapon, target.keywords ?? []);
  if (!abilities || abilities.rapidFire || abilities.melta || abilities.blast) return;
  const pool = { ...weapon, weapons: attack.weaponCount ?? 1 };
  const defender = { remainingWounds: target.wounds, save: profile.save, invulnerable: profile.invulnerable,
    feelNoPain: feelNoPainThreshold(state, target), mortalFeelNoPain: feelNoPainThreshold(state, target, true) };
  let seed = 39187;
  const die = (sides = 6) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return 1 + Math.floor(seed / 4294967296 * sides);
  };
  let damage = 0;
  for (let i = 0; i < 128; i++) {
    const result = resolveOrderedAttackPool(pool, profile.toughness, [defender], die, abilities,
      { woundBonus: Number(!!abilities.lance && !!attack.mode), criticalWound: abilities.anti?.threshold ?? 6 });
    damage += target.wounds - result.remainingWounds[0];
  }
  return damage / 128;
}

export function unspentChargeUnits(state: Snapshot, actor: Seat) {
  if (state.phase !== 3 || state.active !== actor || state.pending?.type !== 'transition' ||
      state.pending.endTurn || state.pending.reaction) return [];
  const units = new Map<string, NonNullable<Snapshot['models']>>();
  for (const model of state.models ?? []) {
    if (!model.position || model.wounds <= 0 || model.owner !== actor) continue;
    const key = hudUnit(model.id);
    const existing = units.get(key) ?? [];
    existing.push(model);
    units.set(key, existing);
  }
  const phase = { ...state, pending: null };
  return [...units].flatMap(([key, members]) => phase.charges?.[key]?.phase !== [phase.round, phase.active, phase.phase].join(':') &&
    !declareChargeIssue(phase, actor, members) && eligibleChargeTargets(phase, actor, members).size ? [members[0].unit] : []);
}

export function replayPointSwings(initial: Snapshot, events: readonly (Omit<MatchEvent,'after'> & {after:Pick<Snapshot,'round'|'scores'>})[]) {
  let scores = [totalPoints(initial.scores?.[1]), totalPoints(initial.scores?.[2])];
  return events.flatMap((event, index) => {
    if (event.voided) return [];
    const next = [totalPoints(event.after.scores?.[1]), totalPoints(event.after.scores?.[2])];
    const left = next[0] - scores[0], right = next[1] - scores[1];
    scores = next;
    return left !== right && left >= 0 && right >= 0 ? [{
      frame: index + 1, version: event.version, round: event.after.round, change: left - right,
      deltas: [left, right], label: event.label.split(' · ИИ: ')[0],
    }] : [];
  }).sort((a, b) => Math.abs(b.change) - Math.abs(a.change) || a.frame - b.frame).slice(0, 3);
}
