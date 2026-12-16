// Run from the repository root after npm run build:web.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import fastify from 'fastify';
import files from '@fastify/static';
import websocket from '@fastify/websocket';
import { command, initial, layout, overlapsAt, movementPhaseKey } from '../packages/protocol/index.ts';
import { applyAction } from '../apps/server/match.ts';

// Default: movement. Other previews: --shooting, --charge, --fight, --deploy.
const deploying = process.argv.includes('--deploy');
const phase = process.argv.includes('--fight') ? 4 : process.argv.includes('--charge') ? 3 :
  process.argv.includes('--shooting') ? 2 : 1;
const shooting = phase === 2;
const app = fastify();
const root = resolve('apps/web/dist');
const field = layout.parse(JSON.parse(readFileSync('data/armageddon-layout-v1.4.json', 'utf8'))[0]);
const models = [];
for (const owner of [1, 2]) {
  for (let i = 0; i < 8; i++) {
    const x = phase >= 3 ? (phase === 3 ? 26 : 28.5) - i % 2 * 3 : shooting ? 8 + i % 3 * 4 : 6 + i % 2 * 3;
    models.push({
      id: [owner, Math.floor(i / 4), 0, i % 4].join('-'), owner,
      unit: owner === 1 ? 'Гвардия' : 'Дозор',
      name: (owner === 1 ? 'Гвардеец ' : 'Дозорный ') + (i + 1),
      position: { x: owner === 1 ? x : 60 - x, y: phase >= 3 ? 12 + Math.floor(i / 2) * 3 + Math.floor(i / 4) * 10 : shooting ? 6 + i * 4 : 6 + Math.floor(i / 2) * 3 + Math.floor(i / 4) * 12 },
      movement: 6, diameter: 60, width: 60, length: 60, shape: 'round',
      wounds: 4 - i % 3, maxWounds: 4, oc: 2, keywords: ['INFANTRY'],
    });
  }
}

await app.register(websocket);
await app.register(files, { root, index: false });
app.get('/', (_, reply) => reply.type('text/html').send(readFileSync(root + '/index.html', 'utf8')
  .replace('<head>', `<head><script>localStorage.setItem('techlab-session',JSON.stringify({code:'HUDTEST',seat:1}))</script>`)));
app.get('/api/rooms/HUDTEST/detachments', async () => {
  const ready = { options: [], selected: [], invalid: [], ready: true };
  return { 1: ready, 2: ready };
});
app.get('/api/rooms/HUDTEST/layouts', async () => []);
app.get('/api/rooms/HUDTEST/mission-pack', async () => ({}));
app.get('/api/rooms/HUDTEST/army-reference/*', async () =>
  ({ profiles: [], core: [], factions: [], detachments: [], unmatchedDetachments: [] }));

