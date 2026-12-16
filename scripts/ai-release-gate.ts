import type { transferScenario } from './ai-transfer.ts';
import { transferNovelty } from './ai-transfer.ts';
import type { Seat } from '@techlab/protocol';

type Scenario = ReturnType<typeof transferScenario>;
export type ReleaseMatch = {
  scenario: Scenario;
  seed: number;
  candidateSeat: Seat;
  candidateRoster: string;
  baselineRoster: string;
  candidateVersion: string;
  candidateSearch?: import('../apps/server/ai-evaluation-version.ts').SearchBudget;
  baselineSearch?: import('../apps/server/ai-evaluation-version.ts').SearchBudget;
  baselineVersion: string;
  candidatePolicyFingerprint?: string;
  baselinePolicyFingerprint?: string;
  rulesFingerprint: string;
  missionModes?: ['tactical' | 'fixed' | undefined, 'tactical' | 'fixed' | undefined];
  finished: boolean;
  error?: string;
  score: [number, number];
};

export function auditAiRelease(matches: ReleaseMatch[], training: Scenario[]) {
  const identities = new Set<string>();
  const scenarios = new Set<string>();
  const pairs = new Map<string, Set<Seat>>();
  const grouped = new Map<string, ReleaseMatch[]>();
  const valid = matches.filter(match => {
    const novelty = transferNovelty(match.scenario, training);
    const scenario = JSON.stringify(match.scenario);
    const pair = JSON.stringify([scenario, match.seed, match.candidateRoster, match.baselineRoster,
      match.candidateVersion, match.baselineVersion, match.rulesFingerprint]);
    const identity = JSON.stringify([pair, match.candidateSeat]);
    if (!match.finished || match.error || !training.length || !novelty.independent ||
        match.missionModes?.[0] !== 'tactical' || match.missionModes?.[1] !== 'tactical' ||
        match.candidateSeat !== 1 && match.candidateSeat !== 2 ||
        !Number.isSafeInteger(match.seed) || match.score?.length !== 2 || !match.score.every(Number.isFinite) || !match.rulesFingerprint ||
        !match.candidateRoster || !match.baselineRoster || match.candidateVersion === match.baselineVersion ||
        identities.has(identity)) return false;
    identities.add(identity);
    scenarios.add(scenario);
    const games = grouped.get(scenario) ?? [];
    games.push(match);
    grouped.set(scenario, games);
    const seats = pairs.get(pair) ?? new Set<Seat>();
    seats.add(match.candidateSeat);
    pairs.set(pair, seats);
    return true;
  });
  const margin = (match: ReleaseMatch) => match.score[match.candidateSeat - 1] - match.score[2 - match.candidateSeat];
  const margins = valid.map(margin);
  const wins = margins.filter(margin => margin > 0).length;
  const winRate = valid.length ? wins / valid.length : 0;
  const meanVP = valid.length ? margins.reduce((sum, margin) => sum + margin, 0) / valid.length : 0;
  const failures = [
    ...(valid.length !== matches.length ? ['invalid-incomplete-or-overlapping-games'] : []),
    ...(valid.length < 24 ? ['fewer-than-24-games'] : []),
    ...(scenarios.size < 6 ? ['fewer-than-six-scenarios'] : []),
    ...([...pairs.values()].some(seats => seats.size !== 2) ? ['unpaired-seed-or-seat'] : []),
    ...([...grouped.values()].some(games => games.some(match =>
      !games.some(reverse => reverse.candidateRoster === match.baselineRoster &&
        reverse.baselineRoster === match.candidateRoster))) ? ['unbalanced-roster-assignment'] : []),
    ...(new Set(valid.map(match => JSON.stringify([match.candidateVersion, match.baselineVersion]))).size !== 1 ?
      ['mixed-policy-versions'] : []),
    ...(valid.some(match => !/^[a-f0-9]{64}$/.test(match.candidatePolicyFingerprint ?? '') ||
      !/^[a-f0-9]{64}$/.test(match.baselinePolicyFingerprint ?? '')) ? ['missing-policy-fingerprints'] : []),
    ...(new Set(valid.map(match => JSON.stringify([match.candidatePolicyFingerprint, match.baselinePolicyFingerprint]))).size > 1 ?
      ['mixed-policy-fingerprints'] : []),
    ...(new Set(valid.map(match => match.rulesFingerprint)).size !== 1 ? ['mixed-rules-versions'] : []),
    ...(winRate < .6 ? ['win-rate-below-60-percent'] : []),
    ...(meanVP <= 0 ? ['non-positive-vp-margin'] : []),
  ];
  const scenarioResults = [...grouped.values()].map(games => {
    const delta = games.map(margin);
    const bySide = ([1, 2] as const).map(seat => {
      const scores = games.filter(game => game.candidateSeat === seat).map(margin);
      return { seat, games: scores.length, wins: scores.filter(value => value > 0).length,
        meanVP: scores.length ? scores.reduce((sum, value) => sum + value, 0) / scores.length : null };
    });
    const assignments = new Map<string, ReleaseMatch[]>();
    for (const game of games) {
      const rosterGames = assignments.get(game.candidateRoster) ?? [];
      rosterGames.push(game);
      assignments.set(game.candidateRoster, rosterGames);
    }
    const byRoster = [...assignments].map(([roster, rosterGames]) => {
      const scores = rosterGames.map(margin);
      return { roster, games: scores.length, wins: scores.filter(value => value > 0).length,
        meanVP: scores.reduce((sum, score) => sum + score, 0) / scores.length,
        results: rosterGames.map(game => ({ seed: game.seed, candidateSeat: game.candidateSeat,
          candidateVP: game.score[game.candidateSeat - 1], baselineVP: game.score[2 - game.candidateSeat] })) };
    });
    return { scenario: games[0].scenario, games: games.length, wins: delta.filter(value => value > 0).length,
      draws: delta.filter(value => value === 0).length, meanVP: delta.reduce((sum, value) => sum + value, 0) / delta.length,
      candidateRosters: [...assignments.keys()], bySide, byRoster };
  });
  return { passed: !failures.length, failures, games: valid.length, scenarios: scenarios.size, wins, winRate, meanVP,
    scenarioResults };
}
