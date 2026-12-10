import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { auditAiRelease, type ReleaseMatch } from '../scripts/ai-release-gate.ts';

const scenario = (id: number) => ({ rosters: 'roster-' + id, factions: 'faction-' + id,
  layout: 'layout-' + id, missions: 'missions-' + id });
const games: ReleaseMatch[] = Array.from({ length: 24 }, (_, index) => ({
  scenario: scenario(1 + Math.floor(index / 4)), seed: Math.floor(index / 2),
  candidateSeat: index % 2 === 0 ? 1 : 2,
  candidateRoster: index % 4 < 2 ? 'a' : 'b', baselineRoster: index % 4 < 2 ? 'b' : 'a',
  candidateVersion: 'new', baselineVersion: 'old', rulesFingerprint: 'frozen',
  candidatePolicyFingerprint: 'a'.repeat(64), baselinePolicyFingerprint: 'b'.repeat(64),
  missionModes: ['tactical', 'tactical'],
  finished: true, score: index % 2 === 0 ? [66, 52] : [52, 66],
}));

test('release accepts six independent scenarios and 24 completed paired matches', () => {
  const report = auditAiRelease(games, [scenario(0)]);
  assert.equal(report.passed, true);
  assert.equal(report.scenarioResults.length, 6);
  assert.deepEqual(report.scenarioResults[0].bySide, [
    { seat: 1, games: 2, wins: 2, meanVP: 14 }, { seat: 2, games: 2, wins: 2, meanVP: 14 },
  ]);
});

test('release checks both policy fingerprints even when version labels match', () => {
  const drift = [{ ...games[0], baselinePolicyFingerprint: 'c'.repeat(64) }, ...games.slice(1)];
  assert.ok(auditAiRelease(drift, [scenario(0)]).failures.includes('mixed-policy-fingerprints'));
  const missing = games.map(match => ({ ...match, candidatePolicyFingerprint: undefined }));
  assert.ok(auditAiRelease(missing, [scenario(0)]).failures.includes('missing-policy-fingerprints'));
});

test('release rejects duplicates, blocked games, rule drift and training overlap', () => {
  const duplicate = [...games.slice(0, -1), games[0]];
  assert.equal(auditAiRelease(duplicate, [scenario(0)]).passed, false);
  assert.equal(auditAiRelease(games, [scenario(1)]).passed, false);
  const drift = [{ ...games[0], rulesFingerprint: 'changed' }, ...games.slice(1)];
  assert.ok(auditAiRelease(drift, [scenario(0)]).failures.includes('mixed-rules-versions'));
  const blocked = [{ ...games[0], finished: false, error: 'blocked' }, ...games.slice(1)];
  assert.equal(auditAiRelease(blocked, [scenario(0)]).passed, false);
  const fixed: ReleaseMatch[] = [{ ...games[0], missionModes: ['fixed', 'tactical'] }, ...games.slice(1)];
  assert.equal(auditAiRelease(fixed, [scenario(0)]).passed, false);
  const oneArmy = games.map(match => ({ ...match, candidateRoster: 'a', baselineRoster: 'b' }));
  assert.ok(auditAiRelease(oneArmy, [scenario(0)]).failures.includes('unbalanced-roster-assignment'));
});
