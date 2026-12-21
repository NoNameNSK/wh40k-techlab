import assert from 'node:assert/strict';
import { test } from 'node:test';
import { baseDistance, chargeFor, inMeleeRange, initial, layout, type Snapshot } from '@techlab/protocol';
import { candidates, effectiveControl } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { unitSustainedHits } from '../apps/server/detachment-attacks.ts';

function chargeFixture() {
  const profile = { name: 'Infantry', count: 2, movement: 6, wounds: 1, oc: 1, keywords: ['Infantry'],
    footprint: { shape: 'round' as const, diameter: 25.4 } };
  const own = applyAction(initial, [], 1, { type: 'setRoster', roster: [{ name: 'Attackers', models: [profile] }] }).state;
  const both = applyAction(own, [], 2, { type: 'setRoster',
    roster: [{ name: 'Defenders', models: [{ ...profile, count: 1 }] }] }).state;
  const [front, rear, defender] = both.models!;
  front.position = { x: 6, y: .55 };
  rear.position = { x: 6, y: 2.5 };
  defender.position = { x: 10, y: .55 };
  const board = layout.parse({ id: 'charge-test', name: 'Charge test', objectives: [],
    terrain: [{ name: 'Wall', category: 'dense', height: 4,
      polygon: [{ x: 7.1, y: 1.08 }, { x: 10.6, y: 1.08 }, { x: 10.6, y: 6 }, { x: 7.1, y: 6 }] }] });
  const state: Snapshot = { ...both, layout: board, firstPlayer: 1, active: 1, phase: 3 };
  return { state, board, front, defender };
}

test('AI can complete a charge past a wall while engaging with both reachable models', () => {
  const { state, board, front, defender } = chargeFixture();
  state.charges = { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [2, 2], moved: false } };
  const options = candidates({ state, turnStart: state, actor: 1, layouts: [board] });
  const option = options.find(({ action }) => action.type === 'reformUnit' && action.moves.length === 2);
  assert.ok(option);
  const after = applyAction(state, [], 1, option.action).state;
  assert.equal(chargeFor(after, front.id)?.successful, true);
  assert.ok(baseDistance(after.models!.find(model => model.id === front.id)!, defender) <= 1 + 1e-7);
  assert.ok(inMeleeRange(after.models![1],[defender]));
});

test('a unit that started an action cannot charge until the end of that turn', () => {
  const { state, board, front, defender } = chargeFixture();
  const roll = { type: 'rollCharge' as const, id: front.id, targets: [defender.id] };
  const performing = { ...state, unitActions: { '1-0': 3 } };
  const interrupted = { ...state, interruptedUnitActions: { '1-0': 3 } };
  for (const blocked of [performing, interrupted]) {
    assert.throws(() => applyAction(blocked, [], 1, roll), /начал действие/);
    assert.ok(!candidates({ state: blocked, turnStart: blocked, actor: 1, layouts: [board] })
      .some(({ action }) => action.type === 'rollCharge'));
  }
  assert.doesNotThrow(() => applyAction({ ...interrupted, round: 2 }, [], 1, roll));
});

test('AI ranks a legal charge destination that actually changes objective control', () => {
  const { state, front } = chargeFixture();
  front.oc = 2;
  state.layout = layout.parse({ ...state.layout, objectives: [{ name: 'Control', marker: { x: 11, y: .55 } }] });
  const declaration = candidates({ state, turnStart: state, actor: 1, layouts: [state.layout] })
    .find(option => option.action.type === 'rollCharge');
  assert.match(declaration?.reason ?? '', /легальная позиция меняет контроль/);
  state.charges = { '1-0': { phase: '1:1:3', targets: ['2-0'], dice: [2, 2], moved: false } };
  assert.equal(effectiveControl(state)[0].controller, 2);
  const move = candidates({ state, turnStart: state, actor: 1, layouts: [state.layout] })[0];
  assert.equal(move.action.type, 'reformUnit');
  assert.match(move.reason ?? '', /выгода контроля/);
  const after = applyAction(state, [], 1, move.action).state;
  assert.equal(effectiveControl(after)[0].controller, 1);
});

