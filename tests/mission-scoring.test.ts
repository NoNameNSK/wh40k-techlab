import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { initial, layout, missionPack, missionTerritory, objectiveControlForState, type Command, type ModelProfile, type Room, type Snapshot } from '@techlab/protocol';
import {endOfBattlePrimaryOption,primaryScoringOption,decisionHistory,secondaryScoringOptions} from '../apps/server/mission-options.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { awardMissionsAtTransition, type MissionAward } from '../apps/server/mission-scoring.ts';
import { withMissionScoring } from '../apps/server/mission-scoring-hook.ts';
import { unitActionMarkers } from '../apps/web/unit-action-markers.ts';

const rect = (x: number, y: number, right: number, bottom: number) =>
  [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }];

test('Armageddon territory follows the diagonal across both sides of the vertical midline', () => {
  const boards = JSON.parse(readFileSync(new URL('../data/armageddon-layout-provisional-v1.3.json', import.meta.url), 'utf8'));
  const battlefield = layout.parse(boards.find((entry: { id: string }) => entry.id === 'armageddon-v1.3-p52'));
  const state = { ...initial, layout: battlefield, setup: { sideWinner: 2 as const, ready: [], declared: [], defender: 2 as const } };
  const defender = missionTerritory(state, 2);
  const attacker = missionTerritory(state, 1);
  assert.ok(defender && attacker);
  assert.ok(defender.signedDistance({ x: 20, y: 40 }) > 0);
  assert.ok(attacker.signedDistance({ x: 40, y: 5 }) > 0);
  assert.deepEqual(missionTerritory({ ...state, setup: { ...state.setup, defender: 1 } }, 1)?.territory, defender.territory);
});

const board = layout.parse({ id: 'rear-test', name: 'Rear defense', terrain: [],
  zones: { defender: rect(0, 36, 60, 44), attacker: rect(0, 0, 60, 10) }, objectives: [
    { name: 'Домашняя цель защитника 1', marker: { x: 20, y: 40 } },
    { name: 'Центральная цель 2', marker: { x: 28, y: 25 } },
    { name: 'Домашняя цель атакующего 3', marker: { x: 40, y: 6 } },
  ] });
const pack = missionPack.parse({ name: 'Test', dispositions: ['A', 'B'],
  primary: { A: { A: 'Sabotage', B: 'Sabotage' }, B: { A: 'Battlefield Dominance', B: 'Sabotage' } },
  secondary: [{ id: 'defend-stronghold', name: 'Defend Stronghold' }, { id: 'cleanse', name: 'Cleanse' },
    { id: 'plunder', name: 'Plunder' }] });
const infantry: ModelProfile = { name: 'Infantry', count: 1, movement: 6, oc: 2, wounds: 2, keywords: ['Infantry'],
  footprint: { shape: 'round', diameter: 32 } };

function prepare(primary: string, deepStrike = true, active: string[] = []): Snapshot {
  const first = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: 'Expensive guard', points: 350, models: [{ ...infantry, count: 2 }] },
    { name: 'Budget screen', points: 60, models: [infantry] },
  ] }).state;
  const state = applyAction(first, [], 2, { type: 'setRoster', roster: [{
    name: 'Reserve', models: [{ ...infantry, rules: deepStrike ? ['Deep Strike'] : [] }],
  }] }).state;
  const [front, rear, screen] = state.models!;
  front.position = { x: 20, y: 40 };
  rear.position = { x: 21.4, y: 40 };
  screen.position = { x: 25.5, y: 41 };
  const common = { mode: 'tactical' as const, active: [], spent: [], earned: {}, replaced: false };
  return { ...state, layout: board, firstPlayer: 1, active: 1, round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [] },
    missions: { pack, queued: [], players: { 1: { ...common, primary, active }, 2: { ...common, primary: 'Sabotage' } } } };
}

test('Determined Acquisition excludes home and awards a flat 2 VP for new objectives', () => {
  const opening = { ...prepare('Determined Acquisition'), phase: 0 };
  assert.deepEqual(awardMissionsAtTransition(opening, 'command', []), []);
  const end: Snapshot = {
    ...opening,
    phase: 4,
    models: opening.models?.map((model, index) => model.owner === 1 ?
      { ...model, position: board.objectives[index].marker! } : model),
  };
  const awards = awardMissionsAtTransition(end, 'turn', [], opening);
  assert.deepEqual(awards.map(award => award.delta), [2]);
});

test('Death Trap scores a destroyed unit even when its starting area is trapped later that turn', () => {
  const opening = prepare('Death Trap');
  const area = rect(25, 22, 31, 28);
  const trapBoard = layout.parse({ ...board, terrainAreas: [area],
    objectives: board.objectives.map((objective, index) => index === 1 ? { ...objective, areas: [area] } : objective) });
  opening.layout = trapBoard;
  opening.models!.find(model => model.owner === 2)!.position = { x: 28, y: 25 };
  const end: Snapshot = {
    ...opening,
    phase: 4,
    models: opening.models?.map(model => model.owner === 2 ? { ...model, wounds: 0 } : model),
    missionObjectiveTokens: [{ owner: 1, objective: 1, kind: 'trap', turn: 5 }],
  };
  assert.deepEqual(awardMissionsAtTransition(end, 'turn', [], opening).map(award => award.delta), [8]);
});

test('Surveil the Foe scores cleared enemy operation markers from round two', () => {
  const opening = prepare('Surveil the Foe');
  const pending: Snapshot = { ...opening, phase: 4, missionObjectiveTokens: [
    { owner: 2, objective: 1, kind: 'decoy', turn: 4 },
  ] };
  assert.deepEqual(awardMissionsAtTransition(pending, 'turn', [], opening), []);
  const cleared = { ...pending, missionObjectiveTokens: [] };
  assert.deepEqual(awardMissionsAtTransition(cleared, 'turn', [], opening).map(award => award.delta), [5]);
});

test('Fixed Assassination uses the destroyed characters and can be confirmed during turn scoring', () => {
  const opening = prepare('Sabotage', false, ['assassination']);
  const target = opening.models!.find(model => model.owner === 2)!;
  target.keywords = ['CHARACTER'];
  target.maxWounds = 4;
  opening.missions!.players![1].mode = 'fixed';
  const end = structuredClone(opening);
  end.models!.find(model => model.id === target.id)!.wounds = 0;
  end.phase = 4;
  end.pending = { type: 'transition', approvals: [2], reaction: null, endTurn: true };
  const [award] = secondaryScoringOptions(end, 1, opening);
  assert.equal(award?.card, 'assassination');
  assert.equal(award.points, 4);
  const scored = applyAction(end, [], 1, award).state;
  assert.equal(scored.scores?.[1]?.secondary, 4);
  assert.deepEqual(scored.pending?.type === 'transition' && scored.pending.approvals, []);
  assert.deepEqual(secondaryScoringOptions(scored, 1, opening), []);
});

test('Approved Command transition automatically scores the primary mission once', () => {
  const state = prepare('Battlefield Dominance', false);
  state.phase = 0;
  state.pending = { type: 'transition', approvals: [], reaction: null };
  const awards: MissionAward[] = [];
  const approve = (snapshot: Snapshot, actor: 1 | 2) => withMissionScoring((current, timing) => {
    awards.push(...awardMissionsAtTransition(current, timing, [], state));
    return [];
  }, () => applyAction(snapshot, [], actor, { type: 'approve' }).state);
  const first = approve(state, 1);
  assert.equal(first.scores?.[1]?.primary ?? 0, 0);
  const second = approve(first, 2);
  assert.equal(second.phase, 1);
  assert.equal(second.scores?.[1]?.primary, 3);
  assert.deepEqual(awards.map(({ player, category, delta }) => [player, category, delta]), [[1, 'primary', 3]]);
});

test('End of turn scores active and opposing secondaries and leaves spent cards adjustable', () => {
  const state = prepare('Sabotage', false, ['plunder']);
  state.missions!.players![1].plunderTurn = 5;
  state.missions!.players![2].active = ['assassination'];
  state.models![2].keywords = ['CHARACTER'];
  const opening = structuredClone(state);
  const ending = structuredClone(state);
  ending.models![2].wounds = 0;
  ending.phase = 4;
  ending.pending = { type: 'transition', approvals: [1], reaction: null, endTurn: true };
  const awards: MissionAward[] = [];
  const result = withMissionScoring((current, timing) => {
    awards.push(...awardMissionsAtTransition(current, timing, [], opening));
    return [];
  }, () => applyAction(ending, [], 2, { type: 'approve' }).state);
  assert.equal(result.scores?.[1]?.secondary, 5);
  assert.equal(result.scores?.[2]?.secondary, 5);
  assert.equal(result.missions!.players![1].active.includes('plunder'), false);
  assert.equal(result.missions!.players![2].active.includes('assassination'), false);
  assert.deepEqual(awards.map(entry => entry.source), ['Plunder', 'assassination']);
  const corrected = applyAction(result, [], 1, { type: 'adjustMissionVP', card: 'plunder', delta: -1 }).state;
  assert.equal(corrected.missions!.players![1].earned.plunder, 4);
  assert.equal(corrected.scores?.[1]?.secondary, 4);
});

