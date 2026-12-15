import { Worker } from 'node:worker_threads';
import { collectPracticePlan } from '../apps/server/ai-background-search.ts';
import { canPlanRound, practiceSearchLimit } from '../apps/server/ai-room.ts';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tacticalPolicySchema, activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { readFileSync } from 'node:fs';

test('unified tactics are in the standard profile, not the opt-in preview', () => {
  const config = (path: string) => tacticalPolicySchema.parse(JSON.parse(
    readFileSync(new URL('../data/' + path, import.meta.url), 'utf8')));
  const policy = config('ai-policy.json');
  const fallback = config('ai-pre-unified.json');
  assert.equal(policy.version, 'unified-default-v1');
  for (const key of [
    'executionPlanning', 'strategicLanes', 'groupHoldPlanning', 'holderSuccession', 'prepareAttacks',
    'exactPrimaryMovement', 'objectiveHoldReply', 'polygonReplyProbe', 'objectiveEdgeEntries', 'objectiveEdgeTimingGate',
    'reserveMissionMoveSlot', 'lastVitalLinkCapGuard', 'missionActorContribution', 'missionActorOpportunity',
    'gatherIntelChargeAssignment', 'protectiveEscorts', 'openingCombinedFire', 'centreGroundReceipts',
    'foreseeMovingGuns', 'missionPurposeAssignment', 'vitalLinkTeam', 'actionPassengerDelivery', 'factionGuideArrivals',
    'aowPositioning', 'aowConsolidation', 'aowActionPlanning', 'aowPressure',
  ] as const) assert.equal(policy[key], true, key);
  assert.deepEqual(activeTacticalPolicy, policy);
  assert.notEqual(fallback.version, policy.version);
});

test('practice can reconsider the plan once in each round through final scoring', () => {
  assert.equal(practiceSearchLimit.timeoutMs, 30_000);
  for (let round = 1; round <= 5; round++) {
    assert.equal(canPlanRound(round, { round: round - 1, searches: round - 1 }), true);
    assert.equal(canPlanRound(round, { round, searches: round }), false);
  }
  assert.equal(canPlanRound(3, undefined, { firstRound: 1, maxSearches: 0 }), false);
});

test('legacy deployment settings cannot replace or weaken the practice policy', () => {
  const url = new URL('../apps/server/ai-tactical-policy.ts', import.meta.url);
  const actual = execFileSync(process.execPath, ['--input-type=module', '-e',
    'import {activeTacticalPolicy} from ' + JSON.stringify(url.href) + ';console.log(JSON.stringify(activeTacticalPolicy))'],
    { encoding: 'utf8', env: { ...process.env, TECHLAB_AI_AGGRESSIVE: '0', TECHLAB_AI_MOVEMENT_TACTICS: '0' } });
  assert.deepEqual(JSON.parse(actual), activeTacticalPolicy);
});

test('a deeper comparison may reject the short plan and restore the baseline', async () => {
  const worker = new Worker(`
    const {parentPort} = require('node:worker_threads');
    parentPort.postMessage({ name: 'mission' });
    parentPort.postMessage({ name: 'baseline' });
  `, { eval: true });
  assert.equal((await collectPracticePlan(worker, 5000))?.name, 'baseline');
});

test('timeout preserves a completed comparison and ignores an unfinished continuation', async () => {
  const worker = new Worker(`
    const {parentPort} = require('node:worker_threads');
    parentPort.postMessage({ name: 'mission' });
    setInterval(() => {}, 1000);
  `, { eval: true });
  assert.equal((await collectPracticePlan(worker, 1500))?.name, 'mission');
});

test('timeout before the first comparison leaves the regular choice intact', async () => {
  const worker = new Worker('setInterval(() => {}, 1000)', { eval: true });
  assert.equal(await collectPracticePlan(worker, 30), undefined);
});
