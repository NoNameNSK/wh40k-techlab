import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Snapshot } from '@techlab/protocol';
import { distinctCompleteOpponentReplies, onlyMandatoryFinalReplies, prioritize, reviseCoordinatedPlan, simulatedMatchPoints, type CoordinatedPlan } from '../apps/server/ai-plan-simulation.ts';
import type { Decision } from '../apps/server/ai-policy.ts';

const action = (id: string): Decision => ({ action: { type: 'setUnitAction', performing: true, id } });
const plan: CoordinatedPlan = { name: 'mission', opening: action('1-1-0'), continuation: 'mission', units: ['1-1', '1-2'] };
const state = { models: [{ id: '1-1-0', owner: 1, wounds: 0 }, { id: '1-2-0', owner: 1, wounds: 1 },
  { id: '1-3-0', owner: 1, wounds: 1 }, { id: '2-1-0', owner: 2, wounds: 1 }] } as unknown as Snapshot;

test('final comparison only waives reply diversity for a complete game with forced replies', () => {
  const end = { round: 5, firstPlayer: 2 as const };
  const approval = { seat: 2 as const, action: { type: 'approve' as const } };
  const passive = { status: 'complete', finishedBattle: true, actions: [approval] };
  assert.equal(onlyMandatoryFinalReplies(end, [{ outcome: passive }], 2), true);
  assert.equal(onlyMandatoryFinalReplies({ ...end, round: 4 }, [{ outcome: passive }], 2), false);
  assert.equal(onlyMandatoryFinalReplies(end, [{ outcome: { ...passive, finishedBattle: false } }], 2), false);
  const counter = { seat: 2 as const, action: { type: 'resolveCounteroffensive' as const } };
  assert.equal(onlyMandatoryFinalReplies(end,
    [{ outcome: passive }, { outcome: { ...passive, actions: [approval, counter] } }], 2), false);
});

test('different approval sequences do not count as different opponent tactics', () => {
  const reply = (x: number) => ({ seat: 2 as const, action: {
    type: 'moveUnit' as const, id: '2-1-0-0', position: { x, y: 12 },
  } });
  const approval = { seat: 2 as const, action: { type: 'approve' as const } };
  const trial = (actions: (ReturnType<typeof reply> | typeof approval)[]) => ({ outcome: { status: 'complete', actions } });
  assert.equal(distinctCompleteOpponentReplies([trial([reply(6)]), trial([approval, reply(6), approval])], 2), 1);
  assert.equal(distinctCompleteOpponentReplies([trial([reply(6)]), trial([approval, reply(8), approval])], 2), 2);
});

test('the attacking reply can pressure a unit the coordinated plan depends on', () => {
  const shot = (target: string): Decision => ({ action: { type: 'proposeShot', attacker: '2-1-0', target, weapon: 0 } });
  const incidental = shot('1-3-0'), linked = shot('1-2-0');
  assert.equal(prioritize([incidental, linked], plan, 2, 1, 'baseline')[0], incidental);
  assert.equal(prioritize([incidental, linked], plan, 2, 1, 'attack')[0], linked);
});

test('a mission continuation can prioritize Plunder and leave a retreat from objectives to the regular policy', () => {
  const loss: Decision = { action: { type: 'moveUnit', id: '1-2-0', position: { x: 13, y: 8 } },
    movement: { fixed: 0, score: 1, intent: 'mission',
      features: { mission: -3, safety: 4, concealment: 0, role: 0, territory: 0, nextTurn: 0 } } };
  const plunder: Decision = { action: { type: 'beginPlunder', unit: '1-2', area: 1 } };
  const ordinary = action('1-3-0');
  assert.equal(prioritize([ordinary, loss], plan, 1, 1, 'baseline')[0], ordinary);
  assert.equal(prioritize([ordinary, plunder], plan, 1, 1, 'baseline')[0], plunder);
});

test('a home guard can act from its position and gives up movement before the phase is closed', () => {
  const hold: CoordinatedPlan = { ...plan, continuation: 'protect', homeGuard: '1-2' };
  const advance: Decision = { action: { type: 'rollAdvance', id: '1-2-0' } };
  const stationary = action('1-2-0');
  const finish: Decision = { action: { type: 'request' } };
  assert.deepEqual(prioritize([advance, stationary, finish], hold, 1, 1, 'baseline'), [stationary, finish, advance]);
});

