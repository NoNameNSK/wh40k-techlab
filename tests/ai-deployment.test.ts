import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distanceToObjective, initial, isHidden, layout, visibleToShooter, type Snapshot } from '@techlab/protocol';
import { deploymentOptions, openDeploymentDamageBound } from '../apps/server/ai-deployment.ts';
import { applyAction } from '../apps/server/match.ts';

const rectangle = (x: number, y: number, right: number, bottom: number) =>
  [{ x, y }, { x: right, y }, { x: right, y: bottom }, { x, y: bottom }];
const board = layout.parse({ id: 'deployment-test', name: 'Deployment test', terrain: [],
  zones: { defender: rectangle(0, 36, 60, 44), attacker: rectangle(0, 0, 60, 10) },
  objectives: [{ name: 'Centre', marker: { x: 30, y: 24 } }, { name: 'Flank', marker: { x: 14, y: 29 } }],
});

function deployState(withShooter: boolean, infiltrates = true, names = ['Neurolictor']): Snapshot {
  const profile = { count: 1, movement: 6, toughness: 5, save: 4, wounds: 4, leadership: 7, oc: 1,
    footprint: { shape: 'round' as const, diameter: 40 }, keywords: ['Infantry'] };
  const scout = { ...profile, name: 'Neurolictor', rules: infiltrates ? ['Infiltrators', 'Lone Operative'] : [] };
  const rifle = { ...profile, name: 'Rifleman', weapons: [{ name: 'Rifle', range: 36, attacks: 1, hit: 3,
    strength: 4, ap: 0, damage: 1, count: 1, keywords: [] }] };
  const friendly = applyAction(initial, [], 1, { type: 'setRoster',
    roster: names.map(name => ({ name, models: [{ ...scout, name }] })),
  }).state;
  const roster = applyAction(friendly, [], 2, { type: 'setRoster', roster: [{ name: rifle.name, models: [rifle] }] }).state;
  const model = roster.models!.find(piece => piece.owner === 2)!;
  if (withShooter) model.position = { x: 30, y: 7 };
  const formation = { reserves: [], passengers: [] };
  return { ...roster, layout: board, setup: { sideWinner: 1, defender: 1, ready: [],
    deployment: { next: 1, completed: [], skip: [] }, formations: { 1: formation, 2: formation } } };
}

test('two units with the same role cover different objectives when both are safe', () => {
  const state = deployState(false, true, ['Forward observers', 'Pathfinders']);
  // An undeployed rifleman could otherwise reach detection range at Centre but not Flank.
  state.setup!.formations![2] = { reserves: [0], passengers: [] };
  const first = deploymentOptions(state, 1)[0];
  const placed = applyAction(state, [], 1, first.action).state;
  const member = placed.models!.find(model => model.owner === 1 && !!model.position)!;
  const occupied = board.objectives.find(objective => distanceToObjective(member, objective) <= 3);
  assert.ok(occupied);
  placed.setup!.deployment = { next: 1, completed: ['1-0'], skip: [] };
  const second = deploymentOptions(placed, 1)[0];
  assert.equal(second.reason.includes(occupied.name), false);
  const deployed = applyAction(placed, [], 1, second.action).state.models!.find(model => model.id === '1-1-0-0')!;
  assert.ok(board.objectives.some(objective => objective !== occupied && distanceToObjective(deployed, objective) <= 3));
});

test('only an eligible infiltrator gets a deployment on a neutral objective', () => {
  const state = deployState(false);
  const best = deploymentOptions(state, 1)[0];
  assert.ok(best.action.position.y < 36);
  const deployed = applyAction(state, [], 1, best.action).state.models!.find(model => model.owner === 1)!;
  assert.ok(board.objectives.some(objective => distanceToObjective(deployed, objective) <= 3));
  const normal = deploymentOptions(deployState(false, false), 1);
  assert.ok(normal.length && normal.every(option => option.action.position.y >= 36));
});

test('a projected shot makes the exposed centre less attractive than the flank', () => {
  const options = deploymentOptions(deployState(true), 1);
  const centre = options.find(option => option.action.position.x === 30 && option.action.position.y === 24);
  assert.ok(centre);
  assert.match(centre.reason, /видят сейчас: 0, после пробного движения: 1/);
  assert.ok(options[0].reason.includes('Flank'));
  assert.ok(options[0].score > centre.score);
});

test('Hidden applies during deployment and is enforced for direct shots by the server', () => {
  const state = deployState(true, false);
  state.layout = layout.parse({ ...board, terrainAreas: [rectangle(26, 23, 34, 44)],
    terrain: [{ name: 'Ruin', category: 'dense', polygon: rectangle(26, 35, 27, 42), height: 4 }] });
  const shooter = state.models!.find(model => model.owner === 2)!;
  const target = state.models!.find(model => model.owner === 1)!;
  target.position = { x: 30, y: 25 };
  for (const keyword of ['inFantry', 'bEaSts', 'sWaRm']) {
    target.keywords = [keyword];
    assert.ok(isHidden(state, target));
    assert.equal(visibleToShooter(state, shooter, target), false);
  }
  target.keywords = ['MONSTER'];
  assert.equal(visibleToShooter(state, shooter, target), true);
  target.keywords = ['Infantry'];
  const shooting: Snapshot = { ...state, firstPlayer: 1, active: 2, phase: 2, round: 1 };
  const attack = { type: 'proposeShot' as const, attacker: shooter.id, target: target.id, weapon: 0 };
  assert.throws(() => applyAction(shooting, [], 2, attack), /Hidden/);
  assert.doesNotThrow(() => applyAction({ ...shooting, lastRangedAttackTurn: { '1-0': 3 } }, [], 2, attack));
  assert.throws(() => applyAction({ ...shooting, round: 2, lastRangedAttackTurn: { '1-0': 3 } }, [], 2, attack), /Hidden/);
  shooter.position = { x: 30, y: 11 };
  assert.equal(visibleToShooter(state, shooter, target), true);
  assert.doesNotThrow(() => applyAction(shooting, [], 2, attack));
});

