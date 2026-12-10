import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { ArmyReference, Room, Seat, Snapshot } from '@techlab/protocol';

export function playerLabel(player: Seat, me?: Seat) {
  return me === undefined ? 'Игрок ' + player : player === me ? 'Я' : 'Оппонент';
}

const Factions = createContext<Partial<Record<Seat, string>>>({});

export function PlayerFactions({ room, children }: { room?: Room; children: ReactNode }) {
  const code = room?.code;
  const first = JSON.stringify(room?.snapshot.armies?.[1]);
  const second = JSON.stringify(room?.snapshot.armies?.[2]);
  const key = JSON.stringify([code, first, second]);
  const [loaded, setLoaded] = useState<{ key: string; factions: Partial<Record<Seat, string>> }>();
  useEffect(() => {
    if (!code) return;
    const request = new AbortController();
    for (const player of [1, 2] as const) {
      if (!(player === 1 ? first : second)) continue;
      fetch('/api/rooms/' + code + '/army-reference/' + player, { signal: request.signal })
        .then(async response => {
          if (!response.ok) return;
          const reference: ArmyReference = await response.json();
          const faction = reference.factions[0]?.name;
          if (faction && !request.signal.aborted) setLoaded(previous => ({
            key, factions: { ...(previous?.key === key ? previous.factions : {}), [player]: faction },
          }));
        }).catch(() => {});
    }
    return () => request.abort();
  }, [code, first, second, key]);
  return <Factions.Provider value={loaded?.key === key ? loaded.factions : {}}>{children}</Factions.Provider>;
}

export function ArmySubtitle({ snapshot, player, faction: knownFaction }: {
  snapshot: Snapshot; player: Seat; faction?: string;
}) {
  const factions = useContext(Factions);
  const faction = knownFaction ?? factions[player];
  const detachments = snapshot.rosterDetachments?.[player];
  const text = [faction, detachments?.join(', ')].filter(Boolean).join(' · ');
  return text ? <small className="army-subtitle">{text}</small> : null;
}
