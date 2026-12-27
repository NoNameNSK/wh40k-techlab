import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveOrderedAttackPool } from '@techlab/protocol';

test('Damage reduction triggered by allocation is not a Devastating Wounds modifier', () => {
  const weapon = { weapons: 1, attacks: 1, hit: 2, strength: 8, ap: -3, damage: 'D3+3' as const };
  const target = { save: 3, remainingWounds: 11, damageReductionOnAllocation: 1 };
  const normalDice = [4, 5, 1, 1];
  const criticalDice = [4, 6, 1];
  const normal = resolveOrderedAttackPool(weapon, 9, [target], () => normalDice.shift()!, { devastatingWounds: true });
  const critical = resolveOrderedAttackPool(weapon, 9, [target], () => criticalDice.shift()!, { devastatingWounds: true });
  assert.deepEqual(normal.remainingWounds, [8]);
  assert.deepEqual(critical.remainingWounds, [7]);
  assert.deepEqual(critical.saveRolls, []);
  const otherDice = [4, 6, 1];
  const combined = resolveOrderedAttackPool(weapon, 9, [{ ...target, damageReduction: 1 }], () => otherDice.shift()!, { devastatingWounds: true });
  assert.deepEqual(combined.remainingWounds, [8]);
});

test('mandatory wound ones reroll before optional Twin-linked without rerolling a die twice', () => {
  const weapon = { weapons: 1, attacks: 3, hit: null, strength: 3, ap: 0, damage: 1 };
  const target = {save:3,remainingWounds:10};
  const dice=[1,2,5,6,1,1,1,1];
  const result=resolveOrderedAttackPool(weapon,3,[target],()=>dice.shift()!,{torrent:true,twinLinked:true},{
    rerollWoundOnes:true,mandatoryWoundOnes:true,manualTwinLinked:true,rerollSources:{woundOnes:'Industrialised Destruction'}});
  assert.deepEqual(result.woundRerolls,[{index:0,value:6,source:'Industrialised Destruction'}]);
  assert.deepEqual(result.resolvedWounds,[6,2,5]);
});