test('Opening the mission scoring panel awards VP and confirming it does not award twice', () => {
  const opening = prepare('Determined Acquisition', false, ['plunder', 'cleanse']);
  const ending = structuredClone(opening);
  ending.models![2].position = board.objectives[1].marker!;
  ending.missions!.players![1].plunderTurn = 5;
  ending.phase = 4;
  ending.pending = { type: 'transition', approvals: [1], reaction: null };
  const awards: MissionAward[] = [];
  const apply = (snapshot: Snapshot, actor: 1 | 2, action: Command['action']) => withMissionScoring((current, timing) => {
    awards.push(...awardMissionsAtTransition(current, timing, [], opening));
    return [];
  }, () => applyAction(snapshot, [], actor, action).state);
  const panel = apply(ending, 2, { type: 'approve' });
  assert.equal(panel.pending?.type === 'transition' && panel.pending.missionsSettled, true);
  assert.equal(panel.scores?.[1]?.primary, 2);
  assert.equal(panel.scores?.[1]?.secondary, 5);
  assert.throws(() => apply(panel, 1, { type: 'discardSecondaries', cards: ['plunder'] }), MatchError);
  const corrected = apply(panel, 1, { type: 'adjustMissionVP', delta: -1 });
  assert.equal(corrected.scores?.[1]?.primary, 1);
  const discarded = apply(corrected, 1, { type: 'discardSecondaries', cards: ['cleanse'] });
  assert.equal(discarded.scores?.[1]?.cp, (panel.scores?.[1]?.cp ?? 0) + 1);
  const first = apply(discarded, 1, { type: 'approve' });
  const next = apply(first, 2, { type: 'approve' });
  assert.equal(next.scores?.[1]?.primary, 1);
  assert.equal(next.active, 2);
  assert.equal(next.scores?.[1]?.secondary, 5);
  assert.equal(awards.filter(award => award.source === 'Plunder').length, 1);
});

test('Triangulate completes at turn scoring, persists on the objective and counts once', () => {
  const opening = prepare('Triangulation', false);
  opening.phase = 2;
  opening.models![2].position = { x: 28, y: 25 };
  const started = applyAction(opening, [], 1, { type: 'beginObjectiveMissionAction', unit: '1-1', objective: 1 }).state;
  assert.equal(started.missionObjectiveTokens?.length ?? 0, 0);
  const ending: Snapshot = { ...started, phase: 4, pending: { type: 'transition', approvals: [1], reaction: null } };
  const apply = (state: Snapshot, actor: 1 | 2, action: Command['action']) => withMissionScoring((current, timing) => {
    awardMissionsAtTransition(current, timing, [], opening);
    return [];
  }, () => applyAction(state, [], actor, action).state);
  const panel = apply(ending, 2, { type: 'approve' });
  assert.deepEqual(panel.missionObjectiveTokens?.map(({ owner, objective, kind }) => [owner, objective, kind]), [[1, 1, 'triangulated']]);
  assert.equal(panel.scores?.[1]?.primary, 3);
  const next = apply(apply(panel, 1, { type: 'approve' }), 2, { type: 'approve' });
  assert.equal(next.scores?.[1]?.primary, 3);
  assert.equal(next.missionObjectiveTokens?.length, 1);
  assert.throws(() => apply(next, 2, { type: 'setMissionObjectiveToken', present: false, objective: 1 }), MatchError);
  assert.throws(() => apply(next, 1, { type: 'setMissionObjectiveToken', present: false, objective: 1 }), /Triangulation/);
  assert.equal(next.missionObjectiveTokens?.length, 1);
});

test('Surveil the Foe removes only enemy mission tokens at the objective reached by a move', () => {
  const state = prepare('Surveil the Foe', false);
  state.models![2].position = { x: 23, y: 25 };
  state.missionObjectiveTokens = [
    { owner: 2, objective: 1, kind: 'triangulated', turn: 4 },
    { owner: 1, objective: 1, kind: 'manual', turn: 4 },
    { owner: 2, objective: 2, kind: 'triangulated', turn: 4 },
  ];
  const moved = applyAction(state, [], 1, { type: 'moveUnit', id: '1-1-0-0', position: { x: 27, y: 25 } }).state;
  assert.deepEqual(moved.missionObjectiveTokens?.map(token => [token.owner, token.objective]), [[1, 1], [2, 2]]);
});

test('End-of-battle mission awards use the game cap separately from the fifth-round cap', () => {
  const state = prepare('Unstoppable Force', false);
  state.round = 5;
  state.phase = 4;
  state.finalScoring = true;
  state.models![0].position = { x: 28, y: 25 };
  state.missions!.pack.scoring = { primaryMax: 45, primaryPerRound: 15, secondaryMax: 45 };
  state.scores = { 1: { primary: 42, secondary: 0, cp: 0 } };
  state.scoringByRound = { 1: { 5: { primary: 15 } } };
  const [award] = awardMissionsAtTransition(state, 'battle', []);
  assert.equal(award?.delta, 3);
  assert.equal(state.scores[1]?.primary, 45);
  assert.equal(state.scoringByRound[1]?.final?.primary, 3);
});

test('Immovable Object scores the centre and applies round-five timing', () => {
  const state = prepare('Immovable Object', false);
  state.models![2].position = { x: 28, y: 25 };
  const score=(round:number,phase:number)=>primaryScoringOption({...state,round,phase},1,state);
  assert.deepEqual([score(2, 0), score(2, 4), score(5, 0), score(5, 4)].map(action =>
    action?.type === 'proposeScore' ? action.value : 0), [5, 3, 0, 8]);
});

test('Outmanoeuvre scores non-home objectives at the printed times and enemy home each turn', () => {
  const state = prepare('Outmanoeuvre', false);
  state.models![2].position = { x: 28, y: 25 };
  const score = (round: number, phase: number) => {
    const action=primaryScoringOption({...state,round,phase},1,state);
    return action?.type === 'proposeScore' ? action.value : 0;
  };
  assert.deepEqual([score(1, 4), score(2, 0), score(3, 4), score(4, 0), score(5, 0), score(5, 4)], [4, 5, 0, 0, 0, 6]);
  state.models![2].position = { x: 40, y: 6 };
  state.models![3].position = { x: 50, y: 6 };
  assert.deepEqual([score(1, 4), score(2, 0), score(2, 4), score(5, 0), score(5, 4)], [14, 5, 10, 0, 15]);
});

test('Delaying Action requires both objective types for its end-of-turn control bonus', () => {
  const opening = prepare('Delaying Action', false);
  opening.models![3].position = { x: 40, y: 6 };
  const state = structuredClone(opening);
  state.layout = { ...board, objectives: [...board.objectives, { name: 'Цель расширения 4', marker: { x: 24, y: 32 } }] };
  state.models![2].position = { x: 28, y: 25 };
  state.models![0].position = { x: 24, y: 32 };
  state.models![1].position = { x: 25.4, y: 32 };
  state.models![3].wounds = 0;
  const score = (round: number, phase: number) => {
    const action=primaryScoringOption({...state,round,phase},1,opening);
    return action?.type === 'proposeScore' ? action.value : 0;
  };
  assert.deepEqual([score(1, 4), score(2, 0), score(2, 4), score(5, 4)], [2, 4, 5, 9]);
  state.models![0].position = { x: 20, y: 40 };
  state.models![1].position = { x: 21.4, y: 40 };
  assert.equal(score(2, 4), 2);
});

test('Reconnaissance Sweep scores distinct quarters and every destroyed enemy unit', () => {
  const opening = prepare('Reconnaissance Sweep', false);
  const state = structuredClone(opening);
  const [a, b, c, enemy] = state.models!;
  a.position = { x: 10, y: 10 };
  b.position = { x: 12, y: 10 };
  c.position = { x: 48, y: 10 };
  state.models!.push({ ...c, id: '1-8-0-0', position: { x: 10, y: 35 } });
  enemy.wounds = 0;
  state.phase = 4;
  const get=()=>primaryScoringOption(state,1,opening);
  const score = get();
  assert.equal(score?.type === 'proposeScore' && score.value, 4);
  c.position = { x: 31, y: 23 };
  const tooCentral = get();
  assert.equal(tooCentral?.type === 'proposeScore' && tooCentral.value, 1);
});

test('Purge and Secure awards one kill bonus for an enemy that opened on an objective', () => {
  const opening = prepare('Purge and Secure', false);
  opening.models![3].position = { x: 28, y: 25 };
  const state = structuredClone(opening);
  state.phase = 4;
  state.models![3].wounds = 0;
  state.models![2].position = { x: 28, y: 25 };
  const score=primaryScoringOption(state,1,opening,{destroyedFromObjective:true});
  assert.equal(score?.type === 'proposeScore' && score.value, 6);
  assert.doesNotThrow(() => applyAction(state, [], 1, score!));
});

test('Purge and Secure attributes a confirmed kill to the firing unit on an objective', () => {
  const opening = prepare('Purge and Secure', false);
  const attacker = opening.models![0];
  const target = opening.models![3];
  target.position = { x: 30, y: 33 };
  const shot: Snapshot = { ...opening, phase: 2, pending: { type: 'shot', player: 1, attacker: attacker.id,
    target: target.id, weapon: 0, approvals: [] } };
  const result: Snapshot = { ...opening, phase: 2, models: opening.models!.map(model =>
    model.id === target.id ? { ...model, wounds: 0 } : model) };
  const event = (after: Snapshot, version: number) => ({ after, version, actor: 1 as const, label: '', voided: false });
  const end: Snapshot = { ...result, phase: 4 };
  const sawKill = decisionHistory([event(shot, 1), event(result, 2)], end, 1);
  assert.equal(sawKill.destroyedFromObjective, true);
  const award=primaryScoringOption(end,1,opening,sawKill);
  assert.equal(award?.type === 'proposeScore' && award.value, 3);
  assert.equal(decisionHistory([event(opening, 1), event(result, 2)], end, 1).destroyedFromObjective, false);
});

