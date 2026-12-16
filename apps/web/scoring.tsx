import { MissionName } from './mission-name';
import { ArmySubtitle, playerLabel } from './player-label';
import { deploymentEdges, deploymentOrder } from './deployment-edges';
import { useId, useState } from 'react';
import { activeAcquisitionObjectives, activeAnimusDamper, activeHagiomnifex, activePostShotEffects, activeRighteousUnits, activeStarshatterCommand,
  agentsPriorityActive, cpTurn, currentCombatDrugs, favouredChampions, hasKeyword, missionTacticsActive,
  activeVowedObjective, ceramiteEntrenched, movementPhaseKey, naturalisedCamouflageActive, powerMatrixClaims } from '@techlab/protocol';
import { activeAtonementVow, activeHolyPietyVow, activeBondsmanGrant, activeTauGuidance, battleTurnIndex, boardModelProfile, combatDoctrineActive, fluxTokenCount, hasAdaptiveBiology, hasFatesInFlux, hasPrioritisedEfficiency, primaryPair, resultLabel, roundCpWarlord, totalPoints, type Command, type Room, type RoomEvent, type Seat, type Snapshot } from '@techlab/protocol';

type Props = { room: Room; me: Seat; connected: boolean; act: (action: Command['action']) => void };

function FactionResources({ snapshot, player }: { snapshot: Snapshot; player: Seat }) {
  const coterie = snapshot.coterie?.[player];
  const miracles = snapshot.miracleDice?.[player];
  const pain = snapshot.painTokens?.[player];
  const focus = snapshot.battleFocus?.[player];
  const warlord = roundCpWarlord(snapshot, player);
  const yieldPoints = hasPrioritisedEfficiency(snapshot, player) ? snapshot.yieldPoints?.[player] ?? 0 : undefined;
  const flux = hasFatesInFlux(snapshot, player) || snapshot.fluxTokens?.[player] !== undefined ? fluxTokenCount(snapshot, player) : undefined;
  const models = (snapshot.models ?? []).filter(model => model.owner === player && model.wounds > 0);
  const adaptiveBiology = models.filter(model => hasAdaptiveBiology(snapshot, model));
  const hyperAdaptation = snapshot.hyperAdaptations?.[player];
  const stalking = models.flatMap(model => {
    const mark = snapshot.huntedUnits?.[model.id];
    if (mark?.rule !== 'Stalker' || !mark.target || mark.destroyed) return [];
    const target = snapshot.models?.find(enemy => enemy.id.startsWith(mark.target + '-') && enemy.wounds > 0);
    return target ? [{ id: model.id, bearer: model.name, target: target.unit }] : [];
  });
  const nullNodules = models.filter(model => snapshot.nullNodules?.[model.id] === movementPhaseKey(snapshot));
  const nexus = snapshot.nexusImperatives?.[player];
  const nexusMode = nexus?.round === snapshot.round ? nexus.active : undefined;
  const atonement = activeAtonementVow(snapshot, player);
  const holyPiety = activeHolyPietyVow(snapshot, player);
  const pietyBearer = models.find(model => model.id === holyPiety?.bearer);
  const imperative = snapshot.imperatives?.[player];
  const doctrine = snapshot.combatDoctrines?.[player]?.mode;
  const currentDoctrine = doctrine && models.some(model => combatDoctrineActive(snapshot, model, doctrine));
  const currentTactic = doctrine && hasKeyword(snapshot.rosterDetachments?.[player], 'Ordo Xenos, Alien Hunters') &&
    models.some(model => missionTacticsActive(snapshot, model, doctrine)) &&
    ({ assault: 'Purgatus Tactics', devastator: 'Furor Tactics', tactical: 'Malleus Tactics' })[doctrine];
  const priority = agentsPriorityActive(snapshot, player);
  const priorityTarget = priority?.target && snapshot.models?.find(model => model.id.startsWith(priority.target + '-'))?.unit;
  const priorityObjective = priority?.objective === undefined ? undefined : snapshot.layout?.objectives[priority.objective]?.name;
  const blessings = snapshot.khorneBlessings?.[player];
  const currentBlessings = blessings?.round === snapshot.round ? blessings.active : [];
  const bloodshed = snapshot.bloodshed?.[player];
  const tithe = hasKeyword(snapshot.rosterDetachments?.[player], 'Khorne Daemonkin') ? snapshot.bloodTithe?.[player] ?? { points: 0, active: [] } : undefined;
  const dread = snapshot.harbingersOfDread?.[player]?.active;
  const resurgence = snapshot.cultAmbush?.points[player];
  const guidance = snapshot.active === player ? activeTauGuidance(snapshot) : undefined;
  const warCry = (snapshot.warCry?.[player] ?? -1) >= battleTurnIndex(snapshot);
  const activeImperative = imperative?.round === snapshot.round ? imperative.mode : undefined;
  const bondsmen = models.flatMap(model => {
    const grant = activeBondsmanGrant(snapshot, model.id);
    return grant ? [{ model, rule: grant.rule }] : [];
  });
  const units = new Map(models.map(model => [model.id.split('-').slice(0, 2).join('-'), model]));
  const champion = units.get(favouredChampions(snapshot, player) ?? '')?.unit;
  const designated = (snapshot.designatedUnits ?? []).flatMap(unit => units.get(unit)?.unit ?? []);
  const starshatter = [...units].flatMap(([id, model]) => (['Demanding Leader', 'Chrono-impedance Fields'] as const)
    .filter(rule => activeStarshatterCommand(snapshot, id, rule)).map(rule => ({ id, name: model.unit, rule })));
  const graviticBolas = [...units].flatMap(([id, model]) =>
    activePostShotEffects(snapshot, id).some(effect => effect.rule === 'Gravitic Bolas') ? [model.unit] : []);
  const assailed = [...units].flatMap(([id, model]) =>
    activePostShotEffects(snapshot, id).some(effect => effect.rule === 'Combined Deployment') ? [model.unit] : []);
  const entrenched = [...units].filter(([id]) => ceramiteEntrenched(snapshot, id)).map(([, model]) => model.unit);
  const coldFervour = snapshot.coldFervour?.[player] === cpTurn(snapshot);
  const foe = snapshot.worthyFoes?.[player];
  const worthyFoe = foe && battleTurnIndex(snapshot) < foe.turn + 2 &&
    snapshot.models?.find(model => model.id.startsWith(foe.target + '-') && model.wounds > 0)?.unit;
  const dreadful = snapshot.dreadfulFoes?.[player];
  const dreadfulFoe = dreadful?.target && battleTurnIndex(snapshot) < dreadful.turn + 2 &&
    snapshot.models?.find(model => model.id.startsWith(dreadful.target + '-') && model.wounds > 0)?.unit;
  const halo = snapshot.haloOverrides?.[player];
  const haloMode = halo && battleTurnIndex(snapshot) < halo.turn + 2 ? halo.mode : undefined;
  const benediction = snapshot.omnissiahBenedictions?.[player]?.mode;
  const acquisition = activeAcquisitionObjectives(snapshot, player);
  const vow = activeVowedObjective(snapshot, player);
  const templarVow = snapshot.templarVows?.[player];
  const ambushers = [...units].filter(([id]) => snapshot.rosterStratagemEffects?.['Vanguard Ambushers:' + id] ===
    String(cpTurn(snapshot))).map(([, model]) => model.unit);
  const drugs = currentCombatDrugs(snapshot, player)?.active;
  const agenda = snapshot.murderousAgenda?.[player];
  const fate = snapshot.fateDice?.[player];
  const contractTarget = agenda && snapshot.models?.find(model => model.id.startsWith(agenda.target + '-'))?.unit;
  const wagerLeader = hasKeyword(snapshot.rosterDetachments?.[player], 'Reaper’s Wager')
    ? snapshot.reaperWager?.[player] === 'harlequins' ? 'Harlequins' : 'Drukhari'
    : undefined;
  const overloads = Object.entries(snapshot.neuralOverloads ?? {}).flatMap(([id, choice]) => {
    const unit = units.get(id)?.unit;
    return unit && battleTurnIndex(snapshot) < choice.turn + 2 ? [{ id, unit, mode: choice.mode }] : [];
  });
  const matrix = hasKeyword(snapshot.rosterDetachments?.[player], 'Canoptek Court') ?
    ['своя зона', ...powerMatrixClaims(snapshot, player).map(zone => zone === 'neutral' ? 'нейтральная зона' : 'зона соперника')] : [];
  const distortions = [...units].flatMap(([id, model]) =>
    snapshot.distortionFields?.[id] === movementPhaseKey(snapshot) ? [model.unit] : []);
  const animus = [...units].flatMap(([id, model]) => {
    const effect = activeAnimusDamper(snapshot, id);
    return effect.hit ? [{ id, unit: model.unit, wound: effect.wound }] : [];
  });
  const condemned = (snapshot.condemnedUnits ?? []).flatMap(unit => units.get(unit)?.unit ?? []);
  const spotted = [...new Set(Object.values(snapshot.timedEnemyMarks ?? {}).flatMap(mark =>
    mark.rule === 'Auspex Triangulation Shrines' && mark.phase === movementPhaseKey(snapshot) && mark.target ? [mark.target] : []))]
    .flatMap(unit => units.get(unit)?.unit ?? []);
  const camouflaged = [...units].flatMap(([id, model]) => naturalisedCamouflageActive(snapshot, id) ? [model.unit] : []);
  const righteous = activeRighteousUnits(snapshot, player).flatMap(unit => units.get(unit)?.unit ?? []);
  const hymns = [...units].flatMap(([id, model]) => {
    const mode = activeHagiomnifex(snapshot, id);
    return mode ? [{ id, unit: model.unit, mode }] : [];
  });
  const orders = [...units].flatMap(([id, model]) => {
    const elite = snapshot.warriorEliteOrders?.[id]?.order;
    const names = [...new Set([...(snapshot.guardOrders?.[id] ?? []), ...(elite ? [elite] : [])])];
    return names.length ? [{ id, name: model.unit, orders: names }] : [];
  });
  const hasOfficers = models.some(model => boardModelProfile(snapshot, model)?.officerOrders);
  if (!coterie && !miracles && pain === undefined && !focus && !warlord && yieldPoints === undefined && flux === undefined &&
      !orders.length && !hasOfficers && !bondsmen.length && !activeImperative && !currentDoctrine && !currentTactic &&
      !currentBlessings.length && bloodshed === undefined && !tithe && !dread?.length && resurgence === undefined && !guidance && !warCry &&
      !adaptiveBiology.length && !hyperAdaptation && !nullNodules.length && !nexusMode && !atonement && !holyPiety && !righteous.length &&
      !condemned.length && !spotted.length && !designated.length && !champion && !hymns.length && !camouflaged.length && !stalking.length && !starshatter.length &&
      !graviticBolas.length && !assailed.length && !coldFervour && !worthyFoe && !dreadfulFoe && !haloMode && !benediction && !acquisition.length &&
      !priorityTarget && !priorityObjective && !vow && !templarVow &&
      !ambushers.length && !entrenched.length && !drugs && !agenda && !fate && !wagerLeader && !overloads.length && !matrix.length && !distortions.length && !animus.length) return null;
  return <div className="score-breakdown faction-resources" aria-label="Фракционные ресурсы">
    {coterie && <span>Pact Points <b>{coterie.points}</b> · обещание {coterie.pledge}</span>}
    {miracles && <span>Miracle Dice <b>{miracles.map(die => die.value).join(' · ') || '—'}</b></span>}
    {pain !== undefined && <span>Pain Tokens <b>{pain}</b></span>}
    {focus && <span>Battle Focus <b>{focus.tokens}</b></span>}
    {adaptiveBiology.map(model => <span key={model.id} title={model.name}>
      Adaptive Biology · <b>Feel No Pain {snapshot.adaptiveBiologyUpgrades?.includes(model.id) ? 4 : 5}+</b>
    </span>)}
    {hyperAdaptation && <span>Hyper-adaptation · <b>{hyperAdaptation}</b></span>}
    {stalking.map(({ id, bearer, target }) => <span key={id}>Stalker · {bearer} → <b>{target}</b></span>)}
    {starshatter.map(({ id, name, rule }) => <span key={id + ':' + rule}>{rule} · <b>{name}</b></span>)}
    {!!graviticBolas.length && <span>Gravitic Bolas · <b>{graviticBolas.join(', ')}</b></span>}
    {coldFervour && <span>Cold Fervour · <b>+2 Strength</b></span>}
    {worthyFoe && <span>Worthy Foes · <b>{worthyFoe}</b></span>}
    {dreadfulFoe && <span>Assemblage of Might · <b>{dreadfulFoe}</b></span>}
    {haloMode && <span>HALO OVERRIDE · <b>{haloMode}</b></span>}
    {benediction && <span>Benedictions of the Omnissiah · <b>{benediction}</b></span>}
    {acquisition.length > 0 && <span>Acquisition · <b>{acquisition.map(objective => objective.name).join(' · ')}</b></span>}
    {priorityTarget && <span>Eliminate At All Costs · <b>{priorityTarget}</b></span>}
    {priorityObjective && <span>Acquire At All Costs · <b>{priorityObjective}</b></span>}
    {vow && <span>Vowed Target · <b>{vow.name}</b></span>}
    {templarVow && <span>Templar Vows · <b>{templarVow}</b></span>}
    {!!ambushers.length && <span>Vanguard Ambushers · <b>{ambushers.join(', ')}</b></span>}
    {!!assailed.length && <span>Assailed · <b>{assailed.join(', ')}</b></span>}
    {!!entrenched.length && <span>Entrenched · <b>{entrenched.join(', ')}</b></span>}
    {drugs && <span>Combat Drugs · <b>{drugs.join(', ')}</b></span>}
    {wagerLeader && <span>Callous Competition · <b>{wagerLeader}</b></span>}
    {agenda && <span>Murderous Agenda · <b>{agenda.mode}</b>{contractTarget && ' · ' + contractTarget}{agenda.completed && ' · выполнен'}</span>}
    {fate && <span>Fate Dice · <b>{fate.length ? fate.join(' · ') : '0'}</b></span>}
    {overloads.map(({ id, unit, mode }) => <span key={id}>Neural Overload · {unit} · <b>{mode}</b></span>)}
    {!!matrix.length && <span>Power Matrix · <b>{matrix.join(', ')}</b></span>}
    {!!distortions.length && <span>Distortion Fields 9″ · <b>{distortions.join(', ')}</b></span>}
    {animus.map(({ id, unit, wound }) => <span key={id}>Animus Damper · {unit} · <b>−1 Hit{wound ? ' · −1 Wound' : ''}</b></span>)}
    {nullNodules.map(model => <span key={model.id}>Null Nodules · {model.name} · <b>Feel No Pain 5+ · Psychic</b></span>)}
    {nexusMode && <span>Synaptic Imperatives · <b>{nexusMode}</b></span>}
    {!!righteous.length && <span>Righteous Purpose · <b>{righteous.join(', ')}</b></span>}
    {hymns.map(({ id, unit, mode }) => <span key={id}>Hagiomnifex · {unit} · <b>{mode}</b></span>)}
    {!!condemned.length && <span>Condemned · <b>{condemned.join(', ')}</b></span>}
    {!!spotted.length && <span>Spotted · <b>{spotted.join(', ')}</b></span>}
    {!!designated.length && <span>Designated · <b>{designated.join(', ')}</b></span>}
    {champion && <span>Favoured Champions · <b>{champion}</b></span>}
    {!!camouflaged.length && <span>Naturalised Camouflage · <b>{camouflaged.join(', ')}</b></span>}
    {atonement && <span>Vows of Atonement · <b>{atonement}</b></span>}
    {holyPiety && <span>Verse of Holy Piety · {pietyBearer?.unit ?? holyPiety.bearer} · <b>{holyPiety.vow}</b></span>}
    {warlord && <span title="В начале боевого раунда · +1 CP">{warlord.rule} · <b>{warlord.model.name}</b></span>}
    {yieldPoints !== undefined && <span><b>{yieldPoints} YP</b> · {snapshot.votannDoctrine?.[player] ?? 'Hostile Acquisition'}</span>}
    {flux !== undefined && <span>Flux tokens <b>{flux}</b></span>}
    {activeImperative && <span>Doctrina Imperatives · <b>{activeImperative === 'protector' ? 'Protector' : 'Conqueror'}</b></span>}
    {currentDoctrine && <span>Combat Doctrines · <b>{doctrine}</b></span>}
    {currentTactic && <span>Deathwatch Mission Tactics · <b>{currentTactic}</b></span>}
    {currentBlessings.length > 0 && <span>Blessings of Khorne · <b>{currentBlessings.join(' · ')}</b></span>}
    {bloodshed !== undefined && <span>Bloodshed <b>{bloodshed}</b></span>}
    {tithe && <span title={tithe.active.join(' · ')}>Blood Tithe <b>{tithe.points} BTP</b></span>}
    {!!dread?.length && <span>Harbingers of Dread · <b>{dread.join(' · ')}</b></span>}
    {resurgence !== undefined && <span>Resurgence <b>{resurgence}</b></span>}
    {guidance && <span>For the Greater Good · Observer <b>{guidance.observers.length}</b> · Spotted <b>{Object.keys(guidance.spots).length}</b></span>}
    {warCry && <span><b>Waaagh!</b></span>}
    {bondsmen.length > 0 && <details>
      <summary>Bondsman <b>{bondsmen.length}</b></summary>
      <ul>{bondsmen.map(({ model, rule }) => <li key={model.id}>{model.name} ({model.id}) · {rule}</li>)}</ul>
    </details>}
    {(hasOfficers || orders.length > 0) && <details>
      <summary>Приказы гвардии <b>{orders.reduce((sum, entry) => sum + entry.orders.length, 0)}</b></summary>
      <ul>{orders.map(entry => <li key={entry.id}>{entry.name} ({entry.id}) · {entry.orders.join(', ')}</li>)}</ul>
    </details>}
  </div>;
}

