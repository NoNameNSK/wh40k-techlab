import { isRollbackEvent, type Command, type Room } from '@techlab/protocol';
import { TableDrawer } from './table-drawer';

export function MatchJournal({ room, connected, act }: {
  room: Room; connected: boolean; act: (action: Command['action']) => void;
}) {
  const pending = room.snapshot.pending;
  return <TableDrawer label="Журнал партии" closeLabel="Закрыть журнал">
    <h2>События партии</h2>
    <ol className="journal" reversed tabIndex={0} aria-label="События партии">{[...room.events].reverse().map(event => <li key={event.version}>
      <span>№{event.version} · {event.label}{event.voided ? ' · отменено' : pending?.type === 'rollback' && event.version >= pending.target ? ' · будет отменено' : ''}</span>
      {!event.voided && pending?.type !== 'rollback' &&
        (event.version === room.version && isRollbackEvent(event.label)
          ? <button disabled={!connected} onClick={() => act({ type: 'redoRollback' })}>Отменить этот откат</button>
          : <button disabled={!connected} onClick={() => act({ type: 'rollback', target: event.version })}>Откатить до №{event.version}</button>)}
    </li>)}</ol>
  </TableDrawer>;
}
