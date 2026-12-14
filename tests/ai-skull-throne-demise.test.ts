import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { candidates } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const profile: ModelProfile = {name:'Fixture',count:1,movement:6,wounds:6,oc:1,keywords:[],
  rules:[],footprint:{shape:'round',diameter:25.4},toughness:6,save:4,leadership:7};
const choose=(state:Snapshot,actor:1|2)=>candidates({state,turnStart:state,actor,layouts:[],autoFinish:true});
function fixture() {
  const own=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Attacker',models:[{...profile,count:2}]}]}).state;
  const all=applyAction(own,[],2,{type:'setRoster',roster:[{name:'Destroyed',models:[{...profile,rules:['Deadly Demise 1']}]}]}).state;
  const [attacker,ally,dead]=all.models!;
  return {...all,phase:4,round:5,active:1,firstPlayer:1,
    models:[{...attacker,position:{x:20,y:20}},{...ally,position:{x:20,y:21}},{...dead,position:{x:23,y:20},wounds:0}],
    skullThroneBlessing:{owner:1,unit:'1-0'},deadlyDemise:[dead.id]} as Snapshot;
}
test('a pending Skull Throne blessing waits for the destroyed opponent and any explosion casualties',()=>{
  const state=fixture();
  assert.throws(()=>applyAction(state,[],1,{type:'chooseKhorneBlessing'}),/Deadly Demise/);
  assert.deepEqual(choose(state,1),[]);
  const explosion=choose(state,2)[0].action;
  assert.equal(explosion.type,'resolveDeadlyDemise');
  const damage=withRecordedMatchRandom([6],()=>applyAction(state,[],2,explosion)).state;
  assert.ok(damage.deadlyDemiseDamage?.length);
  const allocate=choose(damage,1)[0].action;
  assert.equal(allocate.type,'allocateDeadlyDemise');
  const after=applyAction(damage,[],1,allocate).state;
  assert.equal(after.deadlyDemiseDamage,undefined);
  assert.ok(after.skullThroneBlessing);
  assert.equal(choose(after,1)[0].action.type,'chooseKhorneBlessing');
  assert.equal(applyAction(after,[],1,{type:'chooseKhorneBlessing'}).state.skullThroneBlessing,undefined);
});
