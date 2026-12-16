import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { Seat, Snapshot } from '@techlab/protocol';
import { unitActionMarkers } from './unit-action-markers';

const defaults = { army: true, notes: true, left: 232, right: 248, scale: 100 };
type Layout = typeof defaults;
const key = 'techlab.strategy.layout.v1';
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function readLayout(): Layout {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? '{}');
    const size = (name: 'left' | 'right' | 'scale', min: number, max: number) =>
      Number.isFinite(data[name]) ? clamp(data[name], min, max) : defaults[name];
    return { army: data.army !== false, notes: data.notes !== false, left: size('left', 190, 420),
      right: size('right', 210, 420), scale: size('scale', 90, 130) };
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
  const style = { '--army-width': layout.left + 'px', '--notes-width': layout.right + 'px',
    '--interface-scale': layout.scale / 100 } as CSSProperties;
  function divider(side: 'left' | 'right') {
    const min = side === 'left' ? 190 : 210;
    const sign = side === 'left' ? 1 : -1;
    function resize(width: number) {
      update(old => ({ ...old, [side]: clamp(Math.round(width), min, 420) }));
    }
    return <span role="separator" aria-orientation="vertical" tabIndex={0} className="strategy-divider"
      aria-label={side === 'left' ? 'Ширина состава' : 'Ширина подсказок'}
      aria-valuenow={layout[side]} aria-valuemin={min} aria-valuemax={420}
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { x: event.clientX, width: layout[side] };
      }}
      onPointerMove={event => {
        if (drag.current && event.currentTarget.hasPointerCapture(event.pointerId))
          resize(drag.current.width + sign * (event.clientX - drag.current.x));
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={() => resize(defaults[side])}
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        resize(layout[side] + sign * (event.key === 'ArrowLeft' ? -12 : 12));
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
  const selectedId = selected.length === 1 ? selected[0].id : undefined;
  const selectedOwner = selected.length === 1 ? selected[0].owner : undefined;
  useEffect(() => {
    if (!selectedId || !selectedOwner) return;
    setEnemy(selectedOwner !== me);
    setCollapsed(previous => {
      const next = new Set(previous);
      next.delete(selectedId.split('-').slice(0, 2).join('-'));
      return next;
    });
  }, [selectedId, selectedOwner, me]);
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
  const needle = query.trim().toLowerCase();
  const visible = squads.flatMap(([id, members]) => {
    const live = members.filter(m => m.wounds > 0);
    const field = live.filter(m => m.position);
    const formation = snapshot.setup?.formations?.[members[0].owner];
    const reserve = !field.length && formation?.reserves.includes(Number(id.split('-')[1])) && !snapshot.arrivals?.[id];
    const state = !live.length ? 'lost' : field.length ? 'field' : reserve ? 'reserve' : 'away';
    if (filter !== 'all' && filter !== state) return [];
    const rows = members.filter(m => (m.unit + ' ' + m.name + ' ' + m.id).toLowerCase().includes(needle));
    return rows.length ? [{ id, rows, live, members, state }] : [];
  });
  return <aside className="strategy-roster" aria-label="Состав на поле" onMouseLeave={() => highlight()}>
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
    </div>
    {!visible.length && <p>Нет подходящих отрядов</p>}
    {visible.map(({ id, rows, live, members, state }) => {
      const open = !collapsed.has(id) || !!needle;
      const icons = markers.get(id);
      const losses = members.length - live.length;
      return <div key={id} className="strategy-unit" onMouseEnter={() => highlight(id)} onMouseLeave={() => highlight()}>
        {members.length > 1 && <button type="button" className="strategy-group" aria-expanded={open}
          disabled={!!needle} title={needle ? 'При поиске совпадения раскрыты' : members[0].unit}
          onClick={() => setCollapsed(previous => {
            const next = new Set(previous);
            if (open) next.add(id); else next.delete(id);
            return next;
          })}><span>{open ? '▾' : '▸'} {members[0].unit}</span><small>{live.length}/{members.length}</small></button>}
        {losses > 0 && members.length > 1 && <small className="strategy-status">Потери · {losses}</small>}
        {icons?.length ? <small className="strategy-status">{icons.map(i => i.label).join(' · ')}</small> : null}
        {open && rows.map(m => {
          const available = !!m.position && m.wounds > 0;
          return <button key={m.id} type="button" data-side={m.owner} disabled={!available}
            aria-pressed={selected.some(v => v.id === m.id)} title={m.unit + ' · ' + m.name}
            onClick={() => select(m.id)}>
            <span>{m.name}</span><small>{m.wounds}/{m.maxWounds}</small>
            {(!available || members.length === 1) && <small>{available ? m.unit : m.wounds <= 0 ? 'Уничтожена' :
              state === 'reserve' ? 'В резерве' : 'Вне поля'}</small>}
            <i><b style={{ width: clamp(100 * m.wounds / Math.max(1, m.maxWounds), 0, 100) + '%' }} /></i>
          </button>;
        })}
      </div>;
    })}
  </aside>;
}