test('Purge and Secure tracks an approved manual attack from the objective in the server state', () => {
  const state = prepare('Purge and Secure', false);
  state.phase = 2;
  const attacker = state.models![0];
  const target = state.models![3];
  target.position = { x: 30, y: 33 };
  state.pending = { type: 'manualShooting', player: 1, approvals: [1], attacker: attacker.id,
    targets: [{ unit: '2-0', hit: true }], remaining: [{ id: target.id, wounds: 0 }] };
  const result = applyAction(state, [], 2, { type: 'approve' }).state;
  assert.equal(result.primaryObjectiveKillTurn, 5);
  assert.equal(result.models?.find(model => model.id === target.id)?.wounds, 0);
});

test('Unstoppable Force scores a kill, a newly captured point and final control separately', () => {
  const opening = prepare('Unstoppable Force', false);
  opening.models![3].position = { x: 29, y: 25 };
  const state = structuredClone(opening);
  state.phase = 4;
  state.models![2].position = { x: 28, y: 25 };
  state.models![3].wounds = 0;
  const score=(input:Snapshot)=>primaryScoringOption(input,1,opening);
  const regular = score(state);
  assert.equal(regular?.type === 'proposeScore' && regular.value, 6);
  assert.doesNotThrow(() => applyAction(state, [], 1, regular!));
  const final = endOfBattlePrimaryOption({ ...state, round: 5, finalScoring: true },1);
  assert.equal(final?.points,5);
});

const capPack = missionPack.parse({ ...pack,
  scoring: { primaryMax: 45, secondaryMax: 45, secondaryPerRound: 15 },
  secondary: [...pack.secondary, { id: 'forward-position', name: 'Forward Position' }],
});

function strongholdState(total: number, roundTotal = 0) {
  const state = prepare('Sabotage', false, ['defend-stronghold']);
  state.missions!.pack = capPack;
  state.active = 2;
  state.scores = { 1: { primary: 45, secondary: total, cp: 0 }, 2: { primary: 45, secondary: 0, cp: 0 } };
  state.scoringByRound = { 1: { 2: { secondary: roundTotal } } };
  state.models![0].position = { x: 10, y: 40 };
  state.models![1].position = { x: 11.4, y: 40 };
  // Start outside Engagement Range on both sides; the objective flip has
  // a legal Normal Move endpoint on the opposite edge of the same marker.
  state.models![2].position = { x: 22.8, y: 40 };
  state.models![3].position = { x: 14.8, y: 40 };
  return state;
}

test('No Prisoners counts each destroyed enemy unit once and caps the card at five', () => {
  const opening = prepare('Sabotage',false,['no-prisoners']);
  const victim = opening.models!.find(model=>model.owner===2)!;
  victim.position={x:12,y:15};
  opening.models!.push({...victim,id:'2-0-0-1'}, {...victim,id:'2-1-0-0'}, {...victim,id:'2-2-0-0'});
  const end = structuredClone(opening);
  end.phase=4;
  const score=()=>secondaryScoringOptions(end,1,opening).find(option=>option.card==='no-prisoners')?.points ?? 0;
  const casualties=end.models!.filter(model=>model.owner===2);
  for (const [index,expected] of [0,2,4,5].entries()) {
    casualties[index].wounds=0;
    assert.equal(score(),expected);
  }
  assert.ok(!secondaryScoringOptions(end,1,end).some(option=>option.card==='no-prisoners'));
});

test('Overwhelming Force uses the full objective range at turn start, not horizontal range or the last location', () => {
  for (const [height, start, endX, expected] of [[5, 2.8, 12, 3], [5.05, 2.8, 12, 0], [0, 3.05, 0, 0], [0, 3, 12, 3]]) {
    const opening = { ...prepare('Sabotage', false, ['overwhelming-force']), phase: 0 };
    const victim = opening.models!.find(model => model.owner === 2)!;
    const marker = { name: 'Marker', marker: { x: 28, y: 25 } };
    opening.layout = { ...board, objectives: [marker] };
    victim.position = { x: 28 + (victim.width / 2 + 20) / 25.4 + start, y: 25, z: height };
    const end = structuredClone(opening);
    end.phase = 4;
    const killed = end.models!.find(model => model.id === victim.id)!;
    killed.position = { x: 28 + endX, y: 25 };
    killed.wounds = 0;
    const awards = secondaryScoringOptions(end, 1, opening).filter(a => a.card === 'overwhelming-force');
    assert.equal(awards[0]?.points ?? 0, expected);
    const history = [{ version: 1, actor: 1 as const, label: 'Turn opening', after: opening, voided: false }];
    const pay = { type: 'scoreSecondary' as const, card: 'overwhelming-force', points: 3 };
    if (expected) {
      assert.equal(applyAction(end, history, 1, pay).state.scores?.[1]?.secondary, 3);
      assert.throws(() => applyAction(end, history, 1, { ...pay, points: 2 }), /Overwhelming Force/);
    } else assert.throws(() => applyAction(end, history, 1, pay), /Overwhelming Force/);
    assert.throws(() => applyAction(end, [], 1, pay), /Overwhelming Force/);
  }
});

test('Outflank measures exact rotated footprints at the edge and diagonal territory', () => {
  const opening = prepare('Sabotage', false, ['outflank']);
  const layouts = JSON.parse(readFileSync(new URL('../data/armageddon-layout-v1.4.json', import.meta.url),'utf8'));
  opening.layout = layout.parse(layouts.find((entry: { id: string }) => entry.id === 'armageddon-v1.3-p52'));
  opening.missions!.pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
  opening.phase = 4;
  const unit=opening.models!.find(m=>m.owner===1)!;
  opening.models!.filter(m=>m.owner===1&&m!==unit).forEach(m=>{m.position=null;m.wounds=0;});
  unit.shape='round';unit.width=unit.length=50;
  const r=unit.width/50.8, score=()=>secondaryScoringOptions(opening,1,opening).find(a=>a.card==='outflank')?.points??0;
  for (const [angle,gap,expected] of [[0,6,3],[5.625,6,3],[5.625,6.05,0]]) {
    unit.angle=angle;unit.position={x:r+gap,y:16};assert.equal(score(),expected);
  }
  const t=missionTerritory(opening,2)!;
  const y=5, dx=t.signedDistance({x:1,y:0})-t.signedDistance({x:0,y:0}),
    dy=t.signedDistance({x:0,y:1})-t.signedDistance({x:0,y:0});
  unit.angle=(Math.atan2(-dy,-dx)*180/Math.PI+5.625+360)%360;
  for(const [gap,expected] of [[.05,3],[0,0],[-.002,0]]){
    unit.position={x:(r+gap-t.signedDistance({x:0,y}))/dx,y};assert.equal(score(),expected);
  }
});

test('Centre Ground uses exact oval point distance for both friendly qualification and enemy denial', () => {
  const state=prepare('Sabotage',false,['centre-ground']);state.phase=4;
  state.missions!.pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
  const own=state.models!.find(m=>m.owner===1)!,foe=state.models!.find(m=>m.owner===2)!;
  for(const m of state.models!)if(m!==own&&m!==foe){m.position=null;m.wounds=0;}
  own.shape=foe.shape='oval';own.width=foe.width=92;own.length=foe.length=120;
  const centre={x:30,y:22}, a=92/50.8,b=120/50.8,t=Math.PI/32,c=Math.cos(t),s=Math.sin(t),n=Math.hypot(c/a,s/b);
  const spot=(gap:number,sign:number,angle=0)=>{
    const x=a*c+gap*c/a/n,y=b*s+gap*s/b/n,r=angle*Math.PI/180;
    return {x:centre.x+sign*(x*Math.cos(r)-y*Math.sin(r)),y:centre.y+sign*(x*Math.sin(r)+y*Math.cos(r))};
  };
  const score=()=>secondaryScoringOptions(state,1,state).find(x=>x.card==='centre-ground')?.points??0;
  foe.position=spot(14,1);
  for(const angle of [0,37,90]){
    own.angle=angle;
    for(const [gap,expected] of [[2.999,5],[3,5],[3.05,0]]){own.position=spot(gap,-1,angle);assert.equal(score(),expected);}
  }
  own.angle=0;own.position=spot(2.6,-1);
  for(const [gap,expected] of [[3,0],[3.05,3],[6,3],[6.05,5]]){foe.position=spot(gap,1);assert.equal(score(),expected);}
});

