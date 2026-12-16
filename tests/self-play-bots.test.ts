import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, reservePointsStatus, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { codexShouldDecide } from '../apps/server/codex-game.ts';
import { canApproveEmptyAiPhase } from '../apps/server/empty-ai-phase.ts';
import { candidates, playerView } from '../apps/server/ai-policy.ts';
import { localBotChoices, otherBotIfIdle } from '../scripts/self-play-bots.ts';
import { attachImportedLeaders } from '../apps/web/imported-leaders.ts';

function squad(name: string, count = 1, rules: string[] = []): Roster[number] {
  return { name, models: [{ name, count, movement: 6, wounds: 2, oc: 1,
    keywords: ['INFANTRY'], rules, footprint: { shape: 'round', diameter: 32 } }] };
}
function leader(name: string, targets: string[], role = 'Leader'): Roster[number] {
  return { ...squad(name, 1, [role]), attachmentTargets: { datasheets: targets, allKeywords: [] } };
}

test('automatic attachments match constrained leaders, support and existing assignments without mutating the import', () => {
  const roster: Roster = [squad('Guard', 10), squad('Veterans', 5), squad('Veterans', 4),
    leader('Captain', ['Guard', 'Veterans']), leader('Commander', ['Guard']),
    { ...leader('Veteran', ['Veterans']), attachedTo: 2 }, leader('Medic', ['Guard'], 'Support'),
    squad('Unknown', 1, ['Leader']), leader('Extra', ['Guard'])];
  const result = attachImportedLeaders(roster);
  assert.deepEqual(result.slice(3).map(unit => unit.attachedTo), [1, 0, 2, 0, undefined, undefined]);
  assert.equal(roster[3].attachedTo, undefined);
  assert.deepEqual(attachImportedLeaders(result), result);
  const merged = applyAction(initial, [], 1, { type: 'setRoster', roster: result }).state;
  assert.equal(merged.armies?.[1]?.length, 5);
});

test('bot spectator checks the second side once for a mandatory Dread choice', () => {
  const knight = squad('Knight', 1, ['Harbingers of Dread']);
  knight.models[0].keywords = ['CHAOS KNIGHTS'];
  const one = applyAction(initial, [], 1, { type: 'setRoster', roster: [squad('Guard')] }).state;
  const ready = applyAction(one, [], 2, { type: 'setRoster', roster: [knight] }).state;
  const state: Snapshot = { ...ready, firstPlayer: 1, active: 1, phase: 0, phaseOpening: '1:1:0' };
  state.models!.forEach((model, i) => { model.position = { x: 20 + i * 8, y: 25 }; });
  const options = (actor: 1 | 2) => localBotChoices({ state: playerView(state, actor), actor, turnStart: state, layouts: [] });
  assert.equal(otherBotIfIdle(1, false, options(1).length), 2);
  assert.equal(otherBotIfIdle(2, true, 0), undefined);
  assert.equal(otherBotIfIdle(1, false, 1), undefined);
  const action = options(2)[0].action;
  assert.equal(action.type, 'selectDread');
  assert.match(applyAction(state, [], 2, action).label, /Harbingers of Dread/);
});

test('bot spectator confirms only unknown points and preserves the reserve selection', () => {
  const roster = [squad('Deep unit', 3, ['Deep Strike']), squad('Guard', 5), squad('Veterans', 4)];
  const one = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const ready = applyAction(one, [], 2, { type: 'setRoster', roster }).state;
  const state: Snapshot = { ...ready, setup: { defender: 1, sideWinner: 1, ready: [] } };
  const frame = { state, actor: 1 as const, turnStart: state, layouts: [], exactFormation: true,
    formation: { reserves: [0], deepStrike: [0], passengers: [] } };
  const original = candidates(frame)[0].action;
  assert.ok(original.type === 'declareFormation');
  assert.equal(reservePointsStatus(original.formation, roster), 'unknown');
  const action = localBotChoices(frame)[0].action;
  assert.ok(action.type === 'declareFormation');
  assert.deepEqual(action.formation, { ...original.formation, acceptUnknownReservePoints: true });
  assert.ok(!action.formation.override);
  for (const points of [20, 80]) {
    const costed = roster.map((unit, i) => ({ ...unit, points: i === 0 ? points : 10 }));
    const known = localBotChoices({ ...frame, formation: { ...frame.formation, pointLimit: 100 },
      state: { ...state, armies: { ...state.armies, 1: costed } } })[0].action;
    assert.ok(known.type === 'declareFormation');
    assert.equal(reservePointsStatus(known.formation, costed), points === 20 ? 'valid' : 'exceeded');
    assert.ok(!known.formation.acceptUnknownReservePoints && !known.formation.override);
  }
});

for (const owner of [1, 2] as const) test('Berzerker Frenzy lets seat ' + owner + ' place Khârn before either bot approves', () => {
  const active = owner === 2 ? 1 : 2;
  const unit = squad('Khârn the Betrayer', 1, ['Berzerker Frenzy']);
  unit.models[0].wounds = 6;
  const ready = applyAction(initial, [], owner, { type: 'setRoster', roster: [unit] }).state;
  const origin = { x: 20, y: 20 };
  const id = ready.models![0].id;
  const state: Snapshot = { ...ready, round: 3, firstPlayer: 1, phase: 2, active,
    models: ready.models!.map(model => ({ ...model, position: null, wounds: 0 })),
    pending: { type: 'transition', reaction: null, approvals: [] },
    willOfIron: [{ id, phase: '3:' + active + ':2', origin, rule: 'Berzerker Frenzy', roll: 6, nearest: origin }],
  };
  const seats = [1, 2] as const;
  const eligible = (s: Snapshot) => seats.filter(actor => codexShouldDecide(s, undefined, actor));
  const choices = (s: Snapshot, actor: 1 | 2) => localBotChoices({ state: playerView(s, actor), actor, turnStart: state, layouts: [] });
  assert.throws(() => applyAction(state, [], active, { type: 'approve' }), /Сначала завершите возвращение модели/);
  assert.deepEqual(eligible(state), [owner]);
  assert.equal(canApproveEmptyAiPhase({ code: 'C5EA8BBF4A', version: 365, seats: 2, snapshot: state,
    events: [{ version: 365, actor: active, label: 'Переход · ИИ: пустая фаза', voided: false }] }, active, 'пустая фаза'), false);
  assert.deepEqual(choices(state, active), []);
  const action = choices(state, owner)[0].action;
  assert.deepEqual(action, { type: 'placeWillOfIron', id, position: origin });
  const placed = applyAction(state, [], owner, action).state;
  assert.equal(placed.models![0].wounds, 3);
  assert.equal(placed.willOfIron, undefined);
  assert.deepEqual(eligible(placed), [1, 2]);
  const approved = applyAction(placed, [], active, { type: 'approve' }).state;
  assert.deepEqual(eligible(approved), [owner]);
  assert.equal(applyAction(approved, [], owner, { type: 'approve' }).state.phase, 3);
  const unrolled = { ...state, willOfIron: [{ ...state.willOfIron![0], roll: undefined, nearest: undefined }] };
  assert.deepEqual(eligible(unrolled), [1, 2]);
  const blocked = { ...state, willOfIron: [{ ...state.willOfIron![0], nearest: undefined }] };
  const failed = applyAction(blocked, [], owner, choices(blocked, owner)[0].action).state;
  assert.equal(failed.willOfIron, undefined);
  assert.equal(failed.models![0].wounds, 0);
});
