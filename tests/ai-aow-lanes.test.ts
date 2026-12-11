import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, movementPhaseKey, type Snapshot } from '@techlab/protocol';
import { evaluateAowLanes } from '../apps/server/ai-aow-lanes.ts';
import { applyAction } from '../apps/server/match.ts';

type Model = NonNullable<Snapshot['models']>[number];
const empty = layout.parse({ id: 'lanes', name: 'Lane witnesses', terrain: [], objectives: [] });
const destination = { x: 24, y: 22 };
function model(overrides: Partial<Model> = {}): Model {
  return { id: '1-0-0-0', owner: 1, unit: 'Mover', name: 'Mover', position: { x: 10, y: 22 },
    width: 25.4, length: 25.4, diameter: 25.4, shape: 'round', movement: 20, wounds: 1, maxWounds: 1,
    oc: 1, keywords: ['INFANTRY'], ...overrides };
}
function board(models: Model[], terrain = empty): Snapshot {
  return { ...initial, firstPlayer: 1, active: 1, phase: 1, round: 1, models, layout: terrain };
}
const screen = () => model({ id: '2-0-0-0', owner: 2, name: 'Screen', position: { x: 17, y: 22 } });
const rectangle = (left: number, top: number, right: number, bottom: number) =>
  [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }];
function corridor(bottom = 20, top = 24) {
  return layout.parse({ ...empty, terrain: [
    { name: 'South ruin', category: 'dense', height: 5, polygon: rectangle(16, 0, 18, bottom) },
    { name: 'North ruin', category: 'dense', height: 5, polygon: rectangle(16, top, 18, 44) },
  ] });
}

test('direct screen is disproved by an actual affordable side-lane witness on the same board', () => {
  const mover = model();
  const result = evaluateAowLanes({ state: board([mover, screen()]), model: mover, destination, movementLimit: 20 });
  assert.equal(result.routes.length, 3);
  assert.equal(result.routes[0].open, false);
  assert.ok(result.routes[0].issues.some(issue => issue.kind === 'model-crossing'));
  assert.deepEqual(result.routes[0].crossedModelIds, ['2-0-0-0']);
  assert.equal(result.status, 'open-witness');
  assert.notEqual(result.witness?.route, 'direct');
  assert.deepEqual(result.witness?.crossedModelIds, []);
  assert.ok(result.witness!.distance > 14 && result.witness!.distance <= 20);
});

test('a detour over the remaining budget is not credited as defeating the screen', () => {
  const mover = model();
  const result = evaluateAowLanes({ state: board([mover, screen()]), model: mover, destination, movementLimit: 14 });
  assert.equal(result.status, 'no-open-witness');
  assert.equal(result.witness, undefined);
  assert.equal(result.exhaustive, false);
  assert.ok(result.routes.slice(1).every(route => route.issues.some(issue => issue.kind === 'distance')));
});

test('Custodes name alone does not grant traversal; an engine-selected Calistus stance defeats the same screen', () => {
  const profile = { name: 'Custodian', count: 1, movement: 14, wounds: 3, oc: 2,
    keywords: ['ADEPTUS CUSTODES', 'INFANTRY'], rules: ['Martial Ka’tah'],
    footprint: { shape: 'round' as const, diameter: 25.4 } };
  const roster = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Custodian Guard', models: [profile] }] }).state;
  const mover = { ...roster.models![0], position: { x: 10, y: 22 } };
  const state: Snapshot = { ...roster, ...board([mover, screen()]), armies: roster.armies };
  state.phaseOpening = movementPhaseKey(state);
  const input = { state, model: mover, destination, movementLimit: 14, alternatives: [] };
  assert.equal(evaluateAowLanes(input).status, 'no-open-witness');
  const selected = applyAction(state, [], 1, { type: 'selectMartialKatah', id: mover.id, stance: 'Calistus' }).state;
  const result = evaluateAowLanes({ ...input, state: selected });
  assert.equal(result.status, 'open-witness');
  assert.equal(result.witness?.route, 'direct');
  assert.deepEqual(result.witness?.crossedModelIds, [screen().id]);
  // Expired active effects must not leak into a later turn's screen assessment.
  assert.equal(evaluateAowLanes({ ...input, state: { ...selected, round: 2 } }).status, 'no-open-witness');
});