test('Behind Enemy Lines uses exact round and oval containment at real straight and concave deployment edges', async () => {
  const { fitsZone } = await import('@techlab/protocol');
  const state = prepare('Sabotage',false,['behind-enemy-lines']);state.phase=4;
  const layouts=JSON.parse(readFileSync(new URL('../data/armageddon-layout-v1.4.json',import.meta.url),'utf8'));
  const get=(id:string)=>layout.parse(layouts.find((e:{id:string})=>e.id===id));
  state.layout=get('armageddon-v1.4-p16');
  state.missions!.pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
  const own=state.models!.find(x=>x.owner===1)!;
  for(const m of state.models!)if(m!==own){m.position=null;m.wounds=0;}
  own.shape='round';own.width=own.length=50;
  const norm=Math.hypot(44,30),direction={x:-44/norm,y:-30/norm},alpha=Math.atan2(30,44)*180/Math.PI;
  const score=()=>secondaryScoringOptions(state,1,state).find(x=>x.card==='behind-enemy-lines')?.points??0;
  for(const shape of ['round','oval'] as const){
    own.shape=shape;own.width=shape==='round'?50:92;own.length=shape==='round'?50:120;
    for(const angle of [alpha,alpha+5.625,alpha+37])for(const [gap,expected] of [[-.002,0],[0,3],[.05,3]]){
      own.angle=angle;
      const theta=(alpha-angle)*Math.PI/180,extent=Math.hypot(own.width/50.8*Math.cos(theta),own.length/50.8*Math.sin(theta));
      own.position={x:15+direction.x*(extent+gap),y:22+direction.y*(extent+gap)};
      assert.equal(fitsZone(own,own.position,angle,state.layout.zones!.attacker),!!expected);assert.equal(score(),expected);
    }
  }
  state.layout=get('armageddon-v1.4-p14');own.shape='round';own.width=own.length=50;
  for(const angle of [0,5.625,37])for(const [gap,expected] of [[-.002,0],[0,3],[.05,3]]){
    own.angle=angle;own.position={x:30-(50/50.8+gap)/Math.SQRT2,y:8-(50/50.8+gap)/Math.SQRT2};
    assert.equal(score(),expected);
  }
  // The concave notch is not a global half-plane: both lobes and inward tangency are legal.
  own.position={x:25,y:12};assert.equal(score(),3);
  own.position={x:35,y:5};assert.equal(score(),3);
  own.shape='hull';own.width=own.length=50;own.angle=0;
  own.position={x:25,y:12};assert.equal(score(),3);
  own.parts=[{kind:'platform',x:0,y:0,angle:0,width:50,length:50},{kind:'shield',x:0,y:3,angle:0,width:50,length:50}];
  assert.equal(score(),0);
});

test('Engage on All Fronts and Reconnaissance Sweep use the physical base at the six-inch exclusion', () => {
  const state=prepare('Reconnaissance Sweep',false,['engage-on-all-fronts']);
  state.phase=4;state.layout={...board,objectives:[]};
  state.missions!.pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json', import.meta.url),'utf8')));
  const sample=state.models!.find(x=>x.owner===1)!;
  state.models=[...Array.from({length:4},(_,i)=>({...sample,id:'1-'+i+'-0-0',position:[{x:10,y:10},{x:48,y:10},{x:10,y:34},{x:48,y:34}][i]}))];
  const fourth=state.models[3],centre={x:30,y:22};
  const a=92/50.8,b=120/50.8,t=Math.PI/32,c=Math.cos(t),s=Math.sin(t),n=Math.hypot(c/a,s/b);
  const score=()=>secondaryScoringOptions(state,1,state).find(x=>x.card==='engage-on-all-fronts')?.points??0;
  for(const shape of ['oval','round'] as const){
    fourth.shape=shape;fourth.width=shape==='oval'?92:50;fourth.length=shape==='oval'?120:50;
    for(const angle of [37,48])for(const [gap,points] of [[5.999,3],[6,3],[6.05,5]]){
      fourth.angle=angle;
      const x=shape==='oval'?a*c+gap*c/a/n:(50/50.8+gap)*Math.SQRT1_2;
      const y=shape==='oval'?b*s+gap*s/b/n:(50/50.8+gap)*Math.SQRT1_2;
      const r=angle*Math.PI/180;
      fourth.position=shape==='oval'?{x:centre.x+x*Math.cos(r)-y*Math.sin(r),y:centre.y+x*Math.sin(r)+y*Math.cos(r)}:{x:centre.x+x,y:centre.y+y};
      assert.equal(score(),points);
      const awards=awardMissionsAtTransition(structuredClone(state),'turn',[],state);
      assert.equal(awards.find(a=>a.source==='Reconnaissance Sweep')?.delta,points===3?3:6);
      assert.equal(awards.find(a=>a.source.toLowerCase()==='engage on all fronts')?.delta,points);
    }
  }
  fourth.battleShocked=true;
  assert.equal(score(),3);
  const awards=awardMissionsAtTransition(structuredClone(state),'turn',[],state);
  assert.equal(awards.find(a=>a.source==='Reconnaissance Sweep')?.delta,6);
});

test('Display of Might never counts a physical base touching either deployment zone', async () => {
  const { touchesZone, displayOfMightPoints } = await import('@techlab/protocol');
  const state = prepare('Sabotage',false,['display-of-might']);state.phase=4;
  const layouts=JSON.parse(readFileSync(new URL('../data/armageddon-layout-v1.4.json',import.meta.url),'utf8'));
  state.layout=layout.parse(layouts.find((e:{id:string})=>e.id==='armageddon-v1.4-p16'));
  state.missions!.pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
  const base=state.models!.find(x=>x.owner===1)!;
  state.models=[{...base,id:'1-0-0-0',position:{x:29,y:24}},{...base,id:'1-1-0-0',position:{x:30,y:22}},
    {...base,id:'2-0-0-0',owner:2,position:{x:40,y:14}}];
  const m=state.models[1],n=Math.hypot(44,30),alpha=Math.atan2(30,44)*180/Math.PI;
  for (const shape of ['round','oval'] as const) {
    m.shape=shape;m.width=shape==='round'?50:92;m.length=shape==='round'?50:120;
    for (const angle of [alpha,alpha+5.625,alpha+37])for(const [gap,points] of [[-.002,0],[0,0],[.05,2]]) {
      m.angle=angle;const t=(alpha-angle)*Math.PI/180,extent=Math.hypot(m.width/50.8*Math.cos(t),m.length/50.8*Math.sin(t));
      for(const zone of ['attacker','defender'] as const){
        const o=zone==='attacker'?{x:15,y:22}:{x:45,y:22},sign=zone==='attacker'?1:-1;
        m.position={x:o.x+sign*44/n*(extent+gap),y:o.y+sign*30/n*(extent+gap)};
        assert.equal(touchesZone(m,m.position,angle,state.layout.zones![zone]),points===0);
        assert.equal(displayOfMightPoints(state,1),points);
      }
    }
  }
});

test('optional secondary award declines only selected cards in the current turn, without consuming them', () => {
  const state=prepare('Sabotage',false,['display-of-might','engage-on-all-fronts']);
  state.phase=4;state.round=3;state.active=1;
  state.layout={...board,objectives:[],zones:{attacker:rect(0,0,60,5),defender:rect(0,39,60,44)}};
  state.missions!.pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
  const sample=state.models!.find(x=>x.owner===1)!;
  state.models=[...Array.from({length:3},(_,i)=>({...sample,id:'1-'+i+'-0-0',position:[{x:10,y:10},{x:48,y:10},{x:10,y:34}][i]}))];
  state.scores={1:{primary:0,secondary:0,cp:2},2:{primary:0,secondary:0,cp:2}};
  state.pending={type:'transition',reaction:null,approvals:[],endTurn:true};
  assert.throws(()=>applyAction(state,[],2,{type:'approve',declineSecondaries:['display-of-might']}),/своих активных/);
  assert.throws(()=>applyAction(state,[],1,{type:'approve',declineSecondaries:['display-of-might','display-of-might']}),/своих активных/);
  const approved=applyAction(state,[],1,{type:'approve',declineSecondaries:['display-of-might']}).state;
  assert.deepEqual(approved.pending?.type==='transition'&&approved.pending.declinedSecondaries?.[1],['display-of-might']);
  const awards=awardMissionsAtTransition(approved,'turn',[],state);
  assert.equal(awards.find(a=>a.source==='Display of Might'),undefined);
  assert.equal(awards.find(a=>a.source.toLowerCase()==='engage on all fronts')?.delta,3);
  const mission=approved.missions!.players![1];
  assert.ok(mission.active.includes('display-of-might'));assert.ok(!mission.spent.includes('display-of-might'));assert.equal(approved.scores![1]!.cp,2);
  approved.active=2;approved.pending={type:'transition',reaction:null,approvals:[],endTurn:true};
  const next=awardMissionsAtTransition(approved,'turn',[],state);
  assert.equal(next.find(a=>a.source==='Display of Might')?.delta,5);
  assert.ok(mission.spent.includes('display-of-might'));assert.equal(approved.scores![1]!.secondary,8);
});

test('Defend Stronghold uses the same legal window, objective control and cap for automatic and explicit awards', async () => {
  const { defendStrongholdPoints } = await import('@techlab/protocol');
  const state=strongholdState(30,0);state.phase=4;
  state.pending={type:'transition',endTurn:true,missionsSettled:true,approvals:[],reaction:null};
  const card='defend-stronghold',action={type:'scoreSecondary',card,points:3} as const;
  assert.equal(defendStrongholdPoints(state,1),3);
  assert.equal(secondaryScoringOptions(state,1,state).find(x=>x.card===card)?.points,3);
  assert.throws(()=>applyAction(state,[],1,{...action,points:5}),/Defend Stronghold/);
  assert.throws(()=>applyAction(state,[],1,{...action,points:1}),/Defend Stronghold/);
  assert.throws(()=>applyAction({...state,active:1},[],1,action),/Defend Stronghold/);
  assert.throws(()=>applyAction({...state,round:1},[],1,action),/Defend Stronghold/);
  assert.throws(()=>applyAction({...state,round:5,active:1,firstPlayer:2,finalScoring:true},[],1,action),/Defend Stronghold/);
  const paid=applyAction(state,[],1,action).state;assert.equal(paid.scores![1]!.secondary,33);
  assert.ok(paid.missions!.players![1].spent.includes(card));
  const sticky=structuredClone(state);sticky.models!.filter(m=>m.owner===1).forEach((m,i)=>m.position={x:8+2*i,y:20});
  sticky.models!.find(m=>m.owner===2)!.position={x:14,y:40};
  sticky.objectiveState=[{controller:1,secured:1},{controller:null},{controller:null}];
  assert.equal(defendStrongholdPoints(sticky,1),3);
  sticky.models!.find(m=>m.owner===2)!.position={x:14,y:30};
  assert.equal(defendStrongholdPoints(sticky,1),5);
  const capped={...sticky,round:5,active:1 as const,firstPlayer:2 as const,scoringByRound:{1:{'5':{secondary:14}}}};
  assert.equal(secondaryScoringOptions(capped,1,capped).find(x=>x.card===card)?.points,1);
  assert.equal(applyAction(capped,[],1,{...action,points:1}).state.scores![1]!.secondary,31);
  assert.throws(()=>applyAction({...capped,finalScoring:true},[],1,{...action,points:5}),/Defend Stronghold/);
  assert.equal(applyAction({...state,active:1},[],1,{type:'adjustMissionVP',card,delta:1,reason:'Explicit tabletop correction'}).state.scores![1]!.secondary,31);
});