function ScoreHistory({ player, category, value, events, mission }: {
  player: Seat; category: 'primary' | 'secondary'; value: number; events?: RoomEvent[]; mission?: string;
}) {
  const id = useId();
  const title = category === 'primary' ? 'Первичная' : 'Вторичные';
  if (!events) return <span>{title} <b>{value} VP</b></span>;
  const grouped = new Map<string, { round: number; source: string; delta: number; reasons: Set<string> }>();
  for (const event of events) {
    if (event.voided) continue;
    const label = event.label.split(' · ИИ: ', 1)[0];
    const secondary = /(?:^| · )вторичная миссия (.+?) · /i.exec(label)?.[1];
    const primary = / · основная миссия · [^·]+ VP(?: · (.*))?$/i.exec(label);
    const fallback = secondary ?? (primary ? mission || primary[1]?.replace(/ · окно [^·]+$/, '') || title :
      label.replace(/ · [−+\d]+(?: → \d+)? VP.*$/, '').trim());
    for (const change of event.vp ?? []) {
      if (change.player !== player || change.category !== category) continue;
      const source = change.source ?? fallback;
      const key = JSON.stringify([change.round, source]);
      const entry = grouped.get(key) ?? { round: change.round, source, delta: 0, reasons: new Set<string>() };
      entry.delta += change.delta;
      if (change.reason) entry.reasons.add(change.reason);
      grouped.set(key, entry);
    }
  }
  const changes = [...grouped.entries()].reverse().filter(([, change]) => change.delta !== 0);
  return <span className="score-history">
    <button type="button" className="mission-name" aria-describedby={id}>{title} <b>{value} VP</b></button>
    <div id={id} role="tooltip" className="score-history-tooltip">
      {changes.length ? <ul>{changes.map(([key, change]) => <li key={key}>
        Раунд {change.round} · {change.source} · <b>{change.delta} VP</b>
        {[...change.reasons].map(reason => <div key={reason}>{reason}</div>)}
      </li>)}</ul> : <span>{value ? 'В журнале нет разбивки начислений.' : 'Очки пока не начислялись.'}</span>}
    </div>
  </span>;
}