test('a four-inch ruin gap admits a three-inch hull but not a five-inch hull', () => {
  const narrow = model({ shape: 'hull', width: 101.6, length: 76.2, keywords: ['VEHICLE'] });
  const wide = { ...narrow, length: 127 };
  const terrain = corridor();
  const run = (mover: Model) => evaluateAowLanes({ state: board([mover], terrain), model: mover,
    destination, movementLimit: 30 });
  assert.equal(run(narrow).witness?.route, 'direct');
  const result = run(wide);
  assert.equal(result.status, 'no-open-witness');
  assert.ok(result.routes.every(route => route.issues.some(issue => issue.kind === 'terrain')));
});

test('the same measured rectangular hull changes gap clearance with its actual orientation', () => {
  const hull = model({ shape: 'hull', width: 127, length: 76.2, keywords: ['VEHICLE'] });
  for (const [angle, status] of [[0, 'open-witness'], [90, 'no-open-witness']] as const) {
    const mover = { ...hull, angle };
    assert.equal(evaluateAowLanes({ state: board([mover], corridor()), model: mover, destination,
      movementLimit: 14, alternatives: [] }).status, status);
  }
});

test('a side lane beyond the end of the ruin disproves a blocked narrow-gap route', () => {
  const mover = model({ shape: 'hull', width: 50.8, length: 127, keywords: ['VEHICLE'] });
  const terrain = layout.parse({ ...empty, terrain: [
    { name: 'South ruin', category: 'dense', height: 5, polygon: rectangle(16, 14, 18, 20) },
    { name: 'North ruin', category: 'dense', height: 5, polygon: rectangle(16, 24, 18, 30) },
  ] });
  const result = evaluateAowLanes({ state: board([mover], terrain), model: mover, destination,
    movementLimit: 40, alternatives: [[{ x: 12, y: 9 }, { x: 22, y: 9 }]] });
  assert.equal(result.routes[0].open, false);
  assert.equal(result.witness?.route, 'alternative-1');
});

test('passing through models never permits finishing on a model or inside engagement range', () => {
  const mover = model({ keywords: ['FLY', 'INFANTRY'] });
  const state = board([mover, screen()]);
  state.skyMoves = { '1-0': { phase: movementPhaseKey(state), penalty: 0 } };
  for (const [x, kind] of [[17, 'occupied-end'], [19, 'engaged-end']] as const) {
    const result = evaluateAowLanes({ state, model: mover, destination: { x, y: 22 }, movementLimit: 14, alternatives: [] });
    assert.equal(result.status, 'no-open-witness');
    assert.ok(result.routes[0].issues.some(issue => issue.kind === kind));
  }
});

test('FLY without the selected flight mode does not bypass an enemy screen', () => {
  const mover = model({ keywords: ['FLY', 'INFANTRY'] });
  const state = board([mover, screen()]);
  const input = { state, model: mover, destination, movementLimit: 14, alternatives: [] };
  assert.equal(evaluateAowLanes(input).status, 'no-open-witness');
  assert.equal(evaluateAowLanes({ ...input, state: { ...state,
    skyMoves: { '1-0': { phase: movementPhaseKey(state), penalty: 0 } } } }).status, 'open-witness');
});

test('out-of-bounds waypoints cannot be used to bypass a screen', () => {
  const mover = model();
  const result = evaluateAowLanes({ state: board([mover, screen()]), model: mover, destination, movementLimit: 100,
    alternatives: [[{ x: 12, y: -.1 }, { x: 22, y: -.1 }]] });
  assert.equal(result.status, 'no-open-witness');
  assert.ok(result.routes[1].issues.some(issue => issue.kind === 'board-edge'));
});