test('ordinary Infantry deployment considers Hidden positions inside its own zone', () => {
  const state = deployState(true, false);
  state.layout = layout.parse({ ...board, objectives: [{ name: 'Objective', marker: { x: 15, y: 39 } }],
    terrainAreas: [rectangle(12, 37, 18, 43)],
    terrain: [{ name: 'Barricade', category: 'light', polygon: rectangle(12, 37, 13, 43), height: 2 }] });
  const best = deploymentOptions(state, 1)[0];
  assert.match(best.reason, /Hidden/);
  const deployed = applyAction(state, [], 1, best.action).state;
  assert.ok(isHidden(deployed, deployed.models!.find(model => model.owner === 1)!));
});

test('raw damage ceiling counts maximum dice and declines to certify an unmodelled ability', () => {
  const plain = deployState(true, false);
  assert.equal(openDeploymentDamageBound(plain, 1), 1);
  const enemy = plain.armies![2]![0].models[0];
  enemy.weapons![0].attacks = '2D6+1';
  enemy.weapons![0].damage = 'D3';
  assert.equal(openDeploymentDamageBound(plain, 1), 39);
  enemy.rules = ['Additional mortal wounds'];
  assert.equal(openDeploymentDamageBound(plain, 1), Infinity);
});

test('one mixed unit can deploy infantry in Hidden and its monster leader behind the ruin', () => {
  const start = deployState(true, false);
  const profile = start.armies![1]![0].models[0];
  const roster = applyAction(start, [], 1, { type: 'setRoster', roster: [{ name: 'Mixed unit', models: [
    { ...profile, name: 'Guard', count: 2 },
    { ...profile, name: 'Leader', sourceUnit: 'Leader', keywords: ['MONSTER'] },
  ] }] }).state;
  const state: Snapshot = { ...roster, setup: start.setup, layout: layout.parse({ ...board,
    terrainAreas: [rectangle(25, 36, 35, 40)],
    terrain: [{ name: 'Ruin', category: 'dense', polygon: rectangle(25, 36, 35, 36.4), height: 5 }] }) };
  const [first, second, leader] = state.models!.filter(model => model.owner === 1);
  const positions = [first, second, leader].map((model, index) => ({ id: model.id,
    position: { x: [29, 31, 30][index], y: [38, 38, 41][index] } }));
  const action = { type: 'deployGrid' as const, id: first.id, position: positions[0].position, placements: positions };
  assert.throws(() => applyAction(state, [], 1, { ...action, placements: [positions[0], positions[0], positions[2]] }), /ровно один раз/);
  const placed = applyAction(state, [], 1, action).state;
  const models = placed.models!.filter(model => model.owner === 1);
  assert.deepEqual(models.map(model => isHidden(placed, model)), [true, true, false]);
  assert.doesNotThrow(() => applyAction(placed, [], 1, { type: 'completeDeployment', id: first.id }));
  const [choice] = deploymentOptions(state, 1);
  assert.match(choice.reason, /Hidden 2\/2/);
});

test('deployment accounts for a ranged opponent not yet on the table and excludes declared reserves', () => {
  const state = deployState(false, false);
  state.models!.find(model => model.owner === 1)!.keywords = ['MONSTER'];
  const options = deploymentOptions(state, 1);
  assert.ok(options.some(option => option.reason.includes('ещё не выставлены: 1')));
  state.setup!.formations![2]!.reserves = [0];
  assert.ok(deploymentOptions(state, 1).every(option => option.reason.includes('ещё не выставлены: 0')));
});

test('future units reserve separate Hidden formations and cannot both claim a single ruin', () => {
  const start = deployState(false, false);
  const profile = { ...start.armies![1]![0].models[0], count: 5 };
  const roster = applyAction(start, [], 1, { type: 'setRoster', roster: ['Screen', 'First group', 'Second group'].map(name =>
    ({ name, models: [{ ...profile, name, ...(name === 'Screen' ? {
      keywords: ['MONSTER'], footprint: { shape: 'round' as const, diameter: 50 },
    } : {}) }] })) }).state;
  const state: Snapshot = { ...roster, setup: start.setup, layout: layout.parse({ ...board,
    terrainAreas: [rectangle(10, 37, 13, 39)],
    terrain: [{ name: 'Ruin', category: 'light', polygon: rectangle(10, 37, 10.2, 39), height: 2 }] }) };
  const reserved = (snapshot: Snapshot) => Math.max(...deploymentOptions(snapshot, 1).map(option => option.nextHidden ?? 0));
  const single = reserved(state);
  assert.equal(single, 4);
  state.layout = layout.parse({ ...state.layout, terrainAreas: [...state.layout!.terrainAreas!, rectangle(44, 37, 47, 39)],
    terrain: [...state.layout!.terrain, { name: 'Second ruin', category: 'light', polygon: rectangle(44, 37, 44.2, 39), height: 2 }] });
  assert.equal(reserved(state), 8);
});
