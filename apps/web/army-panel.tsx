import { roomApiPath } from './practice-path';
import { ModelDatasheet } from './model-datasheet';
import { unitTitle } from './unit-title';
import { ArmyRuleCard } from './army-rule-card';
import { DecisionPrompt } from './decision-prompt';
import { useReportGameError } from './game-errors';
import { ArmySubtitle, playerLabel } from './player-label';
import { useEffect, useState, type MouseEvent } from 'react';
import { canChooseDaemonicAllegiance, canEquipRatlingBattlemutt, daemonicAllegiances, drakolitheCapacity, drakolitheRemaining, isRiledUp, nartheciumBearerFor, nartheciumCandidates, nartheciumVariant, normalizeKeyword, pactboundMark, pactboundMarkOptions, plasmacyteCapacity, shrineTokenCapacity, shrineTokenName, type ArmyReference, type Command, type ReferenceCard, type Seat, type Snapshot } from '@techlab/protocol';
import { armyEnhancementCount, fateDiscount, hasKeyword, manualStratagemAllowsOffBoard, manualStratagemCards, manualStratagemContext, manualStratagemTargets, manualStratagemUsageIssue, stratagemDiscounts } from '@techlab/protocol';

function RuleCards({ cards, detachment }: { cards: ReferenceCard[]; detachment?: string }) {
  return <div className="army-rule-list">{cards.map((card, index) =>
    <ArmyRuleCard card={card} detachment={detachment} key={card.name + index} />)}</div>;
}

function ManualStratagemPayment({ reference, snapshot, me, connected, act, focusedUnit }: {
  reference: ArmyReference; snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void; focusedUnit?: string;
}) {
  const [name, setName] = useState('');
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>();
  const [discount, setDiscount] = useState('');
  if (!snapshot.firstPlayer || snapshot.preBattle || snapshot.finished || snapshot.finalScoring || snapshot.pending?.type === 'rollback') return null;
  const cards = [...new Map(manualStratagemCards(reference, snapshot, me).filter(card =>
    !manualStratagemUsageIssue(snapshot, me, card)).map(card => [card.name, card])).values()];
  if (!cards.length) return null;
  const card = cards.find(card => card.name === name);
  const candidates = manualStratagemTargets(snapshot, me, card?.name ?? '', !!card && manualStratagemAllowsOffBoard(card));
  if (card) for (const id of candidates.keys()) if (manualStratagemUsageIssue(snapshot, me, card, [id])) candidates.delete(id);
  const units = (selected ?? (focusedUnit ? [focusedUnit] : [])).filter(unit => candidates.has(unit));
  const discounts = new Map(units.flatMap(unit => [...stratagemDiscounts(snapshot, me, unit,
    manualStratagemContext(card?.name ?? '', candidates.get(unit)![0]))]));
  const fate = card && card.cost > 0 && units.length && fateDiscount(snapshot, me, card.name);
  const paymentOptions = [...discounts].map(([source, entry]) => ({ source, name: entry.name }));
  if (fate) paymentOptions.push({ source: fate.discount, name: fate.name });
  const choice = paymentOptions.some(option => option.source === discount) ? discount : undefined;
  const cost = card ? card.cost - Number(!!choice) : undefined;
  return <>
    <button type="button" disabled={!connected} onClick={() => setOpen(true)}>Записать применение по карточке</button>
    {open && connected && <DecisionPrompt title="Применение стратагемы">
    <div className="actions">
      <label>Стратагема <select value={card?.name ?? ''} onChange={event => setName(event.target.value)}>
        <option value="">Выберите стратагему</option>
        {cards.map(card => <option key={card.name} value={card.name}>{card.name} · {card.cost} CP</option>)}
      </select></label>
      {card && <dl>{([
        ['Когда', card.when], ['Цель', card.target], ['Эффект', card.effect], ['Ограничения', card.restrictions],
      ] as const).flatMap(([label, value]) => value ? [
        <dt key={label}>{label}</dt>, <dd key={label + '-text'}>{value.replace(/<[^>]+>|\*\*/g, '')}</dd>,
      ] : [])}</dl>}
      <label>Дружественные цели <select multiple size={Math.max(2, Math.min(4, candidates.size))} value={units}
        onChange={event => { setSelected([...event.target.selectedOptions].map(option => option.value)); setDiscount(''); }}>
        {[...candidates].map(([unit, members]) => <option key={unit} value={unit}>
          {unit === members[0].id ? members[0].name : members[0].unit} · {unit}
        </option>)}
      </select></label>
      {!!paymentOptions.length && <label>Скидка CP <select value={choice ?? ''} onChange={event => setDiscount(event.target.value)}>
        <option value="">Без скидки</option>
        {paymentOptions.map(({ source, name }) => <option key={source} value={source}>{name} · {source}</option>)}
      </select></label>}
      <button type="button" disabled={!connected || !units.length || cost === undefined || (snapshot.scores?.[me]?.cp ?? 0) < cost}
        onClick={() => {
          if (!card) return;
          act({ type: 'recordManualStratagem', name: card.name, cost: card.cost, units, discount: choice });
          setOpen(false);
        }}>
        Записать применение{cost === undefined ? '' : ` · ${cost} CP`}
      </button>
      <button type="button" onClick={() => setOpen(false)}>Отмена</button>
    </div>
    </DecisionPrompt>}
  </>;
}

