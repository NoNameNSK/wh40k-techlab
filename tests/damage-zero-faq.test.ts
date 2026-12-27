import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolveOrderedAttackPool } from '@techlab/protocol';
const weapon={weapons:1,attacks:1,hit:2,strength:8,ap:-1,damage:3};
const target={save:2,remainingWounds:12};
for(const [label,faces,reroll,dev,wantSave,wantOffer] of [
 ['successful save',[4,5,6],false,false,6,false],
 ['failed save',[4,5,1],false,false,1,true],
 ['rerolled save succeeds',[4,5,1,6],true,false,6,false],
 ['rerolled save fails',[4,5,1,2],true,false,2,true],
 ['Devastating Wound has no save',[4,6],false,true,undefined,true],
] as const)test('FAQ Damage 0 '+label,()=>{
 const dice=[...faces] as number[],events:string[]=[];
 const final=resolveOrderedAttackPool(weapon,4,[target],()=>dice.shift()!,{devastatingWounds:dev},{},undefined,undefined,undefined,undefined,
   (_defender,remaining,failed)=>{assert.deepEqual(remaining,[12]);events.push('prevent');if(dev)assert.equal(failed,undefined);else assert.deepEqual(failed?.rolls,[wantSave]);return true;},
   undefined,undefined,undefined,undefined,
   (stage)=>stage==='save'&&reroll?{index:0,report:()=>events.push('reroll')}:undefined);
 assert.equal(dice.length,0);
 assert.equal(events.includes('prevent'),wantOffer);
 if(reroll&&wantOffer)assert.deepEqual(events,['reroll','prevent']);
 assert.deepEqual(final.remainingWounds,[12]);
 assert.deepEqual(final.saveRolls,wantSave===undefined?[]:[wantSave]);
});
