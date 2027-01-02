import { useState } from 'react';
import { DecisionPrompt } from './decision-prompt';
import { playerLabel } from './player-label';
import { ChivalricOath } from './chivalric-oath';
import { agentsFormationOptions, deathGuardPlagueChoice, deceptorFormationOptions, etherealPathwayOptions, extremisSurcharge, flyblownFormationOptions, informantNetworkOptions, possessedBladeOptions,
  risenRubricaeOptions,
  tauPrototypeOptions, tauStudentOptions } from '@techlab/protocol';
import { assaultIngressTransports, backroomDealsOptions, canChooseNurglePlague, canSelectChivalricOath, cerebrexScoutsOptions, datasheetRedeployOptions, factionWarlordCandidates, factionWarlordOptions, formationSplitOptions, hasDeepStrike, hasKeyword, invalidTransportFormationSplits, normalizeKeyword, nurglePlagues, reservePointsStatus, rosterEnhancementBudget, rosterUnitLimitViolations, shadowAssassinNames, standardBattleSizes, subterraneanTrygonOptions, thunderhawkInsertionOptions, type Command, type Room, type Seat } from '@techlab/protocol';

export function DeploymentSummary({ room, me }: { room: Room; me: Seat }) {
  const { models, setup } = room.snapshot;
  if (!models?.length || !setup?.formations) return null;
  const rows = ([me, me === 1 ? 2 : 1] as Seat[]).map(seat => {
    const plan = setup.formations![seat];
    const counts = { field: 0, reserve: 0, aboard: 0, other: 0 };
    for (const model of models) {
      if (model.owner !== seat || model.wounds <= 0) continue;
      const unit = Number(model.id.split('-')[1]);
      if (model.position) counts.field++;
      else if (plan.passengers.some(entry => entry.unit === unit)) counts.aboard++;
      else if (plan.reserves.includes(unit)) counts.reserve++;
      else counts.other++;
    }
    return { seat, ...counts };
  });
  return <section className="deployment-summary" aria-label="Итог расстановки">
    {rows.map(row => <div key={row.seat}>
      <strong>{row.seat === me ? 'Моя армия' : 'Соперник'}</strong>
      <span>На поле <b>{row.field}</b></span>
      <span>В резерве <b>{row.reserve}</b></span>
      <span>В транспорте <b>{row.aboard}</b></span>
      {!!row.other && <span>Прочие вне поля <b>{row.other}</b></span>}
    </div>)}
  </section>;
}

