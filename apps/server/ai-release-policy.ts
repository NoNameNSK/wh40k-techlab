import { readFile } from 'node:fs/promises';
import { auditAiRelease, type ReleaseMatch } from '../../scripts/ai-release-gate.ts';
import { aiEvaluationVersion, policyFingerprint } from './ai-evaluation-version.ts';
import { activeTacticalPolicy, tacticalPolicySchema } from './ai-tactical-policy.ts';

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
  const policyHash = policyFingerprint(policy), baselineHash = policyFingerprint(activeTacticalPolicy);
  const { rulesFingerprint } = await aiEvaluationVersion();
  if (release.matches.some(match => match.rulesFingerprint !== rulesFingerprint ||
      match.candidatePolicyFingerprint !== policyHash || match.baselinePolicyFingerprint !== baselineHash ||
      match.candidateVersion !== policy.version + '+coordination-v1-l5' ||
      match.baselineVersion !== activeTacticalPolicy.version)) {
    throw Error('AI release report differs from the installed rules or policies');
  }
  return policy;
}
