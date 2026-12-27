import pg from 'pg';
import { indexRoom, replayMigration } from './replay-index.ts';
import { publicStep } from './replay-view.ts';
import { AiRegistry } from './ai-registry.ts';
import { createHash, randomBytes } from 'node:crypto';
import { initial, manualStratagemAllowsOffBoard, manualStratagemCards, manualStratagemTargets, manualStratagemUsageIssue, phases, type Command, type Layout, type MatchEvent, type MissionPack, type PracticeRosterKey,
  type Room, type RoomEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction, MatchError } from './match.ts';
import { withCurrentTerrain } from './configuration.ts';
import { isRedoEvent, isRollbackEvent } from '@techlab/protocol';
import { enrichGdcRoster, enrichRegisteredRoster, shadowAssignmentRoster } from './roster.ts';
import { armyReference, detachmentSelection, gscDetachmentIssue } from './army-reference.ts';
import { awardMissionsAtTransition, type MissionAward } from './mission-scoring.ts';
import { withMissionScoring } from './mission-scoring-hook.ts';

const digest = (token: string) => createHash('sha256').update(token).digest('hex');
const secret = () => randomBytes(32).toString('base64url');
type Row = { code: string; version: number; snapshot: Snapshot; practice_preset: PracticeRosterKey | null; attack_review: number | null;
  codex_opponent: boolean; model_provider: 'deepseek' | null; codex_tactics: string | null; codex_plan: string | null;
  deepseek_settings: Room['deepSeek'] | null };
type Client = pg.PoolClient;
const parallelSetupActions = new Set<Command['action']['type']>([
  'chooseDisposition', 'chooseMissions', 'declareFormation', 'readyForFirstTurn', 'setRosterDetachments',
]);

function scoreChanges(round: number, before: Snapshot['scores'], after: Snapshot['scores'], awards: MissionAward[] = []): RoomEvent['vp'] {
  const changes = ([1, 2] as const).flatMap(player => (['primary', 'secondary'] as const).flatMap(category => {
    const delta = (after?.[player]?.[category] ?? 0) - (before?.[player]?.[category] ?? 0) -
      awards.filter(award => award.player === player && award.category === category).reduce((sum, award) => sum + award.delta, 0);
    return delta ? [{ player, category, round, delta }] : [];
  }));
  return awards.length || changes.length ? [...awards, ...changes] : undefined;
}

export class Database {
  readonly pool:pg.Pool;
  readonly registry:AiRegistry;

  private readonly withMovementTraits: (snapshot: Snapshot) => Snapshot;

  constructor(withMovementTraits: (snapshot: Snapshot) => Snapshot = snapshot => snapshot, pool?:pg.Pool) {
    this.pool=pool??new pg.Pool({
      connectionString: process.env.DATABASE_URL ?? 'postgres://techlab:techlab@127.0.0.1:55432/techlab',
    });
    this.registry=new AiRegistry(this.pool);
    this.withMovementTraits = withMovementTraits;
  }

