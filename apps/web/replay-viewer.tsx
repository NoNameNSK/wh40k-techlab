import { useEffect, useMemo, useRef, useState } from 'react';
import {
  officialPhaseNames,
  phases,
  resultLabel,
  replayTimeline,
  replayFrames,
  replayBatchSize,
  type Snapshot,
  type ReplayTimeline,
  type replay,
} from '@techlab/protocol';
import type { z } from 'zod';
import { Board, ObjectiveStatus } from './battlefield';
import { Scoreboard } from './scoring';
import { replayPointSwings } from './battle-hud';
import { MissionName } from './mission-name';
import { ReplayFormations } from './replay-formations';
import { roundHalfLabel } from './player-label';
import { ShotResult } from './combat';

type Replay = Pick<ReplayTimeline, 'initial' | 'events'>;

function ReplayTurningPoints({ record, onJump }: { record: Replay; onJump: (frame: number) => void }) {
  const swings = useMemo(() => replayPointSwings(record.initial, record.events), [record]);
  if (!swings.length) return null;
  return (
    <details className="replay-board-details">
      <summary>Ключевые начисления VP</summary>
      <p>До трёх событий, сильнее всего изменивших разницу в счёте. Только фактические очки.</p>
      <ol>
        {swings.map((point) => (
          <li key={point.version}>
            <button type="button" onClick={() => onJump(point.frame)}>
              К событию №{point.version}
            </button>
            <span>
              {' '}
              · Игрок 1 +{point.deltas[0]} · Игрок 2 +{point.deltas[1]} · {point.label}
            </span>
          </li>
        ))}
      </ol>
    </details>
  );
}

