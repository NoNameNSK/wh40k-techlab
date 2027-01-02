import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import pg from 'pg';
import { checksum, databaseContents, exclusive, inventory } from '../apps/server/room-migration.ts';

const target = process.env.TECHLAB_MIGRATION_BACKUP;
if (!target || !process.env.DATABASE_URL) throw Error('Задайте DATABASE_URL и TECHLAB_MIGRATION_BACKUP');
const directory = resolve(target);
const connection = new URL(process.env.DATABASE_URL);
const pool = new pg.Pool({ connectionString: connection.href });
const temporary = 'restore_' + randomUUID().replaceAll('-', '');
const env = { ...process.env, PGHOST: connection.hostname, PGPORT: connection.port || '5432',
  PGUSER: decodeURIComponent(connection.username), PGPASSWORD: decodeURIComponent(connection.password) };
process.umask(0o077);
try {
  await exclusive(pool, async client => {
    const plan = await inventory(client);
    console.log('Комнаты для удаления', plan.codes, 'файлов', plan.remove.length);
    if (process.argv.includes('--preview')) return;
    if (plan.directories.some(path => directory === path || directory.startsWith(path + sep)))
      throw Error('Укажите каталог копии вне записей');
    await mkdir(directory, { mode: 0o700 });
    const dump = join(directory, 'rooms.dump');
    execFileSync('pg_dump', ['-Fc', '-f', dump, '-d', plan.identity.db], { env });
    for (const [i, file] of plan.files.entries()) {
      const dest = join(directory, String(i));
      await copyFile(join(file.directory, file.name), dest);
      if (await checksum(dest) !== file.hash) throw Error('Запись изменилась: ' + file.name);
    }
    await client.query('CREATE DATABASE ' + temporary);
    try {
      execFileSync('pg_restore', ['--exit-on-error', '--no-owner', '--no-privileges', '-d', temporary, dump], { env });
      connection.pathname = '/' + temporary;
      const restored = new pg.Pool({ connectionString: connection.href });
      try {
        const copy = await exclusive(restored, databaseContents);
        if (JSON.stringify(copy) !== JSON.stringify(plan.contents)) throw Error('Содержимое восстановленной базы отличается');
      } finally {
        await restored.end();
      }
    } finally {
      await client.query('DROP DATABASE ' + temporary);
    }
    await writeFile(join(directory, 'verified.json'), JSON.stringify({ plan, dump: await checksum(dump) }));
    console.log('Копия проверена', directory);
  });
} finally {
  await pool.end();
}
