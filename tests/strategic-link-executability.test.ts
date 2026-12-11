import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chargeFor, eligibleChargeTargets, initial, layout, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { candidates, verifiedChargeRoute } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

const walker: ModelProfile = {name:'Walker',count:1,movement:7,oc:2,wounds:14,toughness:8,save:3,
  keywords:['VEHICLE','WALKER'], footprint:{shape:'round',diameter:25.4},
  weapons:[{name:'Blade',count:1,attacks:4,hit:3,strength:8,ap:-2,damage:2,range:null,keywords:[]}]};
const roster = applyAction(applyAction(initial,[],1,{type:'setRoster',roster:[
  {name:'Lead',models:[walker]},{name:'Support',models:[walker]},
]}).state,[],2,{type:'setRoster',roster:[{name:'Rival',models:[walker]}]}).state;
const clear = layout.parse({id:'linked-clear',name:'Clear',objectives:[],terrain:[]});
const wall = layout.parse({...clear,id:'linked-blocked',terrain:[{name:'Wall',category:'dense',height:8,polygon:[
  {x:12,y:0},{x:14,y:0},{x:14,y:44},{x:12,y:44},
]}]});
type Model = NonNullable<Snapshot['models']>[number];
type Positioned = Model & {position: NonNullable<Model['position']>};
function scenario(blocked: boolean, cp=0): Snapshot {
  const points=[{x:17,y:16},{x:10,y:20},{x:16,y:20}];
  return {...roster,layout:blocked?wall:clear,firstPlayer:1,active:1,round:2,phase:3,
    scores:{1:{cp,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},
    models:roster.models!.map((m,i)=>({...m,position:points[i]}))};
}
function route(state: Snapshot, i: number) {
  const models=state.models! as Positioned[];
  return verifiedChargeRoute(state,[models[i]],['2-0'],new Map([['2-0',[models[2]]]]));
}
function charge(state: Snapshot, i: number): Snapshot {
  const m=state.models![i], target=state.models![2];
  const rolled=withRecordedMatchRandom([6,6],()=>applyAction(state,[],1,{
    type:'rollCharge',id:m.id,targets:[target.id],
  },[state.layout!]).state);
  assert.ok(chargeFor(rolled,m.id));
  assert.equal(!!chargeFor(rolled,m.id)?.failed,false);
  const move=candidates({state:rolled,turnStart:state,actor:1,layouts:[state.layout!]}).find(d=>
    d.action.type==='reformUnit'&&d.action.id===m.id);
  assert.ok(move);
  return applyAction(rolled,[],1,move.action,[state.layout!]).state;
}
test('a nearby support unit must still have a same-target route after the lead commits',()=>{
  for(const blocked of [false,true]){
    const start=scenario(blocked);
    assert.ok(route(start,0));
    assert.ok(eligibleChargeTargets(start,1,[start.models![1]]).has('2-0'),'distance alone thinks support is close enough');
    const lead=charge(start,0);
    assert.equal(!!route(lead,1),!blocked);
    if(!blocked){
      const both=charge(lead,1);
      assert.equal(chargeFor(both,lead.models![0].id)?.moved,true);
      assert.equal(chargeFor(both,lead.models![1].id)?.moved,true);
    }else{
      assert.equal(candidates({state:lead,turnStart:start,actor:1,layouts:[wall]}).some(d=>
        d.action.type==='rollCharge'&&d.action.id===lead.models![1].id),false);
      assert.equal(chargeFor(lead,lead.models![0].id)?.moved,true,'profitable solo route remains legal');
    }
  }
});

test('reserving a CP is not proof that Crushing Impact is usable at the actual charge trigger',()=>{
  const execute=(state: Snapshot)=>{
    const id=state.models![0].id;
    return withRecordedMatchRandom(Array(24).fill(1),()=>applyAction(state,[],1,
      {type:'useCrushingImpact',id,target:'2-0'},[state.layout!]).state);
  };
  assert.throws(()=>execute(scenario(false,1)),/Crushing Impact/);
  assert.throws(()=>execute(charge(scenario(false,0),0)),/CP/);
  const staged=charge(scenario(false,1),0);
  assert.equal(execute(staged).scores?.[1]?.cp,0);
});
