import assert from 'node:assert/strict';
import {test} from 'node:test';
import {command,resolveOrderedAttackPool} from '@techlab/protocol';

test('free pool re-roll consumes one chosen Miracle without an RNG draw; other dice roll normally',()=>{
 const faces=[6,6,1,2,4,1,1];
 const roll=()=>{const n=faces.shift();assert.ok(n,'unexpected RNG');return n;};
 const result=resolveOrderedAttackPool({weapons:1,attacks:2,hit:3,strength:4,ap:0,damage:1},4,[{save:3,remainingWounds:10}],roll,
 {twinLinked:true},{manualTwinLinked:true},undefined,roll,undefined,undefined,undefined,undefined,undefined,
 (kind)=>kind==='wound'?{indices:[0,1],source:'Twin-linked',miracle:{index:0,value:6}}:undefined);
 assert.deepEqual(result.woundRolls,[1,2]);
 assert.deepEqual(result.woundRerolls,[{index:0,value:6,source:'Twin-linked'},{index:1,value:4,source:'Twin-linked'}]);
 assert.equal(result.damage.length,2);assert.equal(faces.length,0);
});
test('free pool selected substitution survives the action protocol',()=>{
 const action={type:'resolveAttackRoll',choice:{rerollIndices:[0,2],miracle:7,miracleIndex:2}};
 assert.deepEqual(command.parse({id:'11111111-1111-4111-8111-111111111111',version:0,action}).action,action);
});
