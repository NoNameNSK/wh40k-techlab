import { attackHudUnits, hudUnit, profileDamageEstimate, unspentChargeUnits } from './battle-hud';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { sensorSweepRemovalOptions, consecrateOptions, daemonDetachmentAbilityOptions, totalPoints } from '@techlab/protocol';
import { attackDefenceStratagem, attackDefenceStratagemNames, pendingAttackStratagemOptions, rosterStratagemPayments, rosterStratagemTargets } from '@techlab/protocol';
import { choosesMultipleRerolls, fightStanceOption, unitPsychicOptions, warpmeldSacrificeOptions } from '@techlab/protocol';
import { playerLabel } from './player-label';
import { DecisionNotice, DecisionPrompt, useDecisionTurn } from './decision-prompt';
import { AttackDiceWindow } from './attack-dice';
import type { ReactNode } from 'react';
import { counterstrategistOptions, krootPackmatesOptions, moraleAbilityOptions, mortarionReactionOptions, phaseAreaDamageSources,
  phaseDefenceOption, proximityChoiceDuringTransition, riseToChallengeOptions, timedEnemyMarkOptions } from '@techlab/protocol';
import { airRaidOptions, airRaidRules, boardModelProfile, enemyWithin, guardOrderOptions, hasDeepStrike, hasModelRule, isEndOfBattleRound, phases, reactiveEmbarkOptions,
  detachmentReserveExitOptions, detachmentReserveExitRules, miracleOptions, repairOptions, reserveReturnOptions, retreatBelowTargets,
  stratagemDiscounts, subterraneanArrivalTargets, tunnelNetworkOptions,
  resurrectionOrbTargets, tyrannoformedTargets, vanguardSurpriseAssaultOptions, type Command, type Room, type Seat, type Snapshot } from '@techlab/protocol';

type Pending = NonNullable<Snapshot['pending']>;

function attackUnitLabel(snapshot: Snapshot, unit: string, fallback = unit) {
  const models = snapshot.models ?? [];
  const model = models.find(entry => hudUnit(entry.id) === unit);
  if (!model) return fallback;
  const index = Number(unit.split('-')[1]);
  return Number.isInteger(index) && models.some(other =>
    other.owner === model.owner && other.unit === model.unit && hudUnit(other.id) !== unit)
    ? model.unit + ' №' + (index + 1) : model.unit;
}

function attackParticipants(snapshot: Snapshot, pending: Pending) {
  if (pending.type !== 'shot' && pending.type !== 'manualShooting' && pending.type !== 'manualFight') return;
  const models = snapshot.models ?? [];
  const units = pending.type === 'shot' ? attackHudUnits(pending) : {
    attackers: [hudUnit(pending.attacker)], targets: [...new Set(pending.targets.map(target => hudUnit(target.unit)))],
  };
  const name = (unit: string) => attackUnitLabel(snapshot, unit);
  const targets = units.targets.map(unit => {
    const living = models.filter(model => hudUnit(model.id) === unit && model.position && model.wounds > 0);
    return { unit, name: name(unit), count: living.length };
  });
  const actual = pending.type === 'shot' ? undefined : pending.remaining.reduce((sum, row) =>
    sum + Math.max(0, (models.find(model => model.id === row.id)?.wounds ?? row.wounds) - row.wounds), 0);
  return { attacker: units.attackers.map(name).join(' · '), targets, actual,
    melee: pending.type === 'manualFight' || pending.type === 'shot' && pending.mode === 'melee' };
}

function requestDetails(room: Room, pending: Pending, me: Seat) {
  const { snapshot } = room;
  switch (pending.type) {
    case 'transition':
      return { title: pending.endTurn ? 'Конец хода' : 'Завершение фазы', detail: phases[snapshot.phase] + ' · раунд ' + snapshot.round + ' · ' + playerLabel(snapshot.active, me) +
        (isEndOfBattleRound(snapshot) ? ' · конец боевого раунда' : '') };
    case 'rollback':
      return { title: 'Откат действия', detail: 'Откат к состоянию перед событием №' + pending.target };
    case 'score':
      return { title: 'Начисление очков', detail: playerLabel(pending.player, me) + ' · ' + pending.value + ' VP · ' +
        { primary: 'основная миссия', secondary: 'дополнительные миссии', battleReady: 'Battle Ready' }[pending.category] };
    case 'cardScore':
      return { title: 'Очки за миссию', detail: playerLabel(pending.player, me) + ' · +' + pending.points + ' VP · ' +
        (snapshot.missions?.pack.secondary.find(card => card.id === pending.card)?.name ?? pending.card) };
    case 'finish':
      return { title: 'Завершение партии', detail: pending.reason + ' · ' +
        playerLabel(1, me) + ' ' + totalPoints(snapshot.scores?.[1]) + ' VP / ' +
        playerLabel(2, me) + ' ' + totalPoints(snapshot.scores?.[2]) + ' VP' };
    case 'manualShooting':
    case 'manualFight':
      return { title: (pending.type === 'manualFight' ? 'Ближний бой' : snapshot.manualOverwatch?.owner === pending.player ? 'Fire Overwatch' : 'Стрельба') +
        ' по внешним кубам', detail: [
        snapshot.models?.find(model => model.id === pending.attacker)?.unit ?? pending.attacker,
        ...(pending.hazardousWeapons ? ['Treason of Tzeentch · Hazardous D6: ' + pending.hazardousWeapons] : []),
        ...pending.targets.map(({ unit, hit, weapons, repulsorSaveSixes, rapturousWounds }) => [
          (snapshot.models?.find(model => model.id.startsWith(unit + '-'))?.unit ?? unit), hit ? 'есть попадания' : 'без попаданий',
          repulsorSaveSixes === undefined ? undefined : 'Repulsor Grid · шестёрок на спасбросках: ' + repulsorSaveSixes,
          rapturousWounds === undefined ? undefined : 'Rapturous Blows · успешных ранений Palatine: ' + rapturousWounds,
          ...(weapons ?? []).map(({ model, index }) => {
            const source = snapshot.models?.find(entry => entry.id === model);
            const weapon = source && boardModelProfile(snapshot, source)?.weapons?.[index];
            return (source?.name ?? model) + ' · ' + (weapon?.name ?? index + 1);
          }),
        ].filter(Boolean).join(' · ')),
        ...pending.remaining.map(({ id, wounds, destroyedBy, destroyedByWeapon }) => {
          const model = snapshot.models?.find(model => model.id === id);
          const killer = destroyedBy && snapshot.models?.find(model => model.id === destroyedBy);
          const weapon = killer && destroyedByWeapon !== undefined ? boardModelProfile(snapshot, killer)?.weapons?.[destroyedByWeapon] : undefined;
          return (model?.name ?? id) + ' ' + id + ' · раны ' + model?.wounds + ' → ' + wounds +
            (killer ? ' · уничтожил ' + killer.name + ' ' + killer.id : '') + (weapon ? ' · ' + weapon.name : '');
        }),
        pending.type === 'manualFight' ? pending.note : undefined,
      ].filter(Boolean).join(' · ') };
    case 'shot': {
      const label = pending.mode === 'melee' ? 'Предложена атака в ближнем бою' : pending.overwatch ? 'Предложен Fire Overwatch' : pending.indirect ?
        'Предложена непрямая стрельба' : 'Предложена стрельба';
      return { title: pending.plasmaWarhead ? 'Plasma Warhead' : pending.mode === 'melee' ? 'Ближний бой' : pending.overwatch ? 'Fire Overwatch' : pending.indirect ? 'Непрямая стрельба' : 'Стрельба',
        detail: room.events.filter(event => !event.voided &&
        event.label.startsWith(label)).at(-1)?.label ?? label };
    }
    case 'terrainHeight':
      return { title: 'Высота террейна', detail: [
        snapshot.layout?.terrain[pending.index]?.name,
        pending.section !== undefined && 'Стена ' + (pending.section + 1) + ', нижняя отметка ' + pending.bottom + '″',
        pending.platform !== undefined && 'Площадка ' + (pending.platform + 1),
        'Предложенная высота ' + pending.height + '″',
        pending.related?.length && 'Однотипных элементов: ' + (pending.related.length + 1),
      ].filter(Boolean).join(' · ') };
  }
}

