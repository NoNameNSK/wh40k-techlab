import assert from 'node:assert/strict';
import { boardModelProfile, rosterEnhancementAllocationIssue, rosterAttachmentIssue, type Command, type Roster } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

type Registration = Extract<Command['action'], { type: 'setRoster' }>;

// Legacy mechanical tests deliberately exercise multiple abilities in one
// synthetic board state, or a repeat enhancement to test the once-per-army
// use guard. They are NOT army construction tests. Never pass illegal
// allocations through the production engine: prove rejection first, register a
// legal single-enhancement-per-unit roster, then seed the mechanical fixture.
// Only tests explicitly using this helper can construct that synthetic state.
export function setRosterForSyntheticEnhancementFixture(
  current: Parameters<typeof applyAction>[0],
  events: Parameters<typeof applyAction>[1],
  actor: Parameters<typeof applyAction>[2],
  action: Registration,
): ReturnType<typeof applyAction> {
  const issue = rosterEnhancementAllocationIssue(action.roster) ??
    action.roster.reduce<string | undefined>((prior, u, i) => prior ??
      (u.attachedTo === undefined ? undefined : rosterAttachmentIssue(u, action.roster[u.attachedTo],
        action.roster.filter((other, n) => n < i && other.attachedTo === u.attachedTo))), undefined);
  if (!issue) return applyAction(current, events, actor, action);
  assert.throws(() => applyAction(current, events, actor, action), /только одно|максимум три/,
    'The original illegal enhancement allocation must fail production registration');

  const roster: Roster = [];
  const enhancedGroups = new Set<number>();
  for (const [i, u] of action.roster.entries()) {
    const group = u.attachedTo ?? i;
    const first = u.enhancements?.[0];
    const candidate = { ...u, enhancements: first && !enhancedGroups.has(group) ? [first] : undefined };
    if (rosterEnhancementAllocationIssue([...roster, candidate])) candidate.enhancements = undefined;
    if (candidate.enhancements?.length) enhancedGroups.add(group);
    roster.push(candidate);
  }
  const result = applyAction(current, events, actor, { ...action, roster });
  const state = result.state;
  const beforeWounds = new Map((state.models ?? []).filter(m => m.owner === actor).map(m => [m.id, boardModelProfile(state, m)?.wounds]));
  const sources = state.rosterSources?.[actor];
  const full = (sources ?? roster).map((unit, i) => ({
    ...unit, enhancements: action.roster[i].enhancements?.slice(),
  }));
  if (sources) state.rosterSources![actor] = full;
  let mergedIndex = 0;
  for (const [i, unit] of full.entries()) {
    if (unit.attachedTo !== undefined) continue;
    const list = [unit, ...full.filter(other => other.attachedTo === i)].flatMap(e => e.enhancements ?? []);
    state.armies![actor][mergedIndex++].enhancements = list.length ? [...new Set(list)] : undefined;
  }
  // Starting board W is derived at registration. For an otherwise valid
  // single-unit mechanical case, reflect any additional static profile W delta
  // after the test-only injection; no production state or registration is edited.
  for (const m of state.models ?? []) {
    if (m.owner !== actor || !m.wounds) continue;
    const before = beforeWounds.get(m.id), after = boardModelProfile(state, m)?.wounds;
    if (before != null && after != null && after !== before) {
      m.maxWounds += after - before;
      m.wounds += after - before;
    }
  }
  return result;
}
