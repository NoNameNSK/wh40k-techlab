import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Seat, Snapshot } from '@techlab/protocol';
import { unitActionMarkers } from './unit-action-markers';

const defaults = { army: true, notes: true, left: 232, scale: 100 };
type Layout = typeof defaults;
const key = 'techlab.strategy.layout.v1';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readLayout(): Layout {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}');
    const size = (name: 'left' | 'scale', min: number, max: number) =>
      Number.isFinite(data[name]) ? clamp(data[name], min, max) : defaults[name];
    return { army: data.army !== false, notes: data.notes !== false, left: size('left', 190, 420),
      scale: size('scale', 90, 130) };
  } catch { return defaults; }
}

export function useStrategyLayout(active: boolean) {
  const [layout, update] = useState(readLayout);
  const [focus, setFocus] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; width: number } | null>(null);
  useEffect(() => {
    if (!active) return;
    try { localStorage.setItem(key, JSON.stringify(layout)); } catch { /* Private storage may be disabled. */ }
  }, [active, layout]);
  useEffect(() => {
    if (!active && focus) toggleFocus();
  }, [active, focus]);
  useEffect(() => {
    if (!focus) return;
    const restore = () => { if (!document.fullscreenElement) setFocus(false); };
    document.addEventListener('fullscreenchange', restore);
    return () => document.removeEventListener('fullscreenchange', restore);
  }, [focus]);
  function toggleFocus() {
    if (focus) {
      setFocus(false);
      if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => {});
    } else {
      setFocus(true);
      requestAnimationFrame(() => root.current?.scrollIntoView({ block: 'start' }));
      if (document.fullscreenEnabled) void document.documentElement.requestFullscreen().catch(() => {});
    }
  }
  const style = { '--army-width': layout.left + 'px',
    '--interface-scale': layout.scale / 100 } as CSSProperties;
  function divider() {
    const min = 190;
    function resize(width: number) {
      update(old => ({ ...old, left: clamp(Math.round(width), min, 420) }));
    }
    return <span role="separator" aria-orientation="vertical" tabIndex={0} className="strategy-divider"
      aria-label="Ширина состава"
      aria-valuenow={layout.left} aria-valuemin={min} aria-valuemax={420}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width: layout.left };
      }}
      onPointerMove={event => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId))
          resize(drag.current.width + (event.clientX - drag.current.x));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={() => resize(defaults.left)}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        resize(layout.left + (event.key === 'ArrowLeft' ? -12 : 12));
      }} />;
  }
  const controls = <>
    {!focus && <>
      <button type="button" aria-expanded={layout.army} onClick={() => update({ ...layout, army: !layout.army })}>☰ Состав</button>
      <button type="button" aria-expanded={layout.notes} onClick={() => update({ ...layout, notes: !layout.notes })}>Подсказки</button>
    </>}
    <button type="button" aria-pressed={focus} onClick={toggleFocus}>{focus ? 'Вернуть панели' : 'Во весь экран'}</button>
    <details className="strategy-options"><summary>Интерфейс</summary>
      <label>Масштаб интерфейса <input type="range" min="90" max="130" step="5" value={layout.scale}
        onChange={e => update({ ...layout, scale: e.target.valueAsNumber })} /> {layout.scale}%</label>
      <button type="button" onClick={() => { update(defaults); if (focus) toggleFocus(); }}>Сбросить компоновку</button>
    </details>
  </>;
  return { root, style, controls, divider, focus, army: layout.army && !focus, notes: layout.notes && !focus };
}

type Model = NonNullable<Snapshot['models']>[number];
const unitId = (m: Model) => m.id.split('-').slice(0, 2).join('-');

