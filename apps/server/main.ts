import { registerReplayApi } from './replay-api.ts';
import { archiveScanner } from './replay-files.ts';
import { backfillRooms } from './replay-index.ts';
import { maskSnapshot } from './replay-view.ts';
import { randomUUID } from 'node:crypto';
import Fastify from 'fastify';
import websocket from '@fastify/websocket';
import staticFiles from '@fastify/static';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import type { WebSocket } from 'ws';
import { boardMovementMode, coherenceCasualtyUnits, command, currentFightMovement, fightOrder, fitsBattlefield, initial, movementPreview, templateAction,
  type MovementPreview, type Room, type Seat, type Snapshot, type TemplateToken } from '@techlab/protocol';
import { Database } from './database.ts';
import { MatchError } from './match.ts';
import { secondaryScoringOptions } from './mission-options.ts';
import { importRoster, loadMovementTraits, rosterPreview } from './roster.ts';
import { loadConfiguration, withCurrentTerrain } from './configuration.ts';
import { armyReference, detachmentSelection } from './army-reference.ts';
import { gdcMissionCards } from './gdc-files.ts';

const requestedHost = process.env.HOST ?? '127.0.0.1';
const app = Fastify({ logger: true });

app.get('/api/mission-cards', () => gdcMissionCards());
const withMovementTraits = await loadMovementTraits().catch(error => {
  app.log.warn({ err: error }, 'Не удалось загрузить способности перемещения из GDC');
  return (snapshot: Snapshot) => snapshot;
});
const db = new Database(withMovementTraits);
const { layouts, missions: configuredMissions } = await loadConfiguration(process.env.TECHLAB_LAYOUTS_FILE, process.env.TECHLAB_MISSIONS_FILE);
const layoutById = new Map(layouts.map(layout => [layout.id, layout]));
const listeners = new Map<string, Set<WebSocket>>();
const listenerSeats = new WeakMap<WebSocket, Seat>();
const templateRooms = new Map<string, { phase: string; version: number; tokens: TemplateToken[] }>();
const previewRooms = new Map<string, {
  room: Room;
  frames: Map<Seat, { socket: WebSocket; frame: MovementPreview }>;
}>();

function previewState(room: Room) {
  const previous = previewRooms.get(room.code);
  if (previous && previous.room.version >= room.version) {
    return previous;
  }
  const next = { room, frames: new Map<Seat, { socket: WebSocket; frame: MovementPreview }>() };
  if (listeners.has(room.code)) previewRooms.set(room.code, next);
  return next;
}

function publishPreview(code: string, actor: Seat, frame: MovementPreview, source: WebSocket) {
  const message = JSON.stringify({ ...frame, actor });
  for (const socket of listeners.get(code) ?? []) {
    if (socket !== source && socket.readyState === 1 && socket.bufferedAmount < 262144) socket.send(message);
  }
}

function templateState(room: Room) {
  const previous = templateRooms.get(room.code);
  if (previous && previous.version > room.version) return previous;
  const state = room.snapshot;
  const phase = [state.round, state.active, state.phase, !!state.firstPlayer, !!state.preBattle, !!state.finished].join(':');
  const entry = { phase, version: room.version, tokens: previous?.phase === phase ? previous.tokens : [] };
  templateRooms.set(room.code, entry);
  return entry;
}

function publishTemplates(code: string, tokens: TemplateToken[]) {
  const payload = JSON.stringify({ type: 'templates', tokens });
  for (const socket of listeners.get(code) ?? []) {
    if (socket.readyState === 1) socket.send(payload);
  }
}
const codeSchema = z.string().trim().toUpperCase().regex(/^[A-F0-9]{10}$/);
const sessionName = (code: string) => 'techlab_' + code;

function tokenFrom(cookie: string | undefined, code: string) {
  const prefix = sessionName(code) + '=';
  return cookie?.split(';').map(part => part.trim()).find(part => part.startsWith(prefix))?.slice(prefix.length) ?? '';
}

function sessionHeaders(session: { code: string; token: string }) {
  const secure = process.env.SECURE_COOKIE === '1' ? '; Secure' : '';
  return sessionName(session.code) + '=' + session.token + '; Path=/api/rooms/' + session.code +
    '; HttpOnly; SameSite=Strict; Max-Age=2592000' + secure;
}

