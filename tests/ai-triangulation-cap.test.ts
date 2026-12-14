import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { snapshot, type Command, type Seat, type Snapshot } from '@techlab/protocol';
import { candidates, playerView, primaryScoringOption, secondaryScoringOptions } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';

const f = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-triangulation-fourth-token.json.gz', import.meta.url))).toString());
const state = snapshot.parse(f.state);
const turnStart = snapshot.parse(f.turnStart);
const actor = f.actor as Seat;
const layouts = [state.layout!];
const missions = state.missions!.pack;
const frame = { actor, layouts, missions, autoFinish: true, profile: 'territory' as const, turnStart };
const select = (s: Snapshot) => candidates({ ...frame, state: playerView(s, actor) });
const apply = (s: Snapshot, a: Command['action']) => applyAction(s, [], actor, a, layouts, missions).state;
const settle = (s: Snapshot) => apply({ ...s, phase: 4, pending: { type: 'transition', endTurn: true, approvals: [], reaction: null } },
  { type: 'settleTurnMissions' });

test('after three Triangulate tokens Defiler can take Plunder instead of a redundant action', () => {
  const decisions = select(state);
  assert.equal(decisions.some(({ action }) => action.type === 'beginObjectiveMissionAction'), false);
  const plunder = decisions[0].action;
  assert.deepEqual(plunder, { type: 'beginPlunder', unit: '2-4', area: 0 });
  const old = apply(state, { type: 'beginObjectiveMissionAction', unit: '2-4', objective: 4 });
  const next = apply(state, plunder);
  const primary = (s: Snapshot) => primaryScoringOption(settle(s), actor, turnStart)?.value;
  const secondary = (s: Snapshot) => secondaryScoringOptions({ ...settle(s), pending: null }, actor, turnStart)
    .find(a => a.card === 'plunder')?.points;
  assert.equal(primary(old), 35);
  assert.equal(primary(next), primary(old));
  assert.equal(secondary(old), undefined);
  assert.equal(secondary(next), 5);
});

test('two owned markers and an opposing token do not block the valuable third action', () => {
  const tokens = state.missionObjectiveTokens!;
  assert.equal(tokens.filter(t => t.kind === 'triangulated' && t.owner === actor).length, 3);
  const opponent: Seat = actor === 1 ? 2 : 1;
  let transfer = false;
  const s = { ...state, missionObjectiveTokens: tokens.map(t => {
    if (transfer || t.owner !== actor || t.kind !== 'triangulated') return t;
    transfer = true;
    return { ...t, owner: opponent };
  }) };
  const decision = select(s).find(({ action }) => action.type === 'beginObjectiveMissionAction');
  assert.ok(decision);
  const before = primaryScoringOption(settle(s), actor, turnStart)?.value ?? 0;
  const after = primaryScoringOption(settle(apply(s, decision.action)), actor, turnStart)?.value ?? 0;
  assert.equal(after - before, 4);
});