test('multipart swept paths use each actual part rather than a misleading enclosing width', () => {
  const mover = model({ shape: 'hull', width: 25.4, length: 25.4, keywords: ['VEHICLE'], parts: [
    { kind: 'platform', x: 0, y: 0, angle: 0, width: 25.4, length: 25.4 },
    { kind: 'shield', x: 0, y: 3, angle: 0, width: 25.4, length: 25.4 },
  ] });
  const result = evaluateAowLanes({ state: board([mover], corridor()), model: mover, destination,
    movementLimit: 14, alternatives: [] });
  assert.equal(result.status, 'no-open-witness');
  assert.ok(result.routes[0].issues.some(issue => issue.kind === 'terrain'));
});

test('compound footprint gaps are not filled in by an imaginary enclosing hull', () => {
  const mover = model({ shape: 'hull', width: 127, length: 127, keywords: ['VEHICLE'], parts: [
    { kind: 'platform', x: 0, y: -3, angle: 0, width: 25.4, length: 25.4 },
    { kind: 'shield', x: 0, y: 3, angle: 0, width: 25.4, length: 25.4 },
  ] });
  const terrain = layout.parse({ ...empty, terrain: [
    { name: 'Between parts', category: 'dense', height: 5, polygon: rectangle(16, 21, 18, 23) },
  ] });
  assert.equal(evaluateAowLanes({ state: board([mover], terrain), model: mover, destination,
    movementLimit: 14, alternatives: [] }).status, 'open-witness');
});

test('destroyed or unplaced screen models do not create imaginary blockers', () => {
  const mover = model();
  for (const obstacle of [{ ...screen(), wounds: 0 }, { ...screen(), position: null }]) {
    const result = evaluateAowLanes({ state: board([mover, obstacle]), model: mover, destination,
      movementLimit: 14, alternatives: [] });
    assert.equal(result.status, 'open-witness');
    assert.deepEqual(result.witness?.crossedModelIds, []);
  }
});

test('the shortest open witness wins; probes are bounded to three routes and two waypoints each', () => {
  const mover = model();
  const long = [{ x: 13, y: 15 }, { x: 21, y: 15 }];
  const short = [{ x: 13, y: 19 }, { x: 21, y: 19 }];
  const result = evaluateAowLanes({ state: board([mover, screen()]), model: mover, destination,
    movementLimit: 40, alternatives: [long, short, []] });
  assert.equal(result.routes.length, 3);
  assert.equal(result.witness?.route, 'alternative-2');
  const invalid = evaluateAowLanes({ state: board([mover, screen()]), model: mover, destination,
    movementLimit: 40, alternatives: [[...short, destination]] });
  assert.equal(invalid.routes[1].issues[0].kind, 'invalid-route');
});

test('missing inputs and NaN fail closed without claiming a screen', () => {
  const mover = model();
  const input = { state: board([mover]), model: mover, destination, movementLimit: 14 };
  for (const change of [{ state: { ...input.state, layout: undefined } }, { model: { ...mover, position: null } },
    { movementLimit: NaN }, { destination: { x: NaN, y: 22 } }, { model: { ...mover, width: 0 } }]) {
    const result = evaluateAowLanes({ ...input, ...change });
    assert.equal(result.status, 'unavailable');
    assert.equal(result.exhaustive, false);
    assert.deepEqual(result.routes, []);
  }
});

test('evaluation does not mutate live board geometry or returned caller waypoints', () => {
  const mover = model();
  const state = board([mover, screen()]);
  const alternatives = [[{ x: 13, y: 19 }, { x: 21, y: 19 }]];
  const before = structuredClone({ state, alternatives });
  const result = evaluateAowLanes({ state, model: mover, destination, movementLimit: 20, alternatives });
  assert.deepEqual({ state, alternatives }, before);
  result.routes[1].waypoints[0].x = 50;
  assert.deepEqual(alternatives, before.alternatives);
});
