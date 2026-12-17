import type { Decision } from './ai-policy.ts';
import type { ShootingWeights } from './ai-tactical-policy.ts';

export const features = ['damage', 'elimination', 'value', 'objective'] as const;
export const neutralShot: ShootingWeights = { damage: 0, elimination: 0, value: 0, objective: 0 };

// Only reorder the leading ordinary volleys. Keep reactions, mission actions,
// split fire and the fallback order outside this decision.
export function shotMenu(options: Decision[]) {
  const menu: (Decision & { aim: ShootingWeights })[] = [];
  for (const d of options.slice(0, 4)) {
    const a = d.action;
    if (!d.aim || a.type !== 'proposeShot' || a.mode === 'melee' || a.overwatch) break;
    menu.push({ ...d, aim: d.aim });
  }
  return menu;
}

// Prior for the existing tactical ordering. Training and inference use the same logits.
export function shotLogits(rows: ShootingWeights[], weights: ShootingWeights) {
  return rows.map((row, i) => features.reduce((s, k) => s + row[k] * weights[k], -0.08 * i));
}

export function shotIndex(rows: ShootingWeights[], weights: ShootingWeights) {
  const logits = shotLogits(rows, weights);
  return logits.indexOf(Math.max(...logits));
}

export function orderShots(options: Decision[], weights?: ShootingWeights) {
  if (!weights) return options;
  const menu = shotMenu(options);
  if (menu.length < 2) return options;
  const best = shotIndex(menu.map(d => d.aim), weights);
  return best ? [options[best], ...options.slice(0, best), ...options.slice(best + 1)] : options;
}
