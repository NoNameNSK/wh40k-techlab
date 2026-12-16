import { readFile } from 'node:fs/promises';
import { auditAiRelease, type ReleaseMatch } from '../../scripts/ai-release-gate.ts';
import { aiEvaluationVersion, policyFingerprint, sameBudget } from './ai-evaluation-version.ts';
import { activeTacticalPolicy, tacticalPolicySchema } from './ai-tactical-policy.ts';

export function matchesIdentity(match: ReleaseMatch, candidate: typeof activeTacticalPolicy,
    baseline: typeof activeTacticalPolicy, rules: string) {
  return match.rulesFingerprint === rules &&
    match.candidatePolicyFingerprint === policyFingerprint(candidate) &&
    match.baselinePolicyFingerprint === policyFingerprint(baseline) &&
    match.candidateVersion === candidate.version && match.baselineVersion === baseline.version &&
    sameBudget(match.candidateSearch) && sameBudget(match.baselineSearch);
}

export async function loadReleasedAiPolicy(path: string | undefined) {
  if (!path) return;
  const release = JSON.parse(await readFile(path, 'utf8')) as {
    complete: boolean;
    candidatePolicy: unknown;
    matches: ReleaseMatch[];
    training: ReleaseMatch['scenario'][];
  };
  if (!release.complete || !Array.isArray(release.matches) || !Array.isArray(release.training) ||
      !auditAiRelease(release.matches, release.training).passed) {
    throw Error('AI release report does not pass the independent comparison');
  }
  const policy = tacticalPolicySchema.parse(release.candidatePolicy);
  const { rulesFingerprint } = await aiEvaluationVersion();
  if (release.matches.some(match => !matchesIdentity(match, policy, activeTacticalPolicy, rulesFingerprint))) {
    throw Error('AI release report differs from the installed rules or policies');
  }
  return policy;
}
