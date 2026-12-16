import { attachImportedLeaders } from './imported-leaders';
import { RosterAttachment } from './roster-attachment';
import { Brand } from './brand';
import { GameGuide } from './game-guide';
import { useEffect, useState } from 'react';
import { useGameError, useReportGameError } from './game-errors';
import { armyFactionKeyword, detachmentNames, forceDisposition, phases, rosterFactionOptions, totalPoints, type Room, type Command } from '@techlab/protocol';
import { Board, ObjectiveStatus } from './battlefield';
import { ShotResult } from './combat';
import { roundHalfLabel } from './player-label';
import { TerritoryControls, TerritoryOverlay, type TerritorySelection } from './secondary-areas';

type RosterAction = Extract<Command['action'], { type: 'setRoster' }>;

async function postSelfPlay(path: string, body: object) {
  const response = await fetch('/api/self-play' + path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok) throw Error(payload.error ?? 'Не удалось выполнить запрос');
  return payload;
}

export function SelfPlaySetup() {
  const [own, setOwn] = useState(false);
  const [rosters, setRosters] = useState<RosterAction[]>([]);
  const [draft, setDraft] = useState<RosterAction>();
  const [detachments, setDetachments] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useGameError();

  async function run(operation: () => Promise<void>) {
    setBusy(true);
    setError('');
    try { await operation(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }

  function load(file?: File) {
    return run(async () => {
      if (file && file.size > 8_000_000) throw Error('Файл ростера превышает 8 МБ');
      const payload = await postSelfPlay('/import', file
        ? { source: 'file', data: JSON.parse(await file.text()) } : { source: 'code', code });
      setDraft({ ...payload, type: 'setRoster', roster: attachImportedLeaders(payload.roster) });
      setDetachments(payload.detachments?.join(', ') ?? '');
      setCode('');
    });
  }

  function start(source: 'own' | 'listhammer') {
    return run(async () => {
      const match = await postSelfPlay('', source === 'own' ? { source, rosters } : { source });
      location.hash = 'watch=' + encodeURIComponent(match.code);
    });
  }

  return <main className="replay-shell">
    <header><Brand /><GameGuide /></header>
    <section>
      <h1>Матч двух ботов</h1>
      {!own ? <div className="actions">
        <button disabled={busy} onClick={() => { setOwn(true); setError(''); }}>Свои ростеры</button>
        <button disabled={busy} onClick={() => void start('listhammer')}>Ростеры с Listhammer</button>
      </div> : <>
        <ol>{rosters.map((entry, index) => <li key={index}>{entry.armyFaction ?? 'Ростер'} · {entry.roster.length} отр.</li>)}</ol>
        {draft ? <form onSubmit={event => {
          event.preventDefault();
          const selection = detachmentNames.safeParse(detachments.split(',').map(name => name.trim()).filter(Boolean));
          if (!selection.success) { setError('Проверьте названия детачментов'); return; }
          setError('');
          setRosters(previous => [...previous, { ...draft, detachments: selection.data }]);
          setDraft(undefined);
        }}>
          <h2>Ростер стороны {rosters.length + 1}</h2>
          <label>Army Faction <select value={draft.armyFaction ?? ''} required={rosterFactionOptions(draft.roster).length > 1}
            onChange={event => setDraft({ ...draft, armyFaction: armyFactionKeyword.safeParse(event.target.value).data })}>
            <option value="">Автоматически</option>
            {rosterFactionOptions(draft.roster).map(faction => <option key={faction}>{faction}</option>)}
          </select></label>
          <label>Детачменты ростера <input value={detachments}
            onChange={event => setDetachments(event.target.value)} /></label>
          <fieldset><legend>Force Disposition</legend>
            {forceDisposition.options.map(name => <label key={name}>
              <input type="checkbox" checked={draft.dispositions?.includes(name) ?? false}
                disabled={draft.dispositions?.length === 3 && !draft.dispositions.includes(name)}
                onChange={event => {
                  const selected = draft.dispositions ?? [];
                  const next = event.target.checked ? [...selected, name] : selected.filter(option => option !== name);
                  setDraft({ ...draft, dispositions: next.length ? next : undefined });
                }} />{name}
            </label>)}
          </fieldset>
          <fieldset>
            <legend>Отряды и прикрепление лидеров</legend>
            <p>Проверьте назначения лидеров. Автоматический выбор можно изменить до подтверждения ростера.</p>
            <ol>{draft.roster.map((unit, index) => <li key={index}>
              {unit.name}
              <RosterAttachment roster={draft.roster} index={index} onChange={roster => setDraft({ ...draft, roster })} />
            </li>)}</ol>
          </fieldset>
          <button>Подтвердить ростер</button>
          <button type="button" onClick={() => setDraft(undefined)}>Загрузить другой ростер</button>
        </form> : rosters.length < 2 ? <fieldset disabled={busy}>
          <legend>Импорт ростера стороны {rosters.length + 1}</legend>
          <form onSubmit={event => { event.preventDefault(); void load(); }}>
            <label>Код YellowScribe <input value={code} onChange={event => setCode(event.target.value)}
              pattern="[0-9a-fA-F]{8}" required /></label>
            <button>Загрузить ростер</button>
          </form>
          <label>Открыть JSON ростера <input type="file" accept=".json,application/json" onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void load(file);
          }} /></label>
        </fieldset> : <button disabled={busy} onClick={() => void start('own')}>Запустить матч</button>}
        <button disabled={busy} onClick={() => {
          setOwn(false); setRosters([]); setDraft(undefined); setCode(''); setError('');
        }}>Назад к выбору ростеров</button>
      </>}
      {busy && <p role="status">Загрузка…</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  </main>;
}

export function SelfPlaySpectator({ code }: { code: string }) {
  const [room, setRoom] = useState<Room & { status?: string }>();
  const [connectionNotice, setConnectionNotice] = useState('');
  const reportError = useReportGameError();
  const stoppedVersion = room?.status === 'error' ? room.version : undefined;
  useEffect(() => {
    if (stoppedVersion !== undefined) reportError({ message: 'Движок остановил матч на событии ' + stoppedVersion + '.' });
  }, [stoppedVersion, reportError]);
  const [zoom, setZoom] = useState(100);
  const [territory, setTerritory] = useState<TerritorySelection>();
  useEffect(() => {
    let stopped = false;
    let request: AbortController;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      request = new AbortController();
      const timeout = setTimeout(() => request.abort(), 15000);
      try {
        const response = await fetch('/api/self-play/' + encodeURIComponent(code), { signal: request.signal });
        if (stopped) return;
        if (!response.ok) {
          setConnectionNotice(response.status === 404 ? 'Матч не найден. Проверьте ссылку.' :
            response.status === 401 || response.status === 403 ? 'Нет доступа к матчу. Проверьте авторизацию.' :
            'Восстанавливаем связь с матчем…');
        } else {
          const current = await response.json() as Room & { status?: string };
          if (stopped) return;
          setRoom(current);
          setConnectionNotice('');
          if (current.snapshot.finished || current.status === 'error' || current.status === 'offline') return;
        }
      } catch {
        if (!stopped) setConnectionNotice('Восстанавливаем связь с матчем…');
      } finally {
        clearTimeout(timeout);
      }
      if (!stopped) timer = setTimeout(() => void poll(), 2000);
    }
    void poll();
    return () => { stopped = true; request.abort(); clearTimeout(timer); };
  }, [code]);
  const snapshot = room?.snapshot;
  const factions = snapshot?.armyFactions;
  return <main className="replay-shell">
    <header><Brand /><GameGuide /></header>
    {connectionNotice && <p role="status">{connectionNotice}</p>}
    {room?.status === 'error' && <p role="alert">Движок остановил матч на событии {room.version}.</p>}
    {room?.status === 'offline' && !snapshot?.finished && <p role="status">Показано последнее сохранённое состояние.</p>}
    {!room || !snapshot ? <p>Подключение к матчу {code}…</p> : <section className="replay-workspace">
      <div className="replay-layout">
        <div className="replay-map"><TerritoryControls snapshot={snapshot} selected={territory} onSelect={setTerritory} />
          <div className={zoom > 100 ? 'board-scroll is-zoomed' : 'board-scroll'}>
          <Board snapshot={snapshot} models={snapshot.models} layout={snapshot.layout} zoom={zoom} onZoom={setZoom}
            missionOverlay={territory ? <TerritoryOverlay snapshot={snapshot} selected={territory} /> : undefined} />
        </div></div>
        <aside className="replay-sidebar">
          <div className="replay-controls">
            <h1>{factions?.[1] ?? 'ИИ 1'} против {factions?.[2] ?? 'ИИ 2'}</h1>
            <p>{snapshot.finished ? 'Матч завершён' : !snapshot.firstPlayer
              ? snapshot.setup?.deployment?.next ? 'Расстановка · ' + (factions?.[snapshot.setup.deployment.next] ?? 'ИИ ' + snapshot.setup.deployment.next)
                : 'Подготовка к матчу'
              : 'Раунд ' + snapshot.round + roundHalfLabel(snapshot) + ' · ' + phases[snapshot.phase]}</p>
            <p>VP {totalPoints(snapshot.scores?.[1])} : {totalPoints(snapshot.scores?.[2])}</p>
            <p>Матч {room.code} · событие {room.version}</p>
            <a href={'/api/self-play/' + encodeURIComponent(code) + '/replay'}>Скачать повтор</a>
          </div>
          <details open><summary>Последние действия</summary>
            <ol>{[...room.events].reverse().map(event => <li key={event.version}>{event.label}</li>)}</ol>
          </details>
          <ObjectiveStatus snapshot={snapshot} />
          {snapshot.lastShot && <details><summary>Последняя атака</summary><ShotResult shot={snapshot.lastShot} /></details>}
        </aside>
      </div>
    </section>}
  </main>;
}
