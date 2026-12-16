import { JSONParser } from '@streamparser/json';
import { createHash } from 'node:crypto';
import { open, readdir, realpath, stat, type FileHandle } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGunzip } from 'node:zlib';
import type pg from 'pg';
import { event, snapshot, type Snapshot } from '@techlab/protocol';
import { botStatus, emptySummary } from './replay-index.ts';
import { publicStep, details, spectatorFrame } from './replay-view.ts';

export const journalDir = fileURLToPath(new URL('../../test-results-ai-opponent/deepseek-self-play/', import.meta.url));
const limit = 256 * 1024 * 1024;
class BadFile extends Error {}
const corrupt = 'Повреждённая запись';
const incompatible = 'Неподдерживаемый формат повтора';

async function readArchive(file: FileHandle, gz: boolean, client: pg.PoolClient, id: string, code?: string) {
  const hash = createHash('sha256');
  let bytes = 0,
    version = 0,
    count = 0,
    opening: Snapshot | undefined,
    last: Snapshot | undefined,
    format: unknown;
  let matches = !!code;
  const parser = new JSONParser({ paths: ['$.format', '$.initial', '$.events.*'], keepStack: false });
  const pending: unknown[] = [];
  parser.onValue = ({ key, value }) => {
    if (key === 'format') format = value;
    else if (key === 'initial') opening = spectatorFrame(snapshot.parse(value));
    else if (typeof key === 'number') pending.push(value);
    else throw new BadFile(incompatible);
  };
  const input = file.createReadStream({ autoClose: false });
  const stream = gz ? input.pipe(createGunzip()) : input;
  if (gz) input.on('error', (error) => stream.destroy(error));
  try {
    for await (const chunk of stream) {
      bytes += chunk.length;
      if (bytes > limit) throw new BadFile('Превышен предел распаковки 256 МиБ');
      hash.update(chunk);
      parser.write(chunk);
      for (const raw of pending.splice(0)) {
        const item = event.parse(raw);
        if (item.version <= version) throw new BadFile(corrupt);
        version = item.version;
        last = spectatorFrame(item.after);
        if (matches) {
          const { rowCount } = await client.query(
            `SELECT 1 FROM match_events WHERE code=$1 AND version=$2
            AND actor=$3 AND label=$4 AND after=$5::jsonb`,
            [code, version, item.actor, item.label, (raw as { after: Snapshot }).after]
          );
          matches = !!rowCount;
        }
        await client.query('INSERT INTO replay_file_frames(id,position,step,frame) VALUES($1,$2,$3,$4)', [
          id,
          ++count,
          publicStep(item),
          last,
        ]);
      }
    }
    if (!parser.isEnded) parser.end();
  } catch (err) {
    if (err instanceof BadFile || (err instanceof Error && 'severity' in err)) throw err;
    throw new BadFile(err instanceof Error && err.name === 'ZodError' ? incompatible : corrupt);
  } finally {
    input.destroy();
  }
  if (format !== 1 || !opening || !last) throw new BadFile(incompatible);
  if (matches) {
    const { rows } = await client.query('SELECT count(*)::int n FROM match_events WHERE code=$1 AND version<=$2', [
      code,
      version,
    ]);
    matches = rows[0].n === count;
  }
  return {
    summary: { ...details(last), count },
    opening,
    version,
    hash: hash.digest('hex'),
    status: last.finished ? 'finished' : 'stopped',
    duplicate: matches ? code : null,
  };
}

async function stamp(path: string) {
  const s = await stat(path);
  return [s.ino, s.size, s.mtimeMs, s.ctimeMs].join('/');
}

