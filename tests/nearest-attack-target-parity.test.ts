import assert from 'node:assert/strict';
import {test} from 'node:test';
import {baseDistance,boardModelProfile,initial,nearestAttackTarget,type Roster,type Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';

const unit=(name:string):Roster[number]=>({name,models:[{name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,
 keywords:['INFANTRY'],footprint:{shape:'round',diameter:32},weapons:[{name:'Boltgun',range:24,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]},
 {name:'Knife',range:null,attacks:1,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]});
const make=(seat:Seat)=>{
 const enemy:Seat=seat===1?2:1;
 let state=applyAction(initial,[],seat,{type:'setRoster',roster:[unit('Attacker')]}).state;
 state=applyAction(state,[],enemy,{type:'setRoster',roster:['Selected','Near first','Near second','Tie','Out of range'].map(unit)}).state;
 state={...state,firstPlayer:seat,active:seat,round:1,phase:2,pending:null,layout:{id:'clear',name:'Clear',terrain:[],objectives:[]}};
 const a=state.models!.find(m=>m.owner===seat)!,e=state.models!.filter(m=>m.owner===enemy);
 a.position={x:10,y:20};e[0].position={x:25,y:20};e[1].position={x:18,y:20};e[2].position={x:22,y:20};e[3].position={x:25,y:20};e[4].position={x:55,y:20};
 return {state,enemy,a,e,weapon:boardModelProfile(state,a)!.weapons![0]};
};
test('nearest attack remains ordered by original eligible target groups, excludes ties and invalid requested targets',()=>{
 for(const seat of [1,2] as const){
  const {state,enemy,a,e,weapon}=make(seat);
  // The requested far-but-in-range target is not the closest. The
  // nearer list must keep original board order, not sort by distance.
  [e[1].position,e[2].position]=[e[2].position,e[1].position];
  const before=structuredClone(state);
  const expected=e.slice(1,3).map(target=>({unit:target.id.split('-').slice(0,2).join('-'),name:target.unit,distance:baseDistance(a,target)}));
  assert.deepEqual(nearestAttackTarget(state,a,e[0].id,weapon),{nearest:false,canConfirm:true,nearer:expected});
  assert.deepEqual(nearestAttackTarget(state,a,e[3].id,weapon),{nearest:false,canConfirm:true,nearer:expected});
  assert.deepEqual(nearestAttackTarget(state,a,e[2].id,weapon),{nearest:true,canConfirm:false,nearer:[]});
  assert.deepEqual(nearestAttackTarget(state,a,e[0].id,weapon,{indirect:true}),{nearest:false,canConfirm:false,nearer:expected});
  assert.equal(nearestAttackTarget(state,a,e[4].id,weapon),undefined);
  assert.equal(nearestAttackTarget(state,a,a.id,weapon),undefined);
  assert.equal(nearestAttackTarget(state,a,enemy+'-99',weapon),undefined);
  const dead=structuredClone(state);dead.models!.find(m=>m.id===e[0].id)!.wounds=0;
  assert.equal(nearestAttackTarget(dead,dead.models!.find(m=>m.id===a.id)!,e[0].id,weapon),undefined);
  const off=structuredClone(state);off.models!.find(m=>m.id===e[0].id)!.position=null;
  assert.equal(nearestAttackTarget(off,off.models!.find(m=>m.id===a.id)!,e[0].id,weapon),undefined);
  assert.deepEqual(state,before);
 }
});