  async migrate(rules?:string) {
    await this.pool.query(`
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
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS practice_preset text;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS attack_review integer;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS codex_opponent boolean NOT NULL DEFAULT false;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS model_provider text;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS deepseek_settings jsonb;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS codex_tactics text;
      ALTER TABLE rooms ADD COLUMN IF NOT EXISTS codex_plan text;
    `);
    await this.pool.query(replayMigration);
    await this.registry.migrate(rules);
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

  async create(practicePreset?: PracticeRosterKey, imported?: {
    action: Extract<Command['action'], { type: 'setRoster' }>; source?: NonNullable<Snapshot['botRosterSource']>;
  }, codexOpponent = false, codexTactics?: string, modelProvider?: 'deepseek', deepSeek?: Room['deepSeek']) {
    return this.transaction(async client => {
      const code = randomBytes(5).toString('hex').toUpperCase();
      const roster = imported && applyAction(initial, [], 2, { ...imported.action,
        roster: await enrichGdcRoster(imported.action.roster, true) });
      const state = roster ? imported?.source ? { ...roster.state, botRosterSource: imported.source } : roster.state : initial;
      await client.query('INSERT INTO rooms(code,version,snapshot,practice_preset,codex_opponent,codex_tactics,model_provider,deepseek_settings) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)',
        [code, roster ? 1 : 0, state, practicePreset ?? null, codexOpponent, codexOpponent ? codexTactics || null : null, modelProvider ?? null, deepSeek ?? null]);
      if(practicePreset && !codexOpponent) await this.registry.bind(client,code);
      if (roster) await client.query(
        'INSERT INTO match_events(code,version,actor,label,after,before_state,action_type) VALUES ($1,1,2,$2,$3,$4,$5)',
        [code, imported?.source ? 'ИИ · ростер с Listhammer · ' + imported.source.faction + ' · ' + imported.source.date : 'Codex · выбранный ростер', state, initial, 'setRoster']);
      if (roster) await indexRoom(client, { code, version:1, snapshot:state, practice_preset:practicePreset, codex_opponent:codexOpponent });
      if (practicePreset || codexOpponent) await client.query('INSERT INTO seats VALUES ($1,2,$2)', [code, digest(secret())]);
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
    const { practice_preset, attack_review, codex_opponent, codex_tactics, codex_plan, model_provider, deepseek_settings, ...data } = row;
    return { ...data, seats: count.total, events, practice: practice_preset ?? undefined, attackReview: attack_review ?? undefined,
      codexOpponent: codex_opponent ? true : undefined,
      modelProvider: model_provider ?? undefined,
      deepSeek: deepseek_settings ?? undefined,
      codexTactics: codex_tactics ? { text: codex_tactics, version: digest(codex_tactics).slice(0, 12) } : undefined,
      codexPlan: codex_plan ?? undefined };
  }

  async state(code: string) {
    return this.transaction(async client => this.projection(client, await this.lock(client, code)));
  }

  async configureDeepSeek(code: string, model: NonNullable<Room['deepSeek']>['model'], provideKey: boolean) {
    return this.transaction(async client => {
      const row = await this.lock(client, code);
      if (row.model_provider !== 'deepseek' || row.snapshot.finished) throw new MatchError('Партия с DeepSeek недоступна');
      const deepSeek = { model, ownKey: provideKey || !!row.deepseek_settings?.ownKey };
      await client.query('UPDATE rooms SET deepseek_settings=$2, version=version+1 WHERE code=$1', [code, deepSeek]);
      return this.projection(client, { ...row, version: row.version + 1, deepseek_settings: deepSeek });
    });
  }

  async acknowledgeAttackReview(code: string, actor: Seat, review: number) {
    if (actor !== 1) return;
    return this.transaction(async client => {
      const row = await this.lock(client, code);
      if (!row.practice_preset || row.attack_review !== review) return;
      await client.query('UPDATE rooms SET attack_review=NULL WHERE code=$1', [code]);
      return this.projection(client, { ...row, attack_review: null });
    });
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

  async dispatch(code: string, actor: Seat, command: Command, layouts: Layout[], missionPack?: MissionPack, agentReason?: string, agentPlan?: string, exactVersion = false, expectedPolicy?:string) {
    return this.transaction(async client => {
      if(expectedPolicy) await this.registry.guard(client,code,expectedPolicy);
      const row = await this.lock(client, code);
      const { rows: [prior] } = await client.query<{result: { version: number }}>(
        'SELECT result FROM match_commands WHERE code=$1 AND seat=$2 AND id=$3', [code, actor, command.id],
      );
      if (prior) return { ...prior.result, duplicate: true, room: await this.projection(client, row) };
      if (actor === 2 && (row.practice_preset || row.codex_opponent) && row.attack_review !== null) {
        throw new MatchError('Ожидается просмотр результата атаки');
      }
      const room = await this.projection(client, row);
      if (command.version !== row.version) {
        if (exactVersion) throw new MatchError('Версия комнаты изменилась. Обновите состояние.', 409);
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
      if (action.type === 'recordManualStratagem') {
        const { name, cost } = action;
        const reference = await armyReference(current.armies?.[actor], current.rosterDetachments?.[actor], current.armyFactions?.[actor]);
        const card = manualStratagemCards(reference, current, actor).find(card => card.name === name && card.cost === cost);
        if (!card) {
          throw new MatchError('Выберите стратагему текущей фазы и её стоимость из каталога вашего ростера');
        }
        const allowOffBoard = manualStratagemAllowsOffBoard(card);
        const candidates = manualStratagemTargets(current, actor, name, allowOffBoard);
        const issue = manualStratagemUsageIssue(current, actor, card,
          action.units.map(id => candidates.has(id) ? id : id.split('-').slice(0, 2).join('-')));
        if (issue) throw new MatchError(issue);
        action = { ...action, allowOffBoard: allowOffBoard ? true : undefined };
      }
      const checkGsc = async (seat: Seat, pointLimit?: number, dispositions?: readonly string[]) => {
        const issue = await gscDetachmentIssue(current.armies?.[seat], current.rosterDetachments?.[seat],
          current.armyFactions?.[seat], pointLimit, dispositions ?? current.armyDispositions?.[seat]);
        if (issue) throw new MatchError(issue);
      };
      const knownLimit = current.setup?.formations?.[1]?.pointLimit ?? current.setup?.formations?.[2]?.pointLimit ??
        current.setup?.privateFormations?.[1]?.pointLimit ?? current.setup?.privateFormations?.[2]?.pointLimit ??
        (/incursion/i.test(current.missions?.pack.name ?? '') ? 1000 : undefined);
      if (action.type === 'setRoster') {
        action = { ...action, roster: await enrichRegisteredRoster(action.roster) };
        const issue = await gscDetachmentIssue(action.roster, action.detachments, action.armyFaction, knownLimit, action.dispositions);
        if (issue) throw new MatchError(issue);
      }
      if (action.type === 'chooseDisposition' && !current.firstPlayer) await checkGsc(actor, knownLimit, [action.disposition]);
      if (action.type === 'setRosterDetachments' && !current.firstPlayer) {
        const issue = await gscDetachmentIssue(current.armies?.[actor], action.detachments, current.armyFactions?.[actor],
          knownLimit, current.armyDispositions?.[actor]);
        if (issue) throw new MatchError(issue);
        const selection = await detachmentSelection(current.armies?.[actor], action.detachments, current.armyFactions?.[actor]);
        if (!selection.ready) {
          if (selection.unavailable) throw new MatchError('Каталог детачментов временно недоступен');
          if (selection.conflicts?.length) throw new MatchError('Повторяются уникальные теги детачментов: ' + selection.conflicts.join('; '));
          throw new MatchError(selection.invalid.length ?
            'Детачменты не найдены в каталоге фракции: ' + selection.invalid.join(', ') :
            'Выберите хотя бы один детачмент из каталога фракции');
        }
        action = { ...action, detachments: selection.selected };
      }
      if (action.type === 'readyForFirstTurn' && !current.firstPlayer && current.armies?.[1]?.length && current.armies?.[2]?.length) {
        await Promise.all(([1, 2] as const).map(seat => checkGsc(seat, knownLimit)));
        const checks = await Promise.all(([1, 2] as const).map(seat =>
          detachmentSelection(current.armies?.[seat], current.rosterDetachments?.[seat], current.armyFactions?.[seat])));
        if (checks.some(check => check.unavailable)) throw new MatchError('Каталог детачментов временно недоступен');
        if (checks.some(check => !check.ready)) throw new MatchError('До первого хода обе армии должны выбрать детачменты из каталога');
        current = { ...current, rosterDetachments: { 1: checks[0].selected, 2: checks[1].selected } };
      }
      const formationRosters: NonNullable<Snapshot['armies']> = {};
      if (action.type === 'declareFormation' && current.armies?.[actor]) {
        const format = action.formation.pointLimit ?? knownLimit;
        await checkGsc(actor, format);
        const opponent: Seat = actor === 1 ? 2 : 1;
        if (current.setup?.privateFormations?.[opponent]) await checkGsc(opponent, format);
        current = { ...current, armies: { ...current.armies, [actor]: await enrichGdcRoster(current.armies[actor]) } };
        for (const seat of [1, 2] as const) {
          const choices = (seat === actor ? action.formation : current.setup?.privateFormations?.[seat])?.shadowAssignments;
          const roster = current.armies?.[seat];
          if (choices?.length && roster) formationRosters[seat] = await shadowAssignmentRoster(roster, choices, current.rosterDetachments?.[seat] ?? []);
        }
      }
      const awardsByWindow = new Map<string, MissionAward[]>();
      const closingTurn = current.phase === phases.length - 1 && current.pending?.type === 'transition' &&
        !current.pending.reaction && !current.pending.missionsSettled && (action.type === 'approve' || action.type === 'settleTurnMissions');
      const needsKillHistory = action.type === 'scoreSecondary' && ['no-prisoners', 'overwhelming-force'].includes(action.card);
      const opening = closingTurn || needsKillHistory ? await this.turnStartingState(code, current.round, current.active, row.version, client) : undefined;
      const previousRound = current.round - Number(current.firstPlayer === current.active);
      const previousOpening = closingTurn && current.round >= 2 ?
        await this.turnStartingState(code, previousRound, current.active === 1 ? 2 : 1, row.version, client) : undefined;
      // Legacy Secure Asset and Vanguard bot actions identify the selected
      // unit/area in a generated event label. Recover their actual before/after
      // snapshots; never credit a replacement or an action in the wrong phase.
      const legacyPrimary = current.missions?.players?.[current.active]?.primary;
      const legacyVersions = closingTurn && (legacyPrimary === 'Secure Asset' || legacyPrimary === 'Vanguard Operation')
        ? room.events.filter(event => !event.voided && event.actor === current.active && event.actionType === 'setUnitAction' &&
            (legacyPrimary === 'Secure Asset'
              ? event.label.includes(' · Экшен · ИИ: Secure Asset · цель ') &&
                event.label.endsWith(' · ход ' + current.round + ':' + current.active)
              : event.label.includes(' · Экшен · ИИ: Vanguard Operation · unit ') &&
                event.label.endsWith(' · turn ' + current.round + ':' + current.active))).map(event => event.version)
        : [];
      const legacySnapshots = legacyVersions.length ? new Map((await client.query<{version: number, after: Snapshot, before_state: Snapshot | null}>(
        'SELECT version,after,before_state FROM match_events WHERE code=$1 AND NOT voided AND version=ANY($2::int[])',
        [code, legacyVersions])).rows.map(event => [event.version, event])) : undefined;
      const scoringHistory = legacySnapshots ? room.events.map(event => {
        const historical = legacySnapshots.get(event.version);
        return historical ? { ...event, after: historical.after, before: historical.before_state ?? undefined } : event;
      }) : room.events;
      const result = withMissionScoring((state, timing) => {
        const recorded = awardMissionsAtTransition(state, timing, scoringHistory, opening && currentTerrain(opening),
          previousOpening && currentTerrain(previousOpening));
        awardsByWindow.set(timing, recorded);
        return recorded.map(({ player, source, delta, reason }) => 'Авто VP · Игрок ' + player + ' · ' + source +
          ' · +' + delta + ' VP' + (reason && !reason.startsWith(source) ? ' · ' + reason : ''));
      }, () => applyAction(this.withMovementTraits(current), room.events, actor, action, layouts, missionPack,
        false, false, false, undefined, undefined, formationRosters, row.practice_preset || row.codex_opponent ? [1] : [1, 2], false, opening));
      const awards = [...awardsByWindow.values()].flat();
      const { voidFrom } = result;
      const label = redo ? 'Игрок ' + actor + ' · отменил откат №' + redo.version :
        agentReason ? result.label + ' · ИИ: ' + agentReason : result.label;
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
      const newReport = row.practice_preset && state.lastShot?.dicePools?.length &&
        state.lastShot.sequence !== current.lastShot?.sequence;
      const attackReview = (!redo && voidFrom !== undefined) || state.finished ? null : newReport ? version : row.attack_review;
      const codexPlan = voidFrom !== undefined ? null : row.codex_opponent && actor === 2 && agentPlan ? agentPlan : row.codex_plan;
      await client.query('UPDATE rooms SET version=$2,snapshot=$3,attack_review=$4,codex_plan=$5 WHERE code=$1', [code, version, state, attackReview, codexPlan]);
      await client.query('INSERT INTO match_commands VALUES ($1,$2,$3,$4)', [code, actor, command.id, { version }]);
      const next = { ...row, version, snapshot: state, attack_review: attackReview, codex_plan: codexPlan };
      await indexRoom(client, next);
      const published = voidFrom === undefined
        ? { code, version, snapshot: state, seats: room.seats, practice: room.practice, codexOpponent: room.codexOpponent, modelProvider: room.modelProvider,
          attackReview: attackReview ?? undefined, codexTactics: room.codexTactics, codexPlan: codexPlan ?? undefined, deepSeek: room.deepSeek,
          events: [...room.events, { version, actor, label, voided: false, actionType: command.action.type,
            vp: scoreChanges(current.round, current.scores, state.scores, awards) }] }
        : await this.projection(client, next);
      return { version, duplicate: false, room: published };
    });
  }
}
