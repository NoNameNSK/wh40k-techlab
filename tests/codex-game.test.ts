import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, missionPack, movementPhaseKey, type Room, type Snapshot } from '@techlab/protocol';
import { practiceOpponent } from '../apps/server/ai-room.ts';
import { codexGame, codexGameAction, codexShouldDecide } from '../apps/server/codex-game.ts';
import { parseCodexDecision } from '../apps/server/codex-opponent.ts';
import { appendCodexTrace, codexTraceForRoom } from '../apps/server/codex-trace.ts';
import { applyAction } from '../apps/server/match.ts';
import { canApproveEmptyAiPhase, canSkipAiPhase } from '../apps/server/empty-ai-phase.ts';
import { rankOpeningMoves } from '../apps/server/ai-opening-policy.ts';
import { prioritizeRosterPlan, rankRosterPlanMoves, type RosterTurnPlan } from '../apps/server/ai-roster-plan.ts';
import { objectiveMissionValues } from '../apps/server/ai-policy.ts';
import { deploymentChargeChance } from '../apps/server/ai-deployment.ts';
import { chooseDeepSeekDecision, forgetDeepSeekRoomKey, setDeepSeekRoomKey } from '../apps/server/deepseek-opponent.ts';
import armageddon from '../data/armageddon-mission-pack-2026-27.json' with { type: 'json' };

function roomWith(snapshot: Snapshot): Room {
  return { code: '123456ABCD', version: 8, seats: 2, practice: 'listhammer', codexOpponent: true, events: [], snapshot };
}

test('DeepSeek receives game context and tool results before issuing an engine command', async () => {
  const saved = process.env.DEEPSEEK_API_KEY;
  process.env.DEEPSEEK_API_KEY = 'wrong-server-key';
  const room = { code: 'DEEPSEEK-TEST', deepSeek: { model: 'deepseek-v4-pro' as const, ownKey: true } };
  setDeepSeekRoomKey(room.code, 'fixture-secret');
  let requests = 0;
  const trace: unknown[] = [];
  try {
    const result = await chooseDeepSeekDecision({ version: 17, seat: 1 }, async payload => {
      assert.deepEqual(payload, [{ tool: 'missions' }]);
      return { secondary: 'Cleanse' };
    }, undefined, event => trace.push(event), async (url, options) => {
      assert.equal(url, 'https://api.deepseek.com/chat/completions');
      assert.equal(new Headers(options?.headers).get('authorization'), 'Bearer fixture-secret');
      const body = JSON.parse(String(options?.body));
      assert.deepEqual(body.response_format, { type: 'json_object' });
      assert.equal(body.model, 'deepseek-v4-pro');
      assert.match(body.messages[1].content, /"version":17/);
      assert.match(body.messages[1].content, /You play seat 1/);
      const reply = ++requests === 1 ? { kind: 'query', payload: [{ tool: 'missions' }] } :
        { kind: 'action', payload: { type: 'approve' }, plan: 'Secure the centre' };
      if (requests === 2) assert.match(body.messages[1].content, /Cleanse/);
      return Response.json({ choices: [{ message: { content: JSON.stringify(reply) } }],
        usage: { prompt_tokens: 100, prompt_cache_hit_tokens: 40, prompt_cache_miss_tokens: 60, completion_tokens: 12 } });
    }, room);
    assert.deepEqual(result?.payload, { type: 'approve' });
    assert.equal(result?.plan, 'Secure the centre');
    assert.equal(requests, 2);
    assert.equal(trace.filter(event => JSON.stringify(event).includes('"type":"token-usage"')).length, 2);
    assert.match(JSON.stringify(trace), /"cacheHitTokens":40/);
    assert.doesNotMatch(JSON.stringify(trace), /fixture-secret/);
    forgetDeepSeekRoomKey(room.code);
    assert.throws(() => chooseDeepSeekDecision({}, async () => null, undefined, undefined, fetch, room), /Введите ключ API/);
  } finally {
    forgetDeepSeekRoomKey(room.code);
    if (saved === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = saved;
  }
});

test('Codex is offered the neutral objective choices for the human A Tempting Target', () => {
  const missions = { mode: 'tactical' as const, primary: 'Search and Scour', active: [], spent: [], earned: {}, replaced: false };
  const side = (y: number) => [{ x: 0, y }, { x: 10, y }, { x: 10, y: y + 4 }, { x: 0, y: y + 4 }];
  const field = layout.parse({ id: 'target-choice', name: 'Test Field', terrain: [], zones: { attacker: side(0), defender: side(40) },
    objectives: [{ name: 'Home', marker: { x: 5, y: 2 } }, { name: 'Centre', marker: { x: 30, y: 22 } }] });
  const state: Snapshot = { ...initial, phase: 0, firstPlayer: 1, active: 1, layout: field,
    missions: { pack: missionPack.parse(armageddon), queued: [], players: { 1: { ...missions, active: ['a-tempting-target'] }, 2: missions } } };
  const game = codexGame(roomWith(state), state, []);
  assert.equal(codexShouldDecide(state), true);
  assert.equal(codexShouldDecide(state, undefined, 1), false);
  assert.deepEqual(game.context.temptingTargetDecision?.choices.map(choice => choice.objective), [1]);
  const action = game.makeCommand({ type: 'selectTemptingTarget', objective: 1 }, true).action;
  const result = applyAction(state, [], 2, action).state;
  assert.equal(result.missions?.players?.[1].temptingTarget, 1);
  assert.equal(codexShouldDecide(result), false);
});

function combatPhase(phase: 2 | 3 | 4, enemyX: number) {
  const roster = [{ name: 'Test team', models: [{ name: 'Test model', count: 1, movement: 6, wounds: 2, oc: 1,
    keywords: ['INFANTRY'], footprint: { shape: 'round' as const, diameter: 32 },
    weapons: [{ name: 'Test rifle', range: 24, count: 1, attacks: 1, hit: 3, strength: 4, ap: 0, damage: 1, keywords: [] }] }] }];
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster }).state;
  const state = applyAction(first, [], 2, { type: 'setRoster', roster }).state;
  for (const model of state.models!) model.position = { x: model.owner === 2 ? 5 : enemyX, y: 10 };
  const board = layout.parse({ id: 'test-field', name: 'Test Field', terrain: [], objectives: [] });
  return { ...state, layout: board, firstPlayer: 2 as const, active: 2 as const, phase };
}

