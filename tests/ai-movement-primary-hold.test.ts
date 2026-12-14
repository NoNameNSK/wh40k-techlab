import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, missionPack, type ModelProfile, type Room, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, effectiveControl, movementHoldRisk, movementPrimaryForecast, reachesLastVitalLinkCap, type DecisionFrame } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';

const board = layout.parse({ id: 'objective-reply', name: 'Objective reply', terrain: [], objectives: [
  { name: 'Домашняя цель защитника', marker: { x: 10, y: 20 } },
  { name: 'Центральная цель', marker: { x: 30, y: 20 } },
  { name: 'Домашняя цель атакующего', marker: { x: 52, y: 20 } },
] });
const pack = missionPack.parse({ name: 'Test pack', dispositions: ['A', 'B'], primary: { A: { A: 'Vital Link', B: 'Vital Link' }, B: { A: 'Vital Link', B: 'Vital Link' } },
  secondary: [{ id: 'centre-ground', name: 'Centre Ground' }, { id: 'cleanse', name: 'Cleanse' }], scoring: { primaryMax: 45, primaryPerRound: 15, secondaryMax: 45 } });
const squad: ModelProfile = { name: 'Infantry', count: 1, movement: 6, oc: 1, wounds: 2, keywords: ['INFANTRY'],
  footprint: { shape: 'round', diameter: 32 } };
const foe = { ...squad, name: 'Counter', oc: 2 };
const play = (state: Snapshot, seat: Seat, action: Parameters<typeof applyAction>[3]) =>
  applyAction(state, [], seat, action, [board], pack).state;
const rosters = play(play(initial, 1, { type: 'setRoster', roster: [{ name: 'Holder', points: 60, models: [squad] },
  { name: 'Support', points: 60, models: [squad] }] }), 2, {
  type: 'setRoster', roster: [{ name: 'Counter', points: 60, models: [foe] }],
});
const missionPlayer = { mode: 'tactical' as const, disposition: 'A', primary: 'Vital Link', active: [], spent: [], earned: {}, replaced: false };
const policy = { ...activeTacticalPolicy, exactPrimaryMovement: true, objectiveHoldReply: true };
function scene(round = 2, firstPlayer: Seat = 1, supportX = 24): Snapshot {
  return { ...rosters, layout: board, round, firstPlayer, active: 1, phase: 1, pending: null,
    setup: { sideWinner: 1, defender: 1, ready: [], declared: [] },
    missions: { pack, queued: [], players: { 1: missionPlayer, 2: missionPlayer } },
    scores: { 1: { primary: 0, secondary: 0, cp: 0 }, 2: { primary: 0, secondary: 0, cp: 0 } },
    models: rosters.models!.map((model, i) => ({ ...model, position: [
      { x: 27.9, y: 20 }, { x: supportX, y: 20 }, { x: 36.5, y: 20 },
    ][i] })) };
}
const frame = (state: Snapshot): DecisionFrame => ({
  state, turnStart: state, actor: 1, layouts: [state.layout!], missions: pack,
  profile: 'territory', tacticalPolicy: policy,
});
const payout = (state: Snapshot, timing: 'command' | 'turn' | 'battle', forSeat: Seat) =>
  awardMissionsAtTransition(structuredClone(state), timing, [], state)
    .filter(award => award.category === 'primary' && award.player === forSeat)
    .reduce((sum, award) => sum + award.delta, 0);

test('Vital Link movement models the actual EOT and later Command awards separately', () => {
  const state = scene();
  const amount = movementPrimaryForecast(frame(state), state);
  assert.deepEqual(amount, { now: 2, hold: 8, denial: 0 });
  assert.equal(amount.now, payout({ ...state, phase: 4 }, 'turn', 1));
  assert.equal(amount.hold, payout({ ...state, phase: 0, round: 3 }, 'command', 1));
});

test('already-earned round VP and the game cap apply; an unstarted Maintain Control is not scored', () => {
  const state = scene();
  state.scores![1]!.primary = 44;
  state.scoringByRound = { 1: { '2': { primary: 15, secondary: 0 } } };
  assert.deepEqual(movementPrimaryForecast(frame(state), state), { now: 0, hold: 1, denial: 0 });
  state.scoringByRound = {};
  assert.deepEqual(movementPrimaryForecast(frame(state), state), { now: 1, hold: 0, denial: 0 });
  const marked = { ...scene(), missionObjectiveTokens: [{ id: 'link-test', owner: 1 as const, kind: 'link' as const,
    objective: 1, turn: 5 }] };
  assert.equal(movementPrimaryForecast(frame(marked), marked).now, 3);
});

