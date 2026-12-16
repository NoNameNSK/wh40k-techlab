import type { TableEdge } from './deployment-edges';
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

type OpenDrawer = { id: string; independent: boolean };
const DrawerContext = createContext<{
  opened: OpenDrawer[];
  setDrawerOpen: (id: string, open: boolean, independent: boolean) => void;
} | undefined>(undefined);

export function TableDrawers({ children }: { children: ReactNode }) {
  const [opened, setOpened] = useState<OpenDrawer[]>([]);
  const setDrawerOpen = useCallback((id: string, open: boolean, independent: boolean) => {
    setOpened(previous => {
      if (!open && !previous.some(drawer => drawer.id === id)) return previous;
      const remaining = previous.filter(drawer => drawer.id !== id && (!open || independent || drawer.independent));
      return open ? [...remaining, { id, independent }] : remaining;
    });
  }, []);
  return <DrawerContext.Provider value={{ opened, setDrawerOpen }}>{children}</DrawerContext.Provider>;
}

export function TableDrawer({ label, triggerLabel, hideTrigger, closeLabel, disabled = false, persistent = false, edge, panelEdge = edge, independent = false, toggleRequest, openOnRequest, children }: {
  label: string; triggerLabel?: string; hideTrigger?: boolean; closeLabel?: string; disabled?: boolean; persistent?: boolean;
  edge?: TableEdge;
  panelEdge?: TableEdge;
  independent?: boolean;
  toggleRequest?: number;
  openOnRequest?: boolean;
  children: ReactNode | ((close: () => void) => ReactNode);
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const group = useContext(DrawerContext);
  const trigger = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLElement>(null);
  const id = useId();
  const open = group ? group.opened.some(drawer => drawer.id === id) : localOpen;
  const lastOpened = !group || group.opened.at(-1)?.id === id;
  const visible = open || persistent;
  useLayoutEffect(() => {
    const drawer = panel.current;
    if (open && drawer?.closest('.strategy-profiles')) {
      drawer.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    const toolbar = drawer?.closest('.map-toolbar');
    if (!open || persistent || !toolbar || !drawer || panelEdge === 'top' || panelEdge === 'bottom') return;
    if (toolbar.closest('.strategy-stage')) {
      drawer.scrollIntoView({ block: 'nearest' });
      return;
    }
    const positionDrawer = () => {
      const { top, bottom } = toolbar.getBoundingClientRect();
      const height = document.documentElement.clientHeight;
      const margin = 12;
      const above = Math.min(height, Math.max(0, top)) - 2 * margin;
      const below = height - Math.min(height, Math.max(0, bottom)) - 2 * margin;
      const growUp = above > below;
      const start = growUp ? margin : Math.max(margin, bottom + margin);
      const end = growUp ? Math.min(height, top) - margin : height - margin;
      drawer.style.top = growUp ? 'auto' : start + 'px';
      drawer.style.bottom = growUp ? height - end + 'px' : 'auto';
      drawer.style.setProperty('--drawer-space', Math.max(0, end - start) + 'px');
    };
    positionDrawer();
    const observer = new ResizeObserver(positionDrawer);
    observer.observe(toolbar);
    window.addEventListener('resize', positionDrawer);
    window.addEventListener('scroll', positionDrawer, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', positionDrawer);
      window.removeEventListener('scroll', positionDrawer);
      drawer.style.removeProperty('top');
      drawer.style.removeProperty('bottom');
      drawer.style.removeProperty('--drawer-space');
    };
  }, [open, persistent, panelEdge]);
  useEffect(() => {
    if (open && !persistent) (closeButton.current ?? panel.current?.querySelector('button'))?.focus({ preventScroll: true });
  }, [open, persistent]);
  const setDrawerOpen = group?.setDrawerOpen;
  useEffect(() => () => setDrawerOpen?.(id, false, false), [id, setDrawerOpen]);
  const setOpen = useCallback((value: boolean) => {
    if (setDrawerOpen) setDrawerOpen(id, value, independent);
    else setLocalOpen(value);
  }, [id, independent, setDrawerOpen]);
  const handledToggle = useRef<number>(undefined);
  useEffect(() => {
    if (toggleRequest === undefined || handledToggle.current === toggleRequest || disabled) return;
    handledToggle.current = toggleRequest;
    setOpen(openOnRequest || !open);
  }, [disabled, open, openOnRequest, setOpen, toggleRequest]);
  const close = useCallback(() => {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }, [setOpen]);
  useEffect(() => {
    if (!open || persistent || !lastOpened) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented || document.querySelector('dialog:modal')) return;
      event.preventDefault();
      close();
    };
    window.addEventListener('keydown', handleEscape);
    return () => window.removeEventListener('keydown', handleEscape);
  }, [close, lastOpened, open, persistent]);
  return <>
    {!hideTrigger && <button ref={trigger} type="button" aria-label={label} aria-expanded={visible} aria-controls={id} data-drawer-edge={edge}
      disabled={persistent || disabled} onClick={() => open ? close() : setOpen(true)}>{triggerLabel ?? label}</button>}
    <aside ref={panel} id={id} className="table-drawer" data-drawer-edge={panelEdge} aria-label={label} hidden={!visible}>
      {!persistent && closeLabel && <button type="button" className="table-drawer-close" ref={closeButton} onClick={close}>{closeLabel}</button>}
      {typeof children === 'function' ? children(close) : children}
    </aside>
  </>;
}
