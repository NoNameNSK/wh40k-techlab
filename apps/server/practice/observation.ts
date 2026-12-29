import type { RoomEvent, Seat, Snapshot } from '@techlab/protocol';
import { maskSnapshot, publicStep } from '../replay-view.ts';

/** Planning has no reference to the authoritative Snapshot or RNG. Sealed
 * own decisions are known to their author; the other seat's are never included. */
export function observePlayer(state: Snapshot, seat: Seat): Snapshot {
  const visible = maskSnapshot(state, seat);
  delete visible.rosterSources;
  const choice = state.missions?.privateChoices?.[seat];
  const disposition = state.missions?.privateDispositions?.[seat];
  if (visible.missions && (choice !== undefined || disposition !== undefined)) {
    visible.missions = { ...visible.missions,
      ...(choice === undefined ? {} : { privateChoices: { [seat]: choice } }),
      ...(disposition === undefined ? {} : { privateDispositions: { [seat]: disposition } }) };
  }
  const formation = state.setup?.privateFormations?.[seat];
  if (visible.setup && formation) visible.setup = { ...visible.setup, privateFormations: { [seat]: formation } };
  // Deep clone even fields untouched by maskSnapshot. Planning may freely fork
  // or modify its own hypothetical state; simulation remains immutable.
  return structuredClone(visible);
}

export function observeHistory(events: readonly (RoomEvent & {after:Snapshot})[]) {
  return events.map(({version,actor,label,voided,actionType,vp,after}) => ({...publicStep({version,actor,label,voided,after}),actionType,vp:structuredClone(vp)}));
}
