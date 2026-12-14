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
  if (!['0', '1'].includes(process.env.TECHLAB_AI_AGGRESSIVE ?? '') && process.env.TECHLAB_AI_MOVEMENT_TACTICS !== '0') {
    assert.deepEqual(activeTacticalPolicy, policy);
  }
  assert.notEqual(fallback.version, policy.version);
});