export function Scoreboard({ snapshot, controls, events, compact = false }: {
  snapshot: Snapshot; controls?: Pick<Props, 'me' | 'connected' | 'act'>; events?: RoomEvent[]; compact?: boolean;
}) {
  const [reason, setReason] = useState('');
  const idle = !!controls?.connected && !snapshot.finished;
  const canChangeCp = !!controls?.connected && !snapshot.finished;
  const pair = primaryPair(snapshot.missions);
  const players = controls ? deploymentOrder(deploymentEdges(snapshot)) : [1, 2] as const;
  return <div className={compact ? "scoreboard table-scoreboard compact-scoreboard" : "scoreboard table-scoreboard"} aria-label="Счёт на столе">{players.map(player => {
    const score = snapshot.scores?.[player];
    const own = controls?.me === player ? controls : undefined;
    const primary = pair?.[player - 1];
    const disposition = snapshot.missions?.dispositions?.[player];
    const details = <>
      <ArmySubtitle snapshot={snapshot} player={player} />
      <div className="score-breakdown">
        <ScoreHistory player={player} category="primary" value={score?.primary ?? 0} events={events} mission={primary} />
        <ScoreHistory player={player} category="secondary" value={score?.secondary ?? 0} events={events} />
        {!!(snapshot.missions?.pack.scoring?.battleReadyBonus || score?.battleReady) &&
          <span>Battle Ready <b>{score?.battleReady ?? 0} VP</b></span>}
      </div>
      {controls && <FactionResources snapshot={snapshot} player={player} />}
      {own && idle && <details className="primary-vp-note">
        <summary>Причина начисления VP</summary>
        <input aria-label="За что VP (основная миссия)" maxLength={240} value={reason}
          onChange={event => setReason(event.target.value)} />
      </details>}
    </>;
    return <div className={'score-card side-' + player} key={player}>
      <span>{playerLabel(player, controls?.me)}{(primary || own) && <small className="primary-name"> · <MissionName
        name={primary ?? 'Основная миссия'} kind="primary" version={snapshot.missions?.pack.source?.version}
        onAdjust={idle && own ? delta => own.act({ type: 'adjustMissionVP', delta, reason: reason.trim() || undefined }) : undefined} /></small>}</span>
      <strong><small>Всего</small> {totalPoints(score)} <small>VP</small></strong>
      <span className="score-cp">
        {own && canChangeCp ? <button type="button" className="cp-counter" title="ЛКМ +1 CP · ПКМ −1 CP"
          onClick={() => own.act({ type: 'adjustCP', delta: 1 })}
          onContextMenu={event => { event.preventDefault(); if (score?.cp) own.act({ type: 'adjustCP', delta: -1 }); }}>
          {score?.cp ?? 0} CP
        </button> : <span>{score?.cp ?? 0} CP</span>}
      </span>
      {disposition && <small className="army-subtitle">Force Disposition · <b>{disposition}</b></small>}
      {compact ? <details className="score-card-details">
        <summary>Детали счёта</summary>
        {details}
      </details> : details}
    </div>;
  })}</div>;
}

