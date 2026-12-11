import { canShootAfterRetreat, cpTurn, type Snapshot } from '@techlab/protocol';

const unitKey = (id: string) => id.split('-').slice(0, 2).join('-');

/**
 * Conditional forecast only: if this unit completes a normal Fall Back on its next turn,
 * can any surviving, deployed member still shoot? This neither finds an escape route
 * nor says what it can shoot from the retreat destination.
 */
export function retreatShootingForecast(state: Snapshot, unitId: string): {
  canShootAfterRetreat: boolean;
  suppressionMultiplier: number;
} {
  const unit = unitKey(unitId);
  const members = (state.models ?? []).filter(model => unitKey(model.id) === unit && model.wounds > 0 && model.position);
  const owner = members[0]?.owner;
  if (!owner) return { canShootAfterRetreat: false, suppressionMultiplier: 1 };

  const round = state.round + (state.active === owner || state.firstPlayer === owner ? 1 : 0);
  const nextTurn: Snapshot = { ...state, active: owner, round, phase: 2, preBattle: undefined, phaseOpening: undefined };
  // A fresh ordinary fallback must not inherit grants from an earlier Fall Back.
  const forecast: Snapshot = { ...nextTurn, fallBacks: { ...state.fallBacks,
    [unit]: { turn: cpTurn(nextTurn), mode: 'ordered', moved: true },
  } };
  const retainsShooting = members.some(model => canShootAfterRetreat(forecast, model));
  // Conservative unit estimate: never assume a complete shutdown if any member retains fire.
  return { canShootAfterRetreat: retainsShooting, suppressionMultiplier: retainsShooting ? 0 : 1 };
}
