import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, objectiveControlForState, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { attackHudUnits, objectiveBadge, profileDamageEstimate, replayPointSwings, unspentChargeUnits, type Shot } from '../apps/web/battle-hud.ts';
import { forwardTeamOpening } from '../apps/server/ai-forward-team.ts';
import { candidates, defensiveControlChange, type Decision } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';

const rect = (l: number, t: number, r: number, b: number) =>
  [{ x: l, y: t }, { x: r, y: t }, { x: r, y: b }, { x: l, y: b }];
const board = layout.parse({ id: 'aging-cases', name: 'Aging cases', terrain: [],
  zones: { defender: rect(0, 34, 60, 44), attacker: rect(0, 0, 60, 10) },
  objectives: [{ name: 'Домашняя цель атакующего', marker: { x: 12, y: 6 } }, { name: 'Центр', marker: { x: 30, y: 21 } }] });
const infantry: ModelProfile = { name: 'Patrol', count: 1, movement: 8, wounds: 4, oc: 2, toughness: 4, save: 4,
  keywords: ['INFANTRY'], footprint: { shape: 'round', diameter: 32 },
  weapons: [{ name: 'Blade', range: null, attacks: 5, hit: 3, strength: 6, ap: -1, damage: 2, count: 1, keywords: [] }] };
const rostered = applyAction(applyAction(initial, [], 1, { type: 'setRoster', roster: [
  { name: 'Strike', points: 150, models: [infantry] }, { name: 'Screen', points: 65, models: [infantry] },
  { name: 'Holder', points: 60, models: [infantry] },
] }).state, [], 2, { type: 'setRoster', roster: [{ name: 'Target', points: 180, models: [infantry] }] }).state;
const state: Snapshot = { ...rostered, layout: board, active: 1, firstPlayer: 1, round: 2, phase: 1,
  setup: { sideWinner: 2, ready: [], defender: 2 }, models: rostered.models?.map((m, i) => ({ ...m, position:
    [{ x: 18, y: 14 }, { x: 22, y: 15 }, { x: 30, y: 21 }, { x: 27, y: 27 }][i] })) };

test('visible OC is separate from the retained control floor (and tied vs empty)', () => {
  const withLock: Snapshot = { ...state, objectiveState: [{ controller: 2, secured: 2, securedControl: 5 }, { controller: 1 }] };
  const actual = objectiveControlForState(withLock, false);
  assert.deepEqual(actual[0].oc, { 1: 0, 2: 0 });
  assert.deepEqual(objectiveControlForState(withLock)[0].oc, { 1: 0, 2: 5 });
  assert.match(objectiveBadge(actual[0].oc, actual[0].controller, 2, 1).description, /Пустая.*Закреплена: Игрок 2/);
  assert.equal(objectiveBadge({ 1: 2, 2: 2 }, null).control, 'Спорная');
});

test('a split or extra attack retains all attackers and inherits its default target; forecast is explicitly unavailable', () => {
  const shot: Shot = { type: 'shot', player: 1, approvals: [1], attacker: '1-0-0-0', target: '2-0-0-0', weapon: 0,
    additionalWeapons: [{ attacker: '1-1-0-0', weapon: 0, splitTargets: [{ target: '2-5-0-0', attacks: 1 }] }] };
  assert.deepEqual(attackHudUnits(shot), { attackers: ['1-0', '1-1'], targets: ['2-0', '2-5'] });
  assert.equal(profileDamageEstimate(state, shot), undefined);
  const basic = { ...shot, attacker: state.models![0].id, target: state.models![3].id, additionalWeapons: undefined, mode: 'melee' as const };
  const estimate = profileDamageEstimate(state, basic);
  assert.ok(estimate !== undefined && estimate > 0 && estimate <= 4);
  assert.equal(profileDamageEstimate(state, basic), estimate);
});

const move = (id: string, x: number, y: number, intent: 'attack' | 'support', targetUnit?: string): Decision => ({
  action: { type: 'moveUnit', id, position: { x, y } }, movement: {
    fixed: 0, score: 3, intent, targetUnit,
    features: { mission: 0, concealment: 0, safety: 0, territory: 0, role: 0, nextTurn: 0 },
  },
});
const ranked = [move(state.models![0].id, 22, 19, 'attack', '2-0'), move(state.models![1].id, 21, 22.5, 'support')];
const preview = (action: Decision['action'], from: Snapshot) => {
  try {
    return applyAction(from, [], 1, action, [board]).state;
  } catch (error) {
    if (!(error instanceof MatchError)) throw error;
  }
};

test('screen and strike can complete in the same window, leaving separate holder on the point', () => {
  const team = forwardTeamOpening(state, 1, ranked, preview);
  assert.ok(team);
  assert.deepEqual([team.screen, team.strike, team.holder], ['1-1', '1-0', '1-2']);
  const screened = preview(team.opening.action, state)!;
  const followed = preview(team.followUp.action, screened)!;
  assert.equal(objectiveControlForState(followed)[1].controller, 1);
  assert.deepEqual(followed.models?.[2].position, state.models![2].position);
});

