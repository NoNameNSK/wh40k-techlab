import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { buildRosterTurnPlan, executionRosterKey, strategicRosterKey } from '../apps/server/ai-roster-plan.ts';
import { understandRoster } from '../apps/server/ai-roster-understanding.ts';
import { activeTacticalPolicy } from "../apps/server/ai-tactical-policy.ts";
import { applyAction } from '../apps/server/match.ts';

const board = layout.parse({id:'strategy-fixture',name:'Strategy fixture',terrain:[],objectives:[
  {name:'Центральная цель 1',marker:{x:30,y:22}},
  {name:'Цель расширения 2',marker:{x:48,y:24}},
]});
const piece: ModelProfile = {name:'Test model',count:1,movement:8,oc:2,wounds:10,save:3,toughness:5,leadership:7,
  footprint:{shape:'round',diameter:32},keywords:['TYRANIDS','MONSTER']};
const weapon={name:'Test profile',count:1,attacks:7,damage:2,strength:7,ap:-2,hit:3,keywords:[]};
function field(): Snapshot {
  const roster = applyAction(initial,[],1,{type:'setRoster',roster:[
    {name:'Runner',points:60,models:[{...piece,keywords:['TYRANIDS','INFANTRY']}]},
    {name:'Haruspex',points:125,models:[{...piece,weapons:[{...weapon,range:null}]}]},
    {name:'Psychophage',points:110,models:[{...piece,rules:['Bio-stimulus'],weapons:[{...weapon,range:18}]}]},
  ]}).state;
  return {...roster,layout:board,firstPlayer:1,active:1,phase:1,round:2,
    models:roster.models!.map((m,i)=>({...m,position:{x:18,y:18+i*4}}))};
}
test('strategic lanes link the ranged enabler to its melee partner, not to the mission runner', async () => {
  const state=field();
  const roster=await understandRoster(state,1);
  const baseline=buildRosterTurnPlan(state,roster);
  const candidate=buildRosterTurnPlan(state,roster,undefined,undefined,true);
  const [runner,lead,escort]=candidate.units;
  assert.equal(runner.role,'mission');
  assert.equal(lead.partner,escort.unit);
  assert.equal(escort.partner,lead.unit);
  assert.equal(lead.link,'bio-stimulus');
  assert.equal(escort.link,'bio-stimulus');
  assert.equal(lead.now.objective,escort.now.objective);
  assert.equal(baseline.units[1].link,undefined);
  const lost={...state,models:state.models!.map(m=>m.id.startsWith(escort.unit+'-')?{...m,wounds:0}:m)};
  assert.notEqual(strategicRosterKey(lost,1),strategicRosterKey(state,1));
  assert.equal(buildRosterTurnPlan(lost,roster,candidate,undefined,true).units[1].partner,undefined);
});
test('strategic cache does not replan for any positional nudge, but notices a new CP budget',()=>{
  const state=field();
  assert.equal(strategicRosterKey(state,1),strategicRosterKey({...state,models:state.models!.map(m=>
    ({...m,position:{x:25,y:25}}))},1));
  assert.notEqual(strategicRosterKey(state,1),strategicRosterKey({...state,scores:{1:{primary:0,secondary:0,cp:1}}},1));
});

test('default execution plan prefers a runner able to reach this turn and replaces a Battle-shocked runner', async () => {
  const base=field();
  const models=base.models!.map((m,i)=>({...m,position:{x:[4,27,10][i],y:22}}));
  const state={...base,models};
  const roster=await understandRoster(state,1);
  const baseline=buildRosterTurnPlan(state,roster);
  const revised=buildRosterTurnPlan(state,roster,undefined,undefined,false,activeTacticalPolicy.executionPlanning);
  assert.equal(activeTacticalPolicy.executionPlanning,true);
  assert.equal(baseline.units.find(unit=>unit.role==='mission')?.name,'Runner');
  assert.equal(revised.units.find(unit=>unit.role==='mission' && unit.now.objective===0)?.name,'Haruspex');
  const shocked={...state,models:models.map((m,i)=>i===1?{...m,battleShocked:true}:m)};
  assert.notEqual(executionRosterKey(shocked,1),executionRosterKey(state,1));
  assert.notEqual(buildRosterTurnPlan(shocked,roster,revised,undefined,false,true).units[1].role,'mission');
});
