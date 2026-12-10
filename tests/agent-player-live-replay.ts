import type { Page } from '@playwright/test';
import type { MatchEvent, Room, Snapshot } from '@techlab/protocol';

/** Observe the same public room states the two clients receive. Actions still go through the UI. */
export function observeMatch(page: Page) {
  let room: Room | undefined;
  let invalid = false;
  let events: MatchEvent[] = [];
  let initial: Snapshot | undefined;
  page.on('websocket', socket => {
    if (!socket.url().endsWith('/live')) return;
    socket.on('framereceived', frame => {
      const packet = JSON.parse(String(frame.payload)) as { type: string; room?: Room };
      const next = packet.type === 'state' ? packet.room : undefined;
      if (!next || room && next.version <= room.version) return;
      if (room && next.version === room.version + 1 && events.at(-1)?.version === room.version) {
        const metadata = next.events.at(-1);
        if (metadata?.version === next.version) events.push({ ...metadata, after: next.snapshot });
        else invalid = true;
      } else if (initial) invalid = true;
      room = next;
    });
  });
  return (load: () => Promise<{ format: 1; initial: Snapshot; events: MatchEvent[] }>) => async () => {
    if (!initial || invalid) {
      const result = await load();
      initial = result.initial;
      events = result.events;
      invalid = !!room && room.version > (events.at(-1)?.version ?? 0);
    }
    return { format: 1 as const, initial, events };
  };
}
