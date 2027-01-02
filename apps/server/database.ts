import { exclusive, migrateRooms } from './room-migration.ts';
import pg from 'pg';
import { indexRoom, replayMigration } from './replay-index.ts';
import { publicStep } from './replay-view.ts';
import { createHash, randomBytes } from 'node:crypto';
import { initial, type Command, type Layout, type MatchEvent, type MissionPack,
  type Room, type RoomEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { MatchError } from './match.ts';
import { withCurrentTerrain } from './configuration.ts';
import { isRedoEvent, isRollbackEvent } from '@techlab/protocol';
import type { MissionAward } from './mission-scoring.ts';
import { executeCommandStep, scoreChanges, type HistoricalSnapshot } from './command-step.ts';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
type Row = { code: string; version: number; snapshot: Snapshot };
type Client = pg.PoolClient;
const parallelSetupActions = new Set<Command['action']['type']>([
  'chooseDisposition', 'chooseMissions', 'declareFormation', 'readyForFirstTurn', 'setRosterDetachments',
]);


export class Database {
  readonly pool:pg.Pool;

  private readonly withMovementTraits: (snapshot: Snapshot) => Snapshot;

  constructor(withMovementTraits: (snapshot: Snapshot) => Snapshot = snapshot => snapshot, pool?:pg.Pool) {
    this.pool=pool??new pg.Pool({
      connectionString: process.env.DATABASE_URL ?? 'postgres://techlab:techlab@127.0.0.1:55432/techlab',
    });
    this.withMovementTraits = withMovementTraits;
  }

  async migrate() {
    await exclusive(this.pool, async client => {
      await migrateRooms(client);
      await client.query(`
      CREATE TABLE IF NOT EXISTS rooms (
        code text PRIMARY KEY, version integer NOT NULL DEFAULT 0, snapshot jsonb NOT NULL
      );
      CREATE TABLE IF NOT EXISTS seats (
        code text REFERENCES rooms, seat integer NOT NULL, recovery text UNIQUE NOT NULL,
        PRIMARY KEY (code, seat)
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token text PRIMARY KEY, code text NOT NULL, seat integer NOT NULL,
        FOREIGN KEY (code, seat) REFERENCES seats(code, seat)
      );
      CREATE TABLE IF NOT EXISTS match_events (
        code text REFERENCES rooms, version integer NOT NULL, actor integer NOT NULL,
        label text NOT NULL, after jsonb NOT NULL, voided boolean NOT NULL DEFAULT false,
        PRIMARY KEY (code, version)
      );
      CREATE TABLE IF NOT EXISTS match_commands (
        code text REFERENCES rooms, seat integer NOT NULL, id uuid NOT NULL, result jsonb NOT NULL,
        PRIMARY KEY (code, seat, id)
      );
      ALTER TABLE match_events ADD COLUMN IF NOT EXISTS before_state jsonb;
      ALTER TABLE match_events ADD COLUMN IF NOT EXISTS prior_voided integer[];
      ALTER TABLE match_events ADD COLUMN IF NOT EXISTS action_type text;
      ALTER TABLE match_events ADD COLUMN IF NOT EXISTS mission_awards jsonb;
    `);
      await client.query(replayMigration);
    });
  }

  private async transaction<T>(operation: (client: Client) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const value = await operation(client);
      await client.query('COMMIT');
      return value;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }

  private async issueSession(client: Client, code: string, seat: Seat) {
    const token = secret();
    await client.query('INSERT INTO sessions VALUES ($1,$2,$3)', [digest(token), code, seat]);
    return token;
  }

  private async addSeat(client: Client, code: string, seat: Seat) {
    const recovery = secret();
    await client.query('INSERT INTO seats VALUES ($1,$2,$3)', [code, seat, digest(recovery)]);
    return { code, seat, recovery, token: await this.issueSession(client, code, seat) };
  }

  async create() {
    return this.transaction(async client => {
      const code = randomBytes(5).toString('hex').toUpperCase();
      await client.query('INSERT INTO rooms(code,version,snapshot) VALUES ($1,0,$2)', [code, initial]);
      return this.addSeat(client, code, 1);
    });
  }

  async join(code: string) {
    return this.transaction(async client => {
      const row = await this.lock(client, code);
      const result = await client.query('SELECT 1 FROM seats WHERE code=$1 AND seat=2', [code]);
      if (result.rowCount) throw new MatchError('Оба места уже заняты');
      const session = await this.addSeat(client, code, 2);
      await client.query('UPDATE rooms SET version=$2 WHERE code=$1', [code, row.version + 1]);
      return session;
    });
  }

  async recover(recovery: string) {
    return this.transaction(async client => {
      const { rows: [row] } = await client.query<{code: string; seat: Seat}>(
        'SELECT code,seat FROM seats WHERE recovery=$1', [digest(recovery)],
      );
      if (!row) throw new MatchError('Ссылка восстановления недействительна', 404);
      return { ...row, token: await this.issueSession(client, row.code, row.seat) };
    });
  }

  async authenticate(code: string, token: string): Promise<Seat> {
    const { rows: [row] } = await this.pool.query<{seat: Seat}>(
      'SELECT seat FROM sessions WHERE code=$1 AND token=$2', [code, digest(token)],
    );
    if (!row) throw new MatchError('Требуется сессия игрока', 401);
    return row.seat;
  }

  private async lock(client: Client, code: string): Promise<Row> {
    const { rows: [row] } = await client.query<Row>('SELECT * FROM rooms WHERE code=$1 FOR UPDATE', [code]);
    if (!row) throw new MatchError('Комната не найдена', 404);
    return row;
  }

  private async projection(client: Client, row: Row): Promise<Room> {
    const { rows } = await client.query<RoomEvent & { round: number; previous: Snapshot['scores']; scores: Snapshot['scores'];
      primary_correction: Record<string, number> | null; mission_awards: MissionAward[] | null }>(
      `SELECT version,actor,label,voided,mission_awards,action_type AS "actionType",
        COALESCE((before_state->>'round')::int, (after->>'round')::int) AS round,
        before_state->'scores' AS previous, after->'scores' AS scores,
        CASE WHEN action_type='correctPrimaryHistory' THEN (
          SELECT jsonb_object_agg(r.key, (r.value->>'primary')::int -
            COALESCE((before_state->'scoringByRound'->(actor::text)->r.key->>'primary')::int, 0))
          FROM jsonb_each(after->'scoringByRound'->(actor::text)) AS r
          WHERE r.value ? 'primary'
        ) END AS primary_correction
        FROM match_events WHERE code=$1 ORDER BY version`, [row.code],
    );
    const events = rows.map(({ round, previous, scores, primary_correction, mission_awards, ...event }) => ({
      ...event, vp: primary_correction ? Object.entries(primary_correction).filter(([, delta]) => delta !== 0)
        .map(([scoringRound, delta]) => ({ player: event.actor, category: 'primary' as const, round: Number(scoringRound), delta })) :
        isRedoEvent(event.label) ? undefined : scoreChanges(round, previous, scores, mission_awards ?? []),
    }));
    const { rows: [count] } = await client.query<{ total: number }>(
      'SELECT count(*)::int AS total FROM seats WHERE code=$1', [row.code],
    );
    return { code: row.code, version: row.version, snapshot: row.snapshot, seats: count.total, events };
  }

  async state(code: string) {
    return this.transaction(async client => this.projection(client, await this.lock(client, code)));
  }

  async replayEvents(code: string) {
    const { rows } = await this.pool.query<MatchEvent>(
      'SELECT version,actor,label,after,voided FROM match_events WHERE code=$1 ORDER BY version', [code],
    );
    return rows;
  }

  async turnStartingState(code: string, round: number, active: Seat, version: number, client: Pick<Client, 'query'> = this.pool): Promise<Snapshot | undefined> {
    const { rows: [row] } = await client.query<{ after: Snapshot }>(
      `SELECT after FROM match_events WHERE code=$1 AND NOT voided AND after->>'round'=$2
       AND after->>'active'=$3 AND after->>'phase'='0' AND NOT (after ? 'preBattle') AND version<=$4 ORDER BY version LIMIT 1`,
      [code, String(round), String(active), version],
    );
    return row?.after;
  }

  async dispatch(code: string, actor: Seat, command: Command, layouts: Layout[], missionPack?: MissionPack) {
    return this.transaction(async client => {
      const row = await this.lock(client, code);
      const { rows: [prior] } = await client.query<{result: { version: number }}>(
        'SELECT result FROM match_commands WHERE code=$1 AND seat=$2 AND id=$3', [code, actor, command.id],
      );
      if (prior) return { ...prior.result, duplicate: true, room: await this.projection(client, row) };
      const room = await this.projection(client, row);
      if (command.version !== row.version) {
        const pending = row.snapshot.pending;
        const lastEvent = room.events.at(-1);
        const precedingOpponentAction = command.version === row.version - 1 &&
          lastEvent?.version === row.version && lastEvent.actor !== actor && !lastEvent.voided;
        const sameTransition = command.action.type === 'approve'
          && precedingOpponentAction
          && pending?.type === 'transition'
          && pending.reaction === null
          && pending.approvals.length === 1
          && pending.approvals[0] !== actor
          && lastEvent?.label === 'Подтверждено одним игроком';
        let sameSetupStep = false;
        if (precedingOpponentAction && parallelSetupActions.has(command.action.type)) {
          const { rows: [event] } = await client.query<{ action_type: string | null }>(
            'SELECT action_type FROM match_events WHERE code=$1 AND version=$2', [code, row.version],
          );
          sameSetupStep = event?.action_type === command.action.type;
        }
        let sameScoreEdits = false;
        if (['adjustMissionVP', 'adjustCP'].includes(command.action.type) && command.version < row.version) {
          const { rows: [status] } = await client.query<{ other_action: boolean }>(
            'SELECT EXISTS (SELECT 1 FROM match_events WHERE code=$1 AND version>$2 AND (action_type IS NULL OR action_type NOT IN ($3, $4))) AS other_action',
            [code, command.version, 'adjustMissionVP', 'adjustCP'],
          );
          sameScoreEdits = !status.other_action;
        }
        if (!sameTransition && !sameSetupStep && !sameScoreEdits) {
          throw new MatchError('Состояние изменилось. Проверьте обновление и повторите действие');
        }
      }
      if (room.seats !== 2) throw new MatchError('Ожидаем второго игрока');
      const currentTerrain = (snapshot: Snapshot) => withCurrentTerrain(snapshot, layouts.find(layout => layout.id === snapshot.layout?.id));
      let current = currentTerrain(row.snapshot);
      let action = command.action;
      const redo = action.type === 'redoRollback' ? room.events.at(-1) : undefined;
      if (action.type === 'redoRollback') {
        if (!redo || redo.voided || redo.version !== row.version || !isRollbackEvent(redo.label)) {
          throw new MatchError('Повтор доступен сразу после отката, пока не сделано новое действие');
        }
        action = { type: 'rollback', target: redo.version };
      }
      const { before, result, awards } = await executeCommandStep({
        snapshot: current, actor, action, layouts, missionPack, events: room.events,
        withMovementTraits: this.withMovementTraits,
        turnStart: (round, seat) => this.turnStartingState(code, round, seat, row.version, client),
        historicalSnapshots: async versions => new Map((await client.query<HistoricalSnapshot>(
          'SELECT version,after,before_state FROM match_events WHERE code=$1 AND NOT voided AND version=ANY($2::int[])',
          [code, versions])).rows.map(event => [event.version, event])),
      });
      current = before;
      const { voidFrom } = result;
      const label = redo ? 'Игрок ' + actor + ' · отменил откат №' + redo.version :
        result.label;
      let state = result.state;
      let priorVoided: number[] | null = null;
      const version = row.version + 1;
      if (voidFrom !== undefined) {
        priorVoided = room.events.filter(event => event.voided).map(event => event.version);
        const { rows: [target] } = await client.query<{ before_state: Snapshot | null }>(
          'SELECT before_state FROM match_events WHERE code=$1 AND version=$2', [code, voidFrom],
        );
        const { rows: [firstRollback] } = await client.query<{ prior_voided: number[] }>(
          'SELECT prior_voided FROM match_events WHERE code=$1 AND version >= $2 AND prior_voided IS NOT NULL ORDER BY version LIMIT 1',
          [code, voidFrom],
        );
        if (target.before_state) state = target.before_state;
        else {
          const { rows: [previous] } = await client.query<{ after: Snapshot }>(
            'SELECT after FROM match_events WHERE code=$1 AND version < $2 AND NOT voided ORDER BY version DESC LIMIT 1',
            [code, voidFrom],
          );
          state = previous?.after ?? initial;
        }
        state = currentTerrain(state);
        await client.query('UPDATE match_events SET voided=(version >= $2 OR version=ANY($3::int[])) WHERE code=$1',
          [code, voidFrom, firstRollback?.prior_voided ?? priorVoided]);
      }
      await client.query('INSERT INTO match_events(code,version,actor,label,after,before_state,prior_voided,action_type,mission_awards,replay_step) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)',
        [code, version, actor, label, state, current, priorVoided, command.action.type, awards.length ? JSON.stringify(awards) : null,
          publicStep({ version, actor, label, after:state, voided:false })]);
      await client.query('UPDATE rooms SET version=$2,snapshot=$3 WHERE code=$1', [code, version, state]);
      await client.query('INSERT INTO match_commands VALUES ($1,$2,$3,$4)', [code, actor, command.id, { version }]);
      const next = { code, version, snapshot: state };
      await indexRoom(client, next);
      const published = voidFrom === undefined
        ? { code, version, snapshot: state, seats: room.seats,
          events: [...room.events, { version, actor, label, voided: false, actionType: command.action.type,
            vp: scoreChanges(current.round, current.scores, state.scores, awards) }] }
        : await this.projection(client, next);
      return { version, duplicate: false, room: published };
    });
  }
}