test('a legal opponent move takes a weak marker without undoing the earlier award', () => {
  const state = scene();
  const reply = { ...state, active: 2 as const };
  const counter = reply.models!.find(model => model.owner === 2)!;
  const answered = play(reply, 2, { type: 'moveUnit', id: counter.id, position: { x: 31, y: 20 } });
  assert.equal(effectiveControl(state)[1].controller, 1);
  assert.equal(effectiveControl(answered)[1].controller, 2);
  assert.deepEqual(movementPrimaryForecast(frame(state), state, answered), { now: 2, hold: 0, denial: 0 });
  assert.equal(movementHoldRisk(frame(state), state), 8);
  assert.equal(payout({ ...answered, active: 1, round: 3, phase: 0 }, 'command', 1), 0);
});

test('extra OC that holds through the same legal reply is not discounted', () => {
  const state = scene(2, 1, 30);
  state.models![1].position = { x: 30, y: 17.9 };
  state.models![1].oc = 2;
  assert.equal(movementPrimaryForecast(frame(state), state).hold, 8);
  assert.equal(movementHoldRisk(frame(state), state), 0);
});

test('first seat can still be answered in round five, but last seat cannot', () => {
  const first = scene(5, 1);
  const last = scene(5, 2);
  for (const state of [first, last]) state.models![1].position = { x: 52, y: 20 };
  assert.equal(movementPrimaryForecast(frame(first), first).hold, 10);
  assert.equal(movementPrimaryForecast(frame(first), first).now, 10);
  assert.equal(movementHoldRisk(frame(last), last), 0);
  assert.equal(movementPrimaryForecast(frame(last), last).now, 20);
  assert.equal(movementPrimaryForecast(frame(last), last).hold, 0);
});

test('normal movement candidates stay dispatchable through the match reducer', () => {
  const s = scene();
  const actions = candidates(frame(s)).filter(decision => decision.movement);
  assert.ok(actions.length);
  assert.ok(actions.some(({ action }) => {
    try { return play(s, 1, action).models !== s.models; } catch { return false; }
  }));
});

for (const selected of [undefined, policy]) test(
  selected ? 'practice opponent can dispatch a mission move with an explicit policy' :
    'standard practice opponent dispatches a legal mission move with no policy override',
  { timeout: 20000 }, async () => {
  const { practiceOpponent } = await import('../apps/server/ai-room.ts');
  const s = scene();
  s.active = 2;
  s.firstPlayer = 2;
  const room: Room = { code: 'training', seats: 2, version: 112, snapshot: s, events: [], practice: 'listhammer' };
  let decision: Parameters<typeof applyAction>[3] | undefined;
  const completed = await new Promise<Room>((resolve, reject) => {
    const db = {
      turnStartingState: async () => s,
      replayEvents: async () => [],
      dispatch: async (_code: string, seat: Seat, command: { action: Parameters<typeof applyAction>[3] }) => {
        const next = play(room.snapshot, seat, command.action);
        decision = command.action;
        return { room: { ...room, version: 113, snapshot: { ...next, finished: 'test complete' } } };
      },
    } as unknown as import('../apps/server/database.ts').Database;
    practiceOpponent(db, [board], pack, resolve, reject, selected, { firstRound: 1, maxSearches: 0 })(room);
  });
  assert.equal(completed.version, 113);
  assert.ok(decision?.type === 'moveUnit' || decision?.type === 'reformUnit');
  assert.equal(effectiveControl(completed.snapshot)[1].controller, 2);
});

test('denial only counts the enemy Command before they can move', () => {
  const state = scene();
  const occupied = structuredClone(state);
  occupied.models![2].position = { x: 31.9, y: 20 };
  assert.equal(movementPrimaryForecast(frame(state), occupied).denial, -8);
  const later = { ...state, round: 4, firstPlayer: 2 as const };
  assert.equal(movementPrimaryForecast(frame(later), { ...occupied, round: 4, firstPlayer: 2 }).denial, 0);
});

test('a reducer-legal round-five retake removes only the first player’s unbanked battle bonus', () => {
  const s = scene(5, 1);
  s.models![1].position = { x: 49.5, y: 20 };
  s.models![2].position = { x: 57.5, y: 20 };
  const enemy = { ...s, active: 2 as const };
  const after = play(enemy, 2, { type: 'moveUnit', id: s.models![2].id, position: { x: 53.25, y: 20 } });
  assert.equal(effectiveControl(after)[2].controller, 2);
  assert.deepEqual(movementPrimaryForecast(frame(s), s, after), { now: 10, hold: 0, denial: 0 });
  assert.equal(movementHoldRisk(frame(s), s), 10);
  assert.equal(payout({ ...s, phase: 4 }, 'battle', 1), 10);
  assert.equal(payout({ ...after, phase: 4 }, 'battle', 1), 0);
  const last = { ...s, firstPlayer: 2 as const };
  assert.equal(movementPrimaryForecast(frame(last), last).now, 20);
  assert.equal(movementHoldRisk(frame(last), last), 0);
});