test('the mission runner gets its scoring move and reserves defer optional offensive charges', () => {
  const paired: CoordinatedPlan = { ...plan, continuation: 'assault', missionRunner: '1-3', counterchargeSupport: '1-2' };
  const assignment: Decision = { action: { type: 'moveUnit', id: '1-3-0', position: { x: 13, y: 8 } },
    movement: { fixed: 0, score: 1, intent: 'mission',
      features: { mission: 3, safety: 0, concealment: 0, role: 0, territory: 0, nextTurn: 0 } } };
  const advance: Decision = { action: { type: 'rollCharge', id: '1-1-0', targets: ['2-1'] } };
  const reserve: Decision = { action: { type: 'rollCharge', id: '1-2-0', targets: ['2-1'] } };
  const finish: Decision = { action: { type: 'request' } };
  const ranked = prioritize([reserve, advance, assignment, finish], paired, 1, 1, 'baseline');
  assert.equal(ranked[0], assignment);
  assert.equal(ranked.at(-1), reserve);
  assert.ok(ranked.indexOf(advance) < ranked.indexOf(finish));
});

test('terminal plan scores use full match VP including the opening deficit', () => {
  const trial = (delta: number, finishedBattle = true) => ({
    outcome: { status: 'complete', finishedBattle, vp: delta, opponentVP: 0 },
  });
  assert.equal(simulatedMatchPoints([trial(5), trial(5), trial(5)], -6), 0);
  assert.equal(simulatedMatchPoints([trial(0), trial(6), trial(7)], -6), 1.5);
  assert.equal(simulatedMatchPoints([trial(8), trial(8, false)], -6), undefined);
});

test('a destroyed lead is replaced only by a living unit with a matching legal candidate', () => {
  assert.deepEqual(reviseCoordinatedPlan(plan, state, 1, [action('1-3-0')])?.units, ['1-2', '1-3']);
  assert.equal(reviseCoordinatedPlan(plan, state, 1, [action('1-1-0'), action('2-1-0')]), undefined);
});

test('a failed charge keeps its lead only while the reroll is a candidate', () => {
  const charge: Decision = { action: { type: 'rollCharge', id: '1-1-0', targets: ['2-1-0'] } };
  const assault: CoordinatedPlan = { ...plan, opening: charge, continuation: 'assault' };
  const failed: Snapshot = { ...state, phase: 3, active: 1, round: 1,
    models: state.models?.map(model => ({ ...model, wounds: 1 })),
    charges: { '1-1': { phase: '1:1:3', dice: [1, 1], moved: false, failed: true } } };
  const alternative: Decision = { action: { type: 'rollCharge', id: '1-3-0', targets: ['2-1-0'] } };
  const reroll: Decision = { action: { type: 'rerollCharge', id: '1-1-0' } };
  assert.equal(reviseCoordinatedPlan(assault, failed, 1, [reroll, alternative]), assault);
  assert.deepEqual(reviseCoordinatedPlan(assault, failed, 1, [alternative])?.units, ['1-2', '1-3']);
});

test('carrier and passenger intent brings the planned disembarkation forward', () => {
  const transportIntent = { carrier: '1-1', passenger: '1-2' };
  const opening: Decision = { transportIntent, action: { type: 'moveUnit', id: '1-1-0', position: { x: 7, y: 7 } } };
  const disembark: Decision = { transportIntent, action: { type: 'arriveUnit', id: '1-2-0', mode: 'rapid',
    placements: [{ id: '1-2-0', position: { x: 8, y: 7 } }] } };
  const delivery: CoordinatedPlan = { name: 'transport-delivery', opening, units: ['1-1', '1-2'], continuation: 'assault' };
  assert.equal(prioritize([action('1-3-0'), disembark], delivery, 1, 1, 'baseline')[0], disembark);
  const continued = { ...delivery, delivery: transportIntent, opening: action('1-1-0') };
  assert.equal(prioritize([action('1-3-0'), disembark], continued, 1, 1, 'baseline')[0], disembark);
  assert.equal(prioritize([action('1-3-0'), disembark], { ...continued, units: ['1-2', '1-3'] }, 1, 1, 'baseline')[0]?.action.type,
    'setUnitAction');
});

test('losing the carrier drops that delivery and keeps the surviving unit’s mission when a partner is available', () => {
  const transportIntent = { carrier: '1-1', passenger: '1-2' };
  const delivery: CoordinatedPlan = { ...plan, opening: { ...plan.opening, transportIntent }, delivery: transportIntent };
  const revised = reviseCoordinatedPlan(delivery, state, 1, [action('1-3-0')]);
  assert.deepEqual(revised?.units, ['1-2', '1-3']);
  assert.equal(revised?.delivery, undefined);
  assert.equal(revised?.opening.transportIntent, undefined);
});