export function MatchFinishControls({ room, me, connected, act }: Props) {
  const [reason, setReason] = useState('');
  const { pending, finished, scores, finalScoring, preBattle, missions } = room.snapshot;
  if (finished) return <p>{resultLabel(room.snapshot)}</p>;
  const idle = connected && !pending && !preBattle;
  const battleReady = missions?.pack.scoring?.battleReadyBonus;
  const ready = scores?.[me]?.battleReady;
  return <details className="finish-match-controls" open={finalScoring || undefined}>
    <summary>{finalScoring ? 'Итоговый счёт' : 'Завершение партии'}</summary>
    {battleReady && <button type="button" disabled={!idle}
      onClick={() => act({ type: 'proposeScore', category: 'battleReady', value: ready ? 0 : battleReady })}>
      {ready ? 'Снять Battle Ready' : 'Начислить Battle Ready (+' + battleReady + ' VP)'}
    </button>}
    {finalScoring ? <button type="button" disabled={!idle}
      onClick={() => act({ type: 'endMatch', reason: 'Завершено пять раундов' })}>Предложить итоговый счёт</button> :
      <form onSubmit={event => { event.preventDefault(); if (reason.trim()) act({ type: 'endMatch', reason: reason.trim() }); }}>
        <label>Причина завершения <input value={reason} maxLength={200} required onChange={event => setReason(event.target.value)} /></label>
        <button disabled={!idle || !reason.trim()}>Предложить завершение</button>
      </form>}
  </details>;
}
