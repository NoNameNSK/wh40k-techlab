import type pg from 'pg';
import { initial, type ReplayCard, type Snapshot } from '@techlab/protocol';
import { details } from './replay-view.ts';

export const replayMigration = `
  ALTER TABLE match_events ADD COLUMN IF NOT EXISTS replay_time timestamptz;
  ALTER TABLE match_events ALTER COLUMN replay_time SET DEFAULT now();
  ALTER TABLE match_events ADD COLUMN IF NOT EXISTS replay_step jsonb;
  CREATE TABLE IF NOT EXISTS replay_index (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(), source text UNIQUE NOT NULL,
    revision uuid NOT NULL DEFAULT gen_random_uuid(), version integer NOT NULL,
    played timestamptz, kind text NOT NULL, status text NOT NULL, summary jsonb NOT NULL,
    fingerprint text, file_stamp text, duplicate_of text, opening jsonb
  );
  CREATE INDEX IF NOT EXISTS replay_date ON replay_index(played DESC NULLS LAST,id);
  CREATE INDEX IF NOT EXISTS replay_fingerprint ON replay_index(fingerprint) WHERE fingerprint IS NOT NULL;
  CREATE INDEX IF NOT EXISTS replay_status ON replay_index(status);
  CREATE INDEX IF NOT EXISTS replay_left ON replay_index((summary#>>'{sides,0,faction}'));
  CREATE INDEX IF NOT EXISTS replay_right ON replay_index((summary#>>'{sides,1,faction}'));
  CREATE TABLE IF NOT EXISTS replay_file_frames (
    id uuid REFERENCES replay_index ON DELETE CASCADE, position integer, step jsonb, frame jsonb,
    PRIMARY KEY(id,position)
  );
`;

type Db = pg.Pool | pg.PoolClient;
type RoomInfo = {
  code: string;
  snapshot: Snapshot;
  version: number;
  practice_preset?: string | null;
  codex_opponent?: boolean;
};
export async function indexRoom(db: Db, room: RoomInfo) {
  const kind = room.codex_opponent ? 'codex' : room.practice_preset ? 'bot' : 'human';
  const summary = details(room.snapshot);
  // An old backfill batch must never overwrite a concurrent action or a worker status.
  await db.query(
    `INSERT INTO replay_index AS r(source,version,played,kind,status,summary)
    SELECT $1,$2,max(replay_time),$3,$4,$5::jsonb || jsonb_build_object('count',count(*))
    FROM match_events WHERE code=$1 AND version<=$2 HAVING count(*)>0
    ON CONFLICT(source) DO UPDATE SET revision=gen_random_uuid(),version=excluded.version,
      played=excluded.played,summary=excluded.summary,
      status=CASE WHEN r.kind='bots' AND r.status='stopped' AND excluded.status='live'
        THEN 'stopped' ELSE excluded.status END
    WHERE r.version<excluded.version`,
    [room.code, room.version, kind, room.snapshot.finished ? 'finished' : 'live', summary]
  );
}

export async function backfillRooms(pool: pg.Pool) {
  let cursor = '';
  for (;;) {
    const { rows } = await pool.query<RoomInfo>(
      `SELECT r.code,r.version,r.snapshot,r.practice_preset,r.codex_opponent
      FROM rooms r LEFT JOIN replay_index i ON i.source=r.code
      WHERE r.code>$1 AND (i.version IS NULL OR i.version<r.version)
        AND EXISTS(SELECT 1 FROM match_events e WHERE e.code=r.code)
      ORDER BY r.code LIMIT 16`,
      [cursor]
    );
    if (!rows.length) return;
    for (const row of rows) {
      await indexRoom(pool, row);
      cursor = row.code;
    }
  }
}

export async function botStatus(db: Db, code: string, running: boolean) {
  await db.query(
    `UPDATE replay_index SET kind='bots',revision=gen_random_uuid(),
    status=CASE WHEN status='finished' THEN status ELSE $2 END
    WHERE source=$1 AND (kind<>'bots' OR status NOT IN ('finished',$2))`,
    [code, running ? 'live' : 'stopped']
  );
}

export type IndexRow = {
  id: string;
  source: string;
  revision: string;
  version: number;
  played: Date | null;
  kind: ReplayCard['kind'];
  status: ReplayCard['status'];
  summary: Pick<ReplayCard, 'count' | 'sides' | 'round' | 'phase' | 'active' | 'mission' | 'reason'>;
  opening?: Snapshot;
};
export function card(row: IndexRow): ReplayCard {
  return {
    ...row.summary,
    id: row.id,
    revision: row.revision,
    date: row.played?.toISOString() ?? null,
    kind: row.kind,
    status: row.status,
  };
}
export const emptySummary = { ...details(initial), count: 0 };

// Prefer the room even when a byte-identical copy has another file name.
export const catalogSelection = `SELECT i.* FROM replay_index i WHERE
  (i.fingerprint IS NULL OR NOT EXISTS(
    SELECT 1 FROM replay_index other WHERE other.fingerprint=i.fingerprint
    AND (other.source<i.source OR other.duplicate_of IS NOT NULL)))
  AND i.duplicate_of IS NULL`;