test('Opening movement protects the one unit holding the home objective', () => {
  const seeded = combatPhase(2, 40);
  const board = layout.parse({ id: 'home', name: 'Home', terrain: [],
    objectives: [{ name: 'Домашняя цель атакующего', marker: { x: 5, y: 10 } }] });
  const state: Snapshot = { ...seeded, phase: 1, layout: board };
  const exposed = { type: 'moveUnit', id: '2-0-0-0', position: { x: 10, y: 10 } } as const;
  const hold = { type: 'moveUnit', id: '2-0-0-0', position: { x: 6, y: 10 } } as const;
  const ranked = rankOpeningMoves({ state, turnStart: state, actor: 2, layouts: [board] },
    [{ action: exposed }, { action: hold }]);
  assert.deepEqual(ranked.map(option => option.action), [hold, exposed]);
});

test('Opening movement prioritizes completing an active tactical card', () => {
  const seeded = combatPhase(2, 40);
  seeded.models!.find(model => model.owner === 2)!.position = { x: 26, y: 22 };
  const selection = { mode: 'tactical' as const, primary: 'Unstoppable Force', active: [], spent: [], earned: {}, replaced: false };
  const pack = missionPack.parse(armageddon);
  const state: Snapshot = { ...seeded, phase: 1, missions: { pack, queued: [],
    players: { 1: selection, 2: { ...selection, active: ['centre-ground'] } } } };
  const improve = { type: 'moveUnit', id: '2-0-0-0', position: { x: 29, y: 22 } } as const;
  const drift = { type: 'moveUnit', id: '2-0-0-0', position: { x: 24, y: 22 } } as const;
  const ranked = rankOpeningMoves({ state, turnStart: state, actor: 2, layouts: [state.layout!], missions: pack },
    [{ action: drift }, { action: improve }]);
  assert.deepEqual(ranked.map(option => option.action), [improve, drift]);
});

