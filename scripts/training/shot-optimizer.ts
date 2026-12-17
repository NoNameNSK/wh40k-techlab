import { features, neutralShot, shotIndex, shotLogits } from '../../apps/server/ai-shooting-policy.ts';
import type { ShootingWeights } from '../../apps/server/ai-tactical-policy.ts';

type Example = { aim: ShootingWeights; reward: number }[];

function probabilities(row: Example, weights: ShootingWeights) {
  const logits = shotLogits(row.map(o => o.aim), weights);
  const max = Math.max(...logits);
  const exp = logits.map(x => Math.exp(x - max));
  const sum = exp.reduce((a,b) => a + b);
  return exp.map(x => x / sum);
}

// One-step episodes with at most four actions. Enumerate the old policy's
// expectation exactly instead of sampling actions or fitting a value network.
export function fitShots(examples: Example[], base = neutralShot) {
  const batch = examples.filter(row => row.length > 1 &&
    Math.max(...row.map(x => x.reward)) - Math.min(...row.map(x => x.reward)) > 0.05);
  if (!batch.length) return base;
  const utility = (w: ShootingWeights) => batch.reduce((total, row) =>
    total + row[shotIndex(row.map(o => o.aim), w)].reward, 0);
  let best = base, high = utility(base);
  const weights = {...base};
  for (let update = 0; update < 8; update++) {
    const episodes = batch.map(row => {
      const old = probabilities(row, weights);
      const value = row.reduce((v, o, i) => v + old[i] * o.reward, 0);
      const scale = Math.max(0.1, ...row.map(o => Math.abs(o.reward - value)));
      return {row, old, advantages: row.map(o => (o.reward - value) / scale)};
    });
    // PPO clipped objective. Each epoch compares against the frozen distribution.
    for (let epoch = 0; epoch < 4; epoch++) {
      const gradient = {...neutralShot};
      for (const {row, old, advantages} of episodes) {
        const p = probabilities(row, weights);
        for (const k of features) {
          const mean = row.reduce((s, o, i) => s + p[i] * o.aim[k], 0);
          for (const [i, a] of advantages.entries()) {
            const ratio = p[i] / old[i];
            if ((a > 0 && ratio > 1.2) || (a < 0 && ratio < 0.8)) continue;
            gradient[k] += old[i] * ratio * a * (row[i].aim[k] - mean);
          }
        }
      }
      for (const k of features)
        weights[k] = Math.max(-2, Math.min(2, weights[k] + 0.6 * gradient[k] / batch.length));
      const reward = utility(weights);
      if (reward > high + 1e-10) {
        high = reward;
        best = {...weights};
      }
    }
  }
  return best;
}
