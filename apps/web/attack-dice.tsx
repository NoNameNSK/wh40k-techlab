import { useEffect, useMemo, useRef, useState } from 'react';
import type { Snapshot } from '@techlab/protocol';
import { DecisionPrompt } from './decision-prompt';

type Shot = NonNullable<Snapshot['lastShot']>;
type Pool = NonNullable<Shot['dicePools']>[number];
type Window = NonNullable<Snapshot['attackRollWindow']>;
type ModelNames = ReadonlyMap<string, string>;
const unitOf = (id: string) => id.split('-').slice(0, 2).join('-');
const woundsLost = (pool: Pool) => pool.damage.reduce((sum, damage) => sum + damage.lost, 0);
type Reroll = Pool['hitRerolls'][number];
const stageNames = {
  lethalHits: 'Lethal Hits',
  attacks: 'Число атак', hit: 'Броски на попадание', wound: 'Броски на пробитие', save: 'Спасброски',
  damage: 'Броски урона', allocation: 'Распределение атаки', mortal: 'Смертельные ранения',
  precision: 'Precision', hazard: 'Hazardous', savePoolOrder: 'Порядок спасбросков', casualty: 'Распределение ран',
};

function requirement(stage?: Window['diceStage']) {
  return stage?.threshold === undefined ? '' : stage.threshold > 6 ? ' · 7+' : ' · ' + stage.threshold + '+';
}

function armourPenetration(ap?: number) {
  return ap === undefined ? '' : ' · AP ' + ap;
}

export function AttackDice({ rolls, current, failed, successes }: {
  rolls: readonly number[]; current?: number; failed?: ReadonlySet<number>; successes?: readonly boolean[];
}) {
  return rolls.length ? <span className="attack-dice" aria-label={rolls.join(', ')}>
    {rolls.map((value, index) => <span key={index} className="attack-die" data-current={index === current || undefined}
      data-failed={successes?.[index] === false || failed?.has(index) || undefined}
      data-success={successes?.[index] === true || undefined}
      title={successes?.[index] === undefined ? undefined : successes[index] ? 'Успех' : 'Неудача'}>{value}</span>)}
  </span> : <span>—</span>;
}

function Rerolls({ initial, rerolls }: { initial: number[]; rerolls: Reroll[] }) {
  if (!rerolls.length) return null;
  const groups = new Map<string | undefined, Reroll[]>();
  for (const reroll of rerolls) {
    const group = groups.get(reroll.source);
    if (group) group.push(reroll);
    else groups.set(reroll.source, [reroll]);
  }
  return <>{[...groups].map(([source, group]) => <div key={source ?? ''} className="attack-rerolls">
    {source ? 'Перебросы · ' + source : 'Перебросы'}
    {group.map(({ index, value }) =>
      <span key={index} title={'Кубик №' + (index + 1)}>{initial[index]} → {value}</span>)}
  </div>)}</>;
}

export function AttackDiceWindow({ window }: { window: Window }) {
  const { diceStage, rerollDice } = window;
  const rolls = diceStage?.rolls ?? rerollDice?.map(die => die.value) ?? [];
  const failed = new Set(rerollDice?.filter(die => die.failed).map(die => diceStage?.index ?? die.index));
  return <section className="attack-stage">
    <strong>{stageNames[window.stage]}{requirement(diceStage)}{armourPenetration(diceStage?.ap)}</strong>
    {window.weapon && <span>{window.weapon}{window.target && ' → ' + window.target}</span>}
    <AttackDice rolls={rolls} failed={diceStage?.successes ? undefined : failed} successes={diceStage?.successes} current={diceStage?.index} />
    {diceStage?.critical && diceStage.critical < 6 && <small>Критический результат с {diceStage.critical}+</small>}
  </section>;
}

function RolledCharacteristic({ entries }: { entries: Pool['attackDice'] }) {
  return entries.map(({ sides, rolls, rerolls }, index) => <div key={index} className="attack-stage">
    <span>D{sides} <AttackDice rolls={rolls} /></span>
    <Rerolls initial={rolls} rerolls={rerolls} />
  </div>);
}

