import { createContext, useCallback, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export const DecisionError = createContext<string | undefined>(undefined);
const Decisions = createContext<{ first?: string; register: (id: string, priority: number) => () => void } | null>(null);

export const BotGame = createContext(false);

export function usePlayerDecision() {
  return useContext(Decisions)?.first;
}

export function DecisionNotice({ title }: { title: string }) {
  const bot = useContext(BotGame);
  useEffect(() => {
    if (!bot) return;
    const original = document.title;
    document.title = 'Ваше решение · ' + title;
    return () => { document.title = original; };
  }, [bot, title]);
  return bot ? <strong className="decision-notice" role="status">Требуется ваше решение</strong> : null;
}

export function DecisionQueue({ children }: { children: ReactNode }) {
  const [waiting, setWaiting] = useState<{ id: string; priority: number }[]>([]);
  const register = useCallback((id: string, priority: number) => {
    setWaiting(previous => previous.some(entry => entry.id === id) ? previous :
      [...previous, { id, priority }].sort((a, b) => b.priority - a.priority));
    return () => setWaiting(previous => previous.filter(entry => entry.id !== id));
  }, []);
  return <Decisions.Provider value={{ first: waiting[0]?.id, register }}>{children}</Decisions.Provider>;
}

export function useDecisionTurn(id: string, active: boolean, priority = 1) {
  const queue = useContext(Decisions);
  const register = queue?.register;
  useEffect(() => active ? register?.(id, priority) : undefined, [active, id, priority, register]);
  return active && (!queue || queue.first === id);
}

// Map decisions stay non-modal so the player can still select models and positions.
export function MapDecision({ title, active = true }: { title: string; active?: boolean }) {
  const id = useId();
  const bot = useContext(BotGame);
  const anchor = useRef<HTMLSpanElement>(null);
  const first = useDecisionTurn(id, bot && active, -1);
  if (!bot || !active || !first) return null;
  return <>
    <span ref={anchor} className="decision-anchor" aria-hidden="true" />
    {createPortal(<aside className="map-decision" aria-label="Решение на поле">
      <DecisionNotice title={title} />
      <span role="status">{title}</span>
      <button type="button" onClick={() => anchor.current?.scrollIntoView({ block: 'center' })}>К решению</button>
    </aside>, document.body)}
  </>;
}

export function DecisionPrompt({ title, detail, active = true, priority = 1, collapsedPriority = priority, portal, onDismiss, children }: {
  title: string; detail?: string; active?: boolean; priority?: number; collapsedPriority?: number;
  portal?: boolean;
  onDismiss?: () => void;
  children?: ReactNode | ((viewMap: () => void) => ReactNode);
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const detailId = useId();
  const [collapsed, setCollapsed] = useState(false);
  const error = useContext(DecisionError);
  const first = useDecisionTurn(titleId, active, collapsed ? collapsedPriority : priority);
  const viewMap = () => setCollapsed(true);
  const content = typeof children === 'function' ? children(viewMap) : children;
  useEffect(() => {
    if (!active) {
      setCollapsed(false);
      return;
    }
    const element = dialog.current;
    if (!element) return;
    if (element.open) element.close();
    if (first) {
      if (collapsed) element.show();
      else element.showModal();
    }
  }, [active, collapsed, first]);
  if (!active) return content;
  const prompt = <dialog ref={dialog} className={'approval-dialog decision-dialog' + (collapsed ? ' is-inline' : '')}
    role={collapsed ? 'region' : undefined} aria-labelledby={titleId}
    aria-describedby={detail && !collapsed ? detailId : undefined}
    onCancel={event => { event.preventDefault(); if (onDismiss) onDismiss(); else setCollapsed(true); }}>
    {first && <DecisionNotice title={title} />}
    {collapsed ? <div className="decision-inline">
      <strong id={titleId}>{title}</strong>
      <button type="button" onClick={() => setCollapsed(false)}>Открыть окно выбора</button>
    </div> : <header>
      <h2 id={titleId}>{title}</h2>
      {!onDismiss && <button type="button" onClick={viewMap}>Свернуть</button>}
    </header>}
    {detail && !collapsed && <p id={detailId}>{detail}</p>}
    {error && !collapsed && <p role="alert">{error}</p>}
    <div hidden={collapsed}>{content}</div>
  </dialog>;
  return portal ? createPortal(prompt, document.body) : prompt;
}

export function BoardDecision({ title, detail }: { title: string; detail: string }) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return <aside className="board-decision" aria-label={title}>
    <div role="status"><strong>{title}</strong><p>{detail}</p></div>
    <button type="button" onClick={() => setDismissed(true)}>Понятно</button>
  </aside>;
}
