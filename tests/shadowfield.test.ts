import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveOrderedAttackPool } from '@techlab/protocol';

const rifle = { weapons: 1, attacks: 2, hit: 3, strength: 4, ap: -2, damage: 2 };
const archon = { save: 4, invulnerable: 2, shadowfield: true, remainingWounds: 4 };
const kabalite = { save: 4, remainingWounds: 1 };

test('Shadowfield only blocks rerolls while intact and ends immediately on normal damage', () => {
  const dice = [5, 5, 5, 5, 1, 2];
  const rerollStages: string[] = [];
  const result = resolveOrderedAttackPool(rifle, 3, [archon], () => dice.shift()!, {}, {}, undefined, undefined,
    undefined, undefined, undefined, undefined, undefined, undefined, undefined, stage => { rerollStages.push(stage); return undefined; });
  assert.deepEqual(result.savesByModel.map(({ threshold, saved }) => ({ threshold, saved })),
    [{ threshold: 2, saved: false }, { threshold: 6, saved: false }]);
  assert.deepEqual(rerollStages.filter(stage => stage === 'save'), ['save']);
});

test('an intact Shadowfield suppresses save rerolls for bodyguards and not after the field is broken', () => {
  for (const broken of [false, true]) {
    const faces = [5, 5, 1, 6];
    const result = resolveOrderedAttackPool({ ...rifle, attacks: 1 }, 3,
      [kabalite, { ...archon, shadowfieldBroken: broken }], () => faces.shift()!, {}, {}, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      stage => stage === 'save' ? { index: 0, report() {} } : undefined);
    assert.equal(result.savesByModel[0].saved, broken);
    assert.equal(result.savesByModel[0].reroll, broken ? 6 : undefined);
  }
});
