import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activePostShotEffects, declareChargeIssue, initial, movementPhaseKey, objectiveControlForState, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const body: ModelProfile = { name: 'Test model', count: 1, movement: 10, wounds: 12, oc: 2, toughness: 4,
  save: 3, leadership: 7, keywords: ['Tyranids'], footprint: { shape: 'round', diameter: 40 } };
const weapon = { name: 'Test weapon', attacks: 1, hit: 3, strength: 5, ap: 0, damage: 1, count: 1, keywords: [] };

test('Psychophage hit enables one target-specific melee AP modifier for Raveners', () => {
  const psychophage = { ...body, name: 'Psychophage', rules: ['Bio-stimulus'], weapons: [{ ...weapon, range: 18 }] };
  const ravener = { ...body, name: 'Ravener', weapons: [{ ...weapon, range: null }] };
  const foe = { ...body, keywords: ['Infantry'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [
    { name: 'Psychophage', models: [psychophage] }, { name: 'Psychophage', models: [psychophage] },
    { name: 'Raveners', models: [ravener] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'First target', models: [foe] }, { name: 'Other target', models: [foe] },
  ] }).state;
  const [source, second, ally, target, other] = both.models!;
  source.position = { x: 17, y: 20 }; second.position = { x: 17, y: 24 }; ally.position = { x: 12, y: 11 };
  target.position = { x: 24, y: 20 }; other.position = { x: 24, y: 26 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, round: 2, phase: 2 };
  const fire = (from: Snapshot, attacker: string, rolls: number[]) => {
    const shot = applyAction(from, [], 1, { type: 'proposeShot', attacker, target: target.id, weapon: 0 }).state;
    return withRecordedMatchRandom(rolls, () => applyAction(shot, [], 2, { type: 'approve' })).state;
  };
  const missed = fire(state, source.id, [1]);
  assert.equal(missed.postShotChoice?.length ?? 0, 0);
  const hit = fire(state, source.id, [5, 1]); // A hit, even though the wound roll fails.
  assert.deepEqual(hit.postShotChoice?.[0]?.targets, ['2-0']);
  const use = candidates({ state: hit, actor: 1, turnStart: state, layouts: [] })[0]?.action;
  assert.deepEqual(use, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' });
  const marked = applyAction(hit, [], 1, use).state;
  const twice = fire(marked, second.id, [5, 1]);
  assert.equal(twice.postShotChoice?.length ?? 0, 0);
  assert.equal(activePostShotEffects(twice, target.id).length, 1);
  assert.deepEqual(activePostShotEffects(twice, other.id), []);

  const appliedAP = (from: Snapshot, defender: typeof target, round = 2) => {
    const fight: Snapshot = { ...from, phase: 4, round,
      models: from.models!.map(model => model.id === ally.id ?
        { ...model, position: { x: defender.position!.x - 2, y: defender.position!.y } } : model),
      charges: { '1-2': { phase: round + ':1:3', targets: [defender.id.split('-').slice(0, 2).join('-')],
        dice: [5, 5], successful: true, moved: true, movedModels: [ally.id] } } };
    fight.fightMovement = { phase: movementPhaseKey(fight), pileIn: { passes: [1, 2], moved: [] },
      consolidate: { passes: [], moved: [] } };
    const attack = applyAction(fight, [], 1, { type: 'proposeShot', mode: 'melee',
      attacker: ally.id, target: defender.id, weapon: 0 }).state;
    return withRecordedMatchRandom([5, 5, 6], () => applyAction(attack, [], 2, { type: 'approve' }))
      .state.lastShot?.dicePools?.[0]?.saves[0]?.ap;
  };
  assert.equal(appliedAP(missed, target), 0);
  assert.equal(appliedAP(twice, target), -1);
  assert.equal(appliedAP(twice, other), 0);
  assert.equal(appliedAP(twice, target, 3), 0);
});

test('the same Trygon landing can charge from a detachment marker, not from native close Deep Strike', () => {
  const trygon = { ...body, name: 'Trygon', keywords: ['Tyranids', 'Trygon'],
    rules: ['Deep Strike', 'Subterranean Tunnels'] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', detachments: ['Subterranean Assault'], roster: [
    { name: 'Trygon', models: [trygon] },
  ] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [
    { name: 'Target', models: [{ ...body, keywords: ['Infantry'] }] },
  ] }).state;
  const [source, target] = both.models!;
  target.position = { x: 30, y: 22 };
  const state: Snapshot = { ...both, firstPlayer: 1, active: 1, round: 2, phase: 1,
    setup: { sideWinner: 1, defender: 1, ready: [], formations: {
      1: { reserves: [0], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
    tunnelMarkers: { existing: { owner: 1, position: { x: 20, y: 24 } } } };
  const arrive = { type: 'arriveUnit' as const, id: source.id,
    placements: [{ id: source.id, position: { x: 22, y: 22 } }] };
  assert.throws(() => applyAction(state, [], 1, arrive), /8″/);
  const approach = (mode: { closeDeepStrike: 'Subterranean Tunnels' } | { tunnelMarker: string }) => {
    const landed = applyAction(state, [], 1, { ...arrive, ...mode }).state;
    const placed = applyAction(landed, [], 1, { type: 'placeTunnelMarker', position: { x: 22, y: 23.65 } }).state;
    return { ...placed, phase: 3 as const };
  };
  const native = approach({ closeDeepStrike: 'Subterranean Tunnels' });
  const tunnel = approach({ tunnelMarker: 'existing' });
  const roll = { type: 'rollCharge' as const, id: source.id, targets: [target.id] };
  assert.match(declareChargeIssue(native, 1, [native.models![0]]) ?? '', /Subterranean Tunnels/);
  assert.equal(declareChargeIssue(tunnel, 1, [tunnel.models![0]]), undefined);
  assert.throws(() => applyAction(native, [], 1, roll), /Subterranean Tunnels/);
  assert.doesNotThrow(() => withRecordedMatchRandom([6, 6], () => applyAction(tunnel, [], 1, roll)));
  const proposesCharge = (from: Snapshot) => candidates({ state: from, actor: 1, turnStart: from, layouts: [] })
    .some(({ action }) => action.type === 'rollCharge' && action.id === source.id);
  assert.equal(proposesCharge(native), false);
  assert.equal(proposesCharge(tunnel), true);
});

test('a Trygon leaves a legal tunnel that gets the whole Raveners unit into position to take a point', () => {
  const trygon: ModelProfile = { ...body, name: 'Trygon', rules: ['Deep Strike', 'Subterranean Tunnels'],
    keywords: ['Tyranids', 'Trygon', 'Monster', 'Character'], footprint: { shape: 'oval', width: 92, length: 120 } };
  const ravener: ModelProfile = { ...body, name: 'Ravener', count: 5, wounds: 3, oc: 1,
    keywords: ['Tyranids', 'Burrower', 'Infantry'], weapons: [{ ...weapon, range: null }] };
  const own = applyAction(initial, [], 1, { type: 'setRoster', armyFaction: 'Tyranids', detachments: ['Subterranean Assault'],
    roster: [{ name: 'Trygon', models: [trygon] }, { name: 'Raveners', models: [ravener] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster', roster: [{ name: 'Screen',
    models: [{ ...body, name: 'Screen', oc: 1, keywords: ['Infantry'] }] }] }).state;
  const [source] = both.models!;
  const enemy = both.models!.find(model => model.owner === 2)!;
  enemy.position = { x: 35, y: 22 };
  const goal = { name: 'Центральная цель 1', marker: { x: 27, y: 22 } };
  const battle: Snapshot = { ...both, firstPlayer: 1, active: 1, round: 2, phase: 1,
    layout: { id: 'tunnel-team', name: 'Tunnel team', terrain: [], objectives: [goal] },
    objectiveState: [{ controller: 2, secured: 2 }],
    setup: { sideWinner: 1, defender: 1, ready: [], formations: {
      1: { reserves: [0, 1], deepStrike: [0], passengers: [] }, 2: { reserves: [], passengers: [] },
    } },
  };
  const pose = { x: 14, y: 22 };
  const landed = applyAction(battle, [], 1, { type: 'arriveUnit', id: source.id,
    placements: [{ id: source.id, position: pose }] }).state;
  const decide = (state: Snapshot) => candidates({ state, actor: 1, turnStart: battle, layouts: [] })[0]?.action;
  const marker = decide(landed);
  assert.equal(marker?.type, 'placeTunnelMarker');
  assert.notDeepEqual(marker!.type === 'placeTunnelMarker' && marker!.position, pose);
  const finish = (action: { type: 'placeTunnelMarker'; position: { x: number; y: number } }) => {
    const next = applyAction(landed, [], 1, action).state;
    const arrive = decide(next);
    assert.equal(arrive?.type, 'arriveUnit');
    if (arrive?.type !== 'arriveUnit') throw new Error('Raveners did not arrive');
    assert.equal(arrive.placements.length, 5);
    assert.throws(() => applyAction(next, [], 1, { ...arrive, tunnelMarker: undefined }), /6″ от края|8″/);
    const resolved = applyAction(next, [], 1, arrive).state;
    const markerControl = objectiveControlForState(resolved)[0];
    assert.deepEqual(resolved.models?.find(model => model.id === source.id)?.position, pose);
    return markerControl;
  };
  const old = finish({ type: 'placeTunnelMarker', position: pose });
  const improved = finish(marker as { type: 'placeTunnelMarker'; position: typeof pose });
  assert.equal(old.oc[1], 0);
  assert.equal(improved.oc[1], 3);
  assert.equal(improved.controller, 1);
  const screened: Snapshot = { ...landed, models: landed.models!.map(model => model.id === enemy.id
    ? { ...model, position: { x: 30, y: 22 } } : model) };
  assert.deepEqual(decide(screened), { type: 'placeTunnelMarker', position: pose });
  const empty = structuredClone(landed);
  empty.setup!.formations![1]!.reserves = [0];
  assert.deepEqual(decide(empty), { type: 'placeTunnelMarker', position: pose });
});

test('Triggered Alerts sees an opponent ingress within 8 inches after placement only', () => {
  const trygon: ModelProfile = { ...body, name: 'Trygon', keywords: ['Tyranids', 'Trygon'],
    rules: ['Deep Strike', 'Subterranean Tunnels'] };
  const guard: ModelProfile = { ...body, name:'Infantry', keywords:['ASTRA MILITARUM','INFANTRY'] };
  const setup = applyAction(applyAction(initial, [], 1, {type:'setRoster',roster:[{name:'Trygon',models:[trygon]}]}).state,
    [], 2, {type:'setRoster',roster:[{name:'Infantry',models:[guard]}]}).state;
  const card = 'Triggered Alerts';
  const state: Snapshot = {...setup, firstPlayer:1, active:1, round:2, phase:1,
    rosterDetachments:{1:['Vanguard Onslaught'],2:['Designation Force']}, scores:{1:{cp:0,primary:0,secondary:0},2:{cp:1,primary:0,secondary:0}},
    setup:{sideWinner:1,defender:1,ready:[],formations:{1:{reserves:[0],deepStrike:[0],passengers:[]},2:{reserves:[],passengers:[]}}}};
  state.models![1].position={x:30,y:22};
  const baseWidths = 40 / 25.4;
  const buy = {type:'acceptProximityMove' as const,unit:'2-0'};
  assert.throws(()=>applyAction(state,[],2,buy));
  for (const gap of [8,8.05]) {
    const after = applyAction(state,[],1,{type:'arriveUnit',id:'1-0-0-0',closeDeepStrike:'Subterranean Tunnels',
      placements:[{id:'1-0-0-0',position:{x:30-baseWidths-gap,y:22}}]}).state;
    assert.equal(after.proximityMove?.options[0]?.rule,gap===8 ? card : undefined);
    assert.equal(after.scores?.[2]?.cp,1);
  }
});
