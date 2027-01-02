import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, open, readFile, readdir, realpath, unlink } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import type pg from 'pg';
import { journalDir, archiveDir } from './replay-files.ts';

type Recording = { directory: string; name: string; hash: string };
const tables = ['sessions', 'seats', 'match_events', 'match_commands', 'ai_bindings', 'rooms',
  'replay_file_frames', 'replay_index', 'ai_head', 'ai_history', 'ai_profiles'];

export async function checksum(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

export async function databaseContents(client: pg.PoolClient) {
  const hashes: Record<string, string> = {};
  for (const name of tables) {
    if (!(await client.query('SELECT to_regclass($1) AS relation', [name])).rows[0].relation) continue;
    const result = await client.query(
      "SELECT md5(string_agg(h, '' ORDER BY h)) AS hash, count(*) AS total FROM " +
      "(SELECT md5(to_jsonb(t)::text) AS h FROM " + name + " t) rows");
    hashes[name] = result.rows[0].total + ':' + result.rows[0].hash;
  }
  return hashes;
}

async function directoryPath(path: string) {
  const info = await lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error;
  });
  if (!info) return;
  if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Недопустимый каталог записей: ' + path);
  return realpath(path);
}

async function recordings(journal: string, archive: string) {
  const dirs = new Set<string>();
  const files: Recording[] = [];
  for (const path of [journal, archive]) {
    const directory = await directoryPath(resolve(path));
    if (!directory || dirs.has(directory)) continue;
    dirs.add(directory);
    for (const name of (await readdir(directory)).sort()) {
      if (!/\.json(l|\.gz)?$/i.test(name)) continue;
      const path = join(directory, name);
      if (!(await lstat(path)).isFile()) throw Error('Недопустимый файл записи: ' + path);
      files.push({ directory, name, hash: await checksum(path) });
    }
  }
  return { files, directories: [...dirs] };
}

export async function inventory(client: pg.PoolClient, journal = journalDir, archive = archiveDir) {
  const { rows: [identity] } = await client.query(
    'SELECT current_database() AS db, current_schema() AS schema, oid, inet_server_addr() AS server, inet_server_port() AS port FROM pg_database WHERE datname=current_database()');
  const contents = await databaseContents(client);
  const codes = new Set<string>();
  if (contents.rooms) {
    const { rows } = await client.query("SELECT code FROM rooms r WHERE to_jsonb(r)->>'practice_preset' IS NOT NULL OR to_jsonb(r)->>'codex_opponent'='true'");
    for (const row of rows) codes.add(row.code);
  }
  const index = contents.replay_index
    ? (await client.query<{source:string; kind:string; duplicate_of:string|null}>('SELECT source,kind,duplicate_of FROM replay_index')).rows : [];
  for (const row of index) if (row.kind === 'bots') codes.add(row.source);
  const {files, directories} = await recordings(journal, archive);
  const indexedDirectory = await directoryPath(resolve(archive));
  for (const file of files) {
    if (!/^[A-F0-9]{10}\.jsonl$/i.test(file.name)) continue;
    const handle = await open(join(file.directory, file.name), 'r');
    try {
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(65536), 0, 65536, 0);
      const first = JSON.parse(buffer.toString('utf8', 0, bytesRead).split('\n')[0]);
      if (first.localBots === true) codes.add(file.name.slice(0, 10).toUpperCase());
    } finally {
      await handle.close();
    }
  }
  const sources = new Set(codes);
  for (const row of index) {
    if ((row.kind === 'bot' || row.kind === 'codex') && !codes.has(row.source))
      throw Error('Проверьте признаки комнаты ' + row.source);
    const code = /^file:([a-f0-9]{10})-replay\.json(?:\.gz)?$/i.exec(row.source)?.[1].toUpperCase();
    if (code && codes.has(code)) {
      if (row.duplicate_of && !codes.has(row.duplicate_of)) throw Error('Конфликт архива ' + row.source);
      sources.add(row.source);
    }
  }
  for (const row of index) {
    if (codes.has(row.source) && row.kind === 'human') {
      // Conflicting ownership must be reconciled before any deletion.
      throw Error('Противоречивые признаки комнаты ' + row.source);
    }
    if (row.duplicate_of && codes.has(row.duplicate_of)) {
      if (!row.source.startsWith('file:')) throw Error('Конфликт источника ' + row.source);
      sources.add(row.source);
    }
  }
  const remove = files.filter(file => {
    const code = /^([a-f0-9]{10})(?:\.jsonl|-replay\.json(?:\.gz)?)$/i.exec(file.name)?.[1].toUpperCase();
    const source = 'file:' + file.name;
    if (code && codes.has(code)) {
      sources.add(source);
      return true;
    }
    // Only the active archive directory is represented in replay_index.
    return file.directory === indexedDirectory && sources.has(source);
  });
  return { version: 1, identity, directories, indexedDirectory: indexedDirectory ?? null, contents, codes: [...codes].sort(), sources: [...sources].sort(), files, remove };
}

