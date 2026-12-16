import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

type Point = { x: number; y: number };
const margin = 8;

function fit(point: Point, panel: DOMRect): Point {
  return {
    x: Math.max(margin, Math.min(point.x, document.documentElement.clientWidth - panel.width - margin)),
    y: Math.max(margin, Math.min(point.y, document.documentElement.clientHeight - panel.height - margin)),
  };
}

export function FloatingDice({ children, openFor, dock }: { children: ReactNode; openFor?: number;
  dock?: { visible: boolean; set: (tab: 'dice' | undefined) => void } }) {
  const [position, setPosition] = useState<Point>();
  const [collapsed, setCollapsed] = useState(true);
  const panel = useRef<HTMLElement>(null);
  const drag = useRef<{ id: number; offset: Point; bounds: DOMRect }>(undefined);
  const bodyId = useId();

  const setDock = dock?.set;
  useEffect(() => {
    if (openFor === undefined) return;
    if (setDock) setDock('dice');
    else setCollapsed(false);
  }, [openFor, setDock]);

  useEffect(() => {
    const element = panel.current;
    if (!element || setDock) return;
    const fitWindow = () => setPosition(previous => {
      if (!previous) return previous;
      const next = fit(previous, element.getBoundingClientRect());
      return previous.x === next.x && previous.y === next.y ? previous : next;
    });
    const observer = new ResizeObserver(fitWindow);
    observer.observe(element);
    window.addEventListener('resize', fitWindow);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', fitWindow);
    };
  }, [setDock]);

  if (dock) return <aside hidden={!dock.visible} className="strategy-dice" aria-label="Панель кубов">
    <button type="button" onClick={() => dock.set(undefined)}>Свернуть кубики</button>
    <div className="table-dice">{children}</div>
  </aside>;

  return <aside ref={panel} className="floating-dice" aria-label="Панель кубов"
    style={position && { left: position.x, top: position.y, right: 'auto', bottom: 'auto' }}>
    <header className="floating-dice-header">
      <button type="button" className="floating-dice-handle" aria-label="Переместить панель кубов"
        title="Перетащите панель мышью или переместите её клавишами со стрелками"
        onPointerDown={event => {
          if (event.button !== 0 || !panel.current) return;
          const bounds = panel.current.getBoundingClientRect();
          drag.current = { id: event.pointerId, bounds,
            offset: { x: event.clientX - bounds.x, y: event.clientY - bounds.y } };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={event => {
          const active = drag.current;
          if (active?.id !== event.pointerId) return;
          setPosition(fit({ x: event.clientX - active.offset.x, y: event.clientY - active.offset.y }, active.bounds));
        }}
        onLostPointerCapture={() => { drag.current = undefined; }}
        onKeyDown={event => {
          const offsets: Record<string, Point> = { ArrowLeft: { x: -12, y: 0 }, ArrowRight: { x: 12, y: 0 },
            ArrowUp: { x: 0, y: -12 }, ArrowDown: { x: 0, y: 12 } };
          const offset = offsets[event.key];
          if (!offset || !panel.current) return;
          event.preventDefault();
          const bounds = panel.current.getBoundingClientRect();
          setPosition(fit({ x: bounds.x + offset.x, y: bounds.y + offset.y }, bounds));
        }}>Кубики</button>
      <button type="button" aria-controls={bodyId} aria-expanded={!collapsed}
        onClick={() => setCollapsed(previous => !previous)}>{collapsed ? 'Развернуть' : 'Свернуть'}</button>
    </header>
    <div className="floating-dice-body" id={bodyId} hidden={collapsed}>
      <div className="table-dice">{children}</div>
    </div>
  </aside>;
}