export function SigilRetarget({ plan, own, connected, error, act }: {
  plan: NonNullable<Extract<Pending, { type: 'shot' }>['sigilRetarget']>;
  own: boolean; connected: boolean; error?: string; act: (action: Command['action']) => void;
}) {
  const [targets, setTargets] = useState<Record<number, string>>({});
  if (!own) return <p role="status">Sigil of Exigence · атакующий переназначает затронутые орудия.</p>;
  return <DecisionPrompt portal title="Sigil of Exigence · переназначение" active={connected}
    detail="Выберите новые цели только для орудий, потерявших прежнюю цель. Остальные назначения не меняются.">
    {plan.locked.map(({ slot, weapon, target }) => <p key={slot}>{weapon} → {target} · назначение сохранено</p>)}
    {plan.slots.map(({ slot, weapon, targets: options }) => <label key={slot}>{weapon}
      <select value={targets[slot] ?? ''} onChange={event => setTargets(current => ({ ...current, [slot]: event.target.value }))}>
        <option value="">Не стрелять этим орудием</option>
        {options.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </select>
    </label>)}
    {error && <p role="alert">{error}</p>}
    <button type="button" onClick={() => act({ type: 'resolveSigilRetarget',
      targets: plan.slots.flatMap(({ slot }) => targets[slot] ? [{ slot, target: targets[slot] }] : []) })}>
      Подтвердить переназначение
    </button>
  </DecisionPrompt>;
}

export function Approval({ room, pending, me, connected, error, act, missionScoring }: {
  room: Room; pending: Pending; me: Seat; connected: boolean; error?: string; act: (action: Command['action']) => void;
  missionScoring?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const detailId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const [allocation, setAllocation] = useState<string[]>();
  const [miracleSaveKey, setMiracleSaveKey] = useState('');
  const [offerCommandReroll, setOfferCommandReroll] = useState(true);
  const [phaseDamagePriority, setPhaseDamagePriority] = useState<string[]>([]);
  const endTurn = pending.type === 'transition' && pending.endTurn;
  const turnKey = room.snapshot.round + ':' + room.snapshot.active;
  const [secondaryRefusal, setSecondaryRefusal] = useState<{ turn: string; cards: string[] }>();
  const ownSecondaryCards = pending.type === 'transition' && room.snapshot.phase === 4 && !pending.reaction && !pending.guardians && !pending.missionsSettled
    ? room.snapshot.missions?.players?.[me]?.active ?? [] : [];
  const declineSecondaries = (secondaryRefusal?.turn === turnKey ? secondaryRefusal.cards :
    pending.type === 'transition' ? pending.declinedSecondaries?.[me] ?? [] : []).filter(card => ownSecondaryCards.includes(card));
  const reaction = pending.type === 'transition' ? pending.reaction : null;
  const attackStratagems = pendingAttackStratagemOptions(room.snapshot);
  const sigilRetarget = pending.type === 'shot' ? pending.sigilRetarget : undefined;
  const needsApproval = !sigilRetarget && !reaction && !pending.approvals.includes(me) && !attackStratagems.length;
  const canReact = pending.type === 'transition' && !endTurn && room.snapshot.active !== me && !reaction;
  const resolvingReturn = pending.type === 'transition' &&
    (!!room.snapshot.reanimation || room.snapshot.willOfIron?.some(entry => entry.roll));
  const raidOwner = room.snapshot.active === 1 ? 2 : 1;
  const resolvingAirRaid = pending.type === 'transition' && (airRaidOptions(room.snapshot, raidOwner).length > 0 ||
    [...airRaidRules.keys()].some(rule => room.snapshot.floatingDeathDamage?.rule === rule));
  const proximity = room.snapshot.proximityMove;
  const resolvingProximity = proximity && proximity.options.some(option => proximityChoiceDuringTransition(room.snapshot, proximity.owner, option.rule));
  const actionable = !resolvingReturn && !resolvingAirRaid && !resolvingProximity && (needsApproval || canReact);
  const attackRoll = room.snapshot.attackRollWindow;
  const decisionTurn = useDecisionTurn(titleId, actionable && !attackRoll, 0);
  const showDialog = decisionTurn && !collapsed;
  useEffect(() => {
    if (!actionable) setCollapsed(false);
    if (showDialog && !dialog.current?.open) dialog.current?.showModal();
  }, [actionable, showDialog]);

  const { title, detail } = endTurn && missionScoring
    ? { title: 'Подсчёт миссий', detail: 'Раунд ' + room.snapshot.round + ' · ход завершает ' +
      playerLabel(room.snapshot.active, me) + '. Проверьте начисления за конец хода. ЛКМ добавляет VP, ПКМ снимает.' }
    : endTurn && room.snapshot.missions?.players
    ? { title: 'Эффекты конца хода', detail: 'Выполните доступные эффекты или подтвердите переход.' }
    : pending.type === 'transition' && pending.guardians
    ? { title: 'Guardians of the Machine', detail: 'Techmarine может выполнить Heroic Intervention после чарджа соперника' }
    : requestDetails(room, pending, me);
  const attack = attackParticipants(room.snapshot, pending);
  const chargeUnits = useMemo(() => needsApproval ? unspentChargeUnits(room.snapshot, me) : [],
    [room.snapshot, me, needsApproval]);
  const estimate = useMemo(() => pending.type === 'shot' && !attackRoll && !pending.sigilRetarget
    ? profileDamageEstimate(room.snapshot, pending) : undefined, [room.snapshot, pending, attackRoll]);
  const participants = attack && <div className="attack-participants" aria-label="Участники атаки">
    <span><b>{attack.melee ? 'Атакует' : 'Стреляет'}</b> {attack.attacker}</span>
    {!!attack.targets.length && <span><b>{attack.targets.length === 1 ? 'Цель' : 'Цели'}</b>{attack.targets.map(target =>
      <span className="attack-target-chip" key={target.unit}>{target.name} · моделей: {target.count}</span>)}</span>}
    {pending.type === 'shot' && !attackRoll && <small>{estimate === undefined
      ? 'Прогноз недоступен для этой атаки.'
      : 'Прогноз по профилю: ≈ ' + estimate.toFixed(1) + ' ран (без укрытия и реакций).'}</small>}
    {attack.actual !== undefined && <small>Введённый результат: потеряно ран — {attack.actual}</small>}
    {pending.type === 'shot' && pending.player !== me &&
      <small>Ваш запас: {room.snapshot.scores?.[me]?.cp ?? 0} CP. Цена указана на кнопках защиты.</small>}
  </div>;
  const groups = pending.type === 'shot' ? pending.defenceGroups ?? [] : [];
  const miracleSaveOptions = needsApproval && pending.type === 'shot' && pending.player !== me
    ? [...new Set(groups.length ? groups.map(group => group.target) : [pending.target.split('-').slice(0, 2).join('-')])]
      .filter(unit => typeof unit === 'string')
      .flatMap(unit => miracleOptions(room.snapshot, me, unit).map(die => ({
        key: unit + ':' + die.id, unit, die: die.id, value: die.value,
        label: groups.find(group => group.target === unit)?.label ?? unit,
      }))) : [];
  const miracleSave = miracleSaveOptions.find(option => option.key === miracleSaveKey);
  const groupOrder = allocation?.length === groups.length && allocation.every(id => groups.some(group => group.id === id))
    ? allocation.map(id => groups.find(group => group.id === id)!) : groups;
  function prioritizeGroup(index: number) {
    const order = groupOrder.map(group => group.id);
    [order[index - 1], order[index]] = [order[index], order[index - 1]];
    setAllocation(order);
  }
  const ability = pending.type === 'transition' && room.snapshot.firstPlayer && (!reaction || reaction === me) && <details>
    <summary>Записать способность</summary>
    <form onSubmit={event => {
      event.preventDefault();
      const data = new FormData(event.currentTarget);
      const name = String(data.get('abilityName') ?? '').trim();
      const effect = String(data.get('abilityEffect') ?? '').trim();
      if (!name || !effect) return;
      act({ type: 'recordTimedAbility', name, effect });
      event.currentTarget.reset();
    }}>
      <label>Способность <input name="abilityName" required maxLength={120} /></label>
      <label>Эффект <input name="abilityEffect" required maxLength={200} /></label>
      <button disabled={!connected}>Записать в журнал</button>
    </form>
  </details>;
  const models = room.snapshot.models ?? [];
  const daemonEndFight = pending.type === 'transition' && room.snapshot.phase === 4 ? models.flatMap(model =>
    daemonDetachmentAbilityOptions(room.snapshot, me, model.id).map(option =>
      <button type="button" key={option.key} disabled={!connected}
        onClick={() => act({ type: 'useDaemonDetachmentAbility', id: model.id, rule: option.rule })}>
        {option.rule} · {model.unit}
      </button>)) : [];
  const sacrifices = new Map(models.filter(model => warpmeldSacrificeOptions(room.snapshot, me, model.id).includes('defence'))
    .map(model => [model.id.split('-').slice(0, 2).join('-'), model]));
  const defenseStances = new Map(pending.type === 'shot' && pending.mode === 'melee' && pending.player !== me ? models.flatMap(model => {
    const stance = fightStanceOption(room.snapshot, me, model.id);
    return stance?.defense ? [[stance.unit, { stance, model }] as const] : [];
  }) : []);
  const stanceLabels = { strength: '+1 Strength', toughness: '+1 Toughness', hitBonus: '+1 к попаданию', hitPenalty: 'Враг получает −1 к попаданию' };
  const stanceControls = [...defenseStances.values()].map(({ stance, model }) => <div key={stance.unit} className="actions approval-ability" role="status">
    <strong>{model.unit} · {stance.rule}</strong>
    {stance.modes.map(mode => <button type="button" key={mode} disabled={!connected}
      onClick={() => act({ type: 'selectFightStance', id: model.id, mode })}>{stanceLabels[mode]}</button>)}
  </div>);
  const defensivePowers = new Map(pending.type === 'shot' && pending.player !== me ? models.flatMap(model =>
    unitPsychicOptions(room.snapshot, me, model.id).filter(option => option.rule.phase === 'targeted')
      .map(option => [option.key, { option, model }] as const)) : []);
  const psychicControls = [...defensivePowers.values()].map(({ option, model }) => <div key={option.key} className="actions approval-ability">
    <strong>{model.unit}</strong>
    <button type="button" disabled={!connected}
      onClick={() => act({ type: 'resolveUnitPsychic', id: model.id, rule: option.rule.rule })}>{option.rule.rule}</button>
  </div>);
  const detachmentDefences = (['Rapid Regeneration', 'Death Frenzy', 'Armour of Abhorrence', 'Protection of the Dark Prince',
    'Ablative Carapace', 'Reinforced Hive Node', 'Unseen Lurkers', 'Teeming Masses', 'Preservation Imperative', 'Savage Roar', 'Alien Physiology',
    'Delight in Agony', 'Possessive Mania', ...attackDefenceStratagemNames] as const)
    .flatMap(rule => rosterStratagemTargets(room.snapshot, me, rule, true).flatMap(target =>
      (target.pairRequired ? target.supportPartners ?? [] : [undefined, ...(target.supportPartners ?? [])]).flatMap(partner => {
        const units = partner ? [target.unit, partner.unit] : [target.unit];
        return rosterStratagemPayments(room.snapshot, me, units, rule).map(payment => <button
        key={[rule, ...units, payment.discount].join(':')} type="button" disabled={!connected}
        onClick={() => act({ type: 'useRosterStratagem', rule, units, discount: payment.discount })}>
        {rule} · {attackUnitLabel(room.snapshot, target.unit, target.name)}{partner ? ' + ' + attackUnitLabel(room.snapshot, partner.unit, partner.name) : ''} · {payment.label}{rule === 'Ablative Carapace' ? ' · FNP ' + (target.fortified ? '4+' : '5+') : ''}
        {attackDefenceStratagem(rule)?.feelNoPain ? ' · FNP ' + attackDefenceStratagem(rule)!.feelNoPain + '+' +
          (attackDefenceStratagem(rule)?.feelNoPainUnitKeyword ? ' для ' + attackDefenceStratagem(rule)!.feelNoPainUnitKeyword : '') : ''}
        {target.invulnerable ? ' · Invulnerable ' + target.invulnerable + '+' : ''}
        {target.noEffect && ' · Без эффекта'}
        {target.enablesAura && ' · Аура 3″'}
        {attackDefenceStratagem(rule)?.damageReduction && ' · Damage −1'}
        {attackDefenceStratagem(rule)?.invulnerableRerollOnes && ' · переброс 1 для Invulnerable Save'}
        {attackDefenceStratagem(rule)?.woundPenalty && ' · −1 к Wound'}
        {attackDefenceStratagem(rule)?.toughnessBonus && ' · +' + attackDefenceStratagem(rule)?.toughnessBonus + ' Toughness'}
        {attackDefenceStratagem(rule)?.armourSave && ' · Save ' + attackDefenceStratagem(rule)?.armourSave + '+'}
        {attackDefenceStratagem(rule)?.feelNoPainAgainstShocked && ' · FNP 5+ от Battle-shocked'}
        {attackDefenceStratagem(rule)?.feelNoPainAgainstDamageOne && ' · FNP 5+ против Damage 1'}
        {attackDefenceStratagem(rule)?.psychicFeelNoPain && ' · FNP 4+ против Psychic'}
        {(attackDefenceStratagem(rule)?.attackerHazardous || attackDefenceStratagem(rule)?.incomingPsychicHazardous) && ' · Hazardous'}
        {attackDefenceStratagem(rule)?.stealth && ' · Stealth'}
        {attackDefenceStratagem(rule)?.detectionReduction && ' · −3″ к обнаружению'}
        {attackDefenceStratagem(rule)?.cover && ' · укрытие'}
        {target.noEffect && ' · отряд вне зоны цели'}
      </button>);
      })));
  const surpriseAssault = vanguardSurpriseAssaultOptions(room.snapshot, me);
  const ownUnits = new Map<string, typeof models>();
  if (pending.type === 'transition' && room.snapshot.phase === 4) {
    for (const model of models.filter(model => model.owner === me && model.wounds > 0)) {
      const key = model.id.split('-').slice(0, 2).join('-');
      const members = ownUnits.get(key);
      if (members) members.push(model);
      else ownUnits.set(key, [model]);
    }
  }
  const hunter = !endTurn && [...ownUnits.values()].map(unit => {
    const profiles = unit.map(model => boardModelProfile(room.snapshot, model) ?? { keywords: model.keywords ?? [] });
    if (!profiles.some(model => hasModelRule(model, 'Subterranean Hunter')) || unit.some(model =>
      !model.position || enemyWithin(model, model.position, model.angle ?? 0, models, 2, 5))) return null;
    const anchor = unit[0];
    return <div className="actions approval-ability" key={anchor.id}>
      <strong>Subterranean Hunter</strong><span>{anchor.unit}</span>
      {([['reserve', 'В резервы'], ['deepStrike', 'В Deep Strike']] as const)
        .filter(([mode]) => mode === 'reserve' || hasDeepStrike({ models: profiles })).map(([mode, label]) =>
        <button type="button" key={mode} disabled={!connected}
          onClick={() => act({ type: 'returnToReserves', id: anchor.id, mode, source: { kind: 'subterraneanHunter' } })}>{label}</button>)}
    </div>;
  });
  const orbAvailable = pending.type === 'transition' && models.some(model =>
    model.owner === me && resurrectionOrbTargets(room.snapshot, me, model.id).size);
  const orbNotice = orbAvailable && <span>Resurrection Orb доступна в радиальном меню носителя до смены фазы.</span>;
  const embarkAvailable = pending.type === 'transition' && models.some(model =>
    model.owner === me && reactiveEmbarkOptions(room.snapshot, me, model.id)?.targets.size);
  const embarkNotice = embarkAvailable && <span>Реактивную посадку можно разыграть из радиального меню транспорта.</span>;
  const reserveAvailable = pending.type === 'transition' && [...ownUnits.values()].some(group =>
    reserveReturnOptions(room.snapshot, me, group[0].id).length > 0);
  const reserveNotice = reserveAvailable && <span>Возврат в резерв доступен из радиального меню отряда.</span>;
  const retreatBelowAvailable = retreatBelowTargets(room.snapshot, me).length > 0;
  const invisibleHunterAvailable = retreatBelowTargets(room.snapshot, me, 'Invisible Hunter').length > 0;
  const scannerGheistAvailable = retreatBelowTargets(room.snapshot, me, 'Scanner Gheist').length > 0;
  const warpPlungeAvailable = retreatBelowTargets(room.snapshot, me, 'Warp Plunge').length > 0;
  const detachmentExits = detachmentReserveExitRules.filter(rule => detachmentReserveExitOptions(room.snapshot, me, rule)?.targets.length);
  const micronodesAvailable = tyrannoformedTargets(room.snapshot, me, 'Synaptic Micronodes').length > 0;
  const enfiladingAvailable = subterraneanArrivalTargets(room.snapshot, me, 'Enfilading Emergence').length > 0;
  const networkAvailable = tunnelNetworkOptions(room.snapshot, me).length > 0;
  const repairAvailable = pending.type === 'transition' && room.snapshot.phase === 1 && models.some(model =>
    model.owner === me && repairOptions(room.snapshot, me, model.id)?.targets.size);
  const repairNotice = repairAvailable && <span>Ремонт доступен из радиального меню модели в конце Movement.</span>;
  const orderAvailable = models.some(model => model.owner === me && guardOrderOptions(room.snapshot, me, model.id));
  const orderNotice = orderAvailable && <span>Офицер может выдать приказ в конце фазы.</span>;
  const movementAbility = pending.type === 'transition' && (room.snapshot.phase === 1 || room.snapshot.phase === 4) && models.some(model =>
    model.owner === me && (timedEnemyMarkOptions(room.snapshot, me, model.id).length ||
      counterstrategistOptions(room.snapshot, me, model.id) ||
      moraleAbilityOptions(room.snapshot, me, model.id).some(option => option.rule === 'Drone Harassment Tactics')));
  const phaseDamageSources = pending.type === 'transition' && !reaction && !endTurn ? phaseAreaDamageSources(room.snapshot) : [];
  const phaseDamageNotice = [...new Set(phaseDamageSources.map(option => option.rule.name))].join(', ');
  const phaseDamageRanks = new Map(phaseDamagePriority.map((key, index) => [key, index]));
  const phaseDamageOrder = phaseDamageSources.sort((a, b) => (phaseDamageRanks.get(a.key) ?? phaseDamagePriority.length) -
    (phaseDamageRanks.get(b.key) ?? phaseDamagePriority.length));
  const canOrderPhaseDamage = needsApproval && me === room.snapshot.active && phaseDamageOrder.length > 1;
  const mortarionAvailable = pending.type === 'shot' && models.some(model => mortarionReactionOptions(room.snapshot, me, model.id));
  const packmates = pending.type === 'shot' && krootPackmatesOptions(room.snapshot, pending.player === 1 ? 2 : 1).length > 0;
  const ownPackmates = packmates && pending.type === 'shot' && pending.player !== me;
  const packmatesNotice = packmates && <span>{ownPackmates ? 'Kroot Packmates · выберите Krootox Riders в радиальном меню' :
    'Соперник принимает решение о Kroot Packmates'}</span>;
  const status = <span>Подтверждения {pending.approvals.length}/2</span>;
  const cancel = resolvingProximity || endTurn || pending.type === 'transition' && pending.guardians || pending.type === 'shot' && pending.sigilLocked ? null :
    <button type="button" disabled={!connected} onClick={() => act({ type: 'cancel' })}>Отменить предложение</button>;
  const rollPrompt = (name: string, content: ReactNode) => <DecisionPrompt key={attackRoll?.stage + ':' + name}
    title={name} active={connected && attackRoll?.owner === me}>{participants}{content}</DecisionPrompt>;
  if (sigilRetarget && pending.type === 'shot') return <SigilRetarget plan={sigilRetarget} own={pending.player === me}
    connected={connected} error={error} act={act} />;
  if (attackStratagems.length && pending.type === 'shot' && !attackRoll) return pending.player === me ?
    <DecisionPrompt title={attackStratagems[0].rule} detail={detail} active={connected}>
      {participants}
      {attackStratagems.map(({ rule, target, payment }) => <button type="button" key={rule + ':' + (payment.discount ?? '')}
        onClick={() => act({ type: 'useRosterStratagem', rule, units: [target.unit], discount: payment.discount })}>
        {rule} · {target.name} · {payment.label}
      </button>)}
      <button type="button" onClick={() => act({ type: 'declineAttackStratagem' })}>Продолжить без стратагемы</button>
      {cancel}
    </DecisionPrompt> : <>{participants}<p role="status">Атакующий выбирает стратагему · {detail}</p>{cancel}</>;
  if (attackRoll?.stage === 'casualty') return null;
  if (attackRoll?.stage === 'lethalHits') {
    const count = attackRoll.lethalCriticalHits ?? 0;
    const resolve = (lethalAutoWounds: number) => act({ type: 'resolveAttackRoll', choice: { lethalAutoWounds } });
    return rollPrompt('Lethal Hits', <aside className="approval-notice" aria-label="Lethal Hits">
      <p role="status">{playerLabel(attackRoll.owner, me)} · {attackRoll.weapon} → {attackRoll.target} · критических попаданий: {count}</p>
      <p>Автоматические ранения не считаются критическими. За остальные попадания нужно бросить на ранение.</p>
      {attackRoll.owner === me && <div className="actions">
        <button type="button" disabled={!connected} onClick={() => resolve(count)}>Применить ко всем</button>
        <button type="button" disabled={!connected} onClick={() => resolve(0)}>Бросить за все попадания</button>
        {count > 1 && <form key={room.version} className="actions" onSubmit={event => {
          event.preventDefault();
          const amount = Number(new FormData(event.currentTarget).get('amount'));
          if (connected && Number.isInteger(amount) && amount >= 1 && amount < count) resolve(amount);
        }}>
          <label>Автоматические ранения <input type="number" name="amount" min={1} max={count - 1} defaultValue={1} required /></label>
          <button type="submit" disabled={!connected}>Подтвердить выбор</button>
        </form>}
      </div>}
    </aside>);
  }
  const repeat = riseToChallengeOptions(room.snapshot)[0];
  if (repeat) return rollPrompt('Rise to the Challenge', <aside className="approval-notice">
    <strong>{playerLabel(repeat.owner, me)} · {repeat.name}</strong>
    <p>Носитель может сражаться ещё раз.</p>
    {repeat.owner === me && <div className="actions">
      <button type="button" disabled={!connected} onClick={() => act({ type: 'useRiseToChallenge', id: repeat.id, mode: 'lethal' })}>Lethal Hits</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'useRiseToChallenge', id: repeat.id, mode: 'sustained' })}>Sustained Hits 1</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'useRiseToChallenge', id: repeat.id })}>Пропустить</button>
    </div>}
  </aside>);
  const darkBlessings = models.map(model => phaseDefenceOption(room.snapshot, model.owner, model.id))
    .find(option => option?.rule.name === 'Dark Blessings');
  if (darkBlessings) return rollPrompt(darkBlessings.rule.name, <aside className="approval-notice">
    <strong>{playerLabel(darkBlessings.source.owner, me)} · {darkBlessings.source.name}</strong>
    <p>Неуязвимый спасбросок 3+ до конца фазы.</p>
    {darkBlessings.source.owner === me && <div className="actions">
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolvePhaseDefence', id: darkBlessings.source.id, use: true })}>Применить</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolvePhaseDefence', id: darkBlessings.source.id, use: false })}>Пропустить</button>
    </div>}
  </aside>);
  if (attackRoll?.stage === 'savePoolOrder') return rollPrompt(attackRoll.rule, <aside className="approval-notice" aria-label={attackRoll.rule}>
    <div role="status"><strong>{attackRoll.rule}</strong><span>{playerLabel(attackRoll.owner, me)} · {attackRoll.target}</span></div>
    {attackRoll.owner === me && <div className="actions">
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'change' })}>
        Сначала Critical Wounds (+{attackRoll.savePools?.ap ?? 1} AP) · {attackRoll.savePools?.critical}
      </button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'keep' })}>
        Сначала обычные Wounds · {attackRoll.savePools?.ordinary}
      </button>
    </div>}
  </aside>);
  if (attackRoll?.stage === 'hazard') return rollPrompt('Hazardous', <aside className="approval-notice" aria-label="Hazardous">
    <div role="status"><strong>Hazardous</strong><span>{playerLabel(attackRoll.owner, me)} · D6: {attackRoll.value}
      {!!attackRoll.hazardPenalty && (attackRoll.hazardPenalty > 0 ? ' − ' + attackRoll.hazardPenalty : ' + ' + (-attackRoll.hazardPenalty))}</span></div>
    {attackRoll.owner === me && <div className="actions">
      {attackRoll.hazardRerolls?.map(offer => <button key={offer.source} type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveAttackRoll', choice: { hazardReroll: offer.source } })}>
        {offer.name} · {offer.source === 'Fates in Flux' ? '1 Flux token' : offer.cost + ' CP'}
      </button>)}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'keep' })}>Оставить бросок</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'pass' })}>Пропустить все перебросы этой атаки</button>
    </div>}
  </aside>);
  if (attackRoll?.stage === 'precision') return rollPrompt('Precision', <aside className="approval-notice" aria-label="Precision">
    <div role="status"><strong>Precision</strong>
      <span>{playerLabel(attackRoll.owner, me)} · ранений: {attackRoll.precisionWounds} · {attackRoll.target}</span>
    </div>
    {attackRoll.owner === me && <div className="actions">
      {attackRoll.precisionTargets?.map(id => <button key={id} type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveAttackRoll', choice: { precisionTarget: id } })}>
        {models.find(model => model.id === id)?.name ?? 'CHARACTER'} · {id} · видимая модель
      </button>)}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'pass' })}>
        Обычный порядок распределения
      </button>
    </div>}
  </aside>);
  if (attackRoll?.commandRerolls && attackRoll.rerollDice) return rollPrompt(attackRoll.rule, <aside className="approval-notice" aria-label={attackRoll.rule}>
    <p role="status">{playerLabel(attackRoll.owner, me)} выбирает переброс</p>
    <AttackDiceWindow window={attackRoll} />
    {attackRoll.owner === me && <div className="actions">
      <form className="actions" key={attackRoll.choices.length} onSubmit={event => {
        event.preventDefault();
        const button = (event.nativeEvent as SubmitEvent).submitter;
        const selected = new FormData(event.currentTarget).get('die');
        if (!connected || !(button instanceof HTMLButtonElement) || typeof selected !== 'string') return;
        const offer = attackRoll.commandRerolls?.[Number(button.value)];
        const miracle = new FormData(event.currentTarget).get('miracle');
        if (offer) act({ type: 'resolveAttackRoll', choice: { commandReroll: offer.source, rerollIndex: Number(selected),
          ...(typeof miracle === 'string' && miracle ? { miracle: Number(miracle) } : {}) } });
      }}>
        <label>Куб для переброса <select name="die" disabled={!connected}
          defaultValue={attackRoll.rerollDice.find(die => die.failed)?.index ?? attackRoll.rerollDice[0]?.index}>
          {attackRoll.rerollDice.map(die => <option key={die.index} value={die.index}>
            {(attackRoll.diceStage?.index ?? die.index) + 1} · {die.value}{die.failed ? ' · провал' : ''}
          </option>)}
        </select></label>
        {!!attackRoll.miracleRerollDice?.length && <label>Miracle Die для переброса <select name="miracle" disabled={!connected} defaultValue="">
          <option value="">Обычный переброс</option>
          {attackRoll.miracleRerollDice.map(die => <option key={die.id} value={die.id}>{die.value}</option>)}
        </select></label>}
        {attackRoll.commandRerolls.map((offer, index) => <button type="submit" key={offer.source} value={index} disabled={!connected}>
          {offer.source === 'Fates in Flux' ? offer.name + ' · 1 Flux token' :
            offer.source === 'Perfectly Adapted' ? offer.name : 'Перебросить один куб · ' + offer.cost + ' CP' + (offer.source ? ' · ' + offer.name : '')}
        </button>)}
      </form>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'keep' })}>Оставить этот бросок</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'pass' })}>Пропустить переброс этого типа</button>
    </div>}
  </aside>);
  if (attackRoll && choosesMultipleRerolls(attackRoll.rule) && attackRoll.rerollDice) return rollPrompt(attackRoll.rule,
    <aside className="approval-notice" aria-label={attackRoll.rule}>
      <p role="status">{playerLabel(attackRoll.owner, me)} выбирает переброс</p>
      <AttackDiceWindow window={attackRoll} />
      {attackRoll.owner === me && <form key={attackRoll.choices.length} onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const rerollIndices = attackRoll.mandatoryReroll ? attackRoll.rerollDice!.map(die => die.index) : data.getAll('die').map(Number);
        const miracle = data.get('miracle');
        const miracleIndex = data.get('miracleIndex');
        if (typeof miracle === 'string' && miracle && typeof miracleIndex === 'string' && miracleIndex) {
          const index = Number(miracleIndex);
          if (!rerollIndices.includes(index)) rerollIndices.push(index);
          act({ type: 'resolveAttackRoll', choice: { rerollIndices, miracle: Number(miracle), miracleIndex: index } });
        } else act({ type: 'resolveAttackRoll', choice: rerollIndices.length ? { rerollIndices } : 'keep' });
      }}>
        <fieldset disabled={!connected}>
          <legend>{attackRoll.mandatoryReroll ? 'Обязательный переброс всех указанных кубов' : 'Кубы для переброса'}</legend>
          {attackRoll.rerollDice.map(({ index, value, failed }) => <label key={index}>
            <input type="checkbox" name="die" value={index} defaultChecked={!!attackRoll.mandatoryReroll || failed} disabled={!!attackRoll.mandatoryReroll} />
            {index + 1} · D6: {value}{failed ? ' · провал' : ''}
          </label>)}
        </fieldset>
        {!!attackRoll.miracleRerollDice?.length && <>
          <label>Miracle Die для переброса <select name="miracle" disabled={!connected} defaultValue="">
            <option value="">Обычный переброс</option>
            {attackRoll.miracleRerollDice.map(die => <option key={die.id} value={die.id}>{die.value}</option>)}
          </select></label>
          <label>Куб для Miracle Die <select name="miracleIndex" disabled={!connected}
            defaultValue={attackRoll.rerollDice.find(die => die.failed)?.index ?? attackRoll.rerollDice[0]?.index}>
            {attackRoll.rerollDice.map(die => <option key={die.index} value={die.index}>{die.index + 1} · {die.value}</option>)}
          </select></label>
        </>}
        <button type="submit" disabled={!connected}>Подтвердить выбор</button>
        <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'keep' })}>{attackRoll.mandatoryReroll ? 'Обычный переброс всех' : 'Оставить кубы'}</button>
      </form>}
    </aside>);
  if (attackRoll?.rerollDice) return rollPrompt(attackRoll.rule, <aside className="approval-notice" aria-label={attackRoll.rule}>
    <p role="status">{playerLabel(attackRoll.owner, me)} выбирает переброс</p>
    <AttackDiceWindow window={attackRoll} />
    {attackRoll.owner === me && <div className="actions">
      {attackRoll.stage === 'damage' || ['Symphonic Payload', 'Nightforged Battery'].includes(attackRoll.rule) ? <button type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveAttackRoll', choice: { rerollIndex: 0 } })}>
        {attackRoll.stage === 'damage' ? 'Перебросить Damage' : 'Перебросить Attacks'}
      </button> :
      <label>Куб для переброса <select value="" disabled={!connected} onChange={event => {
        if (event.target.value) act({ type: 'resolveAttackRoll', choice: { rerollIndex: Number(event.target.value) } });
      }}>
        <option value="">Выбрать куб</option>
        {attackRoll.rerollDice.map(die => <option key={die.index} value={die.index}>
          {die.index + 1} · D6: {die.value}{die.failed ? ' · провал' : ''}
        </option>)}
      </select></label>}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'keep' })}>Оставить кубы этого пула</button>
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'pass' })}>Пропустить переброс этого типа</button>
    </div>}
  </aside>);
  const isDamageAllocation = attackRoll?.stage === 'allocation';
  const eaglesEye = attackRoll?.rule === 'Eagle’s Eye';
  const nullNodules = attackRoll?.rule === 'Null Nodules';
  const adeptOmnissiah = attackRoll?.rule === 'Adept of the Omnissiah';
  const isMortal = attackRoll?.stage === 'mortal';
  const isDestinedByFate = attackRoll?.rule === 'Destined by Fate';
  const necromechanic = attackRoll?.rule === 'Necromechanic' || attackRoll?.rule === 'Heretek Adept' || attackRoll?.rule === 'Blessing of the Dark Master';
  const shieldOfFaith = attackRoll?.rule === 'Shield of Faith';
  const mortalStratagem = attackRoll && (shieldOfFaith || attackDefenceStratagem(attackRoll.rule)?.mortalFeelNoPain) ? attackRoll.value : undefined;
  if (attackRoll) return rollPrompt(attackRoll.rule, <aside className="approval-notice" aria-label={attackRoll.rule}>
    <div role="status"><strong>{attackRoll.rule}</strong>
      <span>{playerLabel(attackRoll.owner, me)} · {(isDamageAllocation || isDestinedByFate || necromechanic) && attackRoll.diceStage ?
        (models.find(model => model.id === attackRoll.target)?.name ?? attackRoll.target) + ' · сейв ' +
        attackRoll.diceStage.rolls[0] + ' при ' + attackRoll.diceStage.threshold + '+' :
        adeptOmnissiah ? 'Выбранная цель · ' + (models.find(model => model.id === attackRoll.target)?.unit ?? attackRoll.target) :
        isDamageAllocation ? 'Атака распределена на ' + attackRoll.target :
        isMortal ? (shieldOfFaith ? 'Получена смертельная рана · ' : 'Распределяется смертельная рана · ') +
          (models.find(model => model.id === attackRoll.target)?.name ?? attackRoll.target) :
          ({ attacks: 'Число атак', hit: 'Hit', wound: 'Wound', save: 'Save', damage: 'Damage', allocation: '', mortal: '' })[attackRoll.stage] +
            (attackRoll.stage === 'damage' ? ' · результат: ' : ' · D6: ') + attackRoll.value}</span>
    </div>
    {attackRoll.owner === me && <div className="actions">
      {!shieldOfFaith && (!isDestinedByFate && !mortalStratagem || (room.snapshot.scores?.[me]?.cp ?? 0) > 0) &&
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'change' })}>
        {necromechanic ? 'Установить Damage 0' : eaglesEye ? 'Использовать InSv 3+' : nullNodules || adeptOmnissiah ? 'Feel No Pain 5+' : ['Protection of the Dark Prince', 'Catalytic Biofortification'].includes(attackRoll.rule) ?
        attackRoll.rule + ' · 1 CP' : isDestinedByFate ? 'Установить Damage 0 · 1 CP' : mortalStratagem ? 'FNP ' + mortalStratagem + '+ · 1 CP' : isDamageAllocation ? 'Установить Damage 0' :
        isMortal ? 'Призвать Watcher in the Dark' : attackRoll.rule === 'Ancestral Fortune' ? 'Заменить на 6 · 1 YP' : 'Заменить на 6'}</button>
      }
      {attackRoll.saveDamageDiscounts?.map(offer => <button key={offer.source} type="button" disabled={!connected}
        onClick={() => act({ type: 'resolveAttackRoll', choice: { saveDamageDiscount: offer.source } })}>
        {mortalStratagem ? 'FNP ' + mortalStratagem + '+ · ' + offer.name : 'Установить Damage 0 · 0 CP · ' + offer.name}
      </button>)}
      <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'keep' })}>{eaglesEye ? 'Обычный сейв' : nullNodules || adeptOmnissiah ? 'Пропустить' : isDamageAllocation || necromechanic ? 'Оставить урон' :
        isMortal ? 'Пропустить эту рану' : 'Оставить бросок'}</button>
      {!nullNodules && !adeptOmnissiah && <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveAttackRoll', choice: 'pass' })}>Пропустить в этой атаке</button>}
    </div>}
  </aside>);
  if (actionable && !decisionTurn) return null;
  if (actionable && collapsed) return <aside className="approval-dialog decision-dialog is-inline" aria-label={title}>
    <DecisionNotice title={title} />
    <div className="decision-inline">
      <strong>{title}</strong>
      {attack && <span>{attack.attacker}{attack.targets.length ? ' → ' + attack.targets.map(target => target.name).join(' · ') : ''}</span>}
      <button type="button" onClick={() => setCollapsed(false)}>Открыть подтверждение</button>
    </div>
  </aside>;
  if (!showDialog) return <aside className="approval-notice" aria-label={title}>
    {participants}
    <div role="status">
      <strong>{title}</strong>
      {reaction ? <span>Реакция · {playerLabel(reaction, me)}</span> : !actionable && <span>Ожидание соперника</span>}
      {reaction === me && room.snapshot.phase === 3 && <span>Для Heroic Intervention выберите свой отряд на карте.</span>}
      {orbNotice}
      {embarkNotice}
      {reserveNotice}
      {repairNotice}
      {orderNotice}
      {packmatesNotice}
      {status}
    </div>
    {hunter}
    {daemonEndFight}
    {stanceControls}
    {psychicControls}
    {detachmentDefences}
    {surpriseAssault && <div className="actions">
      {surpriseAssault.targets.map(target => <button type="button" key={target.unit} disabled={!connected}
        onClick={() => act({ type: 'useVanguardSurpriseAssault', target: target.unit })}>
        Surprise Assault · {surpriseAssault.name} → {target.name} · 1 CP
      </button>)}
    </div>}
    {ability}
    {!!miracleSaveOptions.length && <label>Miracle Die для Save
      <select aria-label="Miracle Die для Save" value={miracleSave?.key ?? ''} onChange={event => setMiracleSaveKey(event.target.value)}>
        <option value="">Обычные броски</option>
        {miracleSaveOptions.map(option => <option key={option.key} value={option.key}>{option.label} · {option.value}</option>)}
      </select>
    </label>}
    <div className="actions">
      {reaction === me && room.snapshot.phase !== 1 && <button type="button" disabled={!connected}
        onClick={() => act({ type: 'finishReaction' })}>Завершить реакцию</button>}
      {cancel}
    </div>
  </aside>;

  return <dialog ref={dialog} className="approval-dialog decision-dialog" aria-labelledby={titleId} aria-describedby={detailId}
    onCancel={event => { event.preventDefault(); setCollapsed(true); }}>
    <DecisionNotice title={title} />
    <header>
      <h2 id={titleId}>{title}</h2>
      <button type="button" onClick={() => setCollapsed(true)}>Свернуть</button>
    </header>
    {participants}
    <p id={detailId}>{detail}</p>
    {chargeUnits.length > 0 && <p className="approval-action-hint">
      Ещё могут объявить чардж: {chargeUnits.slice(0, 5).join(' · ')}{chargeUnits.length > 5 ? ' · ещё ' + (chargeUnits.length - 5) : ''}.
      Чтобы остаться в фазе, отмените запрос.
    </p>}
    {endTurn && missionScoring}
    {sensorSweepRemovalOptions(room.snapshot,me).length > 0 && <fieldset>
      <legend>Sensor Sweep · снимите маркер операции</legend>
      {sensorSweepRemovalOptions(room.snapshot,me).map(marker=><button type="button" key={marker.owner+':'+marker.area}
        disabled={!connected} onClick={()=>act({type:'resolveSensorSweep',...marker})}>Область {marker.area+1} · игрок {marker.owner}</button>)}
    </fieldset>}
    {consecrateOptions(room.snapshot, me).length > 0 && <fieldset>
      <legend>Consecrate · выберите цель освящения</legend>
      <p>Можно сохранить право освящения на будущий ход, завершив эффекты без выбора.</p>
      {consecrateOptions(room.snapshot, me).map(option => <button type="button" key={option.unit + ':' + option.objective}
        disabled={!connected} onClick={() => act({ type: 'consecrateObjective', unit: option.unit, objective: option.objective })}>
        Consecrate · {option.unitName} ({option.unit}) → {option.objectiveName}
      </button>)}
    </fieldset>}
    {needsApproval && ownSecondaryCards.length > 0 && <fieldset>
      <legend>Вторичные миссии: выбор начисления</legend>
      <p>Очки начисляются автоматически за выполненные условия. Отметьте карты, за которые сейчас не хотите получать очки; они останутся активными.</p>
      {ownSecondaryCards.map(card => <div className="actions" key={card}><label><input type="checkbox" checked={declineSecondaries.includes(card)}
        disabled={!connected} onChange={event => setSecondaryRefusal({ turn: turnKey,
          cards: event.target.checked ? [...declineSecondaries, card] : declineSecondaries.filter(id => id !== card) })} />
        Не начислять сейчас — {room.snapshot.missions?.pack.secondary.find(entry => entry.id === card)?.name ?? card}
      </label></div>)}
    </fieldset>}
    <p role="status">{status}{orbNotice}{embarkNotice}{reserveNotice}{repairNotice}{orderNotice}{packmatesNotice}</p>
    {(retreatBelowAvailable || invisibleHunterAvailable || scannerGheistAvailable || warpPlungeAvailable || enfiladingAvailable || networkAvailable || micronodesAvailable || detachmentExits.length > 0) && <div className="actions">
      <span>До подтверждения перехода: {[retreatBelowAvailable && 'Retreat Below', invisibleHunterAvailable && 'Invisible Hunter', enfiladingAvailable && 'Enfilading Emergence',
        networkAvailable && 'Tunnel Network', micronodesAvailable && 'Synaptic Micronodes', scannerGheistAvailable && 'Scanner Gheist',
        warpPlungeAvailable && 'Warp Plunge', ...detachmentExits].filter(Boolean).join(', ')}.</span>
      <button type="button" onClick={() => setCollapsed(true)}>К выбору отрядов на карте</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    {hunter}
    {daemonEndFight}
    {stanceControls}
    {psychicControls}
    {detachmentDefences.length > 0 && pending.type === 'shot' && pending.player !== me && <fieldset className="reaction-choices">
      <legend>Необязательная защита</legend>
      <div className="actions">{detachmentDefences}</div>
      <small>Чтобы продолжить без дополнительной защиты, нажмите «Подтвердить».</small>
    </fieldset>}
    {!(pending.type === 'shot' && pending.player !== me) && detachmentDefences}
    {ability}
    {canOrderPhaseDamage && <fieldset>
      <legend>Порядок эффектов конца фазы</legend>
      <ol>{phaseDamageOrder.map((option, index) => <li key={option.key}>
        {option.rule.name} · {option.source.name} · {option.source.id}
        {index > 0 && <button type="button" aria-label={`Выше · ${option.rule.name} · ${option.source.id}`} onClick={() => {
          const keys = phaseDamageOrder.map(entry => entry.key);
          [keys[index - 1], keys[index]] = [keys[index], keys[index - 1]];
          setPhaseDamagePriority(keys);
        }}>Выше</button>}
      </li>)}</ol>
    </fieldset>}
    {[...sacrifices].map(([unit, model]) => <button type="button" key={unit} disabled={!connected}
      title="−1 к Wound по отряду до конца фазы. В конце фазы отряд получает D3 смертельных ран."
      onClick={() => act({ type: 'useWarpmeldSacrifice', id: model.id, mode: 'defence' })}>Warpmeld Sacrifice · {model.unit}</button>)}
    {needsApproval && groupOrder.length > 1 && <fieldset>
      <legend>Порядок групп защиты</legend>
      <ol>{groupOrder.map((group, index) => <li key={group.id}>
        {group.label}
        {groupOrder[index - 1]?.priority === group.priority && groupOrder[index - 1]?.target === group.target && <button type="button"
          onClick={() => prioritizeGroup(index)}>Выше</button>}
      </li>)}</ol>
    </fieldset>}
    <div className="actions">
      {attack && <button type="button" onClick={() => setCollapsed(true)}>Участники на карте</button>}
      {orbAvailable && <button type="button" onClick={() => setCollapsed(true)}>К радиальному меню Resurrection Orb</button>}
      {embarkAvailable && <button type="button" onClick={() => setCollapsed(true)}>К радиальному меню посадки</button>}
      {reserveAvailable && <button type="button" onClick={() => setCollapsed(true)}>К радиальному меню резерва</button>}
      {repairAvailable && <button type="button" onClick={() => setCollapsed(true)}>К радиальному меню ремонта</button>}
      {orderAvailable && <button type="button" onClick={() => setCollapsed(true)}>К радиальному меню офицера</button>}
      {phaseDamageNotice && <span role="status">В конце фазы · {phaseDamageNotice}</span>}
      {(movementAbility || mortarionAvailable || ownPackmates) && <button type="button" onClick={() => setCollapsed(true)}>К способности на карте</button>}
      {ownPackmates && <button type="button" disabled={!connected} onClick={() => act({ type: 'resolveKrootPackmates' })}>Пропустить Kroot Packmates</button>}
      {needsApproval && pending.type === 'shot' && pending.player !== me && ((room.snapshot.scores?.[me]?.cp ?? 0) > 0 ||
        [pending.target, ...(pending.defenceGroups?.flatMap(group => group.target ? [group.target] : []) ?? [])].some(id =>
          stratagemDiscounts(room.snapshot, me, id, 'commandReroll').size > 0)) &&
        <label><input type="checkbox" checked={offerCommandReroll} onChange={event => setOfferCommandReroll(event.target.checked)} />
          Предлагать Command Re-roll спасбросков</label>}
      {needsApproval && <button type="button" className="approval-primary" disabled={!connected || packmates}
        onClick={() => act({ type: 'approve', allocationOrder: groupOrder.length ? groupOrder.map(group => group.id) : undefined,
          phaseDamageOrder: canOrderPhaseDamage ? phaseDamageOrder.map(entry => entry.key) : undefined,
          declineSecondaries: ownSecondaryCards.length ? declineSecondaries : undefined,
          commandReroll: pending.type === 'shot' && pending.player !== me && offerCommandReroll ? true : undefined,
          miracleSave: miracleSave && { die: miracleSave.die, unit: miracleSave.unit } })}>
        {endTurn && room.snapshot.missions?.players ? missionScoring ? 'Завершить ход' : 'Завершить эффекты' : 'Подтвердить'}
      </button>}
      {canReact && <button type="button" disabled={!connected} onClick={() => act({ type: 'react' })}>У меня реакция</button>}
      {cancel}
    </div>
  </dialog>;
}
