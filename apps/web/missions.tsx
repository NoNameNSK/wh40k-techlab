import { roomApiPath, practiceMode } from './practice-path';
import { MissionName } from './mission-name';
import { playerLabel } from './player-label';
import { deploymentEdges, deploymentOrder } from './deployment-edges';
import { useEffect, useState } from 'react';
import { DecisionPrompt } from './decision-prompt';
import { useReportGameError } from './game-errors';
import { secondaryAreas, type SecondaryAreaSelection } from './secondary-areas';
import { forceDisposition, canGainExtraCp, canReplaceTacticalSecondary, activeSecondaryReviewClosed, opponentSecondaryScoringDeferred, discardableSecondaries, hasSecondaryTarget, primaryPair, tacticalPool, type Command, type MissionPack, type Room, type Seat } from '@techlab/protocol';

type Props = { room: Room; me: Seat; connected: boolean; compact?: boolean; endTurnScoring?: boolean; act: (action: Command['action']) => void;
  highlighted?: SecondaryAreaSelection; onToggleArea?: (selection: SecondaryAreaSelection) => void };
type SecondaryAward = Extract<Command['action'], { type: 'scoreSecondary' }>;

export function Missions({ room, me, connected, act, compact, endTurnScoring, highlighted, onToggleArea }: Props) {
  const reportError = useReportGameError();
  const [pack, setPack] = useState<MissionPack>();
  const [disposition, setDisposition] = useState('');
  const [mode, setMode] = useState<'tactical' | 'fixed'>('tactical');
  const [fixed, setFixed] = useState<string[]>([]);
  const [discardSelection, setDiscardSelection] = useState<{ turn: number; cards: string[] }>();
  const [scoreReasons, setScoreReasons] = useState<Record<string, string>>({});
  const [reviewAwards, setReviewAwards] = useState<{ version: number; options: SecondaryAward[] }>();
  const { missions, phase, active, round, pending, firstPlayer, finished, finalScoring } = room.snapshot;
  const hasPack = !!missions?.pack;
  const deck = missions?.pack ?? pack;
  const choices = missions?.players;
  const idle = connected && !pending && !finished;
  const myTurn = active === me;
  const clock = finalScoring ? 0 : round * 2 + active;
  const discard = discardSelection?.turn === clock ? discardSelection.cards : [];
  const availableDiscard = connected && endTurnScoring ? discardableSecondaries(room.snapshot, me) : [];
  const reviewScoring = connected && !!endTurnScoring && pending?.type === 'transition' &&
    !!pending.endTurn && !!pending.missionsSettled && !pending.reaction && !finished && !finalScoring &&
    !opponentSecondaryScoringDeferred(room.snapshot, me) && !activeSecondaryReviewClosed(room.snapshot, me);
  useEffect(() => {
    if (!reviewScoring) return;
    const controller = new AbortController();
    fetch(roomApiPath(room.code) + '/secondary-scoring', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw Error('Не удалось проверить вторичные миссии');
        return response.json() as Promise<{ version: number; options: SecondaryAward[] }>;
      })
      .then(result => { if (!controller.signal.aborted) setReviewAwards(result); })
      .catch(() => {
        if (!controller.signal.aborted) reportError({ message: 'Не удалось проверить вторичные миссии.' });
      });
    return () => controller.abort();
  }, [reviewScoring, room.code, room.version, reportError]);
  const availableAwards = reviewScoring && reviewAwards?.version === room.version ? reviewAwards.options : [];
  useEffect(() => {
    if (compact || hasPack) return;
    const controller = new AbortController();
    fetch(roomApiPath(room.code) + '/mission-pack', { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error();
        return response.json();
      })
      .then(result => { if (!controller.signal.aborted) setPack(result.pack ?? undefined); })
      .catch(() => { if (!controller.signal.aborted) reportError({ message: 'Не удалось загрузить пак миссий.' }); });
    return () => controller.abort();
  }, [room.code, compact, hasPack, reportError]);

  if (!deck) return null;
  const pair = primaryPair(missions);
  const staged = deck.stagedSelection;
  const lockedDisposition = missions?.dispositions?.[me];
  const dispositionConfirmed = !!missions?.dispositionQueued?.includes(me);
  const missionConfirmed = !!missions?.queued.includes(me);
  const registered = room.snapshot.armyDispositions?.[me];
  const permitted = deck.dispositions.filter(name => !registered || registered.some(entry => entry === name));
  const source = room.snapshot.rosterSources?.[me] ?? room.snapshot.armies?.[me];
  const repair = !!registered && !permitted.length && !!source && !room.snapshot.setup &&
    !missions?.dispositionQueued?.includes(me) && !missions?.queued.includes(me);
  const available = repair ? deck.dispositions.filter(name => forceDisposition.safeParse(name).success) : permitted;
  const chosen = lockedDisposition ?? (available.includes(disposition) ? disposition : !repair && available.length === 1 ? available[0] : '');
  const dispositionCards = <fieldset>
    <legend>Force Disposition</legend>
    {!registered && <p>В импортированном ростере нет вариантов. Выберите указанный в вашем ростере.</p>}
    {repair && <p role="status">Пак «{deck.name}» не поддерживает {registered.join(', ')}.
      Выберите замену для этой партии. После обновления ростера подтвердите выбор отдельно.</p>}
    {available.length === 0 && <p role="alert">Нет совместимых диспозиций. Сверните окно и отредактируйте ростер.</p>}
    <div className="disposition-cards">{available.map(name => <label key={name} className="disposition-card">
      <input type="radio" name="force-disposition" checked={chosen === name} onChange={() => setDisposition(name)} />
      {name}
    </label>)}</div>
  </fieldset>;
  const toggle = (list: string[], key: string) => list.includes(key) ? list.filter(item => item !== key) : [...list, key];
  return <div className={compact ? "mission-panel mission-panel-compact" : "mission-panel"} aria-label={compact ? "Вторичные миссии" : undefined}>
    {endTurnScoring && opponentSecondaryScoringDeferred(room.snapshot, me) && <p role="status">Ожидайте завершения начисления и сброса Tactical активным игроком.</p>}
    {!compact && <h2>{deck.source ? <a href={deck.source.url} target="_blank" rel="noreferrer">{deck.name} · {deck.source.version}</a> : deck.name}</h2>}
    {staged && !missions?.dispositions && room.snapshot.armies?.[me] && dispositionConfirmed &&
      <p role="status">Force Disposition подтверждён. Ожидаем второго игрока.</p>}
    {staged && !missions?.dispositions && room.snapshot.armies?.[me] && !dispositionConfirmed && <DecisionPrompt title="Выберите Force Disposition"
      active={idle && !missions?.dispositionQueued?.includes(me)}><form onSubmit={event => {
      event.preventDefault();
      if (!idle || !chosen || missions?.dispositionQueued?.includes(me)) return;
      if (repair) {
        const replacement = forceDisposition.safeParse(chosen);
        if (replacement.success) act({ type: 'setRoster', roster: source, dispositions: [replacement.data],
          detachments: room.snapshot.rosterDetachments?.[me], armyFaction: room.snapshot.armyFactions?.[me] });
        return;
      }
      act({ type: 'chooseDisposition', disposition: chosen });
    }}>
      {dispositionCards}
      {!chosen && <span role="status">Выберите доступную диспозицию для подтверждения</span>}
      <button disabled={!idle || !chosen || missions?.dispositionQueued?.includes(me)}>
        {repair ? 'Заменить диспозиции в ростере' : 'Подтвердить Force Disposition'}
      </button>
      <p>Подтвердили {missions?.dispositionQueued?.length ?? 0}/2</p>
    </form></DecisionPrompt>}
    {staged && pair && !choices && <p>Основные миссии · {playerLabel(1, me)} — {pair[0]} · {playerLabel(2, me)} — {pair[1]}</p>}
    {!compact && lockedDisposition && <p className="disposition-card">Ваша Force Disposition · <strong>{lockedDisposition}</strong></p>}
    {!choices && !firstPlayer && room.snapshot.armies?.[me] && (!staged || !!lockedDisposition && !!room.snapshot.setup?.defender) && missionConfirmed &&
      <p role="status">Скрытый выбор подтверждён. Ожидаем второго игрока.</p>}
    {!choices && !firstPlayer && room.snapshot.armies?.[me] && (!staged || !!lockedDisposition && !!room.snapshot.setup?.defender) && !missionConfirmed &&
      <DecisionPrompt title="Выберите Tactical или Fixed" detail="При выборе Fixed отметьте две карты. Выбор откроется после подтверждения обоих игроков."
        active={idle && !missions?.queued.includes(me)}><form className="mission-picker" onSubmit={event => {
      event.preventDefault();
      act({ type: 'chooseMissions', choice: { disposition: chosen, mode, fixed: mode === 'fixed' ? fixed : [] } });
    }}>
      {!staged && dispositionCards}
      <label>Вторичные миссии <select value={mode} onChange={event => setMode(event.target.value === 'fixed' ? 'fixed' : 'tactical')}>
        <option value="tactical">Tactical</option><option value="fixed">Fixed</option>
      </select></label>
      {mode === 'fixed' && <><div role="status">Выбрано карт · {fixed.length}/2</div>
      <div className="mission-list">{deck.secondary.filter(card => card.fixed).map(card => <div className="actions" key={card.id}>
        <input type="checkbox" aria-label={card.name} checked={fixed.includes(card.id)} disabled={fixed.length >= 2 && !fixed.includes(card.id)}
          onChange={() => setFixed(toggle(fixed, card.id))} /><MissionName name={card.name} url={card.url} kind="secondary" version={deck.source?.version} />
      </div>)}</div></>}
      <div className="prep-footer">
      <span>Подтвердили {missions?.queued.length ?? 0}/2</span>
      <button disabled={!idle || !chosen || (mode === 'fixed' && fixed.length !== 2)}>Подтвердить скрытый выбор</button>
      </div>
    </form></DecisionPrompt>}
    {choices && deploymentOrder(deploymentEdges(room.snapshot)).map(player => {
      const mission = choices[player];
      const tactical = mission.mode === 'tactical';
      const pool = tactical ? tacticalPool(deck, mission.active, mission.spent, round) : [];
      const canDraw = pool.length > 0;
      const own = player === me;
      const able = idle && !!firstPlayer && !room.snapshot.preBattle && own;
      const discardable = own ? availableDiscard.filter(id => discard.includes(id)) : [];
      const activeCards = new Set(mission.active);
      const scoredCards = Object.keys(mission.earned).filter(id => !activeCards.has(id) &&
        (mission.earned[id] > 0 || mission.scoredAt?.[id] !== undefined));
      const discardedCards = [...new Set(mission.spent)].filter(id => !activeCards.has(id) && !scoredCards.includes(id));
      return <div key={player} className="player-missions">
        <h3>{playerLabel(player, me)}{compact ? ' · Вторичные' : <> · <MissionName name={mission.primary} kind="primary" version={deck.source?.version} /></>}</h3>
        <p>{tactical ? 'Tactical' : 'Fixed'} · {mission.active.length ? 'активные вторичные' : 'нет активных вторичных'}</p>
        {tactical && <div className="secondary-pool">
          <span className="secondary-pool-label" tabIndex={0}>Пулл вторичек · {pool.length}</span>
          <ul aria-label="Оставшиеся вторичные миссии">{pool.length ? pool.map(id => {
            const card = deck.secondary.find(entry => entry.id === id);
            return <li key={id}><MissionName name={card?.name ?? id} url={card?.url}
              kind="secondary" version={deck.source?.version} /></li>;
          }) : <li>Нет доступных карт</li>}</ul>
        </div>}
        {able && tactical && myTurn && phase === 0 && mission.lastDraw !== clock &&
          <button onClick={() => act({ type: 'drawSecondaries' })}>Добрать карты</button>}
        {mission.active.map(id => {
          const card = deck.secondary.find(entry => entry.id === id);
          const award = own ? availableAwards.find(option => option.card === id) : undefined;
          const guide = onToggleArea && secondaryAreas(room.snapshot, player, id);
          const areaShown = highlighted?.player === player && highlighted.card === id;
          const adjust = !practiceMode && connected && own && !finished && pending?.type !== 'finish'
            ? (delta: 1 | -1) => act({ type: 'adjustMissionVP', card: id, delta, reason: scoreReasons[id]?.trim() || undefined })
            : undefined;
          return <div key={id} className="actions secondary-mission">
            <div className="secondary-mission-score">
              <strong><MissionName name={card?.name ?? id} url={card?.url} kind="secondary" version={deck.source?.version} onAdjust={adjust} /></strong>
              <span>{mission.earned[id] ?? 0} VP</span>
            </div>
            {award && <button type="button" className="approval-primary" title={award.reason}
              onClick={() => act(award)}>Засчитать +{award.points} VP</button>}
            {guide && (guide.primary.length > 0 || !!guide.additional?.length) && <button type="button"
              className="secondary-area-toggle" aria-pressed={areaShown}
              title={guide.legend} onClick={() => onToggleArea?.({ player, card: id })}>
              {areaShown ? 'Скрыть местность' : 'Показать местность'}
            </button>}
            {able && tactical && myTurn && phase === 0 && card?.specialDraw &&
              !['a-tempting-target', 'beacon', 'burden-of-trust'].includes(id) &&
              <span>{deck.source
                ? <a href={deck.source.url} target="_blank" rel="noreferrer">Проверить условие при доборе</a>
                : 'У карты есть условие при доборе'}</span>}
            {able && tactical && myTurn && round === 1 && phase === 0 && mission.lastDraw === clock && card?.roundOneRedraw &&
              canDraw &&
              <button onClick={() => act({ type: 'redrawRoundOne', card: id })}>Вернуть в колоду и добрать</button>}
            {able && tactical && myTurn && phase === 0 && mission.lastDraw === clock && canDraw &&
              card?.redrawWith && mission.drawn?.includes(id) && mission.active.includes(card.redrawWith) &&
              <button onClick={() => act({ type: 'redrawPairedSecondary', card: id })}>Вернуть в колоду и добрать</button>}
            {able && tactical && myTurn && phase === 0 && mission.lastDraw === clock && canDraw && mission.drawn?.includes(id) &&
              card?.redrawWithoutTarget && !hasSecondaryTarget(room.snapshot, me, card.redrawWithoutTarget) &&
              <button onClick={() => act({ type: 'redrawUnmatchedSecondary', card: id })}>Сбросить без цели и добрать</button>}
            {adjust && <details className="secondary-vp-note">
              <summary>Причина VP</summary>
              <input aria-label={'За что VP (' + (card?.name ?? id) + ')'} maxLength={240} value={scoreReasons[id] ?? ''}
                onChange={event => setScoreReasons({ ...scoreReasons, [id]: event.target.value })} />
            </details>}
            {able && canReplaceTacticalSecondary(room.snapshot, me, id) &&
              <button onClick={() => act({ type: 'replaceSecondary', card: id })}>Заменить за 1 CP</button>}
            {own && availableDiscard.includes(id) &&
              <label><input type="checkbox" checked={discard.includes(id)}
                onChange={() => setDiscardSelection({ turn: clock, cards: toggle(discard, id) })} />К сбросу</label>}
          </div>;
        })}
        {!!discardable.length &&
          <button onClick={() => { act({ type: 'discardSecondaries', cards: discardable }); setDiscardSelection(undefined); }}>
            {canGainExtraCp(room.snapshot, me) ? 'Сбросить выбранные за +1 CP' : 'Сбросить выбранные без CP'}
          </button>}
        {!!scoredCards.length && <div className="scored-secondaries">
          <h4>Вторички с набранными VP</h4>
          <ul>{scoredCards.map(id => {
            const card = deck.secondary.find(entry => entry.id === id);
            return <li key={id} className="secondary-mission-score">
              <MissionName name={card?.name ?? id} url={card?.url} kind="secondary" version={deck.source?.version}
                onAdjust={!practiceMode && connected && own && !finished && pending?.type !== 'finish' ? delta => act({ type: 'adjustMissionVP', card: id, delta }) : undefined} />
              <span>{mission.earned[id]} VP</span>
            </li>;
          })}</ul>
        </div>}
        {!!discardedCards.length && <details><summary>Сброшенные карты без VP</summary>
          <ul>{discardedCards.map(id => {
            const card = deck.secondary.find(entry => entry.id === id);
            return <li key={id}><MissionName name={card?.name ?? id} url={card?.url} kind="secondary"
              version={deck.source?.version} /></li>;
          })}</ul>
        </details>}
      </div>;
    })}
  </div>;
}
