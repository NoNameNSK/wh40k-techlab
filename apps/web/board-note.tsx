import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// The board owns the data and handlers. Only Strategy supplies a separate text area.
export const BoardNotes = createContext<HTMLDivElement | null>(null);

export function BoardNote({ children, label, order = 0, dock }: {
  children: ReactNode; label?: string; order?: number; dock?: HTMLDivElement | null;
}) {
  const notes = useContext(BoardNotes);
  const target = dock ?? notes;
  if (!target) return <>{children}</>;
  // React events bubble through portals to the board, even outside its DOM bounds.
  return createPortal(<div className="strategy-note" style={{ order }}
    onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()}
    onPointerMove={event => event.stopPropagation()} onClick={event => event.stopPropagation()}
    onDoubleClick={event => event.stopPropagation()} onWheel={event => event.stopPropagation()}
    onContextMenu={event => event.stopPropagation()}>
    {label && <strong>{label}</strong>}
    {children}
  </div>, target);
}
