import { useEffect, useState } from 'react';
import { replayPage, type ReplayCard } from '@techlab/protocol';
import { Brand } from './brand';
import { GameGuide } from './game-guide';
import { ReplayViewer } from './replay-viewer';
import './replay-library.css';

export const statusNames = { live: 'В процессе', stopped: 'Прерван', finished: 'Завершён', unavailable: 'Недоступен' };
const kinds = { human: 'Два игрока', bot: 'Игрок и бот', codex: 'Игрок и Codex', bots: 'Два бота', unknown: 'Запись' };
const date = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

function MatchCard({ card }: { card: ReplayCard }) {
  const [a, b] = card.sides;
  const side = (army: typeof a) => (
    <div className="archive-side">
      <strong>{army.faction || 'Фракция неизвестна'}</strong>
      <small>{army.detachments.join(' · ') || 'Детачмент неизвестен'}</small>
    </div>
  );
  const params = new URLSearchParams({ replay: card.id });
  if (card.status === 'live') params.set('live', '1');
  return (
    <article className="archive-card" data-status={card.status}>
      <div className="archive-info">
        <span className="archive-status">{statusNames[card.status]}</span>
        <span>{card.date ? date.format(new Date(card.date)) : 'Дата неизвестна'}</span>
        <span>
          {kinds[card.kind]} · {card.id.slice(0, 8)}
        </span>
      </div>
      {card.reason ? (
        <p>{card.reason}</p>
      ) : (
        <>
          <div className="archive-duel">
            {side(a)}
            <div className="archive-vp">
              <b>
                {a.vp} : {b.vp}
              </b>
              <small>VP</small>
            </div>
            {side(b)}
          </div>
          <div className="archive-turn">
            <strong>
              {card.active
                ? 'Раунд ' + card.round + ' · ' + (card.sides[card.active - 1].faction || 'Игрок ' + card.active)
                : 'До начала боя'}
            </strong>
            <span>{card.phase}</span>
            <small>{card.mission || 'Миссия неизвестна'}</small>
          </div>
          <a
            className="archive-open"
            href={'#' + params}
            onClick={(event) => {
              if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              history.replaceState({ scroll: window.scrollY }, '');
              history.pushState({ fromCatalog: true }, '', event.currentTarget.href);
              window.dispatchEvent(new HashChangeEvent('hashchange'));
            }}
          >
            {card.status === 'live' ? 'Наблюдать' : 'Смотреть'}
          </a>
        </>
      )}
    </article>
  );
}

function Catalog({ params }: { params: URLSearchParams }) {
  const [data, setData] = useState<ReturnType<typeof replayPage.parse>>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const query = new URLSearchParams(params);
  query.delete('replays');
  const search = query.toString();
  const offset = Number(params.get('cursor') || 0);
  const filter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.delete('cursor');
    if (value) next.set(key, value);
    else next.delete(key);
    location.hash = next.toString();
  };
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    fetch('/api/replays' + (search ? '?' + search : ''), { signal: controller.signal })
      .then(async (res) => {
        if (!res.ok) throw Error();
        const result = replayPage.parse(await res.json());
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [search, retry]);
  useEffect(() => {
    if (!data) return;
    const id = requestAnimationFrame(() => window.scrollTo(0, history.state?.scroll ?? 0));
    return () => cancelAnimationFrame(id);
  }, [data]);
  const faction = params.get('faction') || '';
  return (
    <section className="archive-list">
      <div className="archive-title">
        <h1>Повторы сражений</h1>
        <button onClick={() => setRetry((v) => v + 1)}>Обновить</button>
      </div>
      <div className="archive-filters">
        <label>
          Фракция
          <select value={faction} onChange={(e) => filter('faction', e.target.value)}>
            <option value="">Все фракции</option>
            {[...new Set([...(data?.factions ?? []), faction])].filter(Boolean).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
        <label>
          Статус
          <select value={params.get('status') || ''} onChange={(e) => filter('status', e.target.value)}>
            <option value="">Все статусы</option>
            {Object.entries(statusNames).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Дата
          <select value={params.get('order') || 'desc'} onChange={(e) => filter('order', e.target.value)}>
            <option value="desc">Сначала новые</option>
            <option value="asc">Сначала старые</option>
          </select>
        </label>
        {search && <a href="#replays">Сбросить</a>}
      </div>
      {error ? (
        <p role="alert">
          Не удалось загрузить каталог. <button onClick={() => setRetry((v) => v + 1)}>Повторить</button>
        </p>
      ) : !data ? (
        <p role="status">Загрузка записей…</p>
      ) : !data.items.length ? (
        <p>{search ? 'Нет записей по выбранным условиям' : 'Пока нет записей сражений'}</p>
      ) : (
        data.items.map((card) => <MatchCard key={card.id} card={card} />)
      )}
      <div className="actions">
        {offset > 0 && (
          <button onClick={() => filter('cursor', String(Math.max(0, offset - 20)))}>Предыдущая страница</button>
        )}
        {data?.next != null && <button onClick={() => filter('cursor', String(data.next))}>Следующая страница</button>}
      </div>
    </section>
  );
}

export function ReplayLibrary({ params }: { params: URLSearchParams }) {
  const id = params.get('replay');
  return (
    <main className={id ? 'replay-shell' : 'archive-shell'}>
      <header>
        <Brand />
        <nav aria-label="Режим игры">
          <a href="./">Сетевая партия</a>
        </nav>
        <GameGuide />
      </header>
      {id ? (
        <ReplayViewer
          key={id}
          id={id}
          live={params.has('live')}
          close={() => {
            if (history.state?.fromCatalog) history.back();
            else location.hash = 'replays';
          }}
        />
      ) : (
        <Catalog key={params.toString()} params={params} />
      )}
    </main>
  );
}