test('Forward Position validates actual control, own end of turn, and capped award in both paths', async () => {
  const {forwardPositionPoints}=await import('@techlab/protocol');
  const state=strongholdState(30,0);state.phase=4;state.active=1;
  state.layout={...state.layout!,objectives:[
    {name:'Домашняя цель атакующего',marker:{x:10,y:10}},
    {name:'Домашняя цель защитника',marker:{x:50,y:35}},
    {name:'Цель расширения 1',marker:{x:25,y:10}},
    {name:'Цель расширения 2',marker:{x:35,y:34}}
  ]};
  state.setup={...state.setup!,defender:2};
  state.models!.forEach((m,i)=>{m.position={x:4+i*2,y:40};});
  state.objectiveState=[{controller:null},{controller:1,secured:1},{controller:null},{controller:null}];
  state.missions!.players![1].active=['forward-position'];
  state.pending={type:'transition',endTurn:true,missionsSettled:true,approvals:[],reaction:null};
  const card='forward-position',action={type:'scoreSecondary',card,points:5} as const;
  assert.equal(forwardPositionPoints(state,1),5);
  assert.equal(secondaryScoringOptions(state,1,state).find(x=>x.card===card)?.points,5);
  assert.throws(()=>applyAction({...state,active:2},[],1,action),/Forward Position/);
  assert.throws(()=>applyAction({...state,finalScoring:true},[],1,action),/Forward Position/);
  assert.throws(()=>applyAction(state,[],1,{...action,points:1}),/Forward Position/);
  assert.equal(applyAction(state,[],1,action).state.scores![1]!.secondary,35);
  const neither=structuredClone(state);neither.objectiveState=[{controller:null},{controller:null},{controller:1,secured:1},{controller:null}];
  assert.equal(forwardPositionPoints(neither,1),0);assert.throws(()=>applyAction(neither,[],1,action),/Forward Position/);
  neither.objectiveState[3]={controller:1,secured:1};assert.equal(forwardPositionPoints(neither,1),5);
  const capped={...neither,round:5,active:1 as const,firstPlayer:2 as const,scoringByRound:{1:{'5':{secondary:14}}}};
  assert.equal(secondaryScoringOptions(capped,1,capped).find(x=>x.card===card)?.points,1);
  assert.equal(applyAction(capped,[],1,{...action,points:1}).state.scores![1]!.secondary,31);
  const correction=applyAction({...state,active:2},[],1,{type:'adjustMissionVP',card,delta:1,reason:'Explicit tabletop correction'}).state;
  assert.equal(correction.scores![1]!.secondary,31);
});

test('Secure No Man’s Land validates actual control, own end of turn, and capped award in both paths', async () => {
  const {secureNoMansLandPoints}=await import('@techlab/protocol');
  const state=strongholdState(30,0);state.phase=4;state.active=1;
  state.missions!.pack={...state.missions!.pack,secondary:[...state.missions!.pack.secondary,{id:'secure-no-man-s-land',name:'Secure No Man’s Land',fixed:false}]};
  state.layout={...state.layout!,zones:{attacker:[{x:0,y:0},{x:18,y:0},{x:18,y:44},{x:0,y:44}],defender:[{x:42,y:0},{x:60,y:0},{x:60,y:44},{x:42,y:44}]},objectives:[
    {name:'Домашняя цель атакующего',marker:{x:10,y:10}},
    {name:'Домашняя цель защитника',marker:{x:50,y:35}},
    {name:'Цель расширения 1',marker:{x:25,y:10}},
    {name:'Цель расширения 2',marker:{x:35,y:34}}
  ]};
  state.setup={...state.setup!,defender:2};
  state.models!.forEach((m,i)=>{m.position={x:4+i*2,y:40};});
  state.objectiveState=[{controller:null},{controller:1,secured:1},{controller:1,secured:1},{controller:1,secured:1}];
  state.missions!.players![1].active=['secure-no-man-s-land'];
  state.pending={type:'transition',endTurn:true,missionsSettled:true,approvals:[],reaction:null};
  const card='secure-no-man-s-land',action={type:'scoreSecondary',card,points:5} as const;
  assert.equal(secureNoMansLandPoints(state,1),5);
  assert.equal(secondaryScoringOptions(state,1,state).find(x=>x.card===card)?.points,5);
  assert.throws(()=>applyAction({...state,active:2},[],1,action),/Secure No Man’s Land/);
  assert.throws(()=>applyAction({...state,finalScoring:true},[],1,action),/Secure No Man’s Land/);
  assert.throws(()=>applyAction(state,[],1,{...action,points:1}),/Secure No Man’s Land/);
  assert.equal(applyAction(state,[],1,action).state.scores![1]!.secondary,35);
  const neither=structuredClone(state);neither.objectiveState=[{controller:1,secured:1},{controller:1,secured:1},{controller:1,secured:1},{controller:null}];
  assert.equal(secureNoMansLandPoints(neither,1),0);assert.throws(()=>applyAction(neither,[],1,action),/Secure No Man’s Land/);
  neither.objectiveState[3]={controller:1,secured:1};assert.equal(secureNoMansLandPoints(neither,1),5);
  const capped={...neither,round:5,active:1 as const,firstPlayer:2 as const,scoringByRound:{1:{'5':{secondary:14}}}};
  assert.equal(secondaryScoringOptions(capped,1,capped).find(x=>x.card===card)?.points,1);
  assert.equal(applyAction(capped,[],1,{...action,points:1}).state.scores![1]!.secondary,31);
  const correction=applyAction({...state,active:2},[],1,{type:'adjustMissionVP',card,delta:1,reason:'Explicit tabletop correction'}).state;
  assert.equal(correction.scores![1]!.secondary,31);
});

test('A Tempting Target validates actual control, own end of turn, and capped award in both paths', async () => {
  const {temptingTargetPoints}=await import('@techlab/protocol');
  const state=strongholdState(30,0);state.phase=4;state.active=1;
  state.missions!.pack={...state.missions!.pack,secondary:[...state.missions!.pack.secondary,{id:'a-tempting-target',name:'A Tempting Target',fixed:false}]};
  state.layout={...state.layout!,zones:{attacker:[{x:0,y:0},{x:18,y:0},{x:18,y:44},{x:0,y:44}],defender:[{x:42,y:0},{x:60,y:0},{x:60,y:44},{x:42,y:44}]},objectives:[
    {name:'Домашняя цель атакующего',marker:{x:10,y:10}},
    {name:'Домашняя цель защитника',marker:{x:50,y:35}},
    {name:'Цель расширения 1',marker:{x:25,y:10}},
    {name:'Цель расширения 2',marker:{x:35,y:34}}
  ]};
  state.setup={...state.setup!,defender:2};
  state.models!.forEach((m,i)=>{m.position={x:4+i*2,y:40};});
  state.objectiveState=[{controller:null},{controller:1,secured:1},{controller:1,secured:1},{controller:1,secured:1}];
  state.missions!.players![1].active=['a-tempting-target'];state.missions!.players![1].temptingTarget=3;
  state.pending={type:'transition',endTurn:true,missionsSettled:true,approvals:[],reaction:null};
  const card='a-tempting-target',action={type:'scoreSecondary',card,points:5} as const;
  assert.equal(temptingTargetPoints(state,1),5);
  assert.equal(secondaryScoringOptions(state,1,state).find(x=>x.card===card)?.points,5);
  assert.throws(()=>applyAction({...state,active:2},[],1,action),/A Tempting Target/);
  assert.throws(()=>applyAction({...state,finalScoring:true},[],1,action),/A Tempting Target/);
  assert.throws(()=>applyAction(state,[],1,{...action,points:1}),/A Tempting Target/);
  assert.equal(applyAction(state,[],1,action).state.scores![1]!.secondary,35);
  const neither=structuredClone(state);neither.objectiveState=[{controller:1,secured:1},{controller:1,secured:1},{controller:1,secured:1},{controller:null}];
  assert.equal(temptingTargetPoints(neither,1),0);assert.throws(()=>applyAction(neither,[],1,action),/A Tempting Target/);
  neither.objectiveState[3]={controller:1,secured:1};assert.equal(temptingTargetPoints(neither,1),5);
  const capped={...neither,round:5,active:1 as const,firstPlayer:2 as const,scoringByRound:{1:{'5':{secondary:14}}}};
  assert.equal(secondaryScoringOptions(capped,1,capped).find(x=>x.card===card)?.points,1);
  assert.equal(applyAction(capped,[],1,{...action,points:1}).state.scores![1]!.secondary,31);
  const exhausted={...capped,scoringByRound:{1:{'5':{secondary:15}}}};
  assert.throws(()=>applyAction(exhausted,[],1,action),/A Tempting Target/);
  assert.throws(()=>applyAction({...state,pending:{type:'transition',endTurn:true,approvals:[],reaction:null}},[],1,action),/A Tempting Target/);
  const invalid=structuredClone(state);invalid.missions!.players![1].temptingTarget=1;
  assert.equal(temptingTargetPoints(invalid,1),0);
  const correction=applyAction({...state,active:2},[],1,{type:'adjustMissionVP',card,delta:1,reason:'Explicit tabletop correction'}).state;
  assert.equal(correction.scores![1]!.secondary,31);
});