function PoolReport({ pool, attackers, names, single }: { single?: boolean; pool: Pool; attackers: string[]; names: ModelNames }) {
  const saveGroups = new Map<string, Pool['saves']>();
  for (const save of pool.saves) {
    const key = `${save.id}:${save.threshold}:${save.ap}`;
    const group = saveGroups.get(key) ?? [];
    group.push(save);
    saveGroups.set(key, group);
  }
  return <section className="attack-dice-pool">
    {single ? <h3>Броски по этапам</h3> : <h3>{pool.weapon} · {pool.attacker} → {pool.target} · потеряно ран {woundsLost(pool)}</h3>}
    {!!attackers.length && <small>Атаковали {attackers.join(', ')}</small>}
    <div className="attack-stage">
      <strong>Число атак · {pool.attackCounts.reduce((sum, count) => sum + count, 0)}</strong>
      <RolledCharacteristic entries={pool.attackDice} />
    </div>
    {([['hit', pool.hit, pool.hitRerolls, pool.resolvedHits, pool.hits],
      ['wound', pool.wound, pool.woundRerolls, pool.resolvedWounds, pool.wounds]] as const).map(([kind, stage, rerolls, resolved, successes]) => {
      const changed = rerolls.length > 0 || resolved.some((die, index) => die !== stage.rolls[index]);
      return <div className="attack-stage" key={kind}>
        <strong>{stageNames[kind]}{requirement(stage)} · итог {successes}</strong>
        {kind === 'hit' && stage.skill !== undefined && <small>BS/WS {stage.skill}+
          {stage.skillRule && ' · ' + stage.skillRule + ' (+1 BS)'}
          {stage.modifier && ' · Hit ' + (stage.modifier > 0 ? '+' : '') + stage.modifier}
        </small>}
        <AttackDice rolls={stage.rolls} successes={changed ? undefined : stage.successes} />
        <Rerolls initial={stage.rolls} rerolls={rerolls} />
        {changed && <span>Итоговые кубики <AttackDice rolls={resolved} successes={stage.successes} /></span>}
        {stage.critical && stage.critical < 6 && <small>Критический результат с {stage.critical}+</small>}
        {kind === 'hit' && pool.automaticHits > 0 && <small>Torrent · автоматических попаданий: {pool.automaticHits}</small>}
        {kind === 'hit' && pool.automaticWounds > 0 && <small>Lethal Hits · автоматических ранений: {pool.automaticWounds}</small>}
        {kind === 'hit' && pool.extraHits > 0 && <small>Sustained · {pool.extraHits}</small>}
        {kind === 'wound' && !!pool.devastatingWounds && <small>Devastation · {pool.devastatingWounds}</small>}
        {kind === 'hit' && !!pool.sustainedRolls?.length &&
          <span>Sustained D3 <AttackDice rolls={pool.sustainedRolls} /></span>}
      </div>;
    })}
    <div className="attack-stage">
      <strong>Спасброски</strong>
      {!saveGroups.size && !pool.unusedSaves.length && <span>—</span>}
      {[...saveGroups].map(([key, group]) => {
        const { id, threshold, ap } = group[0];
        return <div key={key} className="attack-stage">
          <span>{names.get(id) ?? id} · {threshold}+{armourPenetration(ap)} · успешно {group.filter(save => save.saved).length}/{group.length}</span>
          <AttackDice rolls={group.map(save => save.final)} successes={group.map(save => save.saved)} />
          <Rerolls initial={group.map(save => save.original)} rerolls={group.flatMap((save, index) =>
            save.reroll === undefined ? [] : [{ index, value: save.reroll, source: save.rerollSource }])} />
          {group.some(save => save.final !== (save.reroll ?? save.original)) &&
            <span>Исходные кубики <AttackDice rolls={group.map(save => save.original)} /></span>}
        </div>;
      })}
      {!!pool.unusedSaves.length && <span>Без распределения <AttackDice rolls={pool.unusedSaves} /></span>}
    </div>
    {!!pool.damage.length && <div className="attack-stage">
      <strong>Урон</strong>
      <RolledCharacteristic entries={pool.damageDice} />
      <ul>{pool.damage.map(({ id, rolled, lost, mortal }, index) =>
        <li key={index}>{names.get(id) ?? id} · {mortal ? 'смертельный урон' : 'урон'} {rolled} · потеряно ран {lost}</li>)}</ul>
    </div>}
    {!!pool.feelNoPain.length && <div className="attack-stage">
      <strong>Feel No Pain</strong>
      {pool.feelNoPain.map(({ id, rolled, threshold }, index) =>
        <div key={index}>{names.get(id) ?? id} · {threshold}+ <AttackDice rolls={[rolled]} successes={[rolled >= threshold]} /></div>)}
    </div>}
  </section>;
}

