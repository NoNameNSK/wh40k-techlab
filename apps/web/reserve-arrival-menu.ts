import { closeDeepStrikeOptions, cultAmbushReserveTurn, mayEnterReserveInFirstRound, type Seat, type Snapshot } from '@techlab/protocol';

// This dropdown describes normal reserve placement, not paid/no-turn or reactive ingress.
// Keep its round window aligned with the final "confirm arrival" check. The protocol's
// capability helper is intentionally unchanged: it is also used to estimate future arrivals.
export function reserveArrivalMenuOptions(state: Snapshot, actor: Seat, id: string, hasManualOverride = false) {
  if (state.round < 2 && !hasManualOverride && !mayEnterReserveInFirstRound(state, id) && !cultAmbushReserveTurn(state, id)) return [];
  return closeDeepStrikeOptions(state, actor, id);
}