test('Burden of Trust guard assignment lifetime, opponent turn and exact capped manual award', async () => {
  const { burdenGuardAssignments, burdenGuardedObjectives, burdenOfTrustPoints, cpTurn }=await import('@techlab/protocol');
  const state=strongholdState(30,0);state.phase=4;state.round=2;state.firstPlayer=1;state.active=2;
  state.missions!.pack={...state.missions!.pack,secondary:[...state.missions!.pack.secondary,{id:'burden-of-trust',name:'Burden of Trust',fixed:false}]};
  state.layout={...state.layout!,objectives:[{name:'Цель расширения 1',marker:{x:25,y:10}},{name:'Цель расширения 2',marker:{x:35,y:34}}]};
  const friendly=state.models!.find(model=>model.owner===1)!;
  state.models!.forEach((model,i)=>model.position={x:4+i*2,y:40});
  friendly.position={x:25,y:10};
  const guard={objective:0,unit:friendly.id.split('-').slice(0,2).join('-')};
  state.missions!.players![1].active=['burden-of-trust'];state.missions!.players![1].burdenGuards={turn:cpTurn({...state,active:1}),guards:[guard]};
  state.pending={type:'transition',endTurn:true,missionsSettled:true,approvals:[],reaction:null};
  const card='burden-of-trust',action={type:'scoreSecondary',card,points:2} as const;
  assert.deepEqual(burdenGuardAssignments(state,1),[guard]);assert.deepEqual(burdenGuardedObjectives(state,1),[guard]);
  assert.equal(burdenOfTrustPoints(state,1),2);
  assert.equal(secondaryScoringOptions(state,1,state).find(x=>x.card===card)?.points,2);
  assert.throws(()=>applyAction(state,[],1,{...action,points:1}),/Burden of Trust/);
  assert.throws(()=>applyAction({...state,finalScoring:true},[],1,action),/Burden of Trust/);
  assert.equal(applyAction(state,[],1,action).state.scores![1]!.secondary,32);
  const nextOwn={...state,round:3,active:1 as const};
  assert.equal(burdenGuardAssignments(nextOwn,1),undefined);
  assert.equal(burdenOfTrustPoints({...nextOwn,active:2},1),0);
  assert.throws(()=>applyAction({...nextOwn,active:2},[],1,action),/Burden of Trust/);
  const crossRound={...state,firstPlayer:2 as const,round:3};
  assert.equal(burdenOfTrustPoints(crossRound,1),2);
  const cap={...state,round:5,firstPlayer:1 as const,scoringByRound:{1:{'5':{secondary:14}}}};
  cap.missions=structuredClone(state.missions);cap.missions!.players![1].burdenGuards!.turn=11;
  assert.equal(burdenOfTrustPoints(cap,1),2);
  assert.equal(applyAction(cap,[],1,{...action,points:1}).state.scores![1]!.secondary,31);
  const exhausted={...cap,scoringByRound:{1:{'5':{secondary:15}}}};
  assert.throws(()=>applyAction(exhausted,[],1,action),/Burden of Trust/);
  const lastOwn={...cap,active:1 as const,firstPlayer:2 as const};assert.equal(burdenOfTrustPoints(lastOwn,1),2);
  assert.throws(()=>applyAction({...state,pending:{type:'transition',endTurn:true,approvals:[],reaction:null}},[],1,action),/Burden of Trust/);
});

test('Death Trap treats a collinear extra vertex as the same objective terrain area', async () => {
  const { deathTrapAreas, deathTrapOptions } = await import('@techlab/protocol');
  const state = prepare('Death Trap', false);
  state.phase = 2;
  const area = rect(25,22,31,28), split = [area[0],{x:28,y:22},...area.slice(1)];
  state.layout = layout.parse({ ...board, terrainAreas:[area],
    objectives: board.objectives.map((o,i)=>i===1?{name:o.name,area:split}:o) });
  state.models![2].position = {x:28,y:25};
  assert.equal(deathTrapAreas(state.layout).length,1);
  assert.equal(deathTrapAreas(state.layout)[0].objective,1);
  assert.deepEqual(deathTrapOptions(state,1,'1-1'),[0]);
  const paid=applyAction(state,[],1,{type:'beginDeathTrap',unit:'1-1',area:0}).state;
  assert.equal(awardMissionsAtTransition({...paid,phase:4},'turn',[],state)[0]?.delta,5);
  const offset = split.map(p=>({x:p.x+.05,y:p.y}));
  assert.equal(deathTrapAreas({...state.layout,objectives:[{name:'different',area:offset}]}).length,2);
});

test('Booby Trap at standalone objective is immediate and cannot be placed or removed manually', () => {
  const state = prepare('Death Trap', false);
  state.phase = 2;
  state.models![2].position = {x:28,y:25};
  const token = {type:'setMissionObjectiveToken' as const,objective:1,present:true};
  assert.throws(()=>applyAction(state,[],1,token),/Booby Trap/);
  const paid = applyAction(state,[],1,{type:'beginObjectiveMissionAction',unit:'1-1',objective:1}).state;
  assert.equal(paid.primaryObjectiveActions?.[0].completed,true);
  assert.equal(paid.missionObjectiveTokens?.[0].kind,'trap');
  assert.throws(()=>applyAction(paid,[],1,{...token,present:false}),/Booby Trap/);
  const ending={...paid,phase:4,models:paid.models?.map(m=>m.id.startsWith('1-1-')?{...m,wounds:0}:m)};
  assert.equal(awardMissionsAtTransition(ending,'turn',[],state)[0]?.delta,5);
});

test('Mission actions reject the unit with a selected or externally declared shooting attack', async () => {
  const { deathTrapOptions, objectiveMissionActions } = await import('@techlab/protocol');
  const area=rect(25,22,31,28);
  const state=prepare('Death Trap',false);
  state.phase=2;
  state.models![2].position={x:28,y:25};
  const areaState={...state,layout:layout.parse({...board,terrainAreas:[area]})};
  for(const window of [{shootingSelection:{unit:'1-1',phase:'2:1:2'}},{manualAttack:{unit:'1-1',owner:1 as const,phase:'2:1:2',targets:['2-0']}}]){
    const pending={...areaState,...window};
    assert.deepEqual(deathTrapOptions(pending,1,'1-1'),[]);
    assert.throws(()=>applyAction(pending,[],1,{type:'beginDeathTrap',unit:'1-1',area:0}),/Booby Trap/);
    assert.throws(()=>applyAction({...state,...window},[],1,{type:'beginObjectiveMissionAction',unit:'1-1',objective:1}),/действие миссии/);
    assert.throws(()=>applyAction(pending,[],1,{type:'setUnitAction',id:state.models![2].id,performing:true}),/после выбора/i);
    assert.equal(objectiveMissionActions({...state,...window},1,'1-1').length,0);
  }
});

test('Vital Link permits only an earned Maintain Control marker, never manual placing or removal', () => {
  const state=prepare('Vital Link',false);
  state.phase=2;
  state.layout={...state.layout!,objectives:state.layout!.objectives.map((o,i)=>i===1?{...o,name:'Центральная цель 1'}:o)};
  state.models![2].position={x:28,y:25};
  const token={type:'setMissionObjectiveToken' as const,objective:1,present:true};
  assert.throws(()=>applyAction(state,[],1,token),/Vital Link/);
  const started=applyAction(state,[],1,{type:'beginObjectiveMissionAction',unit:'1-1',objective:1}).state;
  assert.equal(started.missionObjectiveTokens?.length??0,0);
  const ending:Snapshot={...started,phase:4,pending:{type:'transition',approvals:[1],reaction:null}};
  const panel=applyAction(ending,[],2,{type:'approve'}).state;
  assert.equal(panel.primaryObjectiveActions?.[0].completed,true);
  assert.equal(panel.missionObjectiveTokens?.filter(t=>t.kind==='link').length,1);
  assert.throws(()=>applyAction(panel,[],1,{...token,present:false}),MatchError);
  const next={...panel,pending:null};
  assert.throws(()=>applyAction(next,[],1,{...token,present:false}),/Vital Link/);
  assert.throws(()=>applyAction(next,[],1,token),/Vital Link/);
});