test('The roster plan allows a short move that reaches its objective and skips a short move with no effect', () => {
  const board = layout.parse({ id: 'planned', name: 'Planned', terrain: [],
    objectives: [{ name: 'Цель расширения', marker: { x: 10, y: 10 } }] });
  const state: Snapshot = { ...combatPhase(2, 40), phase: 1, layout: board };
  const plan: RosterTurnPlan = { actor: 2, round: 1, revision: 1, secondary: [], cp: 0, units: [{
    unit: '2-0', name: 'Test team', role: 'mission', location: 'field',
    now: { round: 1, task: 'Занять цель', position: { x: 10, y: 10 }, objective: 0 },
    next: { round: 2, task: 'Удержать цель', objective: 0 }, reconsider: 'Соперник занял цель.',
  }] };
  const drift = { type: 'moveUnit', id: '2-0-0-0', position: { x: 5.5, y: 10 } } as const;
  const reaches = { type: 'moveUnit', id: '2-0-0-0', position: { x: 6.6, y: 10 } } as const;
  const options = rankRosterPlanMoves(state, plan, [{ action: drift }, { action: reaches }],
    action => applyAction(state, [], 2, action, [board]).state);
  assert.deepEqual(options.map(option => option.option.action), [reaches]);
});

test('Deployment excludes the home position when a squad is assigned to the forward objective', () => {
  const board = layout.parse({ id: 'assigned-deployment', name: 'Test', terrain: [], objectives: [
    { name: 'Домашняя цель атакующего', marker: { x: 5, y: 10 } },
    { name: 'Цель расширения', marker: { x: 20, y: 10 } },
  ] });
  const model = combatPhase(2, 40).models!.find(piece => piece.id === '2-0-0-0')!;
  const state: Snapshot = { ...initial, layout: board, models: [{ ...model, oc: 1, position: null }] };
  const home = { type: 'deployGrid', id: model.id, position: { x: 5, y: 10 } } as const;
  const forward = { ...home, position: { x: 12, y: 10 } };
  const plan: RosterTurnPlan = { actor: 2, round: 1, revision: 1, secondary: [], cp: 0, units: [{
    unit: '2-0', name: model.unit, role: 'mission', location: 'deploy', now: { round: 1, task: 'Advance', objective: 1 },
    next: { round: 2, task: 'Control', objective: 1 }, reconsider: 'Objective is lost',
  }] };
  const options = [{ action: home, deployment: { protection: 9, firstTurnThreats: 0 } }, { action: forward }];
  const ranked = prioritizeRosterPlan(state, plan, options, action => action.type === 'deployGrid'
    ? { ...state, models: [{ ...model, oc: 1, position: action.position }] } : undefined);
  assert.deepEqual(ranked.map(option => option.action), [forward]);
  // A lawful placement must survive even if it is the only choice and does
  // not match the preferred lane. Otherwise a deployment stalls before turn 1.
  const fallback = prioritizeRosterPlan(state, plan,
    [{ action: forward }, { action: home }], action => action === home
      ? { ...state, models: [{ ...model, oc: 1, position: home.position }] } : undefined);
  assert.deepEqual(fallback.map(option => option.action), [home]);
  const flanking = { ...forward, position: { x: 11, y: 11 } };
  const safer = prioritizeRosterPlan(state, plan, [
    { action: forward, deployment: { protection: 9, firstTurnThreats: 1, shootingDamage: 1, chargeDamage: 6 } },
    { action: flanking, deployment: { protection: 4, firstTurnThreats: 3, shootingDamage: 3, chargeDamage: 0 } },
  ], action => action.type === 'deployGrid' ? { ...state, models: [{ ...model, oc: 1, position: action.position }] } : undefined);
  assert.deepEqual(safer.map(option => option.action), [flanking, forward]);
  const favorableTrade = prioritizeRosterPlan(state, plan, [
    { action: forward, deployment: { protection: 9, firstTurnThreats: 1, shootingDamage: 1,
      response: { value: 0, progress: 0, attackValue: 0, passengers: 0 } } },
    { action: flanking, deployment: { protection: 4, firstTurnThreats: 3, shootingDamage: 2,
      response: { value: 100, progress: 5, attackValue: 90, passengers: 0 } } },
  ], action => action.type === 'deployGrid' ?
    { ...state, models: [{ ...model, oc: 1, wounds: 10, position: action.position }] } : undefined);
  assert.deepEqual(favorableTrade.map(option => option.action), [flanking, forward]);
  assert.equal(deploymentChargeChance(10), 10 / 36);
  assert.equal(deploymentChargeChance(13.1), 0);

  const selection = { mode: 'tactical' as const, primary: 'Consecrate', active: [], spent: [], earned: {}, replaced: false };
  const values = objectiveMissionValues({ ...state, missions: { pack: missionPack.parse(armageddon), queued: [],
    players: { 1: { ...selection, primary: 'Triangulation' }, 2: selection } } }, 2);
  assert.ok(values[1] > values[0]);
});