function publicSnapshot(snapshot: Snapshot, viewer?: Seat): Snapshot {
  const visible = { ...withMovementTraits(withCurrentTerrain(snapshot, snapshot.layout && layoutById.get(snapshot.layout.id))) };
  // Rooms and event histories created before terrain areas were imported still carry the original layout.
  const field = visible.layout;
  if (field && !field.terrainAreas) {
    const configured = layoutById.get(field.id);
    if (configured?.terrainAreas && configured.source?.url === field.source?.url &&
        configured.source?.version === field.source?.version) {
      visible.layout = { ...field, terrainAreas: configured.terrainAreas };
    }
  }
  return maskSnapshot(visible, viewer);
}

function visible(room: Room, viewer?: Seat): Room {
  return { ...room, snapshot: publicSnapshot(room.snapshot, viewer) };
}

function publish(room: Room) {
  if (listeners.has(room.code)) {
    previewState(room);
    const hadTemplates = !!templateRooms.get(room.code)?.tokens.length;
    const { tokens } = templateState(room);
    if (hadTemplates && !tokens.length) publishTemplates(room.code, tokens);
  }
  const payloads = new Map<Seat | undefined, string>();
  for (const socket of listeners.get(room.code) ?? []) {
    if (socket.readyState !== 1) continue;
    const viewer = room.snapshot.privateFormationSplits ? listenerSeats.get(socket) : undefined;
    let payload = payloads.get(viewer);
    if (!payload) {
      payload = JSON.stringify({ type: 'state', room: visible(room, viewer) });
      payloads.set(viewer, payload);
    }
    socket.send(payload);
  }
}

await db.migrate();
await backfillRooms(db.pool);
registerReplayApi(app,db.pool,publicSnapshot);
await app.register(websocket, { options: { maxPayload: 524288 } });
app.setErrorHandler((error, request, reply) => {
  if (error instanceof MatchError) return reply.code(error.status).send({ error: error.message });
  if (error instanceof z.ZodError) return reply.code(400).send({ error: 'Некорректные данные запроса' });
  request.log.error(error);
  return reply.code(500).send({ error: 'Внутренняя ошибка' });
});

app.get('/api/health', async () => {
  await db.pool.query('SELECT 1');
  return { status: 'ok' };
});

app.post('/api/create', { bodyLimit: 16_000_000 }, async (request, reply) => {
  z.strictObject({}).parse(request.body === undefined ? {} : request.body);
  const { code, seat, recovery, token } = await db.create();
  return reply.header('Set-Cookie', sessionHeaders({ code, token })).send({ code, seat, recovery });
});

app.post('/api/join', async (request, reply) => {
  const { code } = z.object({ code: codeSchema }).parse(request.body);
  const { seat, recovery, token } = await db.join(code);
  publish(await db.state(code));
  return reply.header('Set-Cookie', sessionHeaders({ code, token })).send({ code, seat, recovery });
});

app.post('/api/recover', async (request, reply) => {
  const { recovery } = z.object({ recovery: z.string().regex(/^[\w-]{43}$/) }).parse(request.body);
  const { code, seat, token } = await db.recover(recovery);
  return reply.header('Set-Cookie', sessionHeaders({ code, token })).send({ code, seat });
});

app.post<{Params:{code:string}}>('/api/rooms/:code/roster-preview', async request => {
  const room = codeSchema.parse(request.params.code);
  await db.authenticate(room, tokenFrom(request.headers.cookie, room));
  const { code } = z.object({ code: z.string().trim().regex(/^[\da-fA-F]{8}$/) }).parse(request.body);
  return importRoster(code);
});

app.post<{Params:{code:string}}>('/api/rooms/:code/roster-file', { bodyLimit: 8_000_000 }, async request => {
  const code = codeSchema.parse(request.params.code);
  await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  return rosterPreview(request.body);
});

app.get<{Params:{code:string}}>('/api/rooms/:code/layouts', async request => {
  const code = codeSchema.parse(request.params.code);
  await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  return layouts.map(({ id, name, missionPair, variant }) => ({ id, name, missionPair, variant }));
});

app.get<{Params:{code:string}}>('/api/rooms/:code/mission-pack', async request => {
  const code = codeSchema.parse(request.params.code);
  await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  return { pack: configuredMissions ?? null };
});

