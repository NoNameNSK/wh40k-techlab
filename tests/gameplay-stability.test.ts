import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, movementPhaseKey, canSelectFulgrimMode, canSelectRaiderMode,
  type Snapshot, type Command, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { transitionBlock } from '../apps/web/transition-issue.ts';

import { monitor, type Step } from './gameplay-progress.ts';

test('idle timeout excludes calculation, player decisions and completed games', () => {
  const watch = monitor('test', [{ actor: 1, action: { type: 'request' } }], 100);
  watch(initial, 1, true, undefined, 0);
  watch(initial, 1, true, undefined, 500);
  watch(initial, 1, false, 1, 900);
  watch(initial, 1, false, undefined, 1200);
  watch(initial, 2, false, undefined, 1299);
  watch(initial, 2, false, undefined, 1398);
  assert.throws(() => watch(initial, 2, false, undefined, 1399), /"phase":.*"version":2.*request/);
  watch({ ...initial, finished: 'done' }, 2, false, undefined, 1500);
});

for (const [unit, enemy, rule] of [
  ['Fulgrim', 'Guard', 'Daemon Primarch of Slaanesh'],
  ['Raider', 'Warriors', 'Vanguard of the Dark City'],
]) test(unit + ' vs ' + enemy + ' · five rounds', () => {
  let state: Snapshot = structuredClone(initial);
  const steps: Step[] = [];
  const watch = monitor(unit, steps, 1000);
  function send(actor: Seat, action: Command['action']) {
    watch(state, steps.length, true, undefined, performance.now());
    state = applyAction(state, [], actor, action).state;
    steps.push({actor, action});
    watch(state, steps.length, false, undefined, performance.now());
  }
  for (const actor of [1, 2] as const) {
    const name = actor === 1 ? unit : enemy;
    send(actor, {type:'setRoster', roster:[{name, models:[{name, count:1, movement:6, wounds:30, toughness:5, save:3,
      oc:1, keywords:[], rules:actor === 1 ? [rule] : [], footprint:{shape:'round',diameter:32},
      weapons:[{name:'Test',count:1,range:12,attacks:1,hit:4,strength:4,ap:0,damage:1,keywords:[]}]}]}]});
  }
  state = {...state, active:1, firstPlayer:1, phase:0, round:1};
  state.phaseOpening = movementPhaseKey(state);
  const [source, target] = state.models!;
  source.position = {x:5,y:5};
  target.position = {x:10,y:5};
  const phases = new Set<string>();
  let decisions = 0, attacks = 0;
  for (let n=0; n<220 && !state.finished; n++) {
    const active = state.active;
    const other = active === 1 ? 2 : 1;
    const fulgrim = canSelectFulgrimMode(state,1,source.id);
    const raider = canSelectRaiderMode(state,1,source.id);
    if (fulgrim || raider) {
      assert.ok(transitionBlock(state, active));
      assert.throws(() => applyAction(structuredClone(state), [], active, {type:'request'}), /Fulgrim|Raider/);
      send(1,{type:fulgrim ? 'selectFulgrimMode' : 'selectRaiderMode', id:source.id,mode:'speed'});
      decisions++;
      continue;
    }
    if (!attacks && active === 1 && state.phase === 2 && !state.pending) {
      const shot = {type:'proposeShot' as const, attacker:source.id,target:target.id,weapon:0};
      const distant = structuredClone(state);
      distant.models![1].position = {x:40,y:5};
      const before = structuredClone(distant);
      assert.throws(() => applyAction(distant, [], 1, shot), /дальност|далеко|дистанц/i);
      assert.deepEqual(distant,before);
      send(1,shot);
      send(2,{type:'approve'});
      attacks++;
      continue;
    }
    if (!state.pending) {
      phases.add([state.round,active,state.phase].join('-'));
      assert.equal(transitionBlock(state,active),undefined);
      send(active,{type:'request'});
    } else if (state.pending.type === 'transition') {
      send(state.pending.approvals.includes(active) ? other : active,{type:'approve'});
    } else assert.fail(state.pending.type);
  }
  assert.ok(state.finished);
  assert.equal(phases.size,50);
  assert.equal(decisions,5);
  assert.equal(attacks,1);
});