export async function exclusive<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtext('techlab-human-rooms'))");
    return await work(client);
  } finally {
    client.release(true);
  }
}

async function verifyBackup(plan: Awaited<ReturnType<typeof inventory>>) {
  const dir = process.env.TECHLAB_MIGRATION_BACKUP;
  if (!dir) throw Error('Перед обновлением выполните npm run backup:rooms и задайте TECHLAB_MIGRATION_BACKUP');
  const saved = JSON.parse(await readFile(join(dir, 'verified.json'), 'utf8'));
  if (JSON.stringify(saved.plan) !== JSON.stringify(plan) || saved.dump !== await checksum(join(dir, 'rooms.dump')))
    throw Error('Копия не соответствует экземпляру или устарела');
  for (const [i, file] of plan.files.entries()) {
    if (file.hash !== await checksum(join(dir, String(i)))) throw Error('Повреждена копия ' + file.name);
  }
}

async function beginMigration(client: pg.PoolClient) {
  const plan = await inventory(client);
  const profiles = Object.keys(plan.contents).filter(name => name.startsWith('ai_'));
  if (plan.codes.length || profiles.length) await verifyBackup(plan);
  await client.query('BEGIN');
  try {
    await client.query('CREATE TABLE human_room_migration (singleton boolean PRIMARY KEY CHECK(singleton), pending jsonb NOT NULL)');
    await client.query('INSERT INTO human_room_migration VALUES(true,$1)', [JSON.stringify(plan.remove)]);
    if (plan.codes.length) {
      for (const name of ['sessions', 'seats', 'match_events', 'match_commands', 'ai_bindings', 'rooms']) {
        if (plan.contents[name]) await client.query('DELETE FROM ' + name + ' WHERE code=ANY($1::text[])', [plan.codes]);
      }
      if (plan.contents.replay_index) await client.query('DELETE FROM replay_index WHERE source=ANY($1::text[])', [plan.sources]);
    }
    for (const name of profiles) await client.query('DROP TABLE ' + name);
    await client.query('COMMIT');
    return plan.remove;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
}

export async function migrateRooms(client: pg.PoolClient) {
  const exists = (await client.query("SELECT to_regclass('human_room_migration') AS name")).rows[0].name;
  const pending: Recording[] = exists
    ? (await client.query('SELECT pending FROM human_room_migration WHERE singleton')).rows[0].pending
    : await beginMigration(client);
  for (const { directory, name, hash } of pending) {
    const allowed = await Promise.all([journalDir, archiveDir].map(directoryPath));
    if (!allowed.includes(directory) || basename(name) !== name || !/\.json(l|\.gz)?$/i.test(name))
      throw Error('Проверьте путь к записи ' + name);
    const path = join(directory, name);
    try {
      if (!(await lstat(path)).isFile() || await checksum(path) !== hash) throw Error('Запись изменилась: ' + name);
      await unlink(path);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }
  if (pending.length) await client.query("UPDATE human_room_migration SET pending='[]'");
}