test('assault coordination prioritizes attacks by the planned units', () => {
  const attack = (attacker: string): Decision => ({
    action: { type: 'proposeShot', attacker, target: '2-1-0', weapon: 0 },
  });
  const outside = attack('1-3-0');
  const linked = attack('1-2-0');
  assert.equal(prioritize([outside, linked], { ...plan, continuation: 'assault' }, 1, 1, 'baseline')[0], linked);
});

test('an assault partner prepares the shared target and can attack it with a secondary weapon', () => {
  const assault: CoordinatedPlan = { ...plan, continuation: 'assault', targetUnit: '2-1' };
  const move = (targetUnit: string, x: number): Decision => ({
    action: { type: 'moveUnit', id: '1-2-0', position: { x, y: 12 } },
    movement: { fixed: 0, score: 1, intent: 'attack', targetUnit, attackSetup: 10,
      features: { mission: 0, safety: 0, concealment: 0, role: 0, territory: 0, nextTurn: 1 } },
  });
  const otherMove = move('2-2', 7), sharedMove = move('2-1', 9);
  assert.equal(prioritize([otherMove, sharedMove], assault, 1, 1, 'baseline')[0], sharedMove);

  const irrelevant: Decision = { action: { type: 'proposeShot', attacker: '1-2-0', target: '2-2-0', weapon: 0 } };
  const secondary: Decision = { action: { type: 'proposeShot', attacker: '1-2-0', target: '2-2-0', weapon: 0,
    additionalWeapons: [{ attacker: '1-2-0', target: '2-1-0', weapon: 1 }] } };
  assert.equal(prioritize([irrelevant, secondary], assault, 1, 1, 'baseline')[0], secondary);
});

test('a target staged for next turn is kept while resolving other shots this turn', () => {
  const staged: CoordinatedPlan = { ...plan, continuation: 'assault', targetUnit: '2-1', targetSetupRound: 2 };
  const view: Snapshot = { ...state, active: 1, round: 1, phase: 2, models: [
    ...state.models!.map(model => ({ ...model, wounds: 1, position: { x: 15, y: 15 } })),
    { ...state.models!.at(-1)!, id: '2-2-0', position: { x: 20, y: 20 } },
  ] };
  const available: Decision = { action: { type: 'proposeShot', attacker: '1-2-0', target: '2-2-0', weapon: 0 } };
  assert.equal(reviseCoordinatedPlan(staged, view, 1, [available])?.targetUnit, '2-1');
  assert.equal(reviseCoordinatedPlan(staged, { ...view, round: 2 }, 1, [available])?.targetUnit, '2-2');
});

test('a linked assault focuses the shared target and clears it on destruction', () => {
  const volley = (target: string): Decision => ({
    action: { type: 'proposeShot', attacker: '1-2-0', target, weapon: 0 },
  });
  const otherTarget = volley('2-2-0');
  const sharedTarget = volley('2-1-0');
  const assault = { ...plan, continuation: 'assault' as const, targetUnit: '2-1' };
  assert.equal(prioritize([otherTarget, sharedTarget], assault, 1, 1, 'baseline')[0], sharedTarget);
  const after = { ...state, models: state.models?.map(model => ({ ...model,
    wounds: Number(model.owner === 1), position: { x: 10, y: 10 } })) };
  assert.equal(reviseCoordinatedPlan(assault, after, 1, [otherTarget])?.targetUnit, undefined);
});

test('an inaccessible focus is replaced by a target available to both planned attackers', () => {
  const positioned = { ...state, active: 1 as const, phase: 2, models: [
    ...state.models!.map(model => ({ ...model, wounds: 1, position: { x: 10, y: 10 } })),
    { ...state.models![3], id: '2-2-0', position: { x: 12, y: 10 } },
    { ...state.models![3], id: '2-3-0', position: { x: 14, y: 10 } },
  ] };
  const shot = (attacker: string, target: string): Decision => ({ action: { type: 'proposeShot', attacker, target, weapon: 0 } });
  const assault = { ...plan, continuation: 'assault' as const, targetUnit: '2-1' };
  const options = [shot('1-2-0', '2-2-0'), shot('1-1-0', '2-3-0'), shot('1-2-0', '2-3-0')];
  assert.equal(reviseCoordinatedPlan(assault, positioned, 1, options)?.targetUnit, '2-3');
  assert.equal(reviseCoordinatedPlan(assault, positioned, 1, [...options, shot('1-2-0', '2-1-0')])?.targetUnit, '2-1');
});
