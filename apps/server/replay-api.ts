import type { FastifyInstance } from 'fastify';
import type pg from 'pg';
import { z } from 'zod';
import { initial, replayBatchSize, replayStatus, type Snapshot } from '@techlab/protocol';
import { card, catalogSelection, type IndexRow } from './replay-index.ts';
import { publicStep, spectatorFrame } from './replay-view.ts';

const pageQuery = z.object({
  faction: z.string().max(160).optional(),
  status: replayStatus.optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  cursor: z.coerce.number().int().min(0).max(2147483647).default(0),
});
const batchQuery = z.object({ start: z.coerce.number().int().min(1).max(2147483647), revision: z.uuid() });
const params = z.object({ id: z.uuid() });
const pageSize = 20;

async function readConsistent<T>(pool: pg.Pool, run: (db: pg.PoolClient) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    const result = await run(db);
    await db.query('COMMIT');
    return result;
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    db.release();
  }
}

export function registerReplayApi(app: FastifyInstance, pool: pg.Pool, project: (s: Snapshot) => Snapshot = (s) => s) {
  const frame = (value: Snapshot) => spectatorFrame(project(value));
  app.get('/api/replays', async (request, reply) => {
    const { faction, status, order, cursor } = pageQuery.parse(request.query);
    const { rows } = await pool.query<IndexRow>(
      `SELECT id,revision,played,kind,status,summary FROM (${catalogSelection}) r
      WHERE ($1::text IS NULL OR $1=summary#>>'{sides,0,faction}' OR $1=summary#>>'{sides,1,faction}')
      AND ($2::text IS NULL OR status=$2)
      ORDER BY played ${order === 'asc' ? 'ASC' : 'DESC'} NULLS LAST,id LIMIT $3 OFFSET $4`,
      [faction, status, pageSize + 1, cursor]
    );
    const factions = await pool.query(`SELECT DISTINCT side->>'faction' AS name FROM (${catalogSelection}) r,
      jsonb_array_elements(summary->'sides') side WHERE side ? 'faction' ORDER BY name`);
    return reply
      .header('Cache-Control', 'no-store')
      .send({
        items: rows.slice(0, pageSize).map(card),
        next: rows.length > pageSize ? cursor + pageSize : null,
        factions: factions.rows.map((f) => f.name),
      });
  });

  for (const batch of [false, true]) {
    app.get('/api/replays/:id' + (batch ? '/frames' : ''), async (request, reply) => {
      const { id } = params.parse(request.params);
      const query = batch ? batchQuery.parse(request.query) : undefined;
      reply.header('Cache-Control', 'no-store');
      const result = await readConsistent(pool, async (db) => {
        const {
          rows: [row],
        } = await db.query<IndexRow>('SELECT * FROM replay_index WHERE id=$1', [id]);
        if (!row) return { status: 404, data: { error: 'Запись больше недоступна' } };
        if (row.status === 'unavailable') return { status: 422, data: { error: row.summary.reason } };
        const file = row.source.startsWith('file:');
        if (query) {
          const { start, revision } = query;
          if (revision !== row.revision) return { status: 409, data: { error: 'История обновилась' } };
          if (start > row.summary.count) return { status: 416, data: { error: 'Шаг за пределами записи' } };
          const { rows } = file
            ? await db.query(
                'SELECT frame FROM replay_file_frames WHERE id=$1 AND position>=$2 ORDER BY position LIMIT $3',
                [id, start, replayBatchSize]
              )
            : await db.query(
                'SELECT after AS frame FROM match_events WHERE code=$1 ORDER BY version OFFSET $2 LIMIT $3',
                [row.source, start - 1, replayBatchSize]
              );
          return { status: 200, data: { revision, start, frames: rows.map((r) => frame(r.frame)) } };
        }
        const etag = '"' + row.revision + '"';
        reply.header('ETag', etag);
        if (request.headers['if-none-match'] === etag) return { status: 304, data: undefined };
        const { rows } = file
          ? await db.query('SELECT step FROM replay_file_frames WHERE id=$1 ORDER BY position', [id])
          : await db.query(
              `SELECT version,actor,voided,label,replay_step AS step,
            CASE WHEN replay_step IS NULL THEN jsonb_build_object(
              'round',after->'round','phase',after->'phase','active',after->'active',
              'scores',after->'scores','firstPlayer',after->'firstPlayer',
              'privateFormationSplits',(after ? 'privateFormationSplits' OR after->'setup' ? 'privateFormations'
                OR after->'missions' ?| array['privateChoices','privateDispositions'])) END AS after
            FROM match_events WHERE code=$1 ORDER BY version`,
              [row.source]
            );
        const events = rows.map((r) => {
          if (file) return r.step;
          if (r.step) return { ...r.step, voided: r.voided };
          r.after.firstPlayer ??= undefined;
          r.after.scores ??= undefined;
          return publicStep(r);
        });
        return { status: 200, data: { card: card(row), initial: frame(row.opening ?? initial), events } };
      });
      return reply.code(result.status).send(result.data);
    });
  }
}
