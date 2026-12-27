import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resolveOrderedAttackPool} from '@techlab/protocol';
const gun={weapons:1,attacks:2,hit:3,strength:4,ap:0,damage:1};
type Params=Parameters<typeof resolveOrderedAttackPool>;
function run(faces:number[],bonus:any,choose:NonNullable<Params[30]>,initial?:Params[8],abilities:Params[4]={}){
 const args:unknown[]=Array(31).fill(undefined);
 args[0]=gun;args[1]=4;args[2]=[{save:3,remainingWounds:10}];args[3]=()=>{const value=faces.shift();assert.ok(value,'unexpected RNG');return value;};
 args[4]=abilities;args[5]=bonus;args[8]=initial;args[30]=choose;
 const result=resolveOrderedAttackPool(...args as Params);assert.deepEqual(faces,[]);return result;
}
test('Rod two mandatory native re-rolls, one Miracle and one RNG; no second reroll',()=>{
 const r=run([1,1,4,1,1],{rerollHitOnes:true,rerollSources:{hitOnes:'Rod of Office'}},(kind,source,dice)=>{
 assert.equal(kind,'hit');assert.equal(source,'Rod of Office');assert.deepEqual(dice.map(x=>x.index),[0,1]);
 return {indices:[0,1],miracle:{index:1,value:6}};
 });
 assert.deepEqual(r.hitRerolls,[{index:0,value:4,source:'Rod of Office'},{index:1,value:6,source:'Rod of Office'}]);
});
test('optional native Storm may decline all eligible ones',()=>{
 const r=run([1,1],{rerollHitOnes:true,rerollSources:{hitOnes:'Storm of Retribution'}},()=>({indices:[]}));
 assert.deepEqual(r.hitRerolls,[]);assert.equal(r.hits,0);
});
test('mandatory Argent wound uses fresh Miracle without RNG and no double Twin-linked re-roll',()=>{
 const r=run([6,6,2,1],{rerollWoundOnes:true,mandatoryWoundOnes:true,manualTwinLinked:true,rerollSources:{woundOnes:'Simulacrum of the Argent Shroud'}},(kind,source,dice)=>{
 assert.equal(kind,'wound');assert.deepEqual(dice.map(x=>x.index),[0]);return{indices:[0],miracle:{index:0,value:6}};
 },kind=>kind==='wound'&&!used?(used=true,1):undefined,{twinLinked:true});
 assert.deepEqual(r.woundRerolls,[{index:0,value:6,source:'Simulacrum of the Argent Shroud'}]);
});
let used=false;
