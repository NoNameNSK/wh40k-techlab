import { readFileSync } from 'node:fs';
import { z } from 'zod';

export const movementFeatures = ['mission', 'concealment', 'safety', 'territory', 'role', 'nextTurn'] as const;
export type MovementFeatures = Record<typeof movementFeatures[number], number>;
const multiplier = z.number().min(.5).max(2);
const movementWeights = z.strictObject({
  mission: multiplier, concealment: multiplier, safety: multiplier,
  territory: multiplier, role: multiplier, nextTurn: multiplier,
}).partial();

export const tacticalPolicySchema = z.strictObject({
  version: z.string().regex(/^[a-z0-9-]{1,40}$/),
  rules: z.strictObject({
    freeMinePoints: z.boolean(),
    lastTurnShots: z.boolean(),
    requireChargeDisruption: z.boolean(),
  }),
  instructions: z.array(z.string().min(1).max(600)).max(40),
  movementWeights: movementWeights.optional(),
  attackPressure: z.number().min(0).max(2).optional(),
  deploymentPressure: z.number().min(0).max(2).optional(),
  prepareAttacks: z.boolean().optional(),
  tacticalMovement: z.boolean().optional(),
  aggressiveTrade: z.boolean().optional(),
  missionTrade: z.boolean().optional(),
  verifiedCharges: z.boolean().optional(),
  missionExecution: z.boolean().optional(),
  aowPositioning: z.boolean().optional(),
  aowConsolidation: z.boolean().optional(),
  aowActionPlanning: z.boolean().optional(),
  aowPressure: z.boolean().optional(),
  strategicLanes: z.boolean().optional(),
  executionPlanning: z.boolean().optional(),
  groupHoldPlanning: z.boolean().optional(),
  protectiveEscorts: z.boolean().optional(),
  openingCombinedFire: z.boolean().optional(),
  centreGroundReceipts: z.boolean().optional(),
  foreseeMovingGuns: z.boolean().optional(),
  missionPurposeAssignment: z.boolean().optional(),
  vitalLinkTeam: z.boolean().optional(),
  actionPassengerDelivery: z.boolean().optional(),
  factionGuideArrivals: z.boolean().optional(),
  holderSuccession: z.boolean().optional(),
  exactPrimaryMovement: z.boolean().optional(),
  objectiveHoldReply: z.boolean().optional(),
  polygonReplyProbe: z.boolean().optional(),
  reserveMissionMoveSlot: z.boolean().optional(),
  objectiveEdgeEntries: z.boolean().optional(),
  objectiveEdgeTimingGate: z.boolean().optional(),
  lastVitalLinkCapGuard: z.boolean().optional(),
  missionActorContribution: z.boolean().optional(),
  missionActorOpportunity: z.boolean().optional(),
  gatherIntelChargeAssignment: z.boolean().optional(),
});

export type TacticalPolicy = z.infer<typeof tacticalPolicySchema>;
export function scoreMovement(fixed: number, features: MovementFeatures, weights?: TacticalPolicy['movementWeights']) {
  return movementFeatures.reduce((score, key) => score + features[key] * (weights?.[key] ?? 1), fixed);
}
type MovementWeights = NonNullable<TacticalPolicy['movementWeights']>;
export type MovementExample = { reward: number; movement: { fixed: number; features: MovementFeatures } };

export function evaluateMovementWeights(samples: MovementExample[][], weights: MovementWeights) {
  if (!samples.length) return null;
  return samples.reduce((sum, options) => {
    const ranked = options.map(({ reward, movement }) =>
      ({ reward, score: scoreMovement(movement.fixed, movement.features, weights) }));
    return sum + ranked.sort((a, b) => b.score - a.score)[0].reward;
  }, 0) / samples.length;
}

export function fitMovementWeights(samples: MovementExample[][], previous: MovementWeights) {
  let weights = { ...previous };
  const penalized = (next: MovementWeights) => (evaluateMovementWeights(samples, next) ?? -Infinity) -
    movementFeatures.reduce((sum, feature) => sum + Math.abs((next[feature] ?? 1) - (previous[feature] ?? 1)) * .05, 0);
  const valuesNear = (centre: number) => [.65, .85, 1.15, 1.35, 1.65]
    .map(value => Math.max(.5, Math.min(2, centre * value)));
  let best = penalized(weights);
  const compare = (next: MovementWeights) => {
    const rating = penalized(next);
    if (rating > best) {
      weights = next;
      best = rating;
    }
  };
  for (let sweep = 0; sweep < 2; sweep++) {
    for (const feature of movementFeatures) {
      for (const candidate of valuesNear(weights[feature] ?? 1)) compare({ ...weights, [feature]: candidate });
    }
    for (const [index, first] of movementFeatures.entries()) {
      for (const second of movementFeatures.slice(index + 1)) {
        const base = weights;
        for (const a of valuesNear(base[first] ?? 1)) {
          for (const b of valuesNear(base[second] ?? 1)) compare({ ...base, [first]: a, [second]: b });
        }
      }
    }
  }
  return weights;
}
export const activeTacticalPolicyFile = new URL('../../data/ai-policy.json', import.meta.url);
const configuredTacticalPolicy = tacticalPolicySchema.parse(JSON.parse(readFileSync(activeTacticalPolicyFile, 'utf8')));
const selectedTacticalPolicy = process.env.TECHLAB_AI_AGGRESSIVE === '0'
  ? tacticalPolicySchema.parse(JSON.parse(readFileSync(new URL('../../data/ai-stable-03.json', import.meta.url), 'utf8')))
  : process.env.TECHLAB_AI_AGGRESSIVE === '1'
    ? tacticalPolicySchema.parse(JSON.parse(readFileSync(new URL('../../data/ai-aggression.json', import.meta.url), 'utf8')))
    : configuredTacticalPolicy;
const movementOverride = process.env.TECHLAB_AI_MOVEMENT_TACTICS;
export const activeTacticalPolicy: TacticalPolicy = movementOverride === '0'
  ? { ...selectedTacticalPolicy, version: selectedTacticalPolicy.version + '-m0', tacticalMovement: false }
  : movementOverride === '1' && !selectedTacticalPolicy.tacticalMovement
    ? { ...selectedTacticalPolicy, version: 'tactical-reply-v1', tacticalMovement: true }
    : selectedTacticalPolicy;
