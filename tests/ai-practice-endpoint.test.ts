import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { command, invalidMovementPositions, snapshot, type Command, type Snapshot } from '@techlab/protocol';
import { acceptsPracticeMovementEndpoint } from '../apps/server/ai-movement-endpoint.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

test('normal practice dispatch cannot commit a priority attack move which blocks phase close', () => {
  const fixture = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-priority-invalid-ravener-overlap.json.gz', import.meta.url))).toString());
  const state = snapshot.parse(fixture.state);
  const action = command.shape.action.parse(fixture.action);
  const actor = state.active;
  const advance = (from: Snapshot, action: Command['action']) =>
    withEvaluationSeed(0, () => applyAction(from, [], actor, action, [state.layout!], state.missions!.pack).state);
  const preview = (action: Command['action'], from: Snapshot=state) => {
    try { return advance(from, action); }
    catch(error) { if (!(error instanceof MatchError)) throw error; }
  };
  assert.equal(invalidMovementPositions(state).length, 0);
  const bad = advance(state, action);
  assert.match(invalidMovementPositions(bad)[0]?.issues.join(' ') ?? '', /Пересечение с моделью Ravener/);
  assert.throws(() => advance(bad, {type:'request'}), MatchError);
  assert.equal(acceptsPracticeMovementEndpoint(state,actor,action,preview), false);
  assert.equal(acceptsPracticeMovementEndpoint(state,actor,{type:'request'},preview), true);
  assert.ok(preview({type:'request'}), 'no need for a forced illegal relocation');
  const other = (state.models ?? []).find(m => m.id === '1-4-0-0' && m.position)!;
  const move = {type:'moveUnit' as const,id:other.id,position:{...other.position!, x:other.position!.x+2}};
  assert.ok(preview(move));
  assert.equal(acceptsPracticeMovementEndpoint(state,actor,move,preview),true);
});
