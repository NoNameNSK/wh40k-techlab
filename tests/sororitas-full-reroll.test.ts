import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resolveOrderedAttackPool,choosesMultipleRerolls} from '@techlab/protocol';
const gun={weapons:1,attacks:2,hit:3,strength:4,ap:0,damage:1};
type Params=Parameters<typeof resolveOrderedAttackPool>;
function run(faces:number[],bonus:Params[5],choose:Params[13],native?:Params[30],abilities:Params[4]={}){
 const args:unknown[]=Array(31).fill(undefined);args[0]=gun;args[1]=4;args[2]=[{save:3,remainingWounds:10}];args[3]=()=>{const v=faces.shift();assert.ok(v,'unexpected RNG');return v;};args[4]=abilities;args[5]=bonus;args[13]=choose;args[30]=native;
 const r=resolveOrderedAttackPool(...args as Params);assert.deepEqual(faces,[]);return r;
}
test('Rod mandatory one resolves before Novitiate optional full pool and excludes the original index',()=>{
 assert.ok(choosesMultipleRerolls('Impetuous Fervour'));
 const r=run([1,3,4,1,1],{rerollHitOnes:true,rerollSources:{hitOnes:'Rod of Office',hit:'Impetuous Fervour'}},
 (stage,dice)=>{if(stage!=='hit')return;assert.deepEqual(dice,[{index:1,value:3,failed:false}]);return {indices:[1],source:'Impetuous Fervour',miracle:{index:1,value:6}};},
 (stage,source,dice)=>{assert.equal(stage,'hit');assert.equal(source,'Rod of Office');assert.deepEqual(dice.map(d=>d.index),[0]);return {indices:[0]};});
 assert.deepEqual(r.hitRerolls,[{index:0,value:4,source:'Rod of Office'},{index:1,value:6,source:'Impetuous Fervour'}]);
});
test('Abbess Sanctorum full wound pool with Twin-linked selects each original once, one fresh Miracle and one RNG',()=>{
 assert.ok(choosesMultipleRerolls('Abbess Sanctorum'));
 const r=run([4,4,1,2,4,6,6],{manualTwinLinked:true},(stage,dice)=>{if(stage!=='wound')return;assert.deepEqual(dice.map(d=>d.index),[0,1]);return {indices:[0,1],source:'Abbess Sanctorum',miracle:{index:0,value:6}};},undefined,{twinLinked:true});
 assert.deepEqual(r.woundRerolls,[{index:0,value:6,source:'Abbess Sanctorum'},{index:1,value:4,source:'Abbess Sanctorum'}]);assert.equal(r.wounds,2);
});
test('full optional Overseer and quarry support selectable successful and failed dice and voluntary decline',()=>{
 for(const source of ['Overseer of Redemption','Virtue of Intolerance']){
  assert.ok(choosesMultipleRerolls(source));const r=run([4,1,1],{},(stage,dice)=>{if(stage==='hit')assert.deepEqual(dice,[{index:0,value:4,failed:false},{index:1,value:1,failed:true}]);return;});
  assert.equal(r.hits,1);assert.deepEqual(r.hitRerolls,[]);
 }
});
