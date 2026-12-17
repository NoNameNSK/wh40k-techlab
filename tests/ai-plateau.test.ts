import assert from 'node:assert/strict';
import { test } from 'node:test';
import { auditAiPlateau, type SelfPlayCycle } from '../scripts/ai-plateau.ts';
import {cycleState} from '../scripts/training/learning.ts';

const played = (index: number): SelfPlayCycle => {
  const match: SelfPlayCycle['matches'][number] = {
    scenario: { rosters: String(index), factions: 'new armies', layout: 'layout', missions: 'pair' },
    seed: index, candidateSeat: 1, candidateRoster: 'a', baselineRoster: 'b',
    candidateVersion: 'new', baselineVersion: 'old', rulesFingerprint: 'rules', missionModes: ['tactical', 'tactical'],
    finished: true, score: [50, 50],
  };
  return { index, complete: true, expectedMatches: 2, findings: [],
    matches: [match, { ...match, baselineVersion: 'new', seed: index + 100 }],
    gainMatches: ['a', 'b'].flatMap(suffix => ([1, 2] as const).map(candidateSeat => ({
      ...match, candidateSeat, scenario: { ...match.scenario, rosters: index + suffix },
    }))) };
};

test('five complete consecutive cycles with new scenarios provide a plateau result', () => {
  const cycles = [1, 2, 3, 4, 5].map(played);
  assert.equal(auditAiPlateau(cycles, false).outcome, 'level-unconfirmed');
  assert.equal(auditAiPlateau(cycles, true).outcome, 'post-release-plateau');
  assert.equal(auditAiPlateau(cycles, true, [cycles[0].matches[0].scenario]).streak, 4);
  assert.equal(cycleState(cycles,'old',false).next,'wait');
  assert.deepEqual([0,1,2,3,4,5].map(n=>cycleState(cycles.slice(0,n),'old',false,true).next),
    ['shootingWeights','deploymentPressure','attackPressure','movementWeights','shootingWeights','deploymentPressure']);
});

test('failed evidence and a substantial outstanding finding prevent plateau', () => {
  const cycles = [1, 2, 3, 4, 5, 6].map(played);
  cycles[1].matches[0].error = 'engine stopped';
  assert.equal(auditAiPlateau(cycles, true).streak, 4);
  cycles[2].findings.push({ key: 'screening', severity: 'substantial', state: 'open',
    status: 'confirmed', replay: 'game.gz', event: 42, alternative: 'screen enemy reinforcement', measuredDeltaVP: 4 });
  assert.equal(auditAiPlateau(cycles, true).streak, 0);
});

test('full games without Tactical missions or a frozen rules identity do not count', () => {
  const cycles = [1, 2, 3, 4, 5].map(played);
  cycles[0].matches[0].missionModes = ['tactical', 'fixed'];
  cycles[1].matches[0].rulesFingerprint = '';
  const report = auditAiPlateau(cycles, true);
  assert.equal(report.reached, false);
  assert.equal(report.streak, 3);
});

test('missing, reused or improving comparison evidence prevents a plateau', () => {
  const cycle = played(1);
  const comparisons = cycle.gainMatches!;
  assert.equal(auditAiPlateau([{ ...cycle, gainMatches: undefined }], true).results[0].sustainedGain, null);
  assert.equal(auditAiPlateau([{ ...cycle, gainMatches: comparisons.slice(1) }], true).results[0].sustainedGain, null);
  assert.equal(auditAiPlateau([cycle], true, [comparisons[0].scenario]).results[0].sustainedGain, null);
  comparisons.forEach(match => { match.score = match.candidateSeat === 1 ? [55, 50] : [50, 55]; });
  assert.equal(auditAiPlateau([cycle], true).results[0].sustainedGain, true);
  assert.equal(auditAiPlateau([cycle], true).streak, 0);
});

test('cycles require self-play and matches against the baseline and the preceding version', () => {
  const first = played(1);
  const second = played(2);
  second.matches = second.matches.map(match => ({ ...match,
    candidateVersion: 'next', baselineVersion: match.baselineVersion === 'new' ? 'next' : 'old',
  }));
  const report = auditAiPlateau([first, second], true, [], 'old');
  assert.equal(report.results[0].complete, true);
  assert.equal(report.results[1].previousPlay, false);
  assert.equal(report.results[1].complete, false);
  second.matches.push({ ...second.matches[0], baselineVersion: 'new', seed: 800 });
  second.expectedMatches++;
  assert.equal(auditAiPlateau([first, second], true, [], 'old').results[1].sustainedGain, null);
  second.gainMatches = second.gainMatches!.map(match => ({ ...match, candidateVersion: 'next', baselineVersion: 'new' }));
  assert.equal(auditAiPlateau([first, second], true, [], 'old').streak, 2);
});

test('mixed rules, or independent comparisons on other rules, cannot establish plateau', () => {
  const cycle = played(1);
  cycle.matches[0].rulesFingerprint = 'other rules';
  assert.equal(auditAiPlateau([cycle], true).results[0].complete, false);
  cycle.matches[0].rulesFingerprint = 'rules';
  cycle.gainMatches = cycle.gainMatches!.map(match => ({ ...match, rulesFingerprint: 'other rules' }));
  assert.equal(auditAiPlateau([cycle], true).results[0].sustainedGain, null);
});
