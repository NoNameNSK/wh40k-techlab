import { useEffect, useState } from 'react';
import { phases, totalPoints, type Room } from '@techlab/protocol';
import { Board, ObjectiveStatus } from './battlefield';
import { ShotResult } from './combat';
import { PlayerFactions } from './player-label';

export function SelfPlaySpectator({ code }: { code: string }) {
  const [room, setRoom] = useState<Room>();
  const [error, setError] = useState('');
  const [zoom, setZoom] = useState(100);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const response = await fetch('/api/self-play/' + encodeURIComponent(code), { signal: controller.signal });
        if (!response.ok) throw Error('Не удалось получить состояние матча.');
        setRoom(await response.json() as Room);
        setError('');
      } catch (failure) {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : String(failure));
      }
      if (!controller.signal.aborted) timer = setTimeout(() => void poll(), 2000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [code]);
  const snapshot = room?.snapshot;
  const factions = snapshot?.armyFactions;
  return <PlayerFactions room={room}><main className="replay-shell">
    <header><a className="brand" href="/">WH40K <span>TECHLAB</span></a></header>
    {error && <p role="alert">{error}</p>}
    {!room || !snapshot ? <p>Подключение к матчу {code}…</p> : <section className="replay-workspace">
      <div className="replay-layout">
        <div className="replay-map"><div className={zoom > 100 ? 'board-scroll is-zoomed' : 'board-scroll'}>
          <Board snapshot={snapshot} models={snapshot.models} layout={snapshot.layout} zoom={zoom} onZoom={setZoom} />
        </div></div>
        <aside className="replay-sidebar">
          <div className="replay-controls">
            <h1>{factions?.[1] ?? 'ИИ 1'} против {factions?.[2] ?? 'ИИ 2'}</h1>
            <p>{snapshot.finished ? 'Матч завершён' : 'Раунд ' + snapshot.round + ' · ' + phases[snapshot.phase]}</p>
            <p>VP {totalPoints(snapshot.scores?.[1])} : {totalPoints(snapshot.scores?.[2])}</p>
            <p>Матч {room.code} · событие {room.version}</p>
          </div>
          <details open><summary>Последние действия</summary>
            <ol>{[...room.events].reverse().map(event => <li key={event.version}>{event.label}</li>)}</ol>
          </details>
          <ObjectiveStatus snapshot={snapshot} />
          {snapshot.lastShot && <details><summary>Последняя атака</summary><ShotResult shot={snapshot.lastShot} /></details>}
        </aside>
      </div>
    </section>}
  </main></PlayerFactions>;
}
