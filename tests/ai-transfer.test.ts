import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import type { Snapshot } from '@techlab/protocol';
import { replayScenario, transferNovelty, transferScenario } from '../scripts/ai-transfer.ts';

function scenario(first: string, second: string, layout: string) {
  return transferScenario({
    armies: { 1: [{ name: first, models: [{ name: first, count: 1 }] }],
      2: [{ name: second, models: [{ name: second, count: 1 }] }] },
    armyFactions: { 1: first, 2: second },
    layout: { id: layout, missionPair: [first, second] },
  } as unknown as Snapshot);
}

test('side swaps cannot make a replay independent of training', () => {
  const training = scenario('Alpha', 'Beta', 'first');
  const swapped = scenario('Beta', 'Alpha', 'first');
  assert.deepEqual(transferNovelty(swapped, [training]),
    { rosters: false, factions: false, layout: false, missions: false, independent: false });
});

test('transfer requires all dimensions to be known and unseen', () => {
  const training = scenario('Alpha', 'Beta', 'first');
  const candidate = scenario('Gamma', 'Delta', 'second');
  assert.equal(transferNovelty(candidate, [training]).independent, true);
  assert.equal(transferNovelty({ ...candidate, layout: training.layout }, [training]).independent, false);
  assert.equal(transferNovelty(candidate, [transferScenario(undefined)]).independent, false);
});

test('revived leaders do not replace the declared rosters when identifying a match',()=>{
  const unit=(name:string)=>({name,models:[{name,count:1}]});
  const first={armies:{1:[unit('Necrons')]}} as unknown as Snapshot;
  const start={armies:{...first.armies,2:[unit('Sororitas')]}} as unknown as Snapshot;
  const ending={...start,armies:{...start.armies,2:[unit('Sororitas'),unit('Canoness')]},
    layout:{id:'final-map',missionPair:['alpha','beta']}} as unknown as Snapshot;
  const expected=transferScenario({...start,layout:ending.layout});
  const events=[{after:first},{after:ending,voided:true},{after:start},{after:ending}];
  assert.notEqual(transferScenario(ending).rosters,expected.rosters);
  assert.deepEqual(replayScenario(events),expected);
  assert.notEqual(replayScenario(events.slice(3)).rosters,expected.rosters);
  assert.deepEqual(replayScenario([]),transferScenario(undefined));
});