app.get<{ Params: { code: string; player: string } }>('/api/rooms/:code/army-reference/:player', async request => {
  const code = codeSchema.parse(request.params.code);
  const viewer = await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  const player = z.union([z.literal('1'), z.literal('2')]).parse(request.params.player);
  const room = await db.state(code);
  return armyReference(publicSnapshot(room.snapshot, viewer).armies?.[player],
    room.snapshot.rosterDetachments?.[player], room.snapshot.armyFactions?.[player]);
});

app.get<{ Params: { code: string } }>('/api/rooms/:code/detachments', async request => {
  const code = codeSchema.parse(request.params.code);
  const viewer = await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  const snapshot = publicSnapshot((await db.state(code)).snapshot, viewer);
  const [one, two] = await Promise.all(([1, 2] as const).map(seat =>
    detachmentSelection(snapshot.armies?.[seat], snapshot.rosterDetachments?.[seat], snapshot.armyFactions?.[seat])));
  return { 1: one, 2: two };
});

app.get<{Params:{code:string}}>('/api/rooms/:code/secondary-scoring', async request => {
  const code = codeSchema.parse(request.params.code);
  const actor = await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  const { snapshot, version } = await db.state(code);
  if (!actor || !snapshot.firstPlayer || snapshot.finished || snapshot.finalScoring || snapshot.phase !== 4 ||
      coherenceCasualtyUnits(snapshot).length || currentFightMovement(snapshot) || fightOrder(snapshot).next) return { options: [] };
  const pending = snapshot.pending;
  if (pending?.type === 'transition' && (pending.opponentSecondariesPending && actor !== snapshot.active ||
      pending.activeMissionReviewDone && actor === snapshot.active)) return { version, options: [] };
  const opening = await db.turnStartingState(code, snapshot.round, snapshot.active, version);
  const allowPartial = pending?.type === 'transition' && !!pending.endTurn && !!pending.missionsSettled && !pending.reaction;
  return { version, options: secondaryScoringOptions(snapshot, actor, opening ?? snapshot, undefined, { allowPartial })
    .filter(option => option.card !== 'plunder' || allowPartial) };
});

app.get<{Params:{code:string}}>('/api/rooms/:code/replay', async (request, reply) => {
  const code = codeSchema.parse(request.params.code);
  await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  const events = await db.replayEvents(code);
  return reply.header('Content-Disposition', 'attachment; filename="techlab-' + code + '.json"')
    .send({ format: 1, initial, events: events.map(event => ({ ...event, after: publicSnapshot(event.after) })) });
});