export function StrategyRoster({ snapshot, me, selected, select, highlight }: {
  snapshot: Snapshot; me: Seat; selected: Model[]; select: (id: string) => void;
  highlight: (id?: string) => void;
}) {
  const [enemy, setEnemy] = useState(false);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('field');
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const needle = query.trim().toLowerCase();
  const matches = (m: Model) => (m.unit + ' ' + m.name + ' ' + m.id).toLowerCase().includes(needle);
  const roster = useRef<HTMLElement>(null);
  // Scroll only on a new selection, after React has opened its group.
  const reveal = useRef(false);
  const selectedId = selected.length === 1 ? selected[0].id : undefined;
  const selectedOwner = selected.length === 1 ? selected[0].owner : undefined;
  useEffect(() => {
    if (!selectedId || !selectedOwner) return;
    reveal.current = true;
    setEnemy(selectedOwner !== me);
    if (selected[0].position && selected[0].wounds > 0) {
      if (filter !== 'all') setFilter('field');
      if (!matches(selected[0])) setQuery('');
    }
    setCollapsed(previous => {
      const next = new Set(previous);
      next.delete(unitId(selected[0]));
      return next;
    });
  }, [selectedId, selectedOwner, me]);
  useLayoutEffect(() => {
    const panel = roster.current;
    if (!panel || !reveal.current) return;
    reveal.current = false;
    const row = panel.querySelector('button[data-side][aria-pressed="true"]');
    const filters = panel.querySelector('.roster-filters');
    if (!row || !filters) return;
    const bounds = row.getBoundingClientRect();
    const bottom = panel.getBoundingClientRect().bottom;
    const top = filters.getBoundingClientRect().bottom;
    if (bounds.top < top || bounds.bottom > bottom) {
      panel.scrollTop += bounds.top + bounds.height / 2 - (top + bottom) / 2;
    }
  }, [collapsed]);
  const markers = useMemo(() => new Map(unitActionMarkers(snapshot).map(m => [m.id, m.icons])), [snapshot]);
  const squads = useMemo(() => {
    const result = new Map<string, Model[]>();
    for (const m of [...(snapshot.models ?? []), ...(snapshot.splitCasualties ?? [])]) {
      if ((m.owner !== me) !== enemy) continue;
      const id = unitId(m);
      const group = result.get(id);
      if (group) group.push(m);
      else result.set(id, [m]);
    }
    return Array.from(result);
  }, [snapshot, me, enemy]);
  // Number repeated units before filtering so their labels stay stable during search.
  const totals = new Map<string, number>();
  for (const [, [model]] of squads) totals.set(model.unit, (totals.get(model.unit) ?? 0) + 1);
  const numbers = new Map<string, number>();
  const visible = squads.flatMap(([id, members]) => {
    const unit = members[0].unit;
    const number = (numbers.get(unit) ?? 0) + 1;
    numbers.set(unit, number);
    const label = (totals.get(unit) ?? 0) > 1 ? unit + ' №' + number : unit;
    const live = members.filter(m => m.wounds > 0);
    const field = live.filter(m => m.position);
    const formation = snapshot.setup?.formations?.[members[0].owner];
    const reserve = !field.length && formation?.reserves.includes(Number(id.split('-')[1])) && !snapshot.arrivals?.[id];
    const state = !live.length ? 'lost' : field.length ? 'field' : reserve ? 'reserve' : 'away';
    if (filter !== 'all' && filter !== state) return [];
    const rows = members.filter(matches);
    return rows.length ? [{ id, label, rows, live, members, state }] : [];
  });
  const groups = visible.filter(group => group.members.length > 1);
  const fold = groups.some(group => !collapsed.has(group.id));
  return <aside ref={roster} className="strategy-roster" aria-label="Состав на поле" onMouseLeave={() => highlight()}>
    <div className="roster-filters">
      <select aria-label="Сторона на поле" value={enemy ? 'enemy' : 'own'} onChange={e => {
        setEnemy(e.target.value === 'enemy'); setQuery(''); setFilter('field'); highlight();
      }}>
        <option value="own">Мои модели</option><option value="enemy">Соперник</option>
      </select>
      <input type="search" placeholder="Найти модель или отряд" aria-label="Поиск в составе"
        value={query} onChange={e => setQuery(e.target.value)} />
      <select aria-label="Статус отряда" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="field">На поле</option><option value="all">Все отряды</option>
        <option value="reserve">Резервы</option><option value="away">Вне поля</option><option value="lost">Уничтожены</option>
      </select>
      {groups.length > 1 && !needle && <button type="button" className="roster-fold" onClick={() => {
        const next = new Set(collapsed);
        for (const { id } of groups) {
          if (fold) next.add(id);
          else next.delete(id);
        }
        setCollapsed(next);
      }}>{fold ? 'Свернуть отряды' : 'Развернуть отряды'}</button>}
    </div>
    {!visible.length && <p>Нет подходящих отрядов</p>}
    {visible.map(({ id, label, rows, live, members, state }) => {
      const open = !collapsed.has(id) || !!needle;
      const icons = markers.get(id);
      const losses = members.length - live.length;
      return <div key={id} className="strategy-unit" onMouseEnter={() => highlight(id)} onMouseLeave={() => highlight()}>
        {members.length > 1 && <button type="button" className="strategy-group" aria-expanded={open}
          disabled={!!needle} title={needle ? 'При поиске совпадения раскрыты' : label}
          onClick={() => setCollapsed(previous => {
            const next = new Set(previous);
            if (open) next.add(id); else next.delete(id);
            return next;
          })}><span>{open ? '▾' : '▸'} {label}</span><small>{live.length}/{members.length}</small></button>}
        {losses > 0 && members.length > 1 && <small className="strategy-status">Потери · {losses}</small>}
        {icons?.length ? <small className="strategy-status">{icons.map(i => i.label).join(' · ')}</small> : null}
        {open && rows.map(m => {
          const available = !!m.position && m.wounds > 0;
          return <button key={m.id} type="button" data-side={m.owner} disabled={!available}
            aria-pressed={selected.some(v => v.id === m.id)} title={label + ' · ' + m.name}
            onClick={() => select(m.id)}>
            <span>{m.name}</span><small>{m.wounds}/{m.maxWounds}</small>
            {(!available || members.length === 1) && <small>{available ? label : m.wounds <= 0 ? 'Уничтожена' :
              state === 'reserve' ? 'В резерве' : 'Вне поля'}</small>}
            <i><b style={{ width: clamp(100 * m.wounds / Math.max(1, m.maxWounds), 0, 100) + '%' }} /></i>
          </button>;
        })}
      </div>;
    })}
  </aside>;
}
