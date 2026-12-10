import type { ReleaseMatch } from './ai-release-gate.ts';

export type SelfPlayFinding = {
  key: string;
  status: 'confirmed' | 'unconfirmed';
  severity: 'substantial' | 'minor';
  state: 'open' | 'resolved';
  replay: string;
  event: number;
  alternative: string;
  measuredDeltaVP: number;
};

export type SelfPlayCycle = {
  index: number;
  complete: boolean;
  expectedMatches: number;
  matches: ReleaseMatch[];
  findings: SelfPlayFinding[];
  gainMatches?: ReleaseMatch[];
};

function completeMatch(match: ReleaseMatch) {
  return match.finished && !match.error && match.rulesFingerprint && Number.isSafeInteger(match.seed) &&
    (match.candidateSeat === 1 || match.candidateSeat === 2) &&
    match.missionModes?.[0] === 'tactical' && match.missionModes[1] === 'tactical' &&
    match.score?.length === 2 && match.score.every(Number.isFinite) &&
    match.scenario.rosters && match.scenario.factions && match.scenario.layout && match.scenario.missions;
}

function completeGames(cycle: SelfPlayCycle) {
  const keys = new Set(cycle.matches.map(match => JSON.stringify([
    match.scenario, match.seed, match.candidateRoster, match.baselineRoster,
    match.candidateVersion, match.baselineVersion, match.candidateSeat,
  ])));
  return cycle.complete && cycle.expectedMatches > 0 && keys.size === cycle.expectedMatches &&
    cycle.matches.length === cycle.expectedMatches && cycle.matches.every(completeMatch);
}

function independentGain(matches: ReleaseMatch[], excluded: Set<string>, candidate: string | undefined,
    reference: string | undefined, rules: Set<string>) {
  if (!matches.length || matches.some(match => !completeMatch(match) ||
      match.candidateVersion !== candidate || match.candidateVersion === match.baselineVersion ||
      reference && match.baselineVersion !== reference || !rules.has(match.rulesFingerprint) ||
      excluded.has(JSON.stringify(match.scenario)))) return null;
  const versions = new Set(matches.map(match => JSON.stringify([match.rulesFingerprint, match.candidateVersion, match.baselineVersion])));
  if (versions.size !== 1) return null;
  const pairs = new Map<string, ReleaseMatch[]>();
  for (const match of matches) {
    const key = JSON.stringify([match.scenario, match.seed, match.candidateRoster, match.baselineRoster]);
    const series = pairs.get(key) ?? [];
    series.push(match);
    pairs.set(key, series);
  }
  const scenarios = new Map<string, number[]>();
  for (const pair of pairs.values()) {
    if (pair.length !== 2 || pair[0].candidateSeat === pair[1].candidateSeat) return null;
    const scenario = JSON.stringify(pair[0].scenario);
    const margins = scenarios.get(scenario) ?? [];
    pair.forEach(match => margins.push(match.score[match.candidateSeat - 1] - match.score[2 - match.candidateSeat]));
    scenarios.set(scenario, margins);
  }
  if (scenarios.size < 2) return null;
  return [...scenarios.values()].every(margins => margins.reduce((sum, margin) => sum + margin, 0) > 0);
}

export function auditAiPlateau(cycles: SelfPlayCycle[], released: boolean,
    usedScenarios: ReleaseMatch['scenario'][] = [], baselineVersion?: string) {
  const seenScenarios = new Set(usedScenarios.map(scenario => JSON.stringify(scenario)));
  const seenFindings = new Set<string>();
  const open = new Set<string>();
  let streak = 0;
  let previousIndex: number | undefined;
  let previousCandidate: string | undefined;
  const results = cycles.map(cycle => {
    if (previousIndex !== undefined && previousIndex + 1 !== cycle.index) streak = 0;
    previousIndex = cycle.index;
    const candidateVersions = new Set(cycle.matches.map(match => match.candidateVersion));
    const candidate = candidateVersions.size === 1 ? candidateVersions.values().next().value : undefined;
    const rules = new Set(cycle.matches.map(match => match.rulesFingerprint));
    const opponents = new Set(cycle.matches.map(match => match.baselineVersion));
    const selfPlay = candidate !== undefined && opponents.has(candidate);
    const baselinePlay = baselineVersion ? opponents.has(baselineVersion) : [...opponents].some(version => version !== candidate);
    const previousPlay = !previousCandidate || previousCandidate === candidate || opponents.has(previousCandidate);
    const complete = completeGames(cycle) && rules.size === 1 && selfPlay && baselinePlay && previousPlay;
    const scenarios = cycle.matches.map(match => match.scenario)
      .filter(scenario => scenario.rosters && scenario.factions && scenario.layout && scenario.missions)
      .map(scenario => JSON.stringify(scenario));
    const fresh = new Set(scenarios.filter(scenario => !seenScenarios.has(scenario)));
    const reference = previousCandidate && previousCandidate !== candidate ? previousCandidate : baselineVersion;
    const sustainedGain = independentGain(cycle.gainMatches ?? [], new Set([...seenScenarios, ...scenarios]),
      candidate, reference, rules);
    if (complete) scenarios.forEach(scenario => seenScenarios.add(scenario));
    if (complete) previousCandidate = candidate;
    let discoveries = 0;
    for (const finding of cycle.findings) {
      if (finding.severity === 'substantial') {
        if (finding.state === 'open') open.add(finding.key);
        else open.delete(finding.key);
      }
      if (finding.status === 'confirmed' && finding.replay && finding.event > 0 &&
          finding.alternative && Number.isFinite(finding.measuredDeltaVP) && !seenFindings.has(finding.key)) {
        seenFindings.add(finding.key);
        discoveries++;
      }
    }
    const qualifies = complete && fresh.size > 0 && !discoveries && !open.size && sustainedGain === false;
    streak = qualifies ? streak + 1 : 0;
    return { cycle: cycle.index, complete, opponents: [...opponents], selfPlay, baselinePlay, previousPlay,
      freshScenarios: fresh.size, discoveries,
      openSubstantial: [...open], sustainedGain, streak };
  });
  return { reached: streak >= 5, streak, released,
    outcome: streak < 5 ? 'continue' : released ? 'post-release-plateau' : 'level-unconfirmed',
    results };
}
