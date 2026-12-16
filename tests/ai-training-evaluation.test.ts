import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { canPlanRound, collectComparison, type SearchReport } from '../apps/server/ai-background-search.ts';
import assert from 'node:assert/strict';
import { canonicalInput, policyFingerprint, searchBudget } from '../apps/server/ai-evaluation-version.ts';
import { activeTacticalPolicy as base } from '../apps/server/ai-tactical-policy.ts';
import { matchesIdentity } from '../apps/server/ai-release-policy.ts';
import type { ReleaseMatch } from '../scripts/ai-release-gate.ts';

test('policy fingerprints, versions, rules and equal search budgets are separate', () => {
  const candidate = { ...base, version: 'challenger' };
  const row = { candidateVersion: candidate.version, baselineVersion: base.version,
    candidatePolicyFingerprint: policyFingerprint(candidate), baselinePolicyFingerprint: policyFingerprint(base),
    candidateSearch: searchBudget(), baselineSearch: searchBudget(), rulesFingerprint: 'rules' } as ReleaseMatch;
  assert.ok(matchesIdentity(row, candidate, base, 'rules'));
  assert.ok(!matchesIdentity(row, candidate, { ...base, attackPressure: 1.732 }, 'rules'));
  assert.ok(!matchesIdentity({ ...row, baselineSearch: searchBudget(2) }, candidate, base, 'rules'));
  assert.ok(!matchesIdentity(row, candidate, base, 'other'));
});

test('canonical mission input has identical hashes across Windows and Linux', () => {
  const hash = (s: string) => policyFingerprint(canonicalInput(s));
  assert.equal(hash('\uFEFF{\r\n"vp":2\r\n}'), hash('{\n"vp":2\n}'));
  assert.notEqual(hash('{"vp":2}'), hash('{"vp":3}'));
});

test('five rounds grant exactly one opportunity per side, including defence and final scoring', () => {
  for (const actor of [1, 2]) {
    let prior;
    for (let round = 1; round <= 5; round++) {
      assert.ok(canPlanRound(round, prior), String(actor));
      prior = { searches: round, round };
      assert.equal(canPlanRound(round, prior), false);
    }
    assert.equal(canPlanRound(6, prior), false);
  }
});

const probe = (body: string) => new Worker("const {parentPort:p}=require('node:worker_threads');" + body, { eval: true });

test('report distinguishes timeout, missing options, failed worker, baseline and alternate', async () => {
  assert.equal((await collectComparison(probe(''))).report.reason, 'no-options');
  const wait = 'setInterval(()=>{},1000)';
  const start = await collectComparison(probe(wait), 10);
  assert.equal(start.report.reason, 'timeout');
  assert.equal(start.report.selected, 'regular');
  const first = "p.postMessage({kind:'options',count:3});p.postMessage({kind:'comparison',depth:1,search:{selected:{name:'mission'}}});";
  const partial = await collectComparison(probe(first + wait), 1000);
  assert.equal(partial.report.reason, 'timeout');
  assert.equal(partial.report.selected, 'mission');
  assert.equal(partial.report.depth, 1);
  assert.equal(partial.report.options, 3);
  const full = await collectComparison(probe(first +
    "p.postMessage({kind:'comparison',depth:2,search:{selected:{name:'hold',continuation:'baseline'}}});"));
  assert.equal(full.report.reason, 'completed');
  assert.equal(full.report.selected, 'baseline');
  assert.equal(full.report.depth, 2);
  let failure: SearchReport | undefined;
  await assert.rejects(collectComparison(probe("throw Error('broken')"), 2000, r => failure = r), /broken/);
  assert.equal(failure?.reason, 'error');
});
