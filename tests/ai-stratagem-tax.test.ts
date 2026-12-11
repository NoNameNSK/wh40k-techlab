import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { snapshot, temptingTargetChoices } from '@techlab/protocol';
import { candidates, playerView } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';

test('a real round-three tax window resolves before the competing Tactical target prompt', () => {
  const s = snapshot.parse(JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-tempting-stratagem-tax.json.gz', import.meta.url))).toString()));
  const owner = s.stratagemTaxWindow!.owner;
  const other = owner === 1 ? 2 : 1;
  const frame = {state:playerView(s),turnStart:s,actor:owner,layouts:[s.layout!],missions:s.missions?.pack};
  assert.ok(temptingTargetChoices(s,owner).length > 0);
  assert.deepEqual(candidates({...frame,actor:other}),[]);
  const first = candidates(frame)[0];
  assert.equal(first?.action.type,'resolveStratagemTax');
  const resolved = applyAction(s,[],owner,first.action,frame.layouts,frame.missions).state;
  assert.equal(resolved.stratagemTaxWindow,undefined);
  const next = candidates({...frame,state:playerView(resolved)})[0];
  assert.equal(next?.action.type,'selectTemptingTarget');
  assert.doesNotThrow(() => applyAction(resolved,[],owner,next.action,frame.layouts,frame.missions));
});