export function AttackReport({ shot, models, popup }: { popup?: boolean; shot: Shot; models?: Snapshot['models'] }) {
  const names = new Map(models?.map(model => [model.id, model.name + ' · ' + model.id]));
  const pools = shot.dicePools ?? [];
  const declarations = shot.declarations ?? [];
  const destroyed = [...new Set(shot.destroyed ?? [])];
  const modelNames = new Map(models?.map(model => [model.id, model.name]));
  const lossesByModel = new Map<string, number>();
  for (const id of destroyed) {
    const name = modelNames.get(id) ?? id;
    lossesByModel.set(name, (lossesByModel.get(name) ?? 0) + 1);
  }
  const targets = new Map<string, { name: string; wounds: number }>();
  for (const { target, targetId } of declarations) {
    targets.set(targetId, { name: target, wounds: 0 });
  }
  for (const loss of shot.losses) {
    const target = targets.get(unitOf(loss.id));
    if (target) target.wounds += loss.wounds;
  }
  return <div className="attack-report">
    {popup ? <div className="attack-overview">
      <div><strong>{shot.attacker} → {shot.target}</strong>
        {shot.weapon && <small>{shot.weapon}</small>}</div>
      <div><small>Потеряно ран</small><b>{shot.losses.reduce((sum, loss) => sum + loss.wounds, 0)}</b></div>
      <div><small>Уничтожено моделей</small><b>{destroyed.length}</b></div>
    </div> : <>
    <p>{shot.attacker} → {shot.target} · потеряно ран {shot.losses.reduce((sum, loss) => sum + loss.wounds, 0)}</p>
    <p><strong>Уничтожено моделей: {destroyed.length}</strong>
      {lossesByModel.size > 0 && ' · ' + [...lossesByModel].map(([name, count]) => name + ' × ' + count).join(', ')}
    </p>
    </>}
    {popup && (!!shot.bonusAttacks || !!shot.automaticHits) && <div className="attack-modifiers">
      {!!shot.automaticHits && <span>Автоматические попадания · {shot.automaticHits}</span>}
      {!!shot.bonusAttacks && <span>{shot.bonusAttacks > 0 ? 'Дополнительные атаки' : 'Модификатор атак'} · {shot.bonusAttacks}</span>}
    </div>}
    {popup && lossesByModel.size > 0 && <p className="attack-losses">Потери · {[...lossesByModel].map(([name, count]) => name + ' × ' + count).join(', ')}</p>}
    {targets.size > (popup ? 1 : 0) && <ul className="attack-target-totals" aria-label="Потери по целям">
      {[...targets].map(([id, { name, wounds }]) => <li key={id}>{name} · {id} · потеряно ран {wounds}</li>)}
    </ul>}
    {pools.map((pool, index) => {
      const matching = declarations.filter(entry => entry.weapon === pool.weapon && entry.target === pool.target);
      const unambiguous = pools.filter(entry => entry.weapon === pool.weapon && entry.target === pool.target).length === 1 &&
        new Set(matching.map(entry => entry.targetId)).size === 1 &&
        matching.reduce((sum, entry) => sum + (entry.copies ?? 1), 0) === pool.attackCounts.length;
      const attackers = unambiguous ? matching.map(entry =>
        names.get(entry.passenger ?? entry.attacker) ?? (entry.passenger ?? entry.attacker)) : [];
      return <PoolReport key={index} single={popup && pools.length === 1 && pool.weapon === shot.weapon} pool={pool} attackers={[...new Set(attackers)]} names={names} />;
    })}
    {!!shot.hazardRolls?.length && <div className="attack-stage">
      <strong>Hazardous</strong>
      <AttackDice rolls={shot.hazardRolls.map(die => die.original)} />
      <Rerolls initial={shot.hazardRolls.map(die => die.original)} rerolls={shot.hazardRolls.flatMap((die, index) =>
        die.rerolled || die.original !== die.roll ? [{ index, value: die.roll, source: die.source }] : [])} />
      {shot.hazardRolls.some(die => die.penalty) && <small>Модификаторы: {shot.hazardRolls.map(die =>
        die.penalty > 0 ? die.roll + ' − ' + die.penalty : die.penalty < 0 ? die.roll + ' + ' + (-die.penalty) : String(die.roll)).join(', ')}</small>}
      <small>Провалов {shot.hazardRolls.filter(die => die.roll - die.penalty <= 2).length}</small>
    </div>}
    {!!shot.miracles?.length && <p>Miracle Dice · {shot.miracles.map(({ kind, value }) => stageNames[kind] + ' ' + value).join(', ')}</p>}
  </div>;
}

