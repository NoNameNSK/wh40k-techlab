import Fastify from 'fastify';
import { registerReplayApi } from '../apps/server/replay-api.ts';
import { replayPage, replayTimeline, replayFrames } from '@techlab/protocol';
import { mkdtemp, writeFile, unlink, readFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { archiveScanner, restoreBots } from '../apps/server/replay-files.ts';
import { catalogSelection } from '../apps/server/replay-index.ts';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { randomUUID } from 'node:crypto';
import { Database } from '../apps/server/database.ts';
import { backfillRooms, indexRoom, botStatus } from '../apps/server/replay-index.ts';
import { initial, type Command } from '@techlab/protocol';

const connectionString = process.env.REPLAY_TEST_DATABASE;
const options = { skip: !connectionString };
async function setup(t: TestContext) {
  const schema = 'replay_' + randomUUID().replaceAll('-', '');
  const pool = new pg.Pool({ connectionString, options: '-c search_path=' + schema });
  await pool.query('CREATE SCHEMA ' + schema);
  t.after(async () => {
    await pool.query('DROP SCHEMA ' + schema + ' CASCADE');
    await pool.end();
  });
  return new Database(undefined, pool);
}

test('Старая комната, повторяемая миграция и конкурирующая запись', options, async (t) => {
  const db = await setup(t),
    pool = db.pool;
  await pool.query(`CREATE TABLE rooms(code text primary key,version integer,snapshot jsonb);
    CREATE TABLE match_events(code text,version integer,actor integer,label text,after jsonb,voided boolean,primary key(code,version))`);
  await pool.query("INSERT INTO rooms VALUES('old',2,$1)", [initial]);
  await pool.query("INSERT INTO match_events VALUES('old',2,1,'Шаг',$1,false)", [initial]);
  for (let i = 0; i < 2; i++) {
    await db.migrate();
    await backfillRooms(pool);
  }
  const read = async () => (await pool.query("SELECT * FROM replay_index WHERE source='old'")).rows[0];
  const first = await read();
  assert.equal(first.played, null);
  assert.deepEqual((await db.replayEvents('old'))[0].after, initial);
  assert.equal(first.version, 2);
  const old = { code: 'old', snapshot: initial, version: 2 };
  await pool.query("INSERT INTO match_events(code,version,actor,label,after,voided) VALUES('old',3,1,'Шаг',$1,false)", [
    initial,
  ]);
  await Promise.all([indexRoom(pool, { ...old, version: 3 }), indexRoom(pool, old)]);
  await indexRoom(pool, old);
  assert.equal((await read()).version, 3);
  assert.ok((await read()).played);
  assert.equal((await read()).id, first.id);
});

test('Создание, импорт, остановка, продолжение, откат и финал', options, async (t) => {
  const db = await setup(t),
    pool = db.pool;
  await db.migrate();
  const { code } = await db.create();
  const read = async (id = code) => (await pool.query('SELECT * FROM replay_index WHERE source=$1', [id])).rows[0];
  assert.equal(await read(), undefined);
  await db.join(code);
  async function send(actor: 1 | 2, action: Command['action']) {
    const { room } = await db.dispatch(
      code,
      actor,
      { version: (await db.state(code)).version, id: randomUUID(), action },
      []
    );
    assert.equal((await read()).version, room.version);
    assert.equal((await read()).summary.count, (await db.replayEvents(code)).length);
    return room;
  }
  await send(1, { type: 'request' });
  const first = await read();
  assert.equal(first.status, 'live');
  await send(1, { type: 'rollback', target: 2 });
  await send(1, { type: 'endMatch', reason: 'Проверка' });
  await botStatus(pool, code, false);
  assert.equal((await read()).status, 'stopped');
  await botStatus(pool, code, true);
  assert.equal((await read()).status, 'live');
  await send(2, { type: 'approve' });
  await botStatus(pool, code, false);
  await backfillRooms(pool);
  assert.equal((await read()).status, 'finished');
  assert.equal((await read()).id, first.id);
  await send(1, { type: 'rollback', target: 5 });
  assert.equal((await read()).status, 'live');
  const imported = await db.create(
    undefined,
    {
      action: {
        type: 'setRoster',
        armyFaction: 'Death Guard',
        roster: [
          {
            name: 'Unit',
            models: [
              {
                name: 'Model',
                count: 1,
                movement: 5,
                wounds: 1,
                oc: 1,
                footprint: { shape: 'round', diameter: 32 },
                keywords: ['Death Guard'],
              },
            ],
          },
        ],
      },
    },
    true
  );
  const row = await read(imported.code);
  assert.equal(row.kind, 'codex');
  assert.equal(row.summary.sides[1].faction, 'Death Guard');
});

test('Архивы, дубли, состояние после перезапуска и замена файла', options, async (t) => {
  const db = await setup(t),
    pool = db.pool;
  await db.migrate();
  const dir = await mkdtemp(join(tmpdir(), 'replays-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const scan = archiveScanner(pool, dir);
  const { code } = await db.create();
  await db.join(code);
  await db.dispatch(code, 1, { id: randomUUID(), version: 1, action: { type: 'request' } }, []);
  const events = await db.replayEvents(code);
  const stringify = (label: string) => JSON.stringify({ format: 1, initial, events: [{ ...events[0], label }] });
  const native = stringify(events[0].label);
  const other = stringify('Другая партия');
  const archive = join(dir, 'saved.json.gz');
  await writeFile(join(dir, code + '-replay.json'), native);
  await writeFile(join(dir, 'copy.json'), native);
  await writeFile(join(dir, code + '.jsonl'), '{"localBots":true}\n');
  await writeFile(join(dir, 'bad.json'), '{');
  await writeFile(join(dir, 'incompatible.json'), '{"format":2}');
  await writeFile(join(dir, 'a-result.json'), '{}');
  await writeFile(archive, gzipSync(other));
  await writeFile(join(dir, 'duplicate.json'), other);
  await symlink(join(dir, 'bad.json'), join(dir, 'link.json')).catch((err) => {
    if (err.code !== 'EPERM') throw err;
  });
  const list = async () => (await pool.query(catalogSelection)).rows;
  await restoreBots(pool, () => false, dir);
  await scan();
  assert.equal((await list()).length, 1);
  assert.equal((await list())[0].status, 'stopped');
  await restoreBots(pool, () => true, dir);
  await scan();
  const cards = await list();
  assert.equal(cards.length, 4);
  assert.equal(cards.filter((c) => c.status === 'unavailable').length, 2);
  assert.equal(cards.find((c) => c.source === code).status, 'live');
  assert.equal(cards.filter((c) => c.status === 'stopped').length, 1);
  await unlink(join(dir, 'duplicate.json'));
  await scan();
  const cached = (await list()).find((c) => c.status === 'stopped');
  assert.equal(cached.source, 'file:saved.json.gz');
  await writeFile(archive, gzipSync(stringify('Новая версия файла')));
  await scan();
  await scan();
  const replacement = (await list()).find((c) => c.id === cached.id);
  assert.notEqual(replacement.revision, cached.revision);
  assert.equal(
    (await pool.query('SELECT step FROM replay_file_frames WHERE id=$1', [cached.id])).rows[0].step.label,
    'Новая версия файла'
  );
  await unlink(archive);
  await writeFile(join(dir, 'bad.json'), other);
  await scan();
  await scan();
  assert.ok(!(await list()).some((c) => c.id === cached.id));
  assert.equal((await list()).find((c) => c.source === 'file:bad.json').status, 'stopped');
  assert.equal(await readFile(join(dir, code + '-replay.json'), 'utf8'), native);
});

test('Публичный HTTP, страницы, диапазоны, откат и ошибки', options, async (t) => {
  const db = await setup(t),
    pool = db.pool;
  await db.migrate();
  const app = Fastify();
  registerReplayApi(app, pool);
  t.after(() => app.close());
  const get = (url = '/api/replays', headers = {}) => app.inject({ method: 'GET', url, headers });
  assert.equal((await get()).json().items.length, 0);
  for (let i = 0; i < 22; i++) {
    const code = 'TEST' + i;
    const state = {
      ...initial,
      armyFactions: { [1 + (i % 2)]: 'Death Guard' },
      scores: { 1: { primary: i, secondary: 1, cp: 2 } },
    };
    await pool.query(
      `INSERT INTO rooms(code,version,snapshot,codex_opponent,practice_preset,codex_plan,deepseek_settings)
      VALUES($1,11,$2,$3,$4,'secret','{"apiKey":"secret"}')`,
      [code, state, i === 0, i === 1 ? 'listhammer' : null]
    );
    await pool.query(
      `INSERT INTO match_events(code,version,actor,label,after,replay_time)
      SELECT $1,n,1,'Шаг · ИИ: secret',$2,$3 FROM generate_series(2,11) n`,
      [code, state, i === 0 ? null : new Date(i < 10 ? 10000 : 30000)]
    );
  }
  await backfillRooms(pool);
  await botStatus(pool, 'TEST2', false);
  const response = await get();
  assert.doesNotMatch(response.body, /secret|TEST|frames|opening/);
  const page = replayPage.parse(response.json());
  assert.equal(page.next, 20);
  const tail = replayPage.parse((await get('/api/replays?cursor=20')).json());
  const all = [...page.items, ...tail.items];
  assert.equal(new Set(all.map((c) => c.id)).size, 22);
  assert.equal(tail.items.at(-1)?.date, null);
  assert.equal((await get('/api/replays?faction=Death%20Guard&status=stopped')).json().items.length, 1);
  assert.equal(
    (await get('/api/replays?faction=Death%20Guard&status=live&order=asc')).json().items[0].date,
    new Date(10000).toISOString()
  );
  for (const kind of ['bot', 'bots', 'human', 'codex']) {
    const c = all.find((row) => row.kind === kind)!;
    const url = '/api/replays/' + c.id;
    const meta = await get(url);
    assert.doesNotMatch(meta.body, /secret|TEST/);
    const timeline = replayTimeline.parse(meta.json());
    assert.equal(timeline.events[0].version, 2);
    assert.equal((await get(url, { 'if-none-match': meta.headers.etag })).statusCode, 304);
    const frames = url + '/frames?revision=' + c.revision + '&start=';
    assert.equal(replayFrames.parse((await get(frames + 1)).json()).frames.length, 8);
    assert.equal((await get(frames + 10)).json().frames.length, 1);
    assert.equal((await get(frames + 11)).statusCode, 416);
    assert.equal(timeline.events[9].after.scores?.[1].primary! + 1, c.sides[0].vp);
  }
  assert.equal((await pool.query('SELECT count(*)::int n FROM seats')).rows[0].n, 0);
  await db.join('TEST0');
  const { code } = await db.create();
  await db.join(code);
  await db.dispatch(code, 1, { id: randomUUID(), version: 1, action: { type: 'request' } }, []);
  const { id, revision } = (await pool.query('SELECT * FROM replay_index WHERE source=$1', [code])).rows[0];
  await db.dispatch(code, 1, { id: randomUUID(), version: 2, action: { type: 'rollback', target: 2 } }, []);
  assert.equal((await get('/api/replays/' + id + '/frames?revision=' + revision + '&start=1')).statusCode, 409);
  assert.equal((await get('/api/replays/' + id)).json().events[0].voided, true);
  assert.equal((await get('/api/replays/' + randomUUID())).statusCode, 404);
  await pool.query("UPDATE replay_index SET status='unavailable',summary=summary || $2::jsonb WHERE id=$1", [
    id,
    { reason: 'Ошибка' },
  ]);
  assert.equal((await get('/api/replays/' + id)).statusCode, 422);
});