test('a legal long charge is measured from the nearest member of the unit', () => {
  const { state, front, defender } = chargeFixture();
  const rear = state.models![1];
  state.layout = layout.parse({ id: 'long-charge', name: 'Long charge', objectives: [], terrain: [] });
  front.position = { x: 5, y: 20 };
  rear.position = { x: 7, y: 20 };
  defender.position = { x: 17, y: 20 };
  const option = candidates({ state, turnStart: state, actor: 1, layouts: [state.layout] })
    .find(move => move.action.type === 'rollCharge');
  assert.ok(option);
  assert.doesNotThrow(() => applyAction(state, [], 1, option.action));
});

test('a living model with Alpha Warrior grants Sustained Hits to the whole attached unit', () => {
  const { state, front } = chargeFixture();
  const rear = state.models![1];
  const profile = state.armies![1]![0].models[0];
  state.armies![1]![0].models = [
    { ...profile, count: 1 },
    { ...profile, count: 1, sourceUnit: 'Leader', rules: ['Alpha Warrior'] },
  ];
  rear.id = '1-0-1-0';
  assert.equal(unitSustainedHits(state, front.id, false), 1);
  rear.wounds = 0;
  assert.equal(unitSustainedHits(state, front.id, false), 0);
});

for (const elevation of [0, 3]) test('charge endpoint requires each reachable model to engage at target elevation '+elevation, async () => {
  const { chargeDraftIssues } = await import('@techlab/protocol');
  const { state, front, defender } = chargeFixture();
  const rear = state.models![1];
  state.layout = layout.parse({ id: 'charge-each', name: 'Charge each model', objectives: [], terrain: [] });
  front.width=front.length=rear.width=rear.length=80;
  defender.width=defender.length=50;
  const r=65/25.4, x=(gap:number)=>Math.sqrt((r+gap)**2-3.2**2);
  const position=(x:number,y=0,z=0)=>({x:20+x,y:20+y,z});
  front.position=position(r+7.5); rear.position=position(x(9.05),3.2); defender.position=position(0,0,elevation);
  state.charges={ '1-0': {phase:'1:1:3',targets:['2-0'],dice:[4,4],moved:false} };
  const moves= [{id:front.id,position:position(r+.95)}, {id:rear.id,position:position(x(2.05),3.2)}];
  const draft=(items:typeof moves)=>chargeDraftIssues(state,[front,rear],['2-0'],8,Object.fromEntries(items.map(m=>[m.id,m])));
  const before=draft(moves);
  const fix=before.endpointFixes.find(e=>e.model.id===rear.id);
  assert.equal(fix?.requirement,'engagement');
  assert.ok(fix);
  assert.ok(inMeleeRange({...rear,position:fix.move.position},[defender]));
  if(elevation) assert.ok(baseDistance({...rear,position:fix.move.position},defender)>2);
  assert.throws(()=>applyAction(state,[],1,{type:'reformUnit',id:front.id,moves}),/закончите в зоне боя/);
  const exact=[moves[0],{id:rear.id,position:position(x(2),3.2)}];
  assert.equal(draft(exact).issues.size,0);
  assert.equal(chargeFor(applyAction(state,[],1,{type:'reformUnit',id:front.id,moves:exact}).state,front.id)?.successful,true);
  if(!elevation){
    const options=candidates({state,turnStart:state,actor:1,layouts:[state.layout]});
    const action=options.find(o=>o.action.type==='reformUnit')?.action;
    assert.ok(action);
    const after=applyAction(state,[],1,action).state;
    assert.ok(inMeleeRange(after.models!.find(m=>m.id===rear.id)!,[defender]));
  }
});