test('coordination rejects a blocked follow-up, a next-turn-only attack and a missing holder', () => {
  assert.equal(forwardTeamOpening(state, 1, ranked, (action, from) => from === state ? preview(action, from) : undefined), undefined);
  assert.equal(forwardTeamOpening(state, 1, [{ ...ranked[0], movement: { ...ranked[0].movement!, attackSetup: 1 } }, ranked[1]], preview), undefined);
  assert.equal(forwardTeamOpening({ ...state, models: state.models?.filter((_, i) => i !== 2) }, 1, ranked, preview), undefined);
});

test('countercharge counts only actual flips, not loss of excess OC', () => {
  const before = [{ controller: 1 as const, oc: 14 }];
  assert.deepEqual(defensiveControlChange(before, [{ ...before[0] }], 1), { lost: 0, gained: 0 });
  assert.deepEqual(defensiveControlChange(before, [{ controller: null }], 1), { lost: 1, gained: 0 });
});

test('charge reaction leaves a legal finish option when there are no countercharge candidates', () => {
  const window: Snapshot = { ...state, phase: 3, pending: { type: 'transition', approvals: [1], reaction: 2 },
    scores: { 1: { primary: 0, secondary: 0, battleReady: 0, cp: 0 }, 2: { primary: 0, secondary: 0, battleReady: 0, cp: 0 } } };
  const options = candidates({ state: window, turnStart: state, actor: 2, layouts: [board],
    tacticalPolicy: { ...activeTacticalPolicy, aggressiveTrade: true } });
  assert.equal(options[0]?.action.type, 'finishReaction');
  assert.doesNotThrow(() => applyAction(window, [], 2, options[0].action, [board]));
});

test('Heroic Intervention spends CP for a strong reply with control intact, but holds for a weak reply', () => {
  const arena: Snapshot = { ...state, phase: 3, active: 2, pending: { type: 'transition', approvals: [2], reaction: 1 },
    scores: { 1: { primary: 0, secondary: 0, battleReady: 0, cp: 1 }, 2: { primary: 0, secondary: 0, battleReady: 0, cp: 0 } },
    charges: { '2-0': { phase: '2:2:3', targets: ['1-2'], dice: [3, 4], moved: true, successful: true } },
    models: state.models?.map((m, i) => ({ ...m, oc: i === 2 ? 5 : i === 3 ? 1 : m.oc, battleShocked: i === 1,
      position: [{ x: 24.5, y: 21 }, { x: 10, y: 10 }, { x: 30, y: 21 }, { x: 28.6, y: 21 }][i] })) };
  const choose = (snapshot: Snapshot) => candidates({ state: snapshot, turnStart: state, actor: 1, layouts: [board],
    tacticalPolicy: { ...activeTacticalPolicy, aggressiveTrade: true } })[0]?.action;
  const changeProfile = (snapshot: Snapshot, seat: 1 | 2, unit: number, attacks: number): Snapshot => ({
    ...snapshot, armies: { ...snapshot.armies, [seat]: snapshot.armies![seat]!.map((entry, index) => index !== unit ? entry :
      { ...entry, models: entry.models.map(profile => ({ ...profile, weapons: profile.weapons?.map(w => ({ ...w, attacks })) })) }) },
  });
  const strong = changeProfile(changeProfile(arena, 1, 0, 16), 2, 0, 1);
  const strongReply = choose(strong);
  assert.equal(strongReply?.type, 'rollCountercharge');
  const next = applyAction(strong, [], 1, strongReply!, [board]).state;
  assert.equal(next.scores?.[1]?.cp, 0);
  assert.equal(objectiveControlForState(next)[1].controller, 1);
  const weak = changeProfile(changeProfile(arena, 1, 0, 1), 2, 0, 16);
  const pass = choose(weak);
  assert.equal(pass?.type, 'finishReaction');
  const held = applyAction(weak, [], 1, pass!, [board]).state;
  assert.equal(held.scores?.[1]?.cp, 1);
});

test('the replay lists confirmed score swings with original slider indices, excluding voided awards', () => {
  const score = (left: number, right: number): Snapshot => ({ ...state, scores: {
    1: { primary: left, secondary: 0, battleReady: 0, cp: 0 },
    2: { primary: right, secondary: 0, battleReady: 0, cp: 0 },
  } });
  const event = (version: number, left: number, right: number, voided = false) =>
    ({ version, actor: 1 as const, voided, label: 'Начисление · ИИ: прогноз 9 VP', after: score(left, right) });
  const report = replayPointSwings(score(0, 0), [event(4, 3, 0), event(6, 18, 0, true), event(9, 3, 5), event(12, 4, 6)]);
  assert.deepEqual(report.map(({ frame, version, deltas }) => [frame, version, deltas]), [
    [3, 9, [0, 5]], [1, 4, [3, 0]],
  ]);
  assert.ok(report.every(entry => !entry.label.includes('прогноз')));
});

test('phase reminder warns on a real optional charge for the acting seat only', () => {
  const current: Snapshot = { ...state, phase: 3, pending: { type: 'transition', approvals: [], reaction: null },
    models: state.models?.map((model, i) => i === 0 ? { ...model, position: { x: 25, y: 21 } } : model) };
  assert.ok(unspentChargeUnits(current, 1).includes('Strike'));
  assert.deepEqual(unspentChargeUnits(current, 2), []);
});
