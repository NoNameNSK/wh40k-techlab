import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import {
  initial,
  replay,
  replayCard,
  replayFrames,
  replayTimeline,
  replayFailure,
  type Snapshot,
} from '@techlab/protocol';
import { details, publicStep, spectatorFrame } from '../apps/server/replay-view.ts';

test('Схемы повтора сохраняют пропуски версий, неизвестные данные и порядок', () => {
  const record = replay.parse({
    format: 1,
    initial,
    events: [2, 5].map((version) => ({ version, actor: 1, label: 'Шаг', after: initial, voided: false })),
  });
  const card = replayCard.parse({
    ...details(initial),
    id: randomUUID(),
    revision: randomUUID(),
    count: 2,
    date: null,
    status: 'live',
    kind: 'unknown',
  });
  assert.equal(card.sides[0].faction, undefined);
  const data = replayTimeline.parse({ card, initial, events: record.events.map(publicStep) });
  assert.equal(data.events[1].version, 5);
  assert.ok(!replayTimeline.safeParse({ ...data, events: data.events.reverse() }).success);
  replayFrames.parse({ start: 1, frames: [initial], revision: card.revision });
  replayFailure.parse({ error: 'Ошибка чтения' });
});

test('Закрытые решения, исходные ростеры и мысли ИИ не видны', () => {
  const state = {
    ...initial,
    missions: { privateChoices: { 1: 'секрет' }, privateDispositions: { 1: 'секрет' } },
    setup: { privateFormations: { 1: 'секрет' } },
    privateFormationSplits: { 1: { army: ['исходный'], models: [], labels: ['секрет'] } },
    armies: { 1: ['секрет'] },
    rosterSources: { 1: ['секрет'] },
    formationSplits: ['1-секрет'],
  } as unknown as Snapshot;
  const step = { version: 3, actor: 1 as const, label: 'секрет', voided: false, after: state };
  assert.doesNotMatch(JSON.stringify([spectatorFrame(state), publicStep(step), details(state)]), /секрет/);
  assert.match(JSON.stringify(spectatorFrame(state)), /исходный/);
  assert.equal(publicStep({ ...step, after: initial, label: 'Раскрыто · ИИ: секрет' }).label, 'Раскрыто');
  assert.ok(state.privateFormationSplits);
});

test('Сводка сохраняет порядок сторон, этап подготовки и VP финала', () => {
  const s: Snapshot = {
    ...initial,
    armyFactions: { 1: 'World Eaters', 2: 'Death Guard' },
    rosterDetachments: {
      1: ['Berzerker Warband', 'Butchers of Khorne'],
      2: ['Paragons of Putrescence', 'Shamblerot Vectorium'],
    },
    scores: { 1: { primary: 4, secondary: 2, cp: 4, battleReady: 10 }, 2: { primary: 7, secondary: 1, cp: 3 } },
  };
  assert.equal(details({ ...s, setup: { deployment: { next: 2 } } } as Snapshot).phase, 'Расстановка');
  const result = details({ ...s, firstPlayer: 1, active: 2, round: 3, finished: 'По согласию' });
  assert.deepEqual(
    result.sides.map((p) => [p.faction, p.vp, p.detachments.length]),
    [
      ['World Eaters', 16, 2],
      ['Death Guard', 8, 2],
    ]
  );
  assert.equal(result.active, 2);
});