app.get<{Params:{code:string}}>('/api/rooms/:code/live', {
  websocket: true,
  preValidation: async request => {
    const origin = new URL(request.headers.origin ?? 'http://invalid');
    if (origin.host !== request.headers.host) throw new MatchError('Недопустимый источник', 403);
    const code = codeSchema.parse(request.params.code);
    await db.authenticate(code, tokenFrom(request.headers.cookie, code));
  },
}, (socket, request) => {
  const code = codeSchema.parse(request.params.code);
  const actor = db.authenticate(code, tokenFrom(request.headers.cookie, code));
  let group = listeners.get(code);
  if (!group) listeners.set(code, group = new Set());
  group.add(socket);
  const send = (payload: unknown) => {
    if (socket.readyState === 1) socket.send(JSON.stringify(payload));
  };
  socket.on('close', () => {
    group.delete(socket);
    const entry = previewRooms.get(code);
    for (const [seat, preview] of entry?.frames ?? []) {
      if (preview.socket !== socket) continue;
      entry!.frames.delete(seat);
      publishPreview(code, seat, { ...preview.frame, moves: [] }, socket);
    }
    if (!group.size) {
      listeners.delete(code);
      templateRooms.delete(code);
      previewRooms.delete(code);
    }
  });
  socket.on('error', error => request.log.warn(error));
  socket.on('message', async raw => {
    let commandId: string | undefined;
    try {
      const payload = JSON.parse(raw.toString());
      if (payload?.type === 'movementPreview') {
        const seat = await actor;
        const parsed = movementPreview.safeParse(payload);
        const entry = previewRooms.get(code);
        if (!parsed.success || !entry || parsed.data.version !== entry.room.version) return;
        const { snapshot } = entry.room;
        if (boardMovementMode(snapshot, seat) === 'blocked' && parsed.data.moves.length) return;
        const owned = new Set(snapshot.models?.filter(model => model.owner === seat && model.wounds > 0).map(model => model.id));
        if (parsed.data.moves.some(move => !owned.has(move.id))) return;
        if (!parsed.data.moves.length) {
          if (entry.frames.get(seat)?.socket !== socket) return;
          entry.frames.delete(seat);
        } else entry.frames.set(seat, { socket, frame: parsed.data });
        publishPreview(code, seat, parsed.data, socket);
        return;
      }
      if (payload?.type === 'templates') {
        await actor;
        const action = templateAction.parse(payload.action);
        const room = await db.state(code);
        const entry = templateState(room);
        if (payload.phase !== entry.phase || room.version < entry.version) return;
        if (action.type === 'clear') entry.tokens = [];
        else if (action.type === 'paste') {
          if (entry.tokens.length + action.entries.length > 300) throw new MatchError('Достигнут лимит шаблонов на поле');
          const groupId = randomUUID();
          const tokens = action.entries.map(({ source, position, angle }) => {
            const model = room.snapshot.models?.find(candidate => candidate.id === source);
            if (!model) throw new MatchError('Модель шаблона не найдена в ростере');
            if (!fitsBattlefield(model, position, angle ?? model.angle ?? 0)) throw new MatchError('Шаблон выходит за границы поля');
            return { ...model, id: 'template-' + randomUUID(), source, group: groupId, position, angle: angle ?? model.angle,
              wounds: model.maxWounds, oc: 0, movementUsed: undefined, battleShocked: undefined };
          });
          entry.tokens = [...entry.tokens, ...tokens];
        } else {
          const moves = new Map(action.entries.map(move => [move.id, move]));
          entry.tokens = entry.tokens.map(token => {
            const move = moves.get(token.id);
            if (!move) return token;
            if (!fitsBattlefield(token, move.position, move.angle ?? token.angle ?? 0)) throw new MatchError('Шаблон выходит за границы поля');
            return { ...token, position: move.position, angle: move.angle ?? token.angle };
          });
        }
        publishTemplates(code, entry.tokens);
        return;
      }
      const message = command.parse(payload);
      commandId = message.id;
      const result = await db.dispatch(code, await actor, message, layouts, configuredMissions);
      if (!result.duplicate) {
        publish(result.room);
      }
      send({ type: 'ack', id: message.id, version: result.version, duplicate: result.duplicate });
    } catch (error) {
      if (!(error instanceof MatchError || error instanceof SyntaxError || error instanceof z.ZodError)) request.log.error(error);
      if (error instanceof MatchError && error.modelId) {
        request.log.info({ room: code, modelId: error.modelId }, 'Movement limit exceeded');
      }
      send({ type: 'error', id: commandId, error: error instanceof MatchError ? error.message : 'Не удалось обработать действие',
        modelId: error instanceof MatchError ? error.modelId : undefined });
      try { send({ type: 'state', room: visible(await db.state(code), await actor) }); }
      catch (refreshError) { request.log.error(refreshError); }
    }
  });
  Promise.all([db.state(code), actor]).then(([room, seat]) => {
    listenerSeats.set(socket, seat);
    const entry = previewState(room);
    send({ type: 'state', room: visible(entry.room, seat) });
    send({ type: 'templates', tokens: templateState(room).tokens });
    for (const [seat, preview] of entry.frames) send({ ...preview.frame, actor: seat });
  }).catch(error => {
    request.log.error(error);
    socket.close(1011);
  });
});

await app.register(staticFiles, { root: fileURLToPath(new URL('../web/dist/', import.meta.url)) });
const scanArchives=archiveScanner(db.pool);
let archiveTimer:NodeJS.Timeout|undefined;
let closing=false;
async function refreshArchives() {
  try {await scanArchives()} catch (error) {app.log.error(error,'Replay scan failed')}
  if(!closing) archiveTimer=setTimeout(refreshArchives,5000).unref();
}
app.addHook('onClose',async()=>{closing=true;clearTimeout(archiveTimer)});
await app.listen({ host: requestedHost, port: Number(process.env.PORT ?? 4233) });

void refreshArchives();
