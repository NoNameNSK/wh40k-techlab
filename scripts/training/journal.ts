import { DatabaseSync } from 'node:sqlite';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const digest = (value: string | Buffer) => createHash('sha256').update(value).digest('hex');
export type Stage = 'collect' | 'replay' | 'fit' | 'validate' | 'tournament' | 'publish' | 'verify' | 'rejected' | 'finished' | 'failed';
export type Task = { cycle: number; stage: Stage; scenario: string; army: number; seat: number; seed: number };
export const taskId = (t: Task) => digest(JSON.stringify([t.cycle,t.stage,t.scenario,t.army,t.seat,t.seed]));
type Job = { id: string; cycle: number; stage: Stage; input: string; status: string; output: string | null; reason: string | null };
type FileKind = 'input' | 'result' | 'replay' | 'diagnostic';
export type Interruption = 'manual' | 'resources' | 'shutdown' | 'stalled' | 'engine';
export class TrainingJournal {
  db: DatabaseSync;
  private lock: DatabaseSync;
  private dir: string;

  constructor(home: string) {
    mkdirSync(home, {recursive: true});
    this.dir = resolve(home, 'objects');
    mkdirSync(this.dir, {recursive: true});
    this.checkDir();
    // SQLite releases this separate writer lock even when Windows kills the process.
    this.lock = new DatabaseSync(join(home, 'owner.sqlite'));
    try { this.lock.exec('BEGIN EXCLUSIVE'); }
    catch { this.lock.close(); throw Error('Координатор уже работает'); }
    this.db = new DatabaseSync(join(home, 'training.sqlite'));
    try {
      this.db.exec(`
        PRAGMA journal_mode=WAL;
        PRAGMA synchronous=FULL;
        CREATE TABLE IF NOT EXISTS settings(name TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS cycles(id INTEGER PRIMARY KEY, stage TEXT NOT NULL, rules TEXT NOT NULL, manifest TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, cycle INTEGER REFERENCES cycles, stage TEXT NOT NULL,
          input TEXT NOT NULL, status TEXT NOT NULL, attempts INTEGER DEFAULT 0, output TEXT, reason TEXT);
        CREATE TABLE IF NOT EXISTS objects(hash TEXT PRIMARY KEY, bytes INTEGER, kind TEXT, created INTEGER);
        CREATE TABLE IF NOT EXISTS replays(id TEXT PRIMARY KEY REFERENCES jobs, hash TEXT, removed TEXT);
        CREATE TABLE IF NOT EXISTS history(seq INTEGER PRIMARY KEY, time INTEGER, event TEXT, details TEXT);
      `);
      this.recover();
    } catch (e) { this.close(); throw e; }
  }
  close() { try { this.db.close(); } finally { this.lock.close(); } }
  transaction<T>(fn: () => T) {
    this.db.exec('BEGIN IMMEDIATE');
    try { const value = fn(); this.db.exec('COMMIT'); return value; }
    catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  log(event: string, details: unknown) {
    this.db.prepare('INSERT INTO history(time,event,details) VALUES(?,?,?)').run(Date.now(), event, JSON.stringify(details));
  }
  get<T>(name: string, fallback: T): T {
    const row = this.db.prepare('SELECT value FROM settings WHERE name=?').get(name);
    return row ? JSON.parse(String(row.value)) : fallback;
  }
  set(name: string, value: unknown) {
    this.db.prepare('INSERT OR REPLACE INTO settings VALUES(?,?)').run(name, JSON.stringify(value));
  }
  private checkDir() {
    const info = lstatSync(this.dir);
    if (!info.isDirectory() || info.isSymbolicLink()) throw Error('Недопустимый каталог данных');
  }
  private path(hash: string) {
    this.checkDir();
    if (!/^[a-f0-9]{64}$/.test(hash)) throw Error('Недопустимый ключ объекта');
    const path = join(this.dir, hash);
    if (existsSync(path) && !lstatSync(path).isFile()) throw Error('Недопустимый файл объекта');
    return path;
  }
  read(hash: string) {
    const bytes = readFileSync(this.path(hash));
    if (digest(bytes) !== hash) throw Error('Повреждён объект ' + hash);
    return bytes;
  }
  save(data: Buffer | string, kind: FileKind) {
    const bytes = Buffer.from(data);
    const hash = digest(bytes), path = this.path(hash);
    if (!existsSync(path)) {
      const tmp = join(this.dir, randomUUID() + '.tmp');
      writeFileSync(tmp, bytes, {flag:'wx', flush:true});
      renameSync(tmp, path);
    }
    this.read(hash);
    this.db.prepare('INSERT OR IGNORE INTO objects VALUES(?,?,?,?)').run(hash,bytes.length,kind,Date.now());
    return hash;
  }
  schedule(rules: string, manifest: unknown, tasks: Task[]) {
    if (!tasks.length || tasks.some(t => t.cycle !== tasks[0].cycle)) throw Error('Ошибочное расписание');
    const cycle = tasks[0].cycle;
    const hash = this.save(JSON.stringify(manifest), 'input');
    return this.transaction(() => {
      const existing = this.db.prepare('SELECT * FROM cycles WHERE id=?').get(cycle);
      if (existing && (existing.rules !== rules || existing.manifest !== hash)) throw Error('Изменились входы цикла');
      this.db.prepare('INSERT OR IGNORE INTO cycles VALUES(?,?,?,?)').run(cycle,tasks[0].stage,rules,hash);
      const ids = new Set<string>();
      for (const t of tasks) {
        const id = taskId(t);
        if (ids.has(id)) throw Error('Повтор задания');
        ids.add(id);
        this.db.prepare("INSERT OR IGNORE INTO jobs(id,cycle,stage,input,status) VALUES(?,?,?,?,'pending')")
          .run(id, cycle,t.stage, JSON.stringify(t));
      }
      if (this.jobs(cycle).length !== ids.size) throw Error('Изменилось расписание');
    });
  }
  jobs(cycle: number) {
    return this.db.prepare('SELECT * FROM jobs WHERE cycle=? ORDER BY rowid').all(cycle) as unknown as Job[];
  }
  stage(cycle: number, stage: Stage) {
    const r = this.db.prepare("UPDATE cycles SET stage=? WHERE id=? AND stage NOT IN ('failed','finished','rejected')").run(stage,cycle);
    if (!r.changes) throw Error('Цикл завершён');
  }
  claim(cycle: number, rules: string) {
    if (this.get('manual',false) || this.get('paused', '')) return;
    const current = this.db.prepare('SELECT * FROM cycles WHERE id=?').get(cycle);
    if (!current || current.rules !== rules) throw Error('Версия правил изменилась');
    const job = this.jobs(cycle).find(t => t.status === 'pending' && t.stage === current.stage);
    if (!job) return;
    this.db.prepare("UPDATE jobs SET status='running', attempts=attempts+1 WHERE id=?").run(job.id);
    return { id:job.id, task: JSON.parse(job.input) as Task, manifest: JSON.parse(this.read(String(current.manifest)).toString()) };
  }
  finish(id: string, result: unknown, replay?: Buffer) {
    const output = this.save(JSON.stringify(result), 'result');
    const archive = replay && this.save(replay, 'replay');
    this.transaction(() => {
      const r = this.db.prepare("UPDATE jobs SET output=?,status='complete',reason=NULL WHERE id=? AND status='running'").run(output,id);
      if (!r.changes) throw Error('Задание не активно');
      if (archive) this.db.prepare('INSERT INTO replays(id,hash) VALUES(?,?)').run(id,archive);
      this.log('complete',{id,output,archive});
    });
  }
  interrupt(id: string, reason: Interruption) {
    const failed = reason === 'stalled' || reason === 'engine';
    this.transaction(() => {
      const r = this.db.prepare("UPDATE jobs SET status=?,reason=? WHERE id=? AND status='running'")
        .run(failed ? 'failed' : 'pending',reason,id);
      if (!r.changes) return;
      if (failed) this.db.prepare("UPDATE cycles SET stage='failed' WHERE id=(SELECT cycle FROM jobs WHERE id=?)").run(id);
      this.log('interrupted',{id,reason});
    });
  }
  private recover() {
    for (const {manifest} of this.db.prepare("SELECT manifest FROM cycles WHERE stage NOT IN ('finished','rejected','failed')").all()) {
      this.read(String(manifest));
    }
    for (const {output} of this.db.prepare('SELECT output FROM jobs WHERE output IS NOT NULL').all()) this.read(String(output));
    for (const {id} of this.db.prepare("SELECT id FROM jobs WHERE status='running'").all()) this.interrupt(String(id),'shutdown');
  }
  clean(quota = 40 * 1024 ** 3) {
    const size = () => Number(this.db.prepare("SELECT coalesce(sum(bytes),0) AS n FROM objects WHERE kind IN ('replay','diagnostic')").get()!.n);
    let used = size();
    if (used <= quota) return {used, full:used >= quota};
    const rows = this.db.prepare(`SELECT hash,bytes,kind FROM objects o WHERE kind IN ('replay','diagnostic') AND NOT EXISTS (
      SELECT 1 FROM replays r JOIN jobs j ON r.id=j.id JOIN cycles c ON j.cycle=c.id
      WHERE r.hash=o.hash AND c.stage != 'rejected') ORDER BY created`).all();
    for (const row of rows) {
      if (used <= quota) break;
      const hash = String(row.hash), path = this.path(hash);
      this.transaction(() => {
        this.db.prepare("UPDATE replays SET hash=NULL,removed='quota' WHERE hash=?").run(hash);
        this.log('cleanup',{hash,bytes:row.bytes,kind:row.kind});
      });
      if (existsSync(path)) unlinkSync(path);
      this.db.prepare('DELETE FROM objects WHERE hash=?').run(hash);
      used -= Number(row.bytes);
    }
    return {used, full:used >= quota};
  }
}
