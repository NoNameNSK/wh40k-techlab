import assert from 'node:assert/strict';
import {test} from 'node:test';
import {resolveOrderedAttackPool,command} from '@techlab/protocol';
type Stage='hit'|'wound'|'save'|'damage';
const gun={weapons:1,attacks:1,hit:3,strength:4,ap:0,damage:'D3' as const};
const target={save:3,remainingWounds:10};
for(const stage of ['hit','wound','save','damage'] as Stage[])for(const initial of [true,false]){
 test('Acts of Faith combat '+stage+(initial?' re-roll spent die':' substitute at paid re-roll'),()=>{
  const faces=stage==='hit'?[...(initial?[]:[1]),...(initial?[6]:[]),6,1,6]:
    stage==='wound'?[6,...(initial?[]:[1]),...(initial?[6]:[]),1,6]:
    stage==='save'?[6,6,...(initial?[]:[1]),...(initial?[6]:[])]:
    [6,6,1,...(initial?[]:[1]),...(initial?[6]:[])];
  let used=false;const changes:string[]=[];const roll=()=>{const n=faces.shift();assert.ok(n, 'unexpected dice roll');return n;};
  const result=resolveOrderedAttackPool(gun,4,[target],roll,{}, {},undefined,roll,
    kind=>initial&&kind===stage&&!used?(used=true,1):undefined,
    (kind,v)=>{changes.push(kind);return v;},undefined,undefined,undefined,undefined,undefined,
    kind=>kind===stage?{index:0,source:'Command Re-roll',...(initial?{}:{miracleValue:6}),report() {}}:undefined);
  if(stage==='hit')assert.deepEqual(result.hitRerolls,[{index:0,value:6,source:'Command Re-roll'}]);
  if(stage==='wound')assert.deepEqual(result.woundRerolls,[{index:0,value:6,source:'Command Re-roll'}]);
  if(stage==='save')assert.equal(result.savesByModel[0].final,6);
  if(stage==='damage')assert.deepEqual(result.damageDice[0].rerolls,[{index:0,value:3,source:'Command Re-roll'}]);
  assert.equal(changes.includes(stage),initial);
  assert.equal(faces.length,0);
 });
}
test('Command Re-roll protocol preserves die IDs in automatic and external attacks',()=>{
 const id='11111111-1111-4111-8111-111111111111';
 const a=command.parse({id,version:0,action:{type:'resolveAttackRoll',choice:{commandReroll:'',rerollIndex:0,miracle:7}}}).action;
 assert.deepEqual(a,{type:'resolveAttackRoll',choice:{commandReroll:'',rerollIndex:0,miracle:7}});
 const b=command.parse({id,version:0,action:{type:'useManualAttackReroll',id:'1-0',stage:'damage',sides:3,original:1,miracle:7}}).action;
 assert.deepEqual(b,{type:'useManualAttackReroll',id:'1-0',stage:'damage',sides:3,original:1,miracle:7});
});
test('a failed initial Miracle can be re-rolled by native Twin-linked without refund',()=>{
 const faces=[6,6,1,6];let used=false;const r=resolveOrderedAttackPool(gun,4,[target],()=>faces.shift()!,
 {twinLinked:true},{},undefined,undefined,kind=>kind==='wound'&&!used?(used=true,1):undefined);
 assert.deepEqual(r.woundRolls,[1]);assert.deepEqual(r.woundRerolls,[{index:0,value:6,source:'Twin-linked'}]);assert.equal(r.damage[0].rolled,3);
 assert.equal(faces.length,0);
});
