import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { invalidMovementPositions, snapshot, type Command, type Snapshot } from '@techlab/protocol';
import { candidates, objectiveDenialChoices } from '../apps/server/ai-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

const read = (file: string) => JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/' + file + '.json.gz', import.meta.url))).toString());
const closure = (state: Snapshot) => (action: Command['action'], from = state) => {
  try { return withEvaluationSeed(0, () => applyAction(from, [], 2, action, [state.layout!], state.missions!.pack).state); }
  catch (error) { if (!(error instanceof MatchError)) throw error; }
};
for (const name of ['ai-denial-invalid-advance','ai-denial-invalid-overlap']) {
  test('a denial plan cannot value a temporary endpoint that would block phase close: ' + name, () => {
    const fixture = read(name);
    const s = snapshot.parse(fixture.state);
    const preview = closure(s);
    const usual = [...candidates({state:s,turnStart:s,actor:2,layouts:[s.layout!],missions:s.missions!.pack,profile:'territory',autoFinish:true})];
    const illegal = preview(fixture.temporary);
    assert.ok(illegal, 'the reducer permits an unfinished temporary pose');
    const issues = invalidMovementPositions(illegal);
    assert.ok(issues.length);
    const affected = new Set([fixture.temporary.id]);
    assert.ok(invalidMovementPositions(illegal, affected).some(issue => issue.model.id === fixture.temporary.id));
    assert.throws(() => applyAction(illegal, [], 2, {type:'request'}, [s.layout!], s.missions!.pack),
      /Исправьте позиции перед завершением фазы/);
    const ranked = objectiveDenialChoices(s, 2, usual, preview);
    assert.ok(ranked.length);
    const offeredMoves = ranked.filter(({action,reason}) => reason?.includes('Срыв контроля') &&
      (action.type === 'moveUnit' || action.type === 'reformUnit'));
    assert.ok(offeredMoves.every(({action}) => {
      const after = preview(action);
      return after && !invalidMovementPositions(after).length;
    }));
    assert.equal(offeredMoves.some(({action}) => JSON.stringify(action) === JSON.stringify(fixture.temporary)),false);
  });
}