test('Surveil the Foe exposes legal immediate target actions, locks the observer and scores only unmarked areas', async () => {
  const {surveilActions,surveilTheFoePoints,unitStartedAction}=await import('@techlab/protocol');
  const state={...prepare('Surveil the Foe',false),phase:2,round:1};
  state.models![2].position={x:22,y:25};state.models![3].position={x:28,y:25};
  const use={type:'beginSurveil' as const,unit:'1-1',target:'2-0'};
  const legal=surveilActions(state,1,'1-1');assert.equal(legal.length,1);
  const marked=applyAction(state,[],1,use).state;
  assert.equal(unitStartedAction(marked,'1-1'),true);
  assert.equal(surveilTheFoePoints(marked,1),4);
  assert.equal(surveilActions(marked,1).length,0);
  assert.throws(()=>applyAction(marked,[],1,use),/Surveil the Foe/);
  const decoy={...marked,missionObjectiveTokens:[{owner:2 as const,objective:1,kind:'decoy' as const,turn:2}]};
  assert.equal(surveilTheFoePoints(decoy,1),0);
  assert.equal(surveilTheFoePoints({...decoy,missionObjectiveTokens:[]},1),4);
  assert.equal(surveilTheFoePoints({...marked,round:2},1),0);
  assert.equal(surveilTheFoePoints({...marked,active:2},1),0);
  const end={...marked,phase:4};
  assert.equal(awardMissionsAtTransition(end,'turn',[],state).find(a=>a.category==='primary')?.delta,4);
});
test('Smoke and Mirrors permits only the earned Decoy marker, not manual placement or removal', () => {
  const state={...prepare('Smoke and Mirrors',false),phase:2};
  const token={type:'setMissionObjectiveToken' as const,objective:1,present:true};
  assert.throws(()=>applyAction(state,[],1,token),/Smoke and Mirrors/);
  state.missionObjectiveTokens=[{owner:1,kind:'decoy',objective:1,turn:4}];
  assert.throws(()=>applyAction(state,[],1,{...token,present:false}),/Smoke and Mirrors/);
});

test('Core 16 forbids objective mission actions by OC 0 or FORTIFICATION units even if an ally controls the objective', async () => {
 const {objectiveMissionActions}=await import('@techlab/protocol');
 for(const mission of ['Smoke and Mirrors','Vital Link','Triangulation','Gather Intel','Secure Asset','Sabotage','Death Trap']){
  const state={...prepare(mission,false),phase:2,round:2};
  state.models![2].position={x:28,y:25};
  assert.ok(objectiveMissionActions(state,1,'1-1').some(opt=>opt.objective===1),mission);
  const zero=structuredClone(state);zero.models![2].oc=0;
  assert.deepEqual(objectiveMissionActions(zero,1,'1-1'),[],mission);
  assert.throws(()=>applyAction(zero,[],1,{type:'beginObjectiveMissionAction',unit:'1-1',objective:1}),/действие миссии/);
  const fort=structuredClone(state);fort.models![2].keywords=['FORTIFICATION'];
  assert.deepEqual(objectiveMissionActions(fort,1,'1-1'),[],mission);
 }
});

test('Consecrate end-of-turn selection consumes only the earning unit, does not require control and cannot be manually forged', async () => {
  const {consecrateOptions} = await import('@techlab/protocol');
  const start={...prepare('Consecrate',false),phase:4,consecrationUnits:['1-0','1-1'],
    pending:{type:'transition' as const,approvals:[],reaction:null,endTurn:true as const}};
  start.models![0].position={x:28,y:25};start.models![1].position={x:29.5,y:25};
  start.models![2].position={x:40,y:6};
  // Consecration is not an objective action: Battle-shock and OC 0 don't disqualify.
  start.models![0].battleShocked=true;start.models![1].battleShocked=true;start.models![0].oc=0;start.models![1].oc=0;
  assert.deepEqual(consecrateOptions(start,1).map(o=>[o.unit,o.objective]),[['1-0',1],['1-1',2]]);
  assert.deepEqual(consecrateOptions(start,2),[]);
  assert.deepEqual(consecrateOptions({...start,phase:2},1),[]);
  assert.doesNotThrow(()=>applyAction(start,[],1,{type:'consecrateObjective',unit:'1-1',objective:2}));
  const action={type:'consecrateObjective' as const,unit:'1-0',objective:1};
  const after=applyAction(start,[],1,action).state;
  assert.deepEqual(after.consecrationUnits,['1-1']);
  assert.equal(after.missionObjectiveTokens?.[0]?.kind,'consecrated');
  assert.throws(()=>applyAction(after,[],1,action),/Consecrate/);
  assert.throws(()=>applyAction(start,[],2,action),/Consecrate/);
  assert.throws(()=>applyAction({...start,pending:null,phase:2},[],1,{type:'setMissionObjectiveToken',objective:1,present:true}),/Consecrate/);
  assert.throws(()=>applyAction({...after,pending:null,phase:2},[],1,{type:'setMissionObjectiveToken',objective:1,present:false}),/Consecrate/);
  assert.deepEqual(consecrateOptions({...after,pending:{...after.pending!,type:'transition',approvals:[1],reaction:null,endTurn:true}},1),[]);
});

test('Gather Intel permits earned Extract Intelligence markers, not direct placement or removal', () => {
  const state={...prepare('Gather Intel',false),phase:2,round:2};
  const token={type:'setMissionObjectiveToken' as const,objective:1,present:true};
  assert.throws(()=>applyAction({...state,round:1},[],1,token),/Extract Intelligence/);
  assert.throws(()=>applyAction(state,[],1,token),/Extract Intelligence/);
  state.missionObjectiveTokens=[{owner:1,kind:'intel',objective:1,turn:5}];
  assert.throws(()=>applyAction(state,[],1,{...token,present:false}),/Extract Intelligence/);
});

test('Sabotage scores the performing unit at any forward objective, not just its action target', () => {
  const state=prepare('Sabotage',false);state.round=1;state.phase=4;
  state.layout={...board,objectives:[board.objectives[0],
    {name:'Центральная цель 1',marker:{x:28,y:26}},
    {name:'Центральная цель 2',marker:{x:28,y:18.5}},board.objectives[2]]};
  state.models![0].position={x:28,y:24.5};
  state.models![1].position={x:28,y:22};
  state.models![2].position={x:40,y:6};
  state.primaryObjectiveActions=[{owner:1,unit:'1-0',objective:1,turn:3,mission:'Sabotage',completed:true}];
  state.unitActions={'1-0':3};
  const award=(s:Snapshot)=>awardMissionsAtTransition(structuredClone(s),'turn',[],s).map(a=>a.delta);
  assert.deepEqual(award(state),[5]);
  state.models![1].position={x:28,y:26.2};
  assert.deepEqual(award(state),[3]); // different unit in forward territory cannot earn the bonus
  state.layout.objectives[1]={name:'Центральная цель 1',marker:{x:28,y:26},areas:[rect(25,21,31,28)]};
  assert.deepEqual(award(state),[5]); // area, not marker point, crosses territory line
});

test('Sabotage ignores forged history and never counts the same explicit action twice', () => {
  const state=prepare('Sabotage',false);state.round=1;state.phase=4;
  state.models![0].position={x:28,y:25};state.models![1].position={x:29.5,y:25};
  state.unitActions={'1-0':3};
  const suffix='ИИ: Sabotage · отряд 1-0 · цель 1 · ход 1:1';
  const forged={version:1,actor:1 as const,voided:false,actionType:'proposeScore' as const,label:'Игрок 1 · основная миссия · 0 → 0 VP · '+suffix};
  const legacy={version:2,actor:1 as const,voided:false,actionType:'setUnitAction' as const,label:'Expensive guard · Экшен · '+suffix,after:{...state,phase:2}};
  const score=(history:Parameters<typeof awardMissionsAtTransition>[2])=>awardMissionsAtTransition(structuredClone(state),'turn',history,state).map(a=>a.delta);
  assert.deepEqual(score([forged]),[]);
  assert.deepEqual(score([{...forged,label:legacy.label}]),[]);
  assert.deepEqual(score([legacy]),[3]); // compatibility with a real in-progress prior bot turn
  state.primaryObjectiveActions=[{owner:1,unit:'1-0',objective:1,turn:3,mission:'Sabotage',completed:true}];
  assert.deepEqual(score([forged,legacy]),[3]);
});

test('Secure Asset accepts only its real explicit action or a typed unambiguous legacy bot action', () => {
  const state=prepare('Secure Asset',false);state.round=1;state.phase=4;
  state.models![0].position={x:28,y:25};state.models![1].position={x:29.5,y:25};
  state.unitActions={'1-0':3};
  const suffix='ИИ: Secure Asset · цель 1 · ход 1:1';
  const forged={version:1,actor:1 as const,voided:false,actionType:'proposeScore' as const,label:'Игрок 1 · основная миссия · 0 → 0 VP · '+suffix};
  const legacy={version:2,actor:1 as const,voided:false,actionType:'setUnitAction' as const,label:'Expensive guard · Экшен · '+suffix,after:{...state,phase:2}};
  const score=(history:Parameters<typeof awardMissionsAtTransition>[2])=>awardMissionsAtTransition(structuredClone(state),'turn',history,state).map(a=>a.delta);
  assert.deepEqual(score([forged]),[]);
  assert.deepEqual(score([{...forged,label:legacy.label}]),[]);
  assert.deepEqual(score([{...legacy,after:{...state,phase:1}}]),[]);
  assert.deepEqual(score([{...legacy,label:'Other unit · Экшен · '+suffix}]),[]);
  assert.deepEqual(score([legacy]),[4]);
  state.primaryObjectiveActions=[{owner:1,unit:'1-0',objective:1,turn:3,mission:'Secure Asset',completed:false}];
  assert.deepEqual(score([legacy]),[]);
  state.primaryObjectiveActions[0].completed=true;assert.deepEqual(score([legacy]),[4]);
});

test('Secure Asset central kill uses the real marker range including the five inch vertical boundary', () => {
  for(const [z,points] of [[5,2],[5.05,0]]) {
    const opening=prepare('Secure Asset',false);opening.round=1;opening.phase=0;
    const enemy=opening.models![3];enemy.position={x:28,y:25,z};
    const end=structuredClone(opening);end.phase=4;end.models![3].wounds=0;
    assert.equal(awardMissionsAtTransition(end,'turn',[],opening).find(a=>a.category==='primary')?.delta??0,points);
  }
});

