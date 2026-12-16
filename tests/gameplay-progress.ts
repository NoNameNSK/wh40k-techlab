import type { Command, Seat, Snapshot } from '@techlab/protocol';

export type Step = { actor: Seat; action: Command['action'] };
export function monitor(seed: string, commands: Step[], timeout: number) {
  let idle: { version: number; since: number } | undefined;
  return (state: Snapshot, version: number, computing: boolean, waitingFor: Seat | undefined, now: number) => {
    if (computing || waitingFor || state.finished) { idle = undefined; return; }
    if (idle?.version !== version) idle = { version, since: now };
    if (now - idle.since >= timeout)
      throw Error(JSON.stringify({ seed, phase: state.phase, round: state.round, version, commands }));
  };
}
