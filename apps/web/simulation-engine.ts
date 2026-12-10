import type { Roster } from '@techlab/protocol';

export function objectiveProfiles(army: Roster) {
  return army.map(unit => {
    if (unit.models.some(model => model.movement === null || model.oc === null)) {
      throw new Error('Укажите движение и OC у всех моделей отряда «' + unit.name + '».');
    }
    return {
      movement: Math.min(...unit.models.map(model => model.movement!)),
      oc: unit.models.reduce((total, model) => total + model.oc! * model.count, 0),
    };
  }).filter(unit => unit.oc > 0);
}

export function simulateObjectives(armies: [Roster, Roster], runs: number, seed: number) {
  if (!Number.isInteger(runs) || runs < 1 || runs > 1000) throw new Error('Укажите от 1 до 1000 прогонов.');
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Недопустимое зерно генератора.');
  const profiles = armies.map(objectiveProfiles);
  const wins = [0, 0];
  const totals = [0, 0];
  const rounds = Array.from({ length: 5 }, () => [0, 0]);
  let randomState = seed;
  function random() {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 0x100000000;
  }
  for (let run = 0; run < runs; run++) {
    // Draw the same deployment distances for both armies.
    const distance = [10, 14, 18].map(base => base + Math.floor(random() * 5));
    const arrivals = profiles.map(army => {
      const assigned = [0, 0, 0];
      return army.map(unit => ({ unit, order: random() })).sort((a, b) => a.order - b.order).map(({ unit }) => {
        const utility = distance.map((inches, lane) =>
          unit.movement / inches - assigned[lane] / Math.max(1, unit.oc) + random() * 0.25);
        const lane = utility.indexOf(Math.max(...utility));
        assigned[lane] += unit.oc;
        return { lane, oc: unit.oc, turn: Math.max(1, Math.ceil(distance[lane] / unit.movement)) };
      });
    });
    const vp: [number, number] = [0, 0];
    for (let round = 1; round <= 5; round++) {
      const control = arrivals.map(army => army.reduce((lanes, unit) => {
        if (unit.turn <= round) lanes[unit.lane] += unit.oc;
        return lanes;
      }, [0, 0, 0]));
      for (let lane = 0; lane < distance.length; lane++) {
        if (control[0][lane] === control[1][lane]) continue;
        const winner = control[0][lane] > control[1][lane] ? 0 : 1;
        vp[winner] += 5;
        rounds[round - 1][winner] += 5;
      }
    }
    if (vp[0] !== vp[1]) wins[vp[0] > vp[1] ? 0 : 1]++;
    totals[0] += vp[0];
    totals[1] += vp[1];
  }
  return { runs, wins, draws: runs - wins[0] - wins[1], averages: totals.map(total => total / runs),
    rounds: rounds.map(scores => scores.map(score => score / runs)) };
}