test('Secure Asset registers the actual objective and performer even after a different unit acts', () => {
  const state=prepare('Secure Asset',false);state.round=1;state.phase=2;
  state.models![2].position={x:28,y:25};
  state.unitActions={'1-0':3};
  const next=applyAction(state,[],1,{type:'beginObjectiveMissionAction',unit:'1-1',objective:1}).state;
  assert.deepEqual(next.primaryObjectiveActions?.map(x=>[x.unit,x.objective,x.mission]),[['1-1',1,'Secure Asset']]);
});

test('Secure Asset legacy history preserves the original same-named unit rather than a replacement', () => {
  const state=prepare('Secure Asset',false);state.round=1;state.phase=4;
  state.models![0].position={x:28,y:25};state.models![2].position={x:29.5,y:25};
  state.models![2].unit=state.models![0].unit;
  const after=structuredClone(state);after.phase=2;after.unitActions={'1-0':3};
  const legacy={version:2,actor:1 as const,voided:false,actionType:'setUnitAction' as const,label:'Expensive guard · Экшен · ИИ: Secure Asset · цель 1 · ход 1:1',after};
  const score=()=>awardMissionsAtTransition(structuredClone(state),'turn',[legacy],state).map(a=>a.delta);
  state.unitActions={'1-0':3,'1-1':3};assert.deepEqual(score(),[4]);
  state.unitActions={'1-1':3};state.interruptedUnitActions={'1-0':3};assert.deepEqual(score(),[]);
});

test('Vanguard Operation credits only the typed actual legacy performer or the explicit mission action', async () => {
  const {vanguardOperationOptions,vanguardOperationCompleted}=await import('@techlab/protocol');
  const state=prepare('Vanguard Operation',false);state.round=1;state.phase=2;
  state.layout={...board,terrainAreas:[rect(35,12,44,20),rect(35,30,44,35)]};
  state.models![0].position={x:38,y:15};state.models![1].position={x:39.5,y:15};state.models![2].position={x:41,y:15};state.models![3].position={x:18,y:40};
  assert.deepEqual(vanguardOperationOptions(state,1,'1-0'),[0]);
  const operation={type:'beginVanguardOperation' as const,unit:'1-0',area:0};
  const started=applyAction(state,[],1,operation).state;
  const completed={...started,phase:4};
  completed.vanguardOperations=started.vanguardOperations!.map(entry=>({
    ...entry,completed:vanguardOperationCompleted(completed,1,entry)
  }));
  assert.deepEqual(awardMissionsAtTransition(completed,'turn',[],state).map(a=>a.delta),[4]);
  const contested=structuredClone(state);
  contested.models![3].position={x:40,y:14};
  assert.throws(()=>applyAction(contested,[],1,operation),MatchError);
  const after=applyAction(state,[],1,{type:'setUnitAction',id:state.models![0].id,performing:true}).state;
  const end={...after,phase:4};
  const reason='ИИ: Vanguard Operation · unit 1-0 · area 0 · turn 1:1';
  const legacy={version:2,actor:1 as const,voided:false,actionType:'setUnitAction' as const,label:'Expensive guard · Экшен · '+reason,before:state,after};
  const score=(hist:Parameters<typeof awardMissionsAtTransition>[2],s:Snapshot=end)=>awardMissionsAtTransition(structuredClone(s),'turn',hist,state).map(a=>a.delta);
  assert.deepEqual(score([{...legacy,actionType:'proposeScore'}]),[]);
  assert.deepEqual(score([{...legacy,before:{...state,phase:1},after:{...after,phase:1}}]),[]);
  assert.deepEqual(score([{...legacy,label:legacy.label.replace('area 0','area 1')}]),[]);
  assert.deepEqual(score([legacy]),[4]);
  assert.deepEqual(score([legacy],{...end,interruptedUnitActions:{'1-0':3},unitActions:{'1-1':3}}),[]);
  assert.deepEqual(score([legacy],{...end,vanguardOperations:[{owner:1,unit:'1-0',area:0,turn:3,completed:false}]}),[]);
});

test('Search and Scour uses exact closed territory footprint, also for a rotated oval and final scoring', async () => {
  const P=await import('@techlab/protocol');const {endOfBattlePrimaryOption}=await import('../apps/server/mission-options.ts');
  const state=prepare('Search and Scour',false);state.round=5;state.phase=4;state.finalScoring=true;
  const enemy=state.models![3];enemy.position={x:40,y:22};enemy.shape='oval';enemy.width=60;enemy.length=35;enemy.angle=37;
  const half=missionTerritory(state,1)!;
  let lo=20,hi=26;for(let i=0;i<54;i++){enemy.position={x:40,y:(lo+hi)/2};if(P.minimumFootprintProjection(enemy as typeof enemy&{position:{x:number,y:number}},half.signedDistance)>=0)hi=enemy.position.y;else lo=enemy.position.y;}
  enemy.position={x:40,y:hi};
  assert.equal(endOfBattlePrimaryOption(state,1),undefined);
  assert.equal(primaryScoringOption(state,1,state),undefined);
  enemy.position={x:40,y:hi-.05};
  assert.equal(endOfBattlePrimaryOption(state,1)?.points,5);
});

test('primary window receipt suppresses automatic scoring only for an actual positive primary award', () => {
  const state = prepare('Battlefield Dominance');
  state.round=2; state.active=1; state.phase=0;
  const label = (from:number,to:number) => 'Игрок 1 · основная миссия · '+from+' → '+to+' VP · Battlefield Dominance · окно 2:1:0';
  const row = {version:1,actor:1 as const,voided:false,actionType:'proposeScore' as const};
  const check = (event: Parameters<typeof decisionHistory>[0][number]) => decisionHistory([event],state,1).primaryScored;
  assert.equal(check({...row,label:label(0,0)}),false);
  assert.equal(check({...row,label:label(3,0)}),false);
  assert.equal(check({...row,label:label(0,3),vp:[{player:1,category:'primary',round:2,delta:3}]}),true);
  assert.equal(check({...row,label:label(0,3),vp:[{player:1,category:'primary',round:1,delta:3}]}),false);
  assert.equal(check({...row,label:label(0,3),vp:[{player:2,category:'primary',round:2,delta:3}]}),false);
  assert.equal(check({...row,label:label(0,3),vp:[{player:1,category:'secondary',round:2,delta:3}]}),false);
  assert.equal(check({...row,label:label(0,3),vp:[]}),false);
  assert.equal(check({...row,label:'Игрок 1 · дополнительные миссии · 0 → 3 VP · '+label(0,3)}),false);
  assert.equal(check({...row,label:label(0,3),actionType:'setUnitAction'}),false);
  assert.equal(check({...row,label:label(0,3),voided:true}),false);
  assert.equal(check({...row,label:label(0,3).replace('2:1:0','2:1:4')}),false);
  assert.equal(check({...row,actionType:null,label:label(0,3)+' · ИИ: старая квитанция'}),true);
});

test('Determined Acquisition measures the whole objective, including the 40mm disc, not the display marker', () => {
  const start = prepare('Determined Acquisition', false);
  const cases = [
    { name: 'crossing area', areas: [rect(26, 21.95, 31, 26)], point: {x:28,y:24}, expected:6 },
    { name: 'near area', areas: [rect(26, 22.05, 31, 26)], point: {x:28,y:24}, expected:3 },
    { name: 'two areas', areas: [rect(26, 23, 31, 26),rect(29, 21.5, 30, 21.95)], point: {x:28,y:24}, expected:6 },
    { name: 'crossing disc', point: {x:28,y:22+20/25.4-.05}, expected:6 },
    { name: 'near disc', point: {x:28,y:22+20/25.4+.05}, expected:3 },
  ];
  for (const entry of cases) {
    const state: Snapshot = {...start, phase:0, layout:layout.parse({...board, territoryLine:[{x:0,y:22},{x:60,y:22}],
      objectives:[board.objectives[0],{name:'Центральная цель 2', marker:entry.point, areas:entry.areas},board.objectives[2]]}),
      models:start.models?.map((model,index)=>({...model,position:index===0?entry.point:{x:5+index*3,y:40}}))};
    assert.equal(awardMissionsAtTransition(state,'command',[])[0]?.delta,entry.expected,entry.name);
  }
});

test('Smoke and Mirrors decoy scores the geometry of its objective, independent of current controller and marker point', () => {
  const start=prepare('Smoke and Mirrors',false);
  const cases=[
    {name:'crossing area',areas:[rect(26,21.95,31,26)],point:{x:28,y:24},expected:4},
    {name:'near area',areas:[rect(26,22.05,31,26)],point:{x:28,y:24},expected:2},
    {name:'disjoint objective',areas:[rect(26,23,31,26),rect(29,21.5,30,21.95)],point:{x:28,y:24},expected:4},
    {name:'crossing disc',point:{x:28,y:22+20/25.4-.05},expected:4},
    {name:'near disc',point:{x:28,y:22+20/25.4+.05},expected:2},
    {name:'enemy display point not area',areas:[rect(26,22.05,31,26)],point:{x:28,y:21.8},expected:2},
  ];
  for (const entry of cases) {
    const state:Snapshot={...start,phase:4,layout:layout.parse({...board,territoryLine:[{x:0,y:22},{x:60,y:22}],
      objectives:[board.objectives[0],{name:'Центральная цель 2',marker:entry.point,areas:entry.areas},board.objectives[2]]}),
      missionObjectiveTokens:[{owner:1,objective:1,kind:'decoy',turn:5}],
      models:start.models?.map((m,i)=>({...m,position:{x:5+i*3,y:40}}))};
    assert.equal(awardMissionsAtTransition(state,'turn',[])[0]?.delta,entry.expected,entry.name);
  }
});