export function ArmyAbilitySetup({ snapshot, me, connected, act }: {
  snapshot: Snapshot; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const [abilitySetupOpen, setAbilitySetupOpen] = useState(false);
  const army = snapshot.armies?.[me];
  if (!army || snapshot.firstPlayer || snapshot.setup?.declared?.includes(me) || snapshot.finished) return null;
  const mustChooseAllegiance = army.some(unit => canChooseDaemonicAllegiance(unit) && !unit.daemonicAllegiance);
  const hasOptions = army.some((unit, index) => drakolitheCapacity(unit) || plasmacyteCapacity(unit) ||
    canEquipRatlingBattlemutt(unit) || shrineTokenCapacity(unit) || canChooseDaemonicAllegiance(unit) || pactboundMarkOptions(snapshot.rosterDetachments?.[me], unit).length ||
    nartheciumVariant(unit) && nartheciumCandidates(snapshot, me, index).length);
  if (!hasOptions) return null;
  return <>
    <button type="button" disabled={!connected}
      onClick={() => setAbilitySetupOpen(true)}>Настроить способности армии</button>
    {connected && (abilitySetupOpen || mustChooseAllegiance) && !snapshot.pending && <DecisionPrompt title="Настройте способности армии">
      {army.map((unit, index) => {
        const capacity = drakolitheCapacity(unit);
        if (!capacity) return null;
        return <label key={index}>{unit.name} · Drakolithe
          <select value={unit.drakolithe ?? 0} onChange={event => {
            const count = Number(event.target.value);
            if (count === 0 || count === 2 || count === 4) act({ type: 'setDrakolithe', unit: index, count });
          }}>
            {[0, 2, 4].filter(count => count <= capacity).map(count => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>;
      })}
      {army.map((unit, index) => {
        const capacity = plasmacyteCapacity(unit);
        if (!capacity) return null;
        return <label key={index}>{unit.name} · Plasmacyte
          <select value={unit.plasmacytes ?? 0}
            onChange={event => act({ type: 'setPlasmacytes', unit: index, count: Number(event.target.value) })}>
            {Array.from({ length: capacity + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>;
      })}
      {army.map((unit, index) => {
        if (!canEquipRatlingBattlemutt(unit)) return null;
        return <label key={index}>{unit.name} · Ratling Battlemutt
          <input type="checkbox" checked={unit.ratlingBattlemutt ?? false}
            onChange={event => act({ type: 'setRatlingBattlemutt', unit: index, equipped: event.target.checked })} />
        </label>;
      })}
      {army.map((unit, index) => {
        const capacity = shrineTokenCapacity(unit);
        if (!capacity) return null;
        const name = shrineTokenName(unit);
        return <label key={'shrine-' + index}>{unit.name} · {name}
          <select value={unit.shrineTokens ?? 0}
            onChange={event => act({ type: 'setShrineTokens', unit: index, count: Number(event.target.value) })}>
            {Array.from({ length: capacity + 1 }, (_, count) => <option key={count} value={count}>{count}</option>)}
          </select>
        </label>;
      })}
      {army.map((unit, index) => {
        if (!canChooseDaemonicAllegiance(unit)) return null;
        return <label key={index}>{unit.name} · Daemonic Allegiance
          <select value={unit.daemonicAllegiance ?? ''}
            onChange={event => {
              const mark = daemonicAllegiances.find(mark => mark === event.target.value);
              if (mark) act({ type: 'setDaemonicAllegiance', unit: index, mark });
            }}>
            <option value="" disabled>Выберите бога Хаоса</option>
            {daemonicAllegiances.map(mark => <option key={mark}>{mark}</option>)}
          </select>
        </label>;
      })}
      {army.map((unit, index) => {
        const marks = pactboundMarkOptions(snapshot.rosterDetachments?.[me], unit);
        if (!marks.length) return null;
        return <label key={'chaos-mark:' + index}>{unit.name} · Marks of Chaos
          <select value={pactboundMark(snapshot, me, index)} disabled={marks.length === 1}
            onChange={event => {
              const mark = marks.find(mark => mark === event.target.value);
              if (mark) act({ type: 'setChaosMark', unit: index, mark });
            }}>
            {marks.map(mark => <option key={mark}>{mark}</option>)}
          </select>
        </label>;
      })}
      {army.map((unit, index) => {
        const rule = nartheciumVariant(unit);
        const options = nartheciumCandidates(snapshot, me, index);
        if (!rule || !options.length) return null;
        return <label key={index}>{unit.name} · {rule}
          <select value={nartheciumBearerFor(unit, me, index) ?? ''}
            onChange={event => act({ type: 'setNartheciumBearer', unit: index, id: event.target.value || undefined })}>
            <option value="">Без Narthecium</option>
            {options.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
          </select>
        </label>;
      })}
      {!mustChooseAllegiance && <button type="button" onClick={() => setAbilitySetupOpen(false)}>Готово</button>}
    </DecisionPrompt>}
  </>;
}

export function ArmyPanel({ code, snapshot, player, me, connected, act, focusedUnit, onSelectUnit }: {
  code: string; snapshot: Snapshot; player: Seat; me: Seat; connected: boolean; act: (action: Command['action']) => void;
  focusedUnit?: string; onSelectUnit?: (id: string) => void;
}) {
  const army = snapshot.armies?.[player];
  const factionKey = army ? JSON.stringify(army.map(unit => [unit.name,
    unit.models.map(model => [model.name, model.keywords])])) : '';
  const [reference, setReference] = useState<ArmyReference>();
  const [referenceError, setReferenceError] = useState(false);
  const reportError = useReportGameError();
  const [profilePreview, setProfilePreview] = useState<{ index: number; left: number; width: number; top?: number; bottom?: number; height: number }>();
  const detachments = snapshot.rosterDetachments?.[player]?.join(', ') ?? '';
  useEffect(() => {
    if (!factionKey) return;
    const request = new AbortController();
    setReference(undefined);
    setReferenceError(false);
    fetch(roomApiPath(code) + '/army-reference/' + player, { signal: request.signal })
      .then(response => {
        if (!response.ok) throw new Error('Army reference unavailable');
        return response.json();
      })
      .then(setReference)
      .catch(() => {
        if (request.signal.aborted) return;
        setReferenceError(true);
        reportError({ message: 'Не удалось загрузить справочник армии.' });
      });
    return () => request.abort();
  }, [code, player, factionKey, detachments, reportError]);


  const enhancementKey = (name: string) => normalizeKeyword(name.replace(/\s*\(upgrade\)$/i, ''));
  const knownEnhancements = new Set(reference?.enhancementNames?.map(enhancementKey));
  function modelRules(unit: string, model: NonNullable<typeof army>[number]['models'][number]) {
    const listed = reference?.profiles?.find(profile => profile.unit === unit && profile.model === model.name);
    return [...new Set([...(model.rules ?? []), ...(listed?.rules ?? [])])];
  }
  const tooltip = 'unit-stats-' + player;
  const modelsByUnit = new Map<number, NonNullable<Snapshot['models']>>();
  for (const model of snapshot.models ?? []) {
    if (model.owner !== player) continue;
    const index = Number(model.id.split('-')[1]);
    const members = modelsByUnit.get(index) ?? [];
    members.push(model);
    modelsByUnit.set(index, members);
  }
  function inspect(event: MouseEvent<HTMLButtonElement>, index: number) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const below = window.innerHeight - bounds.bottom;
    const above = bounds.top;
    const openBelow = below >= above;
    setProfilePreview({ index, left: bounds.left, width: bounds.width,
      top: openBelow ? bounds.bottom : undefined, bottom: openBelow ? undefined : window.innerHeight - bounds.top,
      height: Math.max(0, (openBelow ? below : above) - 8) });
  }
  return <aside className={'army-panel side-' + player} aria-label={'Ростер · ' + playerLabel(player, me)}
    onScroll={() => setProfilePreview(undefined)}>
    <div className="army-panel-heading">
      <h2>{playerLabel(player, me)}</h2>
      <ArmySubtitle snapshot={snapshot} player={player} faction={reference?.factions[0]?.name} />
      {army && hasKeyword(snapshot.rosterDetachments?.[player], 'Sanctified Orators') &&
        <small>Улучшения в лимите армии · {armyEnhancementCount(snapshot, player)}</small>}
    </div>
    <div className="army-unit-list">
      {army?.map((unit, index) => {
        const members = modelsByUnit.get(index) ?? [];
        const initial = unit.models.reduce((count, model) => count + model.count, 0);
        const alive = members.length ? members.filter(model => model.wounds > 0).length : initial;
        const formation = snapshot.setup?.formations?.[player];
        const carrierId = formation?.passengers.find(entry => entry.unit === index)?.transport;
        const carrier = carrierId && snapshot.models?.find(model => model.id === carrierId);
        const where = alive === 0 ? 'Уничтожен' : members.some(model => model.position && model.wounds > 0) ? 'На поле' :
          carrier ? 'В транспорте · ' + carrier.name : formation?.deepStrike?.includes(index) ? 'Deep Strike' :
            formation?.reserves.includes(index) ? 'Резерв' : 'К развёртыванию';
        const enhancements = [...new Map([
          ...(unit.enhancements ?? []),
          ...unit.models.flatMap(model => (model.rules ?? []).flatMap(rule => {
            const explicit = /^enhancements?\s*:\s*(.+)$/i.exec(rule);
            return explicit ? [explicit[1]] : knownEnhancements.has(enhancementKey(rule)) ? [rule] : [];
          })),
        ].map(name => [enhancementKey(name), name])).values()];
        const rules = [...new Set(unit.models.flatMap(model => modelRules(unit.name, model)))];
        const drakolithe = drakolitheRemaining(snapshot, player, player + '-' + index);
        const deployed = members.find(model => model.position && model.wounds > 0);
        const anchor = player === me ? (snapshot.firstPlayer ? deployed : undefined) :
          deployed ?? members.find(model => model.wounds > 0) ?? members[0];
        const preview = profilePreview?.index === index ? profilePreview : undefined;
        const profiles = [...new Map(members.map(model => [model.id.split('-')[2], model])).values()];
        const closePreview = () => setProfilePreview(undefined);
        return <div key={index}
          onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) closePreview(); }}
          onKeyDown={event => { if (event.key === 'Escape') closePreview(); }}>
          <button type="button" className="army-unit-card" aria-controls={preview && profiles.length ? tooltip : undefined}
          aria-pressed={anchor ? focusedUnit === player + '-' + index : undefined}
          title={profiles.length ? 'Alt+клик — профиль отряда' : undefined}
          onClick={event => {
            if (event.altKey) {
              if (preview) closePreview();
              else if (profiles.length) inspect(event, index);
              return;
            }
            closePreview();
            if (anchor) onSelectUnit?.(anchor.id);
          }}>
          <strong>{unitTitle(unit, enhancements)}</strong><span>{alive}/{initial}</span>
          <small>{where}{unit.points === undefined ? '' : ' · ' + unit.points + ' pt'}</small>
          {drakolithe > 0 && <small>Drakolithe ×{drakolithe}</small>}
          {isRiledUp(snapshot, player + '-' + index) && <small>Riled up</small>}
          {unit.daemonicAllegiance && <small>{unit.daemonicAllegiance}</small>}
          {!!rules.length && <small className="unit-card-rules">{rules.slice(0, 3).join(' · ')}
            {rules.length > 3 ? ' · +' + (rules.length - 3) : ''}</small>}
          </button>
          {preview && !!profiles.length && <div id={tooltip} className="roster-datasheet"
            style={{ left: preview.left, width: preview.width, top: preview.top, bottom: preview.bottom, maxHeight: preview.height }}>
            {profiles.map(model => <ModelDatasheet key={model.id} code={code} snapshot={snapshot} id={model.id}
              me={me} onClose={closePreview} armyReference={reference ?? null} />)}
          </div>}
        </div>;
      })}
      {!army && <p>Ростер ещё не загружен</p>}
    </div>
    {player === me && (snapshot.firstPlayer || snapshot.setup?.declared?.includes(me)) &&
      army?.map((unit, index) => unit.shrineTokens ? <span key={'shrine-' + index}>
        {unit.name} · {shrineTokenName(unit)} · {Math.max(0, unit.shrineTokens - (snapshot.shrineTokensUsed?.[player + '-' + index] ?? 0))}
      </span> : null)}
    <details className="army-reference">
      <summary>Правила армии</summary>
      {reference?.factions.map(faction => <div key={faction.name}>
        <h3>{faction.name}</h3><RuleCards cards={faction.rules} />
        {faction.detachments.filter(detachment => detachment.rules.length).map(detachment => <details key={detachment.name}>
          <summary>{detachment.name}</summary><RuleCards cards={detachment.rules} detachment={detachment.name} />
        </details>)}
      </div>)}
      {!reference?.factions.length && <p>{reference?.factionUnavailable || referenceError ?
        'Справочник фракции недоступен' : reference ? 'Фракция в ростере не распознана' : 'Загрузка справочника…'}</p>}
      {!!reference?.unmatchedDetachments.length && <p>Не найдены: {reference.unmatchedDetachments.join(', ')}.</p>}
    </details>
    <details className="army-reference">
      <summary>Стратагемы</summary>
      {player === me && reference && <ManualStratagemPayment reference={reference} snapshot={snapshot} me={me}
        connected={connected} act={act} focusedUnit={focusedUnit} />}
      {!!reference?.core.length && <details><summary>Основные</summary><RuleCards cards={reference.core} /></details>}
      {reference?.factions.filter(faction => faction.detachments.length).map(faction => <details key={faction.name}>
        <summary>{faction.name} · детачменты</summary>
        {faction.detachments.map(detachment => <details key={detachment.name}>
          <summary>{detachment.name}</summary>
          <RuleCards cards={detachment.stratagems} />
        </details>)}
      </details>)}
      {reference && !detachments && <p>Детачменты в ростере не указаны.</p>}
      {reference?.factionUnavailable && <p>Стратагемы фракции недоступны.</p>}
      {!reference?.core.length && <p>{reference || referenceError ? 'Основные стратагемы недоступны' : 'Загрузка справочника…'}</p>}
    </details>
  </aside>;
}
