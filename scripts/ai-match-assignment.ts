import type { Seat } from '@techlab/protocol';

export function evaluationAssignment(game: number, mirror: boolean) {
  const firstArmy = game % 2;
  const pair = Math.floor(game / 2);
  const candidateSeat: Seat = (pair + (mirror ? firstArmy : 0)) % 2 === 0 ? 1 : 2;
  return { seed: 1717 + pair, firstArmy, candidateSeat,
    candidateArmy: candidateSeat === 1 ? firstArmy : 1 - firstArmy };
}