test('wider diagnostic does not change the normal movement candidate list', () => {
  const s = scene();
  const normal = candidates(frame(s));
  let report;
  const diagnosed = candidates({ ...frame(s), auditMovement: result => { report = result; } });
  assert.deepEqual(diagnosed, normal);
  assert.ok(report);
});

test('Vital Link: an actual legal charge can break the hold even when the normal move cannot', () => {
  const s = scene();
  const rival = s.models![2];
  rival.position = { x: 40.5, y: 20 };
  assert.equal(movementHoldRisk(frame(s), s), 0);
  const shotWindow = { ...s, active: 2 as const, phase: 3 };
  const roll = { type: 'rollCharge' as const, id: rival.id, targets: [s.models![0].id] };
  const move = { type: 'moveUnit' as const, id: rival.id, position: { x: 29.5, y: 20 } };
  const short = withRecordedMatchRandom([1, 1], () => play(shotWindow, 2, roll), true);
  assert.throws(() => play(short, 2, move));
  const long = withRecordedMatchRandom([6, 6], () => play(shotWindow, 2, roll), true);
  const retake = play(long, 2, move);
  assert.equal(effectiveControl(retake)[1].controller, 2);
  assert.equal(payout({ ...retake, active: 1, phase: 0, round: 3 }, 'command', 1), 0);
  assert.deepEqual(movementPrimaryForecast(frame(s), s, retake), { now: 2, hold: 0, denial: 0 });
});

test('Vital Link: a verified shot can break the hold without entering the marker', () => {
  const s = structuredClone(scene());
  s.armies![2]![0].models[0].weapons = [{ name: 'Test profile', range: 24, attacks: 1, hit: 2, strength: 9,
    ap: -4, damage: 3, count: 1, keywords: [] }];
  Object.assign(s.armies![1]![0].models[0], { toughness: 4, save: 5 });
  s.models![2].position = { x: 43, y: 20 };
  assert.equal(movementHoldRisk(frame(s), s), 0);
  const shooting = { ...s, active: 2 as const, phase: 2 };
  const proposed = play(shooting, 2, { type: 'proposeShot', attacker: s.models![2].id, target: s.models![0].id, weapon: 0 });
  assert.equal(proposed.pending?.type, 'shot');
  const replied = (roll: number) => withRecordedMatchRandom(Array(16).fill(roll), () => play(proposed, 1, { type: 'approve' }), true);
  const miss = replied(1);
  const hit = replied(5);
  assert.equal(effectiveControl(miss)[1].controller, 1);
  assert.notEqual(effectiveControl(hit)[1].controller, 1);
  assert.equal(payout({ ...hit, active: 1, phase: 0, round: 3 }, 'command', 1), 0);
  assert.deepEqual(movementPrimaryForecast(frame(s), s, hit), { now: 2, hold: 0, denial: 0 });
});

test('offline combat stress test leaves production choice and the original board untouched', async () => {
  const { auditCombatHold } = await import('../scripts/audit-combat-hold.ts');
  const s = structuredClone(scene());
  s.armies![2]![0].models[0].weapons = [{ name: 'Test profile', range: 24, attacks: 1, hit: 2, strength: 9,
    ap: -4, damage: 3, count: 1, keywords: [] }];
  Object.assign(s.armies![1]![0].models[0], { toughness: 4, save: 5 });
  s.models![2].position = { x: 43, y: 20 };
  const before = structuredClone(s);
  const reference = candidates(frame(s))[0];
  const diagnostic = auditCombatHold(frame(s), s, [11, 71, 1717, 81173, 415071]);
  assert.ok(diagnostic.trials.some(trial => trial.type === 'fire' && trial.status === 'resolved' && trial.loss === 8));
  assert.deepEqual(s, before);
  assert.deepEqual(candidates(frame(s))[0], reference);
});

test('group planning reopens the roster plan on a control change without a casualty', async () => {
  const { executionRosterKey } = await import('../apps/server/ai-roster-plan.ts');
  const s = scene();
  const next = structuredClone(s);
  next.models![1].position = { x: 30, y: 17.9 };
  assert.equal(executionRosterKey(s, 1), executionRosterKey(next, 1));
  assert.notEqual(executionRosterKey(s, 1, true), executionRosterKey(next, 1, true));
  const inessential = structuredClone(s);
  inessential.models![1].position!.x -= .25;
  assert.equal(executionRosterKey(s, 1, true), executionRosterKey(inessential, 1, true));
  const spent = structuredClone(s);
  spent.models![1].movementUsed = { phase: '2:1:1', distance: 1 };
  assert.notEqual(executionRosterKey(s, 1, true), executionRosterKey(spent, 1, true));
});