function ReplayScoring({
  snapshot,
  record,
  frame,
  onJump,
}: {
  snapshot: Snapshot;
  record: Replay;
  frame: number;
  onJump: (frame: number) => void;
}) {
  const missions = snapshot.missions;
  const categories = ['primary', 'secondary', 'battleReady'] as const;
  const scores = record.events
    .slice(0, frame)
    .flatMap((entry, index) => {
      if (entry.voided) return [];
      const previous = index ? record.events[index - 1].after : record.initial;
      const changed = categories.some((category) =>
        ([1, 2] as const).some(
          (player) => (entry.after.scores?.[player]?.[category] ?? 0) !== (previous.scores?.[player]?.[category] ?? 0)
        )
      );
      return changed ? [{ entry, index }] : [];
    })
    .reverse();

  return (
    <div className="replay-scoring" aria-label="Миссии и VP в повторе">
      <Scoreboard snapshot={snapshot} />
      {snapshot.finished && <p className="replay-result">{resultLabel(snapshot)}</p>}
      <div className="replay-details">
        {missions?.players && (
          <div className="replay-missions">
            {([1, 2] as const).map((player) => {
              const mission = missions.players?.[player];
              if (!mission) return null;
              const cards = [...new Set([...mission.active, ...mission.spent, ...Object.keys(mission.earned)])];
              return (
                <div key={player}>
                  <h3>
                    Игрок {player} ·{' '}
                    <MissionName name={mission.primary} kind="primary" version={missions.pack.source?.version} />
                  </h3>
                  {snapshot.firstPlayer && !snapshot.finished && (
                    <small>{snapshot.active === player ? 'Текущий ход' : 'Ход соперника'}</small>
                  )}
                  <p>Вторичные · {mission.mode === 'fixed' ? 'Fixed' : 'Tactical'}</p>
                  {cards.length ? (
                    <ul>
                      {cards.map((id) => {
                        const card = missions.pack.secondary.find((entry) => entry.id === id);
                        const name = card?.name ?? id;
                        return (
                          <li key={id}>
                            <MissionName
                              name={name}
                              url={card?.url}
                              kind="secondary"
                              version={missions.pack.source?.version}
                            />
                            {' · '}
                            {mission.active.includes(id) ? 'активна' : 'выбыла'} · {mission.earned[id] ?? 0} VP
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p>{mission.mode === 'tactical' ? 'Активных карт пока нет' : 'Карты ещё не выбраны'}</p>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {!!scores.length && (
          <details>
            <summary>Начисления VP ({scores.length})</summary>
            <ol>
              {scores.map(({ entry, index }) => (
                <li key={entry.version}>
                  <button onClick={() => onJump(index + 1)}>
                    Раунд {entry.after.round} · событие {index + 1}
                  </button>{' '}
                  {entry.label}
                </li>
              ))}
            </ol>
          </details>
        )}
      </div>
    </div>
  );
}

type Local = z.infer<typeof replay>;
type View = { record: Replay; frame: number; current: Snapshot; status?: ReplayTimeline['card']['status'] };
const localFrame = (local: Local, frame: number): View => ({
  record: local,
  frame,
  current: frame ? local.events[frame - 1].after : local.initial,
});

class MissingReplay extends Error {}
class ChangedReplay extends Error {}
async function checkResponse(res: Response) {
  if (res.ok || res.status === 304) return;
  if (res.status === 409) throw new ChangedReplay();
  if (res.status >= 400 && res.status < 500) throw new MissingReplay((await res.json()).error);
  throw Error();
}

function useRecording(id: string | undefined, local: Local | undefined, live: boolean) {
  const [view, setView] = useState<View | undefined>(() => local && localFrame(local, 0));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [following, setFollowing] = useState(live);
  const select = useRef<(step: number | null) => void>(() => {});
  const retry = useRef(() => {});
  useEffect(() => {
    if (local) {
      setLoading(false);
      setView(localFrame(local, 0));
      select.current = (step) => setView(localFrame(local, step ?? 0));
      return;
    }
    const url = '/api/replays/' + encodeURIComponent(id!);
    const life = new AbortController();
    let timeline: ReplayTimeline | undefined;
    let target: number | null = live ? null : 0;
    let selectedVersion: number | undefined;
    let pollTimer: number | undefined;
    let delay = 2000;
    let sequence = 0;
    let updating = false;
    let refreshPending = false;
    const cache = new Map<number, Promise<Snapshot[]>>();
    const startOf = (step: number) => 1 + Math.floor((step - 1) / replayBatchSize) * replayBatchSize;
    function load(start: number, data: ReplayTimeline) {
      const cached = cache.get(start);
      if (cached) return cached;
      const request = fetch(url + '/frames?revision=' + data.card.revision + '&start=' + start, {
        signal: life.signal,
      }).then(async (response) => {
        await checkResponse(response);
        const result = replayFrames.parse(await response.json());
        if (result.start !== start || result.revision !== data.card.revision) throw new ChangedReplay();
        return result.frames;
      });
      cache.set(start, request);
      request.catch(() => {
        if (cache.get(start) === request) cache.delete(start);
      });
      return request;
    }
    function schedule(ms: number) {
      clearTimeout(pollTimer);
      if (!life.signal.aborted) pollTimer = window.setTimeout(refresh, ms);
    }
    function fail(err: unknown) {
      if (life.signal.aborted) return;
      if (err instanceof ChangedReplay) {
        cache.clear();
        schedule(100);
        return;
      }
      setLoading(false);
      if (err instanceof MissingReplay) {
        clearTimeout(pollTimer);
        setError(err.message || 'Запись недоступна');
      } else {
        setError('Не удалось получить запись. Повторяем подключение…');
        schedule(delay);
        delay = Math.min(30000, delay * 2);
      }
    }
    async function show(data: ReplayTimeline) {
      const token = ++sequence;
      const frame = Math.min(target ?? data.events.length, data.events.length);
      const start = startOf(frame);
      selectedVersion = data.events[frame - 1]?.version;
      try {
        for (const key of cache.keys()) if (Math.abs(key - start) > replayBatchSize) cache.delete(key);
        if (frame && !cache.has(start)) setLoading(true);
        const current = frame ? (await load(start, data))[frame - start] : data.initial;
        if (token !== sequence || life.signal.aborted) return;
        if (!current) throw new ChangedReplay();
        setView({ record: data, frame, current, status: data.card.status });
        setLoading(false);
        setError('');
        delay = 2000;
        if (frame && start + replayBatchSize <= data.events.length) void load(start + replayBatchSize, data);
      } catch (err) {
        if (token === sequence) fail(err);
      }
    }
    async function refresh() {
      if (updating) {
        refreshPending = true;
        return;
      }
      updating = true;
      clearTimeout(pollTimer);
      try {
        const response = await fetch(url, {
          signal: life.signal,
          headers: timeline ? { 'If-None-Match': '"' + timeline.card.revision + '"' } : {},
        });
        await checkResponse(response);
        if (response.status !== 304) {
          const next = replayTimeline.parse(await response.json());
          if (life.signal.aborted) return;
          if (target !== null && selectedVersion !== undefined) {
            const index = next.events.findIndex((e) => e.version === selectedVersion);
            if (index >= 0) target = index + 1;
          }
          timeline = next;
          cache.clear();
        }
        if (!timeline || life.signal.aborted) return;
        if (timeline.card.status === 'live') schedule(2000);
        await show(timeline);
      } catch (err) {
        fail(err);
      } finally {
        updating = false;
        if (refreshPending) {
          refreshPending = false;
          schedule(0);
        }
      }
    }
    select.current = (step) => {
      target = step;
      setFollowing(step === null);
      if (timeline) void show(timeline);
    };
    retry.current = refresh;
    void refresh();
    return () => {
      life.abort();
      clearTimeout(pollTimer);
    };
  }, [id, local, live]);
  return {
    view,
    loading,
    error,
    following,
    select: (step: number | null) => select.current(step),
    retry: () => retry.current(),
  };
}

export function ReplayViewer({
  id,
  local,
  live = false,
  close,
}: {
  id?: string;
  local?: Local;
  live?: boolean;
  close: () => void;
}) {
  const { view, loading, error, following, select, retry } = useRecording(id, local, live);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [zoom, setZoom] = useState(100);
  const log = useRef<HTMLDivElement>(null);
  const frame = view?.frame ?? 0;
  const count = view?.record.events.length ?? 0;
  useEffect(() => {
    const list = log.current;
    const item = list?.querySelector<HTMLElement>('[aria-current=true]');
    if (!list || !item || !list.clientHeight) return;
    const delta = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (delta < 0 || delta + item.offsetHeight > list.clientHeight) list.scrollTop += delta - list.clientHeight / 2;
  }, [frame]);
  function jump(step: number | null) {
    setPlaying(false);
    select(step === null ? null : Math.max(0, Math.min(count, step)));
  }
  function toggle() {
    if (!count) return;
    if (!playing && frame === count) select(0);
    setPlaying(!playing);
  }
  useEffect(() => {
    if (!playing || loading || error) return;
    if (frame >= count) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => select(frame + 1), 1000 / speed);
    return () => clearTimeout(timer);
  }, [playing, frame, count, loading, error, speed]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
      if (
        e.target instanceof Element &&
        e.target.closest('input,select,textarea,[contenteditable=true],summary,button,a')
      )
        return;
      if (e.key === 'ArrowLeft') jump(frame - 1);
      else if (e.key === 'ArrowRight') jump(frame + 1);
      else if (e.key === ' ') {
        if (!e.repeat) toggle();
      } else return;
      e.preventDefault();
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  const back = <button onClick={close}>{local ? 'Закрыть повтор' : 'К списку'}</button>;
  const warning = error && (
    <p role="alert">
      {error} <button onClick={retry}>Повторить</button>
    </p>
  );
  if (!view)
    return (
      <section>
        {warning || <p role="status">Загрузка повтора…</p>}
        {back}
      </section>
    );
  const { current, record, status } = view;
  const rounds = new Map<number, number>();
  record.events.forEach(({ after }, i) => {
    if (after.firstPlayer && !rounds.has(after.round)) rounds.set(after.round, i + 1);
  });
  return (
    <section className="replay-workspace">
      <div className="replay-layout">
        <div className="replay-map">
          {current.models?.length ? (
            <div
              className={zoom > 100 ? 'board-scroll is-zoomed' : 'board-scroll'}
              role="region"
              aria-label="Область стола"
              tabIndex={zoom > 100 ? 0 : undefined}
            >
              <Board snapshot={current} models={current.models} layout={current.layout} zoom={zoom} onZoom={setZoom} />
            </div>
          ) : (
            <div className="replay-placeholder">
              <h2>{frame ? 'Подготовка к матчу' : 'Начало партии'}</h2>
              <p>Поле появится после размещения моделей.</p>
            </div>
          )}
        </div>
        <aside className="replay-sidebar" aria-label="Управление повтором">
          <div className="replay-controls">
            <div className="actions">
              <h1>
                {status === 'live'
                  ? following
                    ? 'Прямой эфир'
                    : 'Просмотр истории'
                  : status === 'stopped'
                    ? 'Матч прерван'
                    : status === 'finished'
                      ? 'Матч завершён'
                      : 'Повтор партии'}
              </h1>
              {back}
            </div>
            {warning}
            {status === 'live' && !following && <button onClick={() => jump(null)}>К текущему ходу</button>}
            <p>
              {frame} / {count} · Раунд {current.round}
              {roundHalfLabel(current)} ·{' '}
              <span title={officialPhaseNames[current.phase]}>
                {current.firstPlayer ? phases[current.phase] : current.setup?.deployment ? 'Расстановка' : 'Подготовка'}
              </span>
            </p>
            <p className="replay-event">
              {frame
                ? record.events[frame - 1].label + (record.events[frame - 1].voided ? ' · отменено' : '')
                : 'Начало партии'}
            </p>
            <label>
              Событие повтора {loading && ' · Загрузка…'}
              <input
                aria-label="Событие повтора"
                type="range"
                min={0}
                max={count}
                value={frame}
                onChange={(e) => jump(Number(e.target.value))}
              />
            </label>
            <div className="actions">
              <button disabled={!frame} onClick={() => jump(0)}>К началу</button>
              <button disabled={!frame} onClick={() => jump(frame - 1)}>
                Назад
              </button>
              <button disabled={!count} onClick={toggle}>
                {playing ? 'Пауза' : 'Воспроизвести'}
              </button>
              <button disabled={frame === count} onClick={() => jump(frame + 1)}>
                Далее
              </button>
              <button disabled={frame === count} onClick={() => jump(count)}>К итогу</button>
            </div>
            <div className="replay-toolbar">
              <label>
                Скорость
                <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
                  {[1, 2, 5, 10].map((n) => (
                    <option key={n} value={n}>
                      {n}×
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Перейти к раунду
                <select value="" onChange={(e) => jump(Number(e.target.value))}>
                  <option value="" disabled>
                    Выберите
                  </option>
                  <option value="0">Начало</option>
                  {[...rounds].map(([n, step]) => (
                    <option key={n} value={step}>
                      Раунд {n}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <details
            className="replay-board-details"
            onToggle={(e) => {
              if (e.currentTarget.open && log.current) {
                const item = log.current.querySelector<HTMLElement>('[aria-current=true]');
                if (item)
                  log.current.scrollTop += item.getBoundingClientRect().top - log.current.getBoundingClientRect().top;
              }
            }}
          >
            <summary>Журнал событий ({count})</summary>
            <div className="replay-log" ref={log}>
              {record.events.map((entry, i) => (
                <button key={entry.version} aria-current={i + 1 === frame} onClick={() => jump(i + 1)}>
                  {i + 1}. {entry.label}
                  {entry.voided ? ' · отменено' : ''}
                </button>
              ))}
            </div>
          </details>
          <ReplayScoring snapshot={current} record={record} frame={frame} onJump={jump} />
          <ReplayFormations snapshot={current} />
          {([1, 2] as const).map(
            (p) =>
              current.armies?.[p] && (
                <details className="replay-board-details" key={p}>
                  <summary>Ростер · {current.armyFactions?.[p] || 'Игрок ' + p}</summary>
                  <p>{current.rosterDetachments?.[p]?.join(' · ')}</p>
                  {current.armies[p]!.map((unit, i) => (
                    <p key={i}>
                      <b>{unit.name}</b> {unit.models.map((m) => m.count + ' × ' + m.name).join(', ')}
                    </p>
                  ))}
                </details>
              )
          )}
          <ReplayTurningPoints record={record} onJump={jump} />
          <details className="replay-board-details">
            <summary>Цели и последний выстрел</summary>
            <ObjectiveStatus snapshot={current} />
            {current.lastShot && <ShotResult shot={current.lastShot} />}
          </details>
        </aside>
      </div>
    </section>
  );
}