app.get('/api/rooms/HUDTEST/live', { websocket: true }, socket => {
  const spawnedProfiles = shooting ? Object.fromEntries(models.map(model => [model.id, {
    name: model.name, count: 1, movement: model.movement, wounds: model.maxWounds, oc: model.oc,
    footprint: null, keywords: model.keywords,
    rangedWeaponDistances: [{ name: 'Демо', range: model.id.split('-')[1] === '0' ? 24 : 48 }],
  }])) : undefined;
  const start = { ...initial, layout: phase >= 3 ? { ...field, terrain: [], terrainAreas: [] } : field,
    models: structuredClone(models), spawnedProfiles, firstPlayer: 1, active: 1, round: 2, phase };
  if (phase === 3) start.charges = { '1-0': { phase: movementPhaseKey(start), dice: [4, 5], moved: false } };
  if (deploying) {
    const army = owner => [0, 1].map(index => {
      const members = start.models.filter(model => model.id.startsWith(owner + '-' + index + '-'));
      return { name: members[0].unit + ' №' + (index + 1), models: members.map(model => ({
        name: model.name, count: 1, movement: model.movement, wounds: model.maxWounds,
        oc: model.oc, footprint: null, keywords: model.keywords,
      })) };
    });
    start.rosterDetachments = { 1: ['Gladius Task Force'], 2: ['Gladius Task Force'] };
    start.armies = { 1: army(1), 2: army(2) };
    for (const model of start.models) {
      model.id = model.id.split('-').slice(0, 2).join('-') + '-' + model.id.split('-')[3] + '-0';
      model.position = null;
    }
    delete start.firstPlayer;
    start.round = 1;
    start.phase = 0;
    start.setup = { sideWinner: 1, defender: 2, ready: [], declared: [1, 2],
      formations: { 1: { reserves: [], passengers: [] }, 2: { reserves: [], passengers: [] } },
      deployment: { next: 1, completed: [], skip: [] } };
  }
  let baseline = start;
  const undone = [];
  const room = { code: 'HUDTEST', version: 1, seats: 2, events: [], snapshot: start };
  const send = message => socket.send(JSON.stringify(message));
  const refresh = () => {
    // Show the next undo target in the journal without sending private snapshots.
    const events = room.events.map(({ after, ...event }) => event);
    const next = undone.at(-1);
    if (next) events.push({ version: room.version, actor: 1, voided: false,
      label: 'Игрок 1 · откат к событию ' + next[0].version + ' · ' + next[0].label });
    send({ type: 'state', room: { ...room, events } });
  };
  socket.on('message', data => {
    let raw;
    try { raw = JSON.parse(data.toString()); } catch { return; }
    if (!raw?.action) return;
    try {
      const { action, id, version } = command.parse(raw);
      if (version !== room.version) throw Error('Состояние поля изменилось. Повторите действие.');
      if (action.type === 'rollback') {
        const index = room.events.findIndex(event => event.version === action.target);
        if (index < 0) throw Error('Действие уже недоступно для отмены.');
        undone.push(room.events.splice(index));
        room.snapshot = room.events.at(-1)?.after ?? baseline;
        room.version++;
      } else if (action.type === 'redoRollback') {
        const batch = undone.pop();
        if (!batch) throw Error('Нет отменённых действий.');
        room.events.push(...batch);
        room.snapshot = batch.at(-1).after;
        room.version++;
      } else {
        if (!['placeModel', 'moveUnit', 'setWounds', 'chooseChargeTargets', 'finishCharge', 'passFightMovement', 'rollCharge', 'completeDeployment', 'deployGrid', 'readyForFirstTurn'].includes(action.type)) {
          throw Error('Это действие недоступно в демонстрации фазы.');
        }
        const { state, label } = applyAction(structuredClone(room.snapshot), room.events, 1, action);
        // This sandbox resolves each drop immediately, without an end-of-phase check.
        if (action.type !== 'setWounds') {
          const live = state.models.filter(model => model.position && model.wounds > 0);
          for (const model of live) {
            const before = room.snapshot.models.find(entry => entry.id === model.id);
            if (before?.position?.x === model.position.x && before?.position?.y === model.position.y &&
                before?.angle === model.angle) continue;
            const overlap = overlapsAt(model, model.position, model.angle ?? 0, live.filter(other => other !== model));
            if (overlap) throw Error('Позиция занята. Выберите место без пересечения с другой моделью.');
          }
        }
        // One undo restores the position before the player and demo opponent acted.
        let after = state;
        let description = label;
        if (deploying && (state.setup.deployment?.next === 2 || action.type === 'readyForFirstTurn')) {
          const second = state.setup.deployment.completed.includes('2-0');
          const reply = action.type === 'readyForFirstTurn' ? { type: 'readyForFirstTurn' } : {
            type: 'deployGrid', id: second ? '2-1-0-0' : '2-0-0-0',
            position: { x: 52, y: second ? 30 : 9, z: 0 }, modelsPerRow: 2, finish: true,
          };
          const response = applyAction(state, room.events, 2, reply);
          after = response.state;
          description += ' · Соперник · ' + response.label;
        }
        undone.length = 0;
        room.snapshot = after;
        room.events.push({ version: ++room.version, actor: 1, label: description, after, voided: false });
        if (room.events.length > 40) baseline = room.events.shift().after;
      }
      send({ type: 'ack', id });
    } catch (error) {
      send({ type: 'error', id: raw.id, error: error.message, modelId: ['placeModel', 'moveUnit'].includes(raw.action.type) ? raw.action.id : undefined });
    }
    refresh();
  });
  refresh();
});
console.log(await app.listen({ host: '127.0.0.1', port: deploying ? 14394 : [0, 14391, 14390, 14392, 14393][phase] }));