export function LatestAttackReport({ shot, roomCode, models, rollback, review, connected, onContinue, choosingModel }: {
  shot?: Shot; roomCode: string; models?: Snapshot['models']; rollback?: number;
  review?: number; connected?: boolean; onContinue?: (review: number) => void; choosingModel?: boolean;
}) {
  const report = shot?.dicePools?.length ? shot : undefined;
  const stamp = useMemo(() => {
    if (!report) return;
    if (report.sequence !== undefined) return 'attack:' + report.sequence;
    const content = JSON.stringify(report);
    let hash = 2166136261;
    for (let index = 0; index < content.length; index++) hash = Math.imul(hash ^ content.charCodeAt(index), 16777619);
    return `${report.sequence ?? 0}:${hash >>> 0}`;
  }, [report]);
  const previous = useRef<string>(undefined);
  const previousRollback = useRef(rollback);
  const offeredReview = useRef<number>(undefined);
  const acknowledgedReview = useRef<number>(undefined);
  const [history, setHistory] = useState<{ stamp: string; report: Shot }[]>([]);
  const [open, setOpen] = useState<string>();
  const storageKey = 'techlab-dismissed-attack-' + roomCode + ':' + (rollback ?? '');
  useEffect(() => {
    if (previousRollback.current !== rollback) {
      previousRollback.current = rollback;
      previous.current = stamp;
      setHistory(stamp && report ? [{ stamp, report }] : []);
      setOpen(undefined);
      return;
    }
    if (review !== undefined && review !== offeredReview.current && stamp) {
      offeredReview.current = review;
      setOpen(stamp);
    }
    if (stamp === previous.current) return;
    previous.current = stamp;
    if (!stamp || !report) return;
    setHistory(entries => [{ stamp, report }, ...entries.filter(entry => entry.stamp !== stamp)].slice(0, 8));
    if (sessionStorage.getItem(storageKey) !== stamp) setOpen(current => current ?? stamp);
  }, [stamp, report, storageKey, rollback, review]);
  const shown = history.find(entry => entry.stamp === open);
  const waitingForReview = review !== undefined && shown?.stamp === stamp;
  if (!history.length) return null;
  return <>
    <button type="button" disabled={choosingModel} onClick={() => setOpen(history[0].stamp)}>Броски последней атаки</button>
    {shown && !choosingModel && <DecisionPrompt key={shown.stamp} title="Результат атаки" priority={3} collapsedPriority={-1}
      detail={waitingForReview ? 'Бот продолжит после просмотра результата.' : undefined}>
      {history.length > 1 && <label>Атака <select value={history.indexOf(shown)} onChange={event =>
        setOpen(history[Number(event.target.value)]?.stamp)}>
        {history.map(({ stamp, report }, index) => <option key={stamp} value={index}>
          {report.attacker} → {report.target} · {report.weapon}
        </option>)}
      </select></label>}
      <AttackReport popup shot={shown.report} models={models} />
      <button className="attack-done" type="button" disabled={waitingForReview && !connected} onClick={() => {
        if (waitingForReview) {
          acknowledgedReview.current = review;
          onContinue?.(review);
        }
        sessionStorage.setItem(storageKey, shown.stamp);
        setOpen(review !== undefined && review !== acknowledgedReview.current ? stamp : undefined);
      }}>{waitingForReview ? 'Продолжить' : 'Закрыть'}</button>
    </DecisionPrompt>}
  </>;
}