test('One DeepSeek response places and confirms a checked deployment', async () => {
  const seeded = combatPhase(2, 40);
  const model = seeded.models!.find(model => model.owner === 2)!;
  model.position = null;
  const ally = { ...model, id: '2-0-0-1' };
  seeded.models!.push(ally);
  const board = layout.parse({ id: 'deployment', name: 'Deployment', terrain: [],
    zones: { attacker: [{ x: 0, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 44 }],
      defender: [{ x: 60, y: 0 }, { x: 60, y: 44 }, { x: 30, y: 44 }] }, objectives: [] });
  const formation = { reserves: [], passengers: [] };
  const state: Snapshot = { ...seeded, firstPlayer: undefined, layout: board,
    setup: { sideWinner: 1, ready: [], defender: 1, formations: { 1: formation, 2: formation }, deployment: { next: 2, skip: [], completed: [] } } };
  const room: Room = { ...roomWith(state), modelProvider: 'deepseek' };
  let asked = 0;
  let published!: (room: Room) => void;
  const committed = new Promise<Room>(resolve => { published = resolve; });
  const db = { async replayEvents() { return []; }, async turnStartingState() { return undefined; }, async dispatch(_code, seat, command) {
    assert.equal(command.action.type, 'deployGrid');
    const result = applyAction(state, [], seat, command.action).state;
    return { version: room.version + 1, duplicate: false, room: { ...room, snapshot: { ...result, finished: 'Test finished' } } };
  } } satisfies Parameters<typeof practiceOpponent>[0];
  practiceOpponent(db, [board], undefined, published, error => { throw error; }, undefined, undefined, undefined, undefined,
    async () => assert.fail('Used Codex instead of DeepSeek'), async context => {
      asked++;
      const placed = (context as ReturnType<typeof codexGame>['context']).deploymentDecision?.units[0];
      assert.deepEqual(placed?.modelIds, [model.id, ally.id]);
      assert.ok(placed?.positions?.[0]);
      return { payload: { type: 'chooseDeploymentPosition', id: placed.positions[0].id }, reason: '', plan: undefined };
    })(room);
  const { snapshot } = await committed;
  assert.equal(asked, 1);
  assert.ok(snapshot.setup?.deployment?.completed.includes('2-0'));
  assert.equal(snapshot.models?.filter(model => model.owner === 2 && model.position).length, 2);
});

test('The engine passes an empty AI redeployment step without calling the model', async () => {
  const seeded = combatPhase(2, 40);
  const formation = { reserves: [], passengers: [] };
  const room: Room = { ...roomWith({ ...seeded, firstPlayer: undefined, active: 1, phase: 0,
    setup: { sideWinner: 1, ready: [], defender: 1, declared: [1, 2], formations: { 1: formation, 2: formation },
      deployment: { next: null, skip: [], completed: ['1-0', '2-0'] }, redeployment: { next: 2, passes: 0 } },
  }), modelProvider: 'deepseek' };
  let finish!: (value: Room) => void;
  const published = new Promise<Room>(resolve => { finish = resolve; });
  const unavailable = async () => assert.fail('Model asked to pass an empty redeployment step');
  const db = { async replayEvents() { return []; }, async turnStartingState() { return undefined; }, async dispatch(_code, seat, command) {
    assert.equal(seat, 2);
    assert.deepEqual(command.action, { type: 'passRedeploy' });
    const snapshot = applyAction(room.snapshot, [], seat, command.action).state;
    return { version: room.version + 1, duplicate: false, room: { ...room, version: room.version + 1, snapshot } };
  } } satisfies Parameters<typeof practiceOpponent>[0];
  practiceOpponent(db, [], undefined, finish, error => { throw error; }, undefined, undefined, undefined, undefined,
    unavailable, unavailable)(room);
  const next = await published;
  assert.equal(next.snapshot.setup?.redeployment?.next, 1);
  assert.deepEqual(next.snapshot.models, room.snapshot.models);
});

