import type { Command, Seat, Snapshot } from '@techlab/protocol';

type Preview = (action: Command['action'], from?: Snapshot, actor?: Seat) => Snapshot | undefined;

// A practice decision previews multiple legal alternatives with the same
// deterministic reducer seed. A shortlist often asks for the same move in
// scoring, threat checks, and final validation. Reuse only the original
// opening board within that decision; actual dispatch never reads this cache.
export function memoizedMovementPreview(preview: Preview, opening: Snapshot): Preview {
  if (opening.phase !== 1 || opening.pending || opening.preBattle) return preview;
  const cache = new Map<string, Snapshot | null>();
  return (action, from = opening, actor = opening.active) => {
    if (from !== opening || actor !== opening.active ||
        (action.type !== 'moveUnit' && action.type !== 'reformUnit')) return preview(action, from, actor);
    const key = JSON.stringify(action);
    const saved = cache.get(key);
    if (saved !== undefined) return saved ?? undefined;
    const result = preview(action, from, actor);
    if (cache.size < 64) cache.set(key, result ?? null);
    return result;
  };
}
