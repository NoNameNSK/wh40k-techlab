import { useState } from 'react';
import type { Command } from '@techlab/protocol';

export function ReserveTransfer({ id, connected, act }: {
  id: string; connected: boolean; act: (action: Command['action']) => void;
}) {
  const [note, setNote] = useState('');
  const transfer = (mode: 'reserve' | 'deepStrike') => {
    const reason = note.trim();
    if (!reason || !connected) return;
    act({ type: 'returnToReserves', id, mode, source: { kind: 'manual', note: reason } });
  };
  return <details className="reserve-transfer">
    <summary>Убрать отряд со стола</summary>
    <label>Способность или причина переноса <input value={note} maxLength={200}
      onChange={event => setNote(event.target.value)} /></label>
    <div className="actions">
      <button type="button" disabled={!connected || !note.trim()} onClick={() => transfer('reserve')}>В резервы</button>
      <button type="button" disabled={!connected || !note.trim()} onClick={() => transfer('deepStrike')}>В Deep Strike</button>
    </div>
  </details>;
}