test('Deployment search finds a narrow gap between coarse-grid points', () => {
  const seeded = combatPhase(2, 50);
  const knight = seeded.models!.find(model => model.owner === 2)!;
  Object.assign(knight, { position: null, shape: 'oval', width: 109, length: 170, diameter: 109 });
  const rectangle = (left: number, top: number, right: number, bottom: number) =>
    [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
  const board = layout.parse({ id: 'tight-deployment', name: 'Tight deployment', terrain: [], objectives: [],
    zones: { attacker: rectangle(7.8, .6, 12.2, 7.4), defender: rectangle(45, 0, 60, 44) } });
  const formation = { reserves: [], passengers: [] };
  const state: Snapshot = { ...seeded, firstPlayer: undefined, layout: board,
    setup: { sideWinner: 1, ready: [], defender: 1, formations: { 1: formation, 2: formation }, deployment: { next: 2, skip: [], completed: [] } } };
  const game = codexGame(roomWith(state), state, [board]);
  const [only, ...rest] = game.context.deploymentDecision?.units[0].positions ?? [];
  assert.equal(rest.length, 0);
  assert.deepEqual(only?.command.position, { x: 10, y: 4 });
  assert.doesNotThrow(() => game.makeCommand({ type: 'chooseDeploymentPosition', id: only.id }, true));
});

test('AI skips only combat phases without a legal attack or charge', () => {
  for (const [phase, targetX] of [[2, 25], [3, 13], [4, 7]] as const) {
    const empty = combatPhase(phase, 40);
    assert.equal(canSkipAiPhase(empty, 2), true, `empty phase ${phase}`);
    assert.equal(canSkipAiPhase(empty, 1), false, `inactive player in phase ${phase}`);
    assert.equal(canSkipAiPhase(combatPhase(phase, targetX), 2), false, `available action in phase ${phase}`);
  }
});

test('A Smokescreen opening sends the decision to the defending seat', () => {
  const state: Snapshot = { ...combatPhase(2, 20), scores: {
    1: { primary: 0, secondary: 0, cp: 1 }, 2: { primary: 0, secondary: 0, cp: 1 },
  } };
  state.phaseOpening = movementPhaseKey(state);
  const defender = state.models!.find(model => model.owner === 1)!;
  defender.keywords = [...(defender.keywords ?? []), 'SMOKE'];
  assert.equal(codexShouldDecide(state, undefined, 2), false);
  assert.equal(codexShouldDecide(state, undefined, 1), true);
  const game = codexGame(roomWith(state), state, [], undefined, undefined, 1);
  assert.equal(game.context.smokescreenChoices?.[0]?.id, defender.id);
  assert.equal(game.makeCommand({ type: 'resolveSmokescreen' }, true).action.type, 'resolveSmokescreen');
});

test('An engine-requested empty phase only automates the active seat approval', () => {
  const state = applyAction(combatPhase(2, 40), [], 2, { type: 'request' }).state;
  const room = roomWith(state);
  const reason = 'Движок · пустая фаза';
  assert.equal(canApproveEmptyAiPhase(room, 2, reason), false);
  room.events.push({ version: room.version, actor: 2, label: 'Переход · ИИ: ' + reason, voided: false });
  assert.equal(canApproveEmptyAiPhase(room, 2, reason), true);
  assert.equal(canApproveEmptyAiPhase(room, 1, reason), false);
  if (state.pending?.type !== 'transition') assert.fail('Expected a transition');
  state.pending.reaction = 1;
  assert.equal(canApproveEmptyAiPhase(room, 2, reason), false);
});

test('Codex handles Deadly Demise during the human turn and defers human wound allocation', () => {
  const state: Snapshot = { ...combatPhase(2, 11), active: 1, deadlyDemise: ['2-0-0-0'] };
  state.models!.find(model => model.owner === 2)!.wounds = 0;
  assert.equal(codexShouldDecide(state), true);
  const room = roomWith(state);
  assert.equal(codexGame(room, state, []).context.deadlyDemiseDecision?.action, 'resolveDeadlyDemise');
  const damage: Snapshot = { ...state, active: 2, deadlyDemiseDamage: [{ target: '1-0', wounds: 1 }] };
  assert.equal(codexShouldDecide(damage), false);
  assert.equal(canSkipAiPhase(damage, 2), false);
});

test('Empty Codex shooting requests a transition without consulting Codex and waits for the player', async () => {
  let room = { ...roomWith(combatPhase(2, 40)), code: 'EMPTYTEST1' };
  const actions: string[] = [];
  let finish!: () => void;
  const published = new Promise<void>(resolve => { finish = resolve; });
  const db = { async replayEvents() { return []; }, async turnStartingState() { return undefined; },
    async dispatch(_code, seat, command, _layouts, _missions, reason) {
      assert.equal(seat, 2);
      actions.push(command.action.type);
      const { state, label } = applyAction(room.snapshot, room.events, seat, command.action);
      const version = room.version + 1;
      room = { ...room, version, snapshot: state, events: [...room.events,
        { actor: seat, version, label: `${label} · ИИ: ${reason}`, voided: false }] };
      return { duplicate: false, version, room };
    },
  } satisfies Parameters<typeof practiceOpponent>[0];
  const queue = practiceOpponent(db, [], undefined, result => {
    if (result.snapshot.pending?.type === 'transition' && result.snapshot.pending.approvals.includes(2)) finish();
  }, error => { throw error; }, undefined, undefined, undefined, undefined, async () => {
    assert.fail('Codex should not handle an empty phase');
  });
  queue(room);
  await published;
  assert.deepEqual(actions, ['request', 'approve']);
  assert.equal(room.snapshot.phase, 2);
  assert.equal(applyAction(room.snapshot, room.events, 1, { type: 'approve' }).state.phase, 3);
});

test('Codex JSON output carries its own command rather than an index', () => {
  const move = { type: 'placeModel', id: '2-0-0-0', position: { x: 27.2, y: 18.6 }, angle: 37 };
  const reply = { kind: 'action', payload: JSON.stringify(move), reason: 'Выход за руину' };
  const event = JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(reply) } });
  assert.deepEqual(codexGameAction(JSON.parse(parseCodexDecision(event + '\n{broken').payload), 8).action, move);
  assert.throws(() => codexGameAction({ ...move, override: 'avoid engine' }, 8), /недоступны/);
});