export function Deployment({ room, me, connected, act }: {
  room: Room; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const [reserve, setReserve] = useState<number[]>([]);
  const [deepStrike, setDeepStrike] = useState<number[]>([]);
  const [selected, setSelected] = useState<number>();
  const [embarked, setEmbarked] = useState<Record<number, string>>({});
  const [confirmUnchecked, setConfirmUnchecked] = useState(false);
  const [pointLimit, setPointLimit] = useState<number>();
  const [override, setOverride] = useState('');
  const [plague, setPlague] = useState<typeof nurglePlagues[number]>();
  const [backroomDeals, setBackroomDeals] = useState<number>();
  const [cerebrexScouts, setCerebrexScouts] = useState<number>();
  const [flyblownMarines, setFlyblownMarines] = useState<number[]>([]);
  const [deceptorInfiltrators, setDeceptorInfiltrators] = useState<number[]>([]);
  const [risenRubricae, setRisenRubricae] = useState<number[]>([]);
  const [thunderhawkInsertion, setThunderhawkInsertion] = useState<number>();
  const [informantNetwork, setInformantNetwork] = useState<number[]>([]);
  const [etherealPathway, setEtherealPathway] = useState<number[]>([]);
  const [tauStudents, setTauStudents] = useState<number[]>([]);
  const [clandestine, setClandestine] = useState<number[]>([]);
  const [landers, setLanders] = useState<number[]>([]);
  const [tauPrototypes, setTauPrototypes] = useState<Record<string, number>>({});
  const [possessedBlades, setPossessedBlades] = useState<Record<string, number>>({});
  const [trygonCharacters, setTrygonCharacters] = useState<string[]>([]);
  const [trygonWarlord, setTrygonWarlord] = useState<string>();
  const [splitModels, setSplitModels] = useState<Record<number, string[]>>({});
  const [splitCarriers, setSplitCarriers] = useState<Record<number, string>>({});
  const [splitCherubs, setSplitCherubs] = useState<Record<number, 'first' | 'second'>>({});
  const [bombSquigs, setBombSquigs] = useState<Record<number, 'first' | 'second'>>({});
  const [shadowAssignments, setShadowAssignments] = useState<Record<number, typeof shadowAssassinNames[number] | undefined>>({});
  const setup = room.snapshot.setup;
  if (!setup?.defender || room.snapshot.firstPlayer) return null;
  if (room.snapshot.missions?.pack.stagedSelection && !room.snapshot.missions.players) return null;
  if (!room.snapshot.firstPlayer && canSelectChivalricOath(room.snapshot, me)) {
    return <ChivalricOath snapshot={room.snapshot} me={me} connected={connected} act={act} />;
  }
  const cornucophagus = room.snapshot.models?.find(model => model.owner === me && deathGuardPlagueChoice(room.snapshot, me, model.id) === 'Cornucophagus');
  if (cornucophagus) return <DecisionPrompt title="Cornucophagus" detail={cornucophagus.unit}>
    {nurglePlagues.map(plague => <button type="button" key={plague} disabled={!connected}
      onClick={() => act({ type: 'chooseDeathGuardPlague', id: cornucophagus.id, rule: 'Cornucophagus', plague })}>{plague}</button>)}
  </DecisionPrompt>;
  const own = room.snapshot.armies?.[me] ?? [];
  const units = room.snapshot.models ?? [];
  const redeployPlan = setup.redeployment?.plan;
  const redeployOptions = datasheetRedeployOptions(room.snapshot, me);
  const transports = units.filter(model => {
    if (model.owner !== me) return false;
    const [, unitIndex, profileIndex] = model.id.split('-').map(Number);
    return !!own[unitIndex]?.models[profileIndex]?.transport ||
      hasKeyword(model.keywords, 'TRANSPORT', 'DEDICATED TRANSPORT');
  });

  // The server closes hidden formations as soon as any model is placed.
  if (!setup.formations && room.snapshot.models?.some(model => model.position)) return null;
  if (setup.formations) return <div>
    <aside className="board-decision deployment-phase" role="status" aria-label="Состояние развёртывания">
      <h2>{setup.redeployment?.next ? 'Передислокация' : 'Развёртывание'}</h2>
      <p className="deployment-phase-turn">{setup.redeployment?.next ? 'Очередь — ' + playerLabel(setup.redeployment.next, me) :
        setup.deployment?.next ? playerLabel(setup.deployment.next, me) : 'Выставление завершено'}</p>
      {setup.deployment?.next === me && <p>Выберите модель или весь отряд на карточке рядом с полем.</p>}
    </aside>
    {setup.redeployment?.next && <div>
      {setup.redeployment.next === me && redeployPlan && <div className="actions" role="status">
        <span>{redeployPlan.rule} · выбрано {redeployPlan.selected.length}/{redeployPlan.limit} · выберите отряд на карте</span>
        <button type="button" disabled={!connected || !!redeployPlan.required && redeployPlan.selected.length > 0 &&
          (redeployPlan.selected.length < redeployPlan.limit || redeployPlan.required.some(unit => !redeployPlan.selected.includes(unit)))}
          onClick={() => act({ type: 'finishDatasheetRedeploy' })}>Завершить передислокацию</button>
      </div>}
      {setup.redeployment.next === me && !redeployPlan && <DecisionPrompt key={setup.redeployment.next} title="Ваша очередь передислокации"
        detail="Примените способность или пропустите шаг. Для работы с картой сверните окно."
        active={connected && !room.snapshot.pending}><form onSubmit={event => {
        event.preventDefault();
        const note = String(new FormData(event.currentTarget).get('note') ?? '').trim();
        if (note) act({ type: 'finishRedeployAction', note });
      }}>
        {redeployOptions.map(({ rule, source }) => <button type="button" key={source.id + ':' + rule.name} disabled={!connected}
          onClick={() => act({ type: 'beginDatasheetRedeploy', id: source.id, rule: rule.name })}>{rule.name} · {source.unit}</button>)}
        <label>Способность передислокации <input name="note" required maxLength={200} /></label>
        <button disabled={!connected || !!room.snapshot.pending}>Подтвердить передислокацию</button>
        <button type="button" disabled={!connected || !!room.snapshot.pending} onClick={() => act({ type: 'passRedeploy' })}>
          Пропустить передислокацию
        </button>
      </form></DecisionPrompt>}
    </div>}
  </div>;

  const assignedTransports = new Set(Object.values(embarked));
  const emptyDedicatedTransports = transports.filter(model => model.wounds > 0 &&
    hasKeyword(model.keywords, 'DEDICATED TRANSPORT') &&
    !assignedTransports.has(model.id));
  const zones = [
    { id: 'field', label: 'На развёртывание' },
    { id: 'reserve', label: 'Резервы' },
    { id: 'deep', label: 'Deep Strike' },
    ...transports.map(model => ({ id: model.id, label: 'Транспорт · ' + model.name + ' · ' + model.id })),
  ];
  const requiredReserve = assaultIngressTransports(room.snapshot, me);
  const agents = own.filter(unit => unit.models.some(model => hasKeyword(model.keywords, 'AGENTS OF THE IMPERIUM')));
  const assassinUnits = agents.length >= own.length / 2 ? own.flatMap((unit, index) =>
    shadowAssassinNames.some(name => normalizeKeyword(name) === normalizeKeyword(unit.name)) ? [{ unit, index }] : []) : [];
  const thunderhawkOptions = thunderhawkInsertionOptions(room.snapshot, me);
  const assignedThunderhawk = thunderhawkOptions.some(option => option.index === thunderhawkInsertion) ? thunderhawkInsertion : undefined;
  const studentOptions = tauStudentOptions(room.snapshot, me);
  const prototypeOptions = tauPrototypeOptions(room.snapshot, me);
  const bladeOptions = possessedBladeOptions(room.snapshot, me);
  const students = tauStudents.filter(index => studentOptions.some(option => option.index === index));
  const clandestineOptions = agentsFormationOptions(room.snapshot, me, 'Clandestine Operation');
  const landerOptions = agentsFormationOptions(room.snapshot, me, 'Combat Landers');
  const agentsDeepStrike = landers.filter(index => landerOptions.some(option => option.index === index));
  const canDeepStrike = (index: number) => assignedThunderhawk === index || students.includes(index) || agentsDeepStrike.includes(index) || !!override.trim() || (shadowAssignments[index]
    ? shadowAssignments[index] === 'Callidus Assassin' || shadowAssignments[index] === 'Culexus Assassin'
    : !!own[index] && hasDeepStrike(own[index], room.snapshot.rosterDetachments?.[me]));
  const selectedDeepStrike = deepStrike.filter(canDeepStrike);
  const zoneOf = (index: number) => embarked[index] || (selectedDeepStrike.includes(index) ? 'deep' :
    reserve.includes(index) || requiredReserve.includes(index) ? 'reserve' : 'field');
  function move(index: number, zone: string) {
    if (!connected || !own[index] || !zones.some(entry => entry.id === zone)) return;
    if (requiredReserve.includes(index) && zone !== 'reserve' && zone !== 'deep') return;
    if (zone === 'deep' && !canDeepStrike(index)) return;
    if (zone.startsWith(me + '-' + index + '-')) return;
    setReserve(previous => [...previous.filter(unit => unit !== index), ...(['reserve', 'deep'].includes(zone) ? [index] : [])]);
    setDeepStrike(previous => [...previous.filter(unit => unit !== index), ...(zone === 'deep' ? [index] : [])]);
    setEmbarked(previous => ({ ...previous, [index]: ['field', 'reserve', 'deep'].includes(zone) ? '' : zone }));
    setSelected(undefined);
  }

  const traderOptions = backroomDealsOptions(room.snapshot, me);
  const scoutOptions = cerebrexScoutsOptions(room.snapshot, me);
  const flyblownOptions = flyblownFormationOptions(room.snapshot, me);
  const deceptors = deceptorFormationOptions(room.snapshot, me, pointLimit);
  const risenOptions = risenRubricaeOptions(room.snapshot, me);
  const informantOptions = informantNetworkOptions(room.snapshot, me);
  const pathwayOptions = etherealPathwayOptions(room.snapshot, me);
  const assignments = assassinUnits.flatMap(({ index }) => {
    const assassin = shadowAssignments[index];
    return assassin ? [{ unit: index, assassin }] : [];
  });
  const trygons = subterraneanTrygonOptions(room.snapshot, me);
  const characterTrygons = trygons.filter(option => option.required || trygonCharacters.includes(option.model.id));
  const formation = {
    pointLimit,
    reserves: [...new Set([...reserve, ...requiredReserve])],
    deepStrike: selectedDeepStrike,
    passengers: Object.entries(embarked).flatMap(([unit, transport]) => transport ? [{ unit: Number(unit), transport }] : []),
    override: override.trim() || undefined,
    plague: canChooseNurglePlague(room.snapshot, me) ? plague : undefined,
    backroomDeals: traderOptions.some(option => option.index === backroomDeals) ? backroomDeals : traderOptions[0]?.index,
    cerebrexScouts: scoutOptions.some(option => option.index === cerebrexScouts) ? cerebrexScouts : undefined,
    flyblownMarines: flyblownMarines.filter(index => flyblownOptions.some(option => option.index === index)),
    deceptorInfiltrators: ['Legionaries', 'Cultist Mob'].flatMap(type => deceptors.options
      .filter(option => option.type === type && deceptorInfiltrators.includes(option.index)).slice(0, deceptors.limit).map(option => option.index)),
    risenRubricae: risenRubricae.filter(index => risenOptions.some(option => option.index === index)),
    thunderhawkInsertion: assignedThunderhawk,
    informantNetwork: informantNetwork.filter(index => informantOptions.some(option => option.index === index)),
    etherealPathway: etherealPathway.filter(index => pathwayOptions.some(option => option.index === index)),
    tauStudent: students,
    agentsInfiltrators: clandestine.filter(index => clandestineOptions.some(option => option.index === index)),
    agentsDeepStrike,
    tauPrototypes: Object.fromEntries(prototypeOptions.map(({ source, weapons }) => [source.id, tauPrototypes[source.id] ?? weapons[0].index])),
    possessedBlades: Object.fromEntries(bladeOptions.map(({ source, weapons }) => [source.id, possessedBlades[source.id] ?? weapons[0].index])),
    trygonCharacters: characterTrygons.length ? characterTrygons.map(option => option.model.id) : undefined,
    trygonWarlord: characterTrygons.some(option => option.model.id === trygonWarlord) ? trygonWarlord : undefined,
    shadowAssignments: assignments.length ? assignments : undefined,
  };
  const plagueRequired = canChooseNurglePlague(room.snapshot, me);
  const canConfirm = connected && !room.snapshot.pending && !setup.declared?.includes(me);
  const missingSplitPassengers = invalidTransportFormationSplits(room.snapshot, me, formation.passengers);
  const enhancementCount = rosterEnhancementBudget(room.snapshot.rosterSources?.[me] ?? own);
  const enhancementLimit = standardBattleSizes.find(size => size.points === pointLimit)?.enhancementLimit;
  const enhancementBlocked = enhancementLimit !== undefined && enhancementCount > enhancementLimit && !override.trim();
  const unitLimitViolations = rosterUnitLimitViolations(room.snapshot, me, pointLimit, assignments);
  const unitLimitBlocked = unitLimitViolations.length > 0 && !override.trim();
  function submitFormation(acceptUnknownReservePoints?: boolean) {
    if (missingSplitPassengers.length || enhancementBlocked || unitLimitBlocked) return;
    setConfirmUnchecked(false);
    act({ type: 'declareFormation', formation: { ...formation, acceptUnknownReservePoints } });
  }

  return <DecisionPrompt title={confirmUnchecked ? 'Не удалось проверить лимиты очков резерва. Продолжить?' : 'Подтвердите формирования'}
    active={canConfirm}>
    {confirmUnchecked ? <div className="actions">
      <button type="button" onClick={() => setConfirmUnchecked(false)}>Назад</button>
      <button type="button" className="approval-primary" disabled={!canConfirm}
        onClick={() => submitFormation(true)}>Да, продолжить</button>
    </div> : <form className="roster-form" onSubmit={event => {
      event.preventDefault();
      if (missingSplitPassengers.length || enhancementBlocked || unitLimitBlocked || plagueRequired && !plague) return;
      if (reservePointsStatus(formation, own, room.snapshot.rosterDetachments?.[me]) === 'unknown') setConfirmUnchecked(true);
      else submitFormation();
    }}>
    <h2>Скрытые формирования</h2>
    {(() => {
      const candidates = factionWarlordOptions(room.snapshot, me, true);
      const selectedWarlord = (room.snapshot.models ?? []).find(model => model.owner === me &&
        hasKeyword(model.keywords, 'WARLORD') && factionWarlordCandidates(room.snapshot, me).some(candidate => candidate.id === model.id));
      return candidates.length ? <label>Warlord
        <select aria-label="Назначить Warlord" value="" disabled={!connected || !!room.snapshot.pending}
          onChange={event => { if (event.target.value) act({ type: 'selectFactionWarlord', id: event.target.value }); }}>
          <option value="">Выберите персонажа</option>
          {candidates.map(model => <option key={model.id} value={model.id}>{model.name} · {model.id.split('-').slice(0, 2).join('-')}</option>)}
        </select>
      </label> : selectedWarlord ? <div role="status">Warlord · {selectedWarlord.name}</div> :
        standardBattleSizes.some(size => size.points === pointLimit) && !override.trim() ?
          <div role="status">Для этого формата до начала боя нужен допустимый CHARACTER Warlord.</div> : null;
    })()}
    {own.map((unit, index) => {
      const extra = extremisSurcharge(unit, room.snapshot.rosterDetachments?.[me]);
      return extra > 0 && <p key={index}>Extremis Sanction · {unit.name} +{extra} очков</p>;
    })}
    <label>Формат партии
      <select value={pointLimit ?? ''} onChange={event => setPointLimit(Number(event.target.value) || undefined)}>
        <option value="">Формат не указан</option>
        {standardBattleSizes.map(size => <option key={size.points} value={size.points}>{size.name} · {size.points} очков</option>)}
      </select>
    </label>
    {enhancementLimit !== undefined && <p role="status">Лимит улучшений · {enhancementCount} из {enhancementLimit}{enhancementBlocked ? ' · превышен' : ''}</p>}
    {unitLimitViolations.map(excess => <p role="status" key={excess.name}>Лимит отрядов · {excess.name} · {excess.count} из {excess.limit}{unitLimitBlocked ? ' · превышен' : ' · исключение'}</p>)}
    {trygons.length > 0 && <fieldset>
      <legend>Subterranean Assault · Trygon Character</legend>
      {trygons.map(({ model, required }) => {
        const checked = characterTrygons.some(option => option.model.id === model.id);
        return <label key={model.id}><input type="checkbox" checked={checked}
          disabled={required || !checked && characterTrygons.length >= 2}
          onChange={event => setTrygonCharacters(current => event.target.checked
            ? [...current, model.id] : current.filter(id => id !== model.id))} />{model.name} · {Number(model.id.split('-')[1]) + 1}</label>;
      })}
      {characterTrygons.length > 0 && <label>Trygon Warlord
        <select value={formation.trygonWarlord ?? ''} onChange={event => setTrygonWarlord(event.target.value || undefined)}>
          <option value="">Оставить Warlord из ростера</option>
          {characterTrygons.map(({ model }) => <option key={model.id} value={model.id}>
            {model.name} · {Number(model.id.split('-')[1]) + 1}
          </option>)}
        </select>
      </label>}
    </fieldset>}
    {assassinUnits.map(({ unit, index }) => <label key={'assignment-' + index}>Shadow Assignment · {unit.name}
      <select aria-label={'Shadow Assignment · ' + unit.name} value={shadowAssignments[index] ?? ''} onChange={event => {
        const chosen = shadowAssassinNames.find(name => name === event.target.value);
        setShadowAssignments(previous => ({ ...previous, [index]: chosen }));
      }}>
        <option value="">Оставить {unit.name}</option>
        {shadowAssassinNames.filter(name => normalizeKeyword(name) !== normalizeKeyword(unit.name)).map(name =>
          <option key={name} value={name}>{name}</option>)}
      </select>
    </label>)}
    {risenOptions.length > 0 && <fieldset><legend>Risen Rubricae · Infiltrators</legend>
      {risenOptions.map(option => <label key={option.index}><input type="checkbox" checked={risenRubricae.includes(option.index)}
        disabled={!risenRubricae.includes(option.index) && risenRubricae.length > 0 && (risenRubricae.length >= 2 ||
          !option.battleline || risenOptions.some(entry => risenRubricae.includes(entry.index) && !entry.battleline))}
        onChange={event => setRisenRubricae(previous => event.target.checked ? [...previous, option.index] : previous.filter(index => index !== option.index))} />
        {option.name}{option.battleline ? ' · Battleline' : ''}</label>)}
    </fieldset>}
    {flyblownOptions.length > 0 && <fieldset><legend>Verminous Haze · Infiltrators</legend>
      {flyblownOptions.map(option => <label key={option.index}><input type="checkbox" checked={flyblownMarines.includes(option.index)}
        disabled={!flyblownMarines.includes(option.index) && flyblownMarines.length >= 2}
        onChange={event => setFlyblownMarines(previous => event.target.checked ? [...previous, option.index] : previous.filter(index => index !== option.index))} />
        {option.name} · {option.index + 1}</label>)}
    </fieldset>}
    {deceptors.options.length > 0 && <fieldset><legend>Masters of Misdirection · Infiltrators</legend>
      {deceptors.options.map(option => <label key={option.index}><input type="checkbox" checked={deceptorInfiltrators.includes(option.index)}
        disabled={!deceptorInfiltrators.includes(option.index) && deceptors.options.filter(candidate =>
          candidate.type === option.type && deceptorInfiltrators.includes(candidate.index)).length >= deceptors.limit}
        onChange={event => setDeceptorInfiltrators(previous => event.target.checked ? [...previous, option.index] : previous.filter(index => index !== option.index))} />
        {option.name}</label>)}
    </fieldset>}
    {plagueRequired && <label>Nurgle’s Gift · Plague
      <select aria-label="Nurgle’s Gift · Plague" required value={plague ?? ''} onChange={event => setPlague(nurglePlagues.find(mode => mode === event.target.value))}>
        <option value="">Выберите Plague</option>
        {nurglePlagues.map(mode => <option key={mode} value={mode}>{mode}</option>)}
      </select>
    </label>}
    {!!traderOptions.length && <label>Backroom Deals · Infiltrators
      <select value={formation.backroomDeals} onChange={event => setBackroomDeals(Number(event.target.value))}>
        {traderOptions.map(({ index, name }) => <option key={index} value={index}>{name} · {index + 1}</option>)}
      </select>
    </label>}
    {!!scoutOptions.length && <label>Cerebrex Logic Engine · Scouts 6″
      <select value={formation.cerebrexScouts ?? ''} onChange={event => setCerebrexScouts(event.target.value === '' ? undefined : Number(event.target.value))}>
        <option value="">Пропустить</option>
        {scoutOptions.map(({ index, name }) => <option key={index} value={index}>{name} · {index + 1}</option>)}
      </select>
    </label>}
    {!!informantOptions.length && <fieldset><legend>Informant Network · Infiltrators</legend>
      {informantOptions.map(({ index, name }) => <label key={index}>
        <input type="checkbox" checked={informantNetwork.includes(index)} disabled={informantNetwork.length >= 3 && !informantNetwork.includes(index)}
          onChange={() => setInformantNetwork(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index])} />
        {name} · {index + 1}
      </label>)}
    </fieldset>}
    {!!pathwayOptions.length && <fieldset><legend>Ethereal Pathway · Infiltrators</legend>
      {pathwayOptions.map(({ index, name }) => <label key={index}>
        <input type="checkbox" checked={etherealPathway.includes(index)} disabled={etherealPathway.length >= 2 && !etherealPathway.includes(index)}
          onChange={() => setEtherealPathway(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index])} />
        {name} · {index + 1}
      </label>)}
    </fieldset>}
    {!!studentOptions.length && <fieldset><legend>Student of Kauyon · Deep Strike</legend>
      {studentOptions.map(({ index, name }) => <label key={index}>
        <input type="checkbox" checked={students.includes(index)} disabled={students.length >= 3 && !students.includes(index)}
          onChange={() => setTauStudents(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index])} />
        {name} · {index + 1}
      </label>)}
    </fieldset>}
    {([
      ['Clandestine Operation · Infiltrators', clandestineOptions, clandestine, setClandestine],
      ['Combat Landers · Deep Strike', landerOptions, landers, setLanders],
    ] as const).map(([title, options, selected, setSelected]) => options.length > 0 && <fieldset key={title}><legend>{title}</legend>
      {options.map(({ index, name }) => <label key={index}>
        <input type="checkbox" checked={selected.includes(index)} disabled={selected.length >= 3 && !selected.includes(index)}
          onChange={() => setSelected(current => current.includes(index) ? current.filter(item => item !== index) : [...current, index])} />
        {name} · {index + 1}
      </label>)}
    </fieldset>)}
    {prototypeOptions.map(({ source, weapons }) => <label key={source.id}>{weapons[0].rule} · {source.name}
      <select value={formation.tauPrototypes[source.id]} onChange={event => setTauPrototypes(current => ({
        ...current, [source.id]: Number(event.target.value),
      }))}>
        {weapons.map(({ index, weapon }) => <option key={index} value={index}>{weapon} · {index + 1}</option>)}
      </select>
    </label>)}
    {bladeOptions.map(({ source, weapons }) => <label key={source.id}>Possessed Blade · {source.name}
      <select value={formation.possessedBlades[source.id]} onChange={event => setPossessedBlades(current => ({
        ...current, [source.id]: Number(event.target.value),
      }))}>
        {weapons.map(({ index, name }) => <option key={index} value={index}>{name}</option>)}
      </select>
    </label>)}
    {!!thunderhawkOptions.length && <label>Thunderhawk Insertion · Deep Strike
      <select value={assignedThunderhawk ?? ''} onChange={event => setThunderhawkInsertion(event.target.value === '' ? undefined : Number(event.target.value))}>
        <option value="">Пропустить</option>
        {thunderhawkOptions.map(({ index, name }) => <option key={index} value={index}>{name} · {index + 1}</option>)}
      </select>
    </label>}
    {formationSplitOptions(room.snapshot, me).map(({ index, rule, unit, members, bodyguard, wolves, carriers, cherub, attachments }) => {
      const chosen = splitModels[index] ?? [];
      const kommandos = rule === 'Taktikal Know-wotz';
      const bombSquig = bombSquigs[index] ?? 'first';
      const chosenCarrier = carriers.find(carrier => carrier.model.id === splitCarriers[index]) ?? carriers[0];
      const chooseCherub = cherub && chosenCarrier?.profile.splitCherub;
      const cherubHalf = splitCherubs[index] ?? 'first';
      const chosenBodyguard = bodyguard.filter(model => chosen.includes(model.id)).length;
      return <fieldset key={index}>
        <legend>{rule} · {unit.name} · {index + 1}</legend>
        {!!carriers.length && <label>Транспорт для разделения
          <select value={chosenCarrier?.model.id} onChange={event => setSplitCarriers(previous => ({ ...previous, [index]: event.target.value }))}>
            {carriers.map(({ model }) => <option key={model.id} value={model.id}>{model.name} · {model.id}</option>)}
          </select>
        </label>}
        {!wolves && bodyguard.map(model => <label key={model.id}>
          <input type="checkbox" checked={chosen.includes(model.id)} onChange={event => {
            const checked = event.target.checked;
            setSplitModels(previous => ({ ...previous, [index]: checked ? [...chosen, model.id] : chosen.filter(id => id !== model.id) }));
          }} /> {model.name} · {model.id}
        </label>)}
        {[...attachments].map(([name, models]) => {
          const ids = models.map(model => model.id);
          return <label key={name}><input type="checkbox" checked={ids.every(id => chosen.includes(id))} onChange={event => {
            const checked = event.target.checked;
            setSplitModels(previous => ({ ...previous, [index]: checked ? [...new Set([...chosen, ...ids])] : chosen.filter(id => !ids.includes(id)) }));
          }} /> {name} · прикреплённый отряд</label>;
        })}
        {kommandos && <label>Bomb Squig<select value={bombSquig} onChange={event => setBombSquigs(previous => ({
          ...previous, [index]: event.target.value === 'second' ? 'second' : 'first',
        }))}>
          <option value="first">Первое отделение · модели без отметки</option>
          <option value="second">Второе отделение · отмеченные модели</option>
        </select></label>}
        {chooseCherub && <label>Cherub <select value={cherubHalf} onChange={event => setSplitCherubs(previous => ({
          ...previous, [index]: event.target.value === 'second' ? 'second' : 'first',
        }))}>
          <option value="first">Первое отделение · модели без отметки</option>
          <option value="second">Второе отделение · отмеченные модели</option>
        </select></label>}
        <button type="button" disabled={!canConfirm || (!wolves && (!chosenBodyguard || chosenBodyguard >= bodyguard.length ||
          Math.abs(members.length - 2 * chosen.length) > 1))}
          onClick={() => act({ type: 'splitFormationUnit', unit: index, models: wolves ? undefined : chosen,
            kommandosBombSquig: kommandos ? bombSquig : undefined, transport: chosenCarrier?.model.id,
            cherub: chooseCherub ? cherubHalf : undefined })}>
          Разделить отряд
        </button>
      </fieldset>;
    })}
    <div className="prep-footer" role="status">
      {selected !== undefined && own[selected] ? <>
        <strong>Выбран отряд · {own[selected].name}</strong>
        <button type="button" onClick={() => setSelected(undefined)}>Снять выбор</button>
      </> : 'Перетащите отряд или выберите его и нажмите «Поместить сюда».'}
    </div>
    <div className="token-zones formation-zones">{zones.map(zone => <fieldset className="token-zone" key={zone.id}
      onDragOver={event => {
        if (event.dataTransfer.types.includes('application/techlab-unit')) event.preventDefault();
      }}
      onDrop={event => {
        event.preventDefault();
        const unit = event.dataTransfer.getData('application/techlab-unit');
        if (unit) move(Number(unit), zone.id);
      }}>
      <legend>{zone.label} <small aria-hidden="true">· {own.filter((_, index) => zoneOf(index) === zone.id).length}</small></legend>
      <div className="token-tray">{own.map((unit, index) => zoneOf(index) === zone.id &&
        <button type="button" className={'tray-token side-' + me} draggable={connected} key={index}
          aria-pressed={selected === index} onClick={() => setSelected(index)}
          onDragStart={event => event.dataTransfer.setData('application/techlab-unit', String(index))}>
          {unit.name} <small>×{unit.models.reduce((total, model) => total + model.count, 0)}</small>
        </button>)}</div>
      {selected !== undefined && <button type="button" disabled={!connected || requiredReserve.includes(selected) && zone.id !== 'reserve' && zone.id !== 'deep' || (zone.id === 'deep' &&
        !canDeepStrike(selected)) || zone.id.startsWith(me + '-' + selected + '-')}
        onClick={() => move(selected, zone.id)}>Поместить сюда</button>}
    </fieldset>)}</div>
    <label>Пояснение к исключению <input value={override} maxLength={200}
      onChange={event => setOverride(event.target.value)} /></label>
    {emptyDedicatedTransports.length > 0 && <p role="status">
      Пустые Dedicated Transport будут уничтожены при раскрытии формирований:
      {' '}{emptyDedicatedTransports.map(model => model.name + ' · ' + model.id).join(', ')}.
    </p>}
    {missingSplitPassengers.map(([id, pair]) => <p key={id} role="status">
      Поместите одно отделение ({pair.map(index => index + 1).join(' или ')}) в транспорт {transports.find(model => model.id === id)?.name ?? id}.
    </p>)}
    <div className="prep-footer">
      <span>Подтвердили {setup.declared?.length ?? 0}/2</span>
      <button disabled={!canConfirm || missingSplitPassengers.length > 0 || enhancementBlocked || unitLimitBlocked}>Подтвердить формирования</button>
    </div>
  </form>}</DecisionPrompt>;
}
