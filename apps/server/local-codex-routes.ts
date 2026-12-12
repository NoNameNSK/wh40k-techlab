import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { MatchError } from './match.ts';
import type { Layout, MissionPack, Room, Snapshot, Seat } from '@techlab/protocol';
import type { Database } from './database.ts';
import { localCodexGame, localCodexState } from './local-codex-game.ts';
import { isLocalCodexRequest, validLocalCodexToken } from './local-codex-access.ts';

const roomCode = z.string().trim().toUpperCase().regex(/^[A-F0-9]{10}$/);
type Options = { db: Pick<Database, 'state'|'turnStartingState'|'dispatch'>; layouts: Layout[];
  missions?: MissionPack; token?: string; publish: (room: Room) => void; view: (snapshot: Snapshot, seat: Seat) => Snapshot };
export function registerLocalCodex(app: FastifyInstance, options: Options) {
  const { db, layouts, missions: configuredMissions, token: codexToken, publish, view: publicSnapshot } = options;
  app.post<{Params:{code:string}}>('/api/local-codex/:code', async request => {
    if (!codexToken || !isLocalCodexRequest(request) || request.headers.origin ||
        !validLocalCodexToken(request.headers.authorization, codexToken))
      throw new MatchError('Локальный интерфейс Codex недоступен', 403);
    const code = roomCode.parse(request.params.code);
    const input = z.discriminatedUnion('op', [
      z.object({ op: z.literal('status') }),
      z.object({ op: z.literal('choices'), version: z.number().int().nonnegative() }),
      z.object({ op: z.literal('query'), version: z.number().int().nonnegative(), queries: z.unknown() }),
      z.object({ op: z.literal('act'), version: z.number().int().nonnegative(), action: z.unknown() }),
    ]).parse(request.body);
    const room = await db.state(code);
    if (!room.codexOpponent || room.modelProvider) throw new MatchError('Это не партия локального Codex', 404);
    const view = publicSnapshot(room.snapshot, 2);
    const header = localCodexState(room, view, configuredMissions);
    const ready = header.state === 'codex';
    if (input.op === 'status' && !ready) return header;
    if (input.op !== 'status' && input.version !== room.version)
      throw new MatchError('Версия комнаты изменилась. Обновите состояние.', 409);
    if (!ready) throw new MatchError('Сейчас требуется решение игрока или партия окончена', 409);
    const opening = view.phase >= 2 ? await db.turnStartingState(code, view.round, view.active, room.version) : undefined;
    const game = localCodexGame(room, view, layouts, configuredMissions, opening && publicSnapshot(opening, 2));
    if (input.op === 'status') return { ...header, context: game.compactContext() };
    if (input.op === 'choices') return { ...header, choices: game.choices() };
    if (input.op === 'query') return { ...header, results: await game.query(input.queries) };
    const result = await db.dispatch(code, 2, game.command(input.action), layouts, configuredMissions,
      'Локальный Codex', undefined, true);
    publish(result.room);
    return { code, version: result.version, accepted: true };
  });
}