test('Deployment command aliases preserve the selected model and reject conflicting identifiers', () => {
  const position = { x: 18, y: 8 };
  const payload = { action: 'deployGrid', unit: '2-0', anchor: '2-0-0-0', position, modelsPerRow: 1 };
  assert.deepEqual(codexGameAction(payload, 22).action, { type: 'deployGrid', id: '2-0-0-0', position, modelsPerRow: 1 });
  assert.throws(() => codexGameAction({ ...payload, id: '2-1-0-0' }, 22), /противоречащих/);
  assert.throws(() => codexGameAction({ ...payload, unit: '2-1' }, 22), /ID модели/);
});

test('A long Codex explanation cannot discard an otherwise valid action or query', () => {
  const reason = 'Пояснение тактического решения. '.repeat(15);
  for (const [kind, payload] of [
    ['query', JSON.stringify([{ tool: 'schema', action: 'declareFormation' }])],
    ['action', JSON.stringify({ type: 'declareFormation', formation: { reserves: [9], deepStrike: [9], passengers: [] } })],
  ]) {
    const event = JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify({ kind, payload, reason }) } });
    const parsed = parseCodexDecision(event);
    assert.equal(parsed.kind, kind);
    assert.equal(parsed.payload, payload);
    assert.equal(parsed.reason, reason.trim().slice(0, 240));
  }
});

test('Codex trace contains the sent context, the malformed reply and its validation error', () => {
  const code = 'TRACE-TEST';
  appendCodexTrace(code, 8, { type: 'request', prompt: 'Round 2, board A' });
  const event = JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: '{"kind":"bogus"}' } });
  assert.throws(() => parseCodexDecision(event, entry => appendCodexTrace(code, 8, entry)), /Неверный формат ответа/);
  appendCodexTrace(code, 8, { type: 'cli-error', stderr: 'Proxy http://user:secret@127.0.0.1:8080 responded 407' });
  const trace = codexTraceForRoom(code);
  assert.deepEqual(trace.map(({ event }) => event.type), ['request', 'response', 'response-error', 'cli-error']);
  assert.equal(trace[0].event.prompt, 'Round 2, board A');
  assert.match(String(trace[2].event.reason), /kind/);
  assert.doesNotMatch(JSON.stringify(trace), /user:secret/);
  assert.deepEqual(codexTraceForRoom('OTHER-ROOM'), []);
});