test('group-hold score values a legal backup contribution on a threatened marker, not on safe ground', async () => {
  const { groupHoldValue } = await import('../apps/server/ai-roster-plan.ts');
  const s = scene();
  s.models![1].oc = 2;
  const move = { type: 'moveUnit' as const, id: s.models![1].id, position: { x: 28.8, y: 17.9 } };
  const supported = play(s, 1, move);
  assert.equal(effectiveControl(supported)[1].controller, 1);
  assert.ok(groupHoldValue(supported, 1) > groupHoldValue(s, 1));
  assert.ok(movementHoldRisk(frame(s), s) > movementHoldRisk(frame(s), supported));
  const unopposed = structuredClone(s);
  unopposed.models![2].position = { x: 55, y: 38 };
  assert.equal(groupHoldValue(unopposed, 1), groupHoldValue(play(unopposed, 1, move), 1));
});

test('succession: a different unit holds after an identical lethal shot and earns primary', async () => {
  const { prepareHolderSuccession, rankRosterPlanMoves } = await import('../apps/server/ai-roster-plan.ts');
  const s = scene();
  s.armies![2]![0].models[0].weapons = [{ name: 'Test', range: 24, attacks: 1, hit: 2, strength: 9,
    ap: -4, damage: 3, count: 1, keywords: [] }];
  Object.assign(s.armies![1]![0].models[0], { toughness: 4, save: 5 });
  s.models![2].position = { x: 43, y: 20 };
  const [holder, support, attacker] = s.models!;
  const near = { type: 'moveUnit' as const, id: support.id, position: { x: 28.8, y: 17.9 } };
  const far = { type: 'moveUnit' as const, id: support.id, position: { x: 24, y: 18 } };
  const preview = (action: Parameters<typeof play>[2]) => play(s, 1, action);
  const ranked = rankRosterPlanMoves(s, {
    actor: 1, round: 2, revision: 1, secondary: [], cp: 0, holderSuccession: true,
    units: [{ unit: '1-1', name: 'Support', role: 'escort', location: 'field', now: { round: 2, task: 'support' },
      next: { round: 3, task: 'hold' }, reconsider: 'holder lost' }],
  }, [{ action: far, reason: 'far' }, { action: near, reason: 'near' }], preview);
  assert.deepEqual(ranked[0]?.option.action, near);
  assert.match(ranked[0]?.option.reason ?? '', /смену/);
  for (const action of [near, far]) {
    const pending = play({ ...preview(action), phase: 2, active: 2 }, 2,
      { type: 'proposeShot', attacker: attacker.id, target: holder.id, weapon: 0 });
    const resolved = withRecordedMatchRandom(Array(16).fill(5), () => play(pending, 1, { type: 'approve' }), true);
    assert.equal(resolved.models?.find(piece => piece.id === holder.id)?.wounds, 0);
    assert.equal(payout({ ...resolved, active: 1, phase: 0, round: 3 }, 'command', 1), action === near ? 8 : 0);
  }
  const zero = structuredClone(preview(near));
  zero.models![1].oc = 0;
  assert.equal(prepareHolderSuccession(s, 1)?.(zero, '1-1'), 0);
  const shocked = structuredClone(preview(near));
  shocked.models![1].battleShocked = true;
  assert.equal(prepareHolderSuccession(s, 1)?.(shocked, '1-1'), 0);
  assert.equal(prepareHolderSuccession({ ...s, round: 5, firstPlayer: 2 }, 1), undefined);
});

test('final Vital Link cap guard distinguishes real scoring slack from markers and reply risk',()=>{
 const state=scene(5,2);
 state.scores![1]!.primary=36;
 assert.equal(reachesLastVitalLinkCap(frame(state)),true);
 const unheld=effectiveControl(state).map((row,index)=>index===1?{...row,controller:null}:row);
 assert.equal(reachesLastVitalLinkCap(frame(state),unheld),false);
 assert.equal(reachesLastVitalLinkCap(frame({...state,firstPlayer:1})),false);
 state.scores![1]!.primary=34;
 assert.equal(reachesLastVitalLinkCap(frame(state)),false);
 state.missionObjectiveTokens=[{owner:1,objective:1,kind:'link',turn:7}];
 assert.equal(reachesLastVitalLinkCap(frame(state)),true);
});