async function importFile(pool: pg.Pool, path: string, name: string, signature: string) {
  const source = 'file:' + name;
  const code = /^([A-F0-9]{10})-replay\.json(?:\.gz)?$/i.exec(name)?.[1].toUpperCase();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const {
      rows: [row],
    } = await client.query(
      `INSERT INTO replay_index(source,version,kind,status,summary)
      VALUES($1,0,'unknown','unavailable',$2) ON CONFLICT(source) DO UPDATE SET revision=gen_random_uuid()
      RETURNING id`,
      [source, emptySummary]
    );
    await client.query('DELETE FROM replay_file_frames WHERE id=$1', [row.id]);
    const file = await open(path, 'r');
    try {
      const data = await readArchive(file, name.toLowerCase().endsWith('.gz'), client, row.id, code);
      await client.query(
        `UPDATE replay_index SET version=$2,summary=$3,status=$4,opening=$5,
        fingerprint=$6,duplicate_of=$7,file_stamp=$8 WHERE id=$1`,
        [row.id, data.version, data.summary, data.status, data.opening, data.hash, data.duplicate, signature]
      );
    } catch (err) {
      if (!(err instanceof BadFile)) throw err;
      await client.query('DELETE FROM replay_file_frames WHERE id=$1', [row.id]);
      await client.query(
        `UPDATE replay_index SET version=0,summary=$2,status='unavailable',
        opening=NULL,fingerprint=NULL,duplicate_of=NULL,file_stamp=$3 WHERE id=$1`,
        [row.id, { ...emptySummary, reason: err.message }, signature]
      );
    } finally {
      await file.close();
    }
    await client.query((await stamp(path)) === signature ? 'COMMIT' : 'ROLLBACK');
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

async function directory(path: string) {
  try {
    return await realpath(path);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
}

export async function restoreBots(pool: pg.Pool, running: (code: string) => boolean, dir = journalDir) {
  const { rows } = await pool.query("SELECT source FROM replay_index WHERE kind='bots' AND status='live'");
  const codes = new Set<string>(rows.map((row) => row.source));
  const root = await directory(dir);
  if (root)
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isFile() || !/^[A-F0-9]{10}\.jsonl$/.test(entry.name)) continue;
      const file = await open(join(root, entry.name), 'r');
      try {
        const { buffer, bytesRead } = await file.read(Buffer.alloc(4096), 0, 4096, 0);
        if (JSON.parse(buffer.toString('utf8', 0, bytesRead).split('\n')[0]).localBots === true)
          codes.add(entry.name.slice(0, 10));
      } catch (err) {
        if (!(err instanceof SyntaxError)) throw err;
      } finally {
        await file.close();
      }
    }
  for (const code of codes) await botStatus(pool, code, running(code));
}

export function archiveScanner(pool: pg.Pool, dir = process.env.TECHLAB_REPLAY_DIR || journalDir) {
  const observed = new Map<string, string>();
  return async function scan() {
    const root = await directory(dir);
    const seen = new Set<string>();
    const { rows } = await pool.query("SELECT source,file_stamp FROM replay_index WHERE source LIKE 'file:%'");
    const stored = new Map(rows.map((row) => [row.source, row.file_stamp]));
    if (root)
      for (const entry of await readdir(root, { withFileTypes: true })) {
        const name = entry.name;
        if (!entry.isFile() || !/\.json(\.gz)?$/i.test(name) || /-(result|diagnostic|usage)\.json/i.test(name))
          continue;
        const path = join(root, name);
        const source = 'file:' + name;
        try {
          if (dirname(await realpath(path)) !== root) continue;
          seen.add(source);
          const signature = await stamp(path);
          if (stored.get(source) === signature) continue;
          // Wait for a second stable scan before parsing a newly written file.
          if (observed.get(source) === signature) await importFile(pool, path, name, signature);
          observed.set(source, signature);
        } catch (err) {
          // A file may be renamed or still exclusively held by its writer.
          if (!['ENOENT', 'EACCES', 'EPERM', 'EBUSY'].includes((err as NodeJS.ErrnoException).code ?? '')) throw err;
          observed.delete(source);
        }
      }
    await pool.query("DELETE FROM replay_index WHERE source LIKE 'file:%' AND NOT(source=ANY($1::text[]))", [
      [...seen],
    ]);
    for (const key of observed.keys()) if (!seen.has(key)) observed.delete(key);
  };
}