test('Codex tools explain a command and keep rejected or speculative commands out of the room', async () => {
  const state = { ...combatPhase(2, 40), firstPlayer: 1 as const, phase: 1, active: 1 as const };
  state.models!.find(model => model.owner === 2)!.position = { x: 5.04, y: 10 };
  const room = roomWith(state);
  const game = codexGame(room, room.snapshot, []);
  assert.deepEqual(await game.query([{ tool: 'commands', search: 'chooseRole' }]), [['chooseRole']]);
  const [schema] = await game.query([{ tool: 'schema', action: 'chooseRole' }]) as { properties: object }[];
  assert.ok('role' in schema.properties);
  const [failed] = await game.query([{ tool: 'validate', action: { type: 'request' } }]) as { error: string }[];
  assert.ok(failed.error);
  assert.deepEqual(game.compactContext().unitTokens?.find(unit => unit.id === '2-0')?.position, [5, 10, 0]);
  const [models] = await game.query([{ tool: 'models', units: ['2-0'] }]) as NonNullable<Snapshot['models']>[];
  assert.deepEqual(models.map(model => model.position), [{ x: 5.04, y: 10 }]);
  assert.equal(room.snapshot.pending, initial.pending);
  assert.equal(codexShouldDecide(room.snapshot), false);
});

test('Codex controller retries a rejected direct command and never calls a bot shortlist', async () => {
  const roster = [{ name: 'Test team', models: [{ name: 'Test model', count: 1, movement: 6, wounds: 2, oc: 1, keywords: ['INFANTRY'],
    footprint: { shape: 'round' as const, diameter: 32 } }] }];
  const seeded = applyAction(initial, [], 2, { type: 'setRoster', roster }).state;
  seeded.models![0].position = { x: 25, y: 18 };
  const board = layout.parse({ id: 'test-field', name: 'Test Field', terrain: [], objectives: [] });
  const room = { ...roomWith({ ...seeded, layout: board, firstPlayer: 2, phase: 1, active: 2 }),
    codexTactics: { version: 'test-version', text: 'Keep the objective covered.' }, codexPlan: 'Hold the centre.' };
  const position = { x: 27.2, y: 18.6 };
  let asks = 0;
  let complete!: () => void;
  const published = new Promise<void>(resolve => { complete = resolve; });
  const db = { async replayEvents() { return []; }, async turnStartingState() { return undefined; }, async dispatch(_code, seat, command, _layouts, _missions, _reason, plan) {
    assert.equal(seat, 2);
    assert.equal(plan, 'Support the centre from cover.');
    assert.deepEqual(command.action, { type: 'placeModel', id: '2-0-0-0', position });
    const applied = applyAction(room.snapshot, [], seat, command.action).state;
    return { duplicate: false, version: room.version + 1, room: roomWith({ ...applied, finished: 'Тест завершён' }) };
  } } satisfies Parameters<typeof practiceOpponent>[0];
  const queue = practiceOpponent(db, [], undefined, result => {
    assert.deepEqual(result.snapshot.models?.[0].position, position);
    complete();
  }, error => { throw error; }, undefined, undefined, undefined, undefined, async (context, _query, rejection) => {
    assert.ok(!('options' in (context as object)));
    assert.deepEqual(context && (context as { tacticalGuidance: unknown }).tacticalGuidance, room.codexTactics);
    assert.equal(context && (context as { currentPlan: unknown }).currentPlan, room.codexPlan);
    asks++;
    if (asks === 1) return { payload: { type: 'editModelFreely', id: '2-0-0-0' }, reason: '' };
    assert.match(rejection ?? '', /недоступны/);
    return { payload: { type: 'placeModel', id: '2-0-0-0', position }, reason: 'Двигаюсь к цели', plan: 'Support the centre from cover.' };
  });
  queue(room);
  await published;
  assert.equal(asks, 2);
  assert.deepEqual(codexTraceForRoom(room.code).slice(-2).map(entry => entry.event.type),
    ['action-rejected', 'action-applied']);
});
