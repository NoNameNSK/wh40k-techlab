import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,layout,missionPack,objectiveControlForState,objectiveMissionActions,type Command,type ModelProfile,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {candidates,decisionHistory,primaryScoringOption} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {awardMissionsAtTransition} from '../apps/server/mission-scoring.ts';
import {withMissionScoring} from '../apps/server/mission-scoring-hook.ts';

const board=layout.parse({id:'vital-link', name:'Vital Link settlement',terrain:[],objectives:[
 {name:'Домашняя цель защитника 1',marker:{x:20,y:40}},
 {name:'Центральная цель 2',marker:{x:28,y:25}},
 {name:'Домашняя цель атакующего 3',marker:{x:40,y:6}},
]});
const pack=missionPack.parse({name:'Vital Link test',dispositions:['Priority Assets','Purge the Foe'],
 primary:{'Priority Assets':{'Priority Assets':'Inescapable Dominion','Purge the Foe':'Vital Link'}, 'Purge the Foe':{'Priority Assets':"Destroyer’s Wrath",'Purge the Foe':'Punishment'}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'beacon',name:'Beacon'}]});
const footprint = {shape:'round',diameter:25.4} as const;
const profile:ModelProfile={name:'Trooper',count:1,movement:6,wounds:1,oc:2,leadership:7,footprint,keywords:['INFANTRY']};
const actor=1 as const, opponent=2 as const;
const apply=(s:Snapshot,seat:1|2,action:Command['action'])=>applyAction(s,[],seat,action,[board],pack).state;
function prepare(rivalOC:number, allyOC=0, runnerOC=2) {
 const one=apply(initial,actor,{type:'setRoster',roster:[
   {name:'Runner',models:[{...profile,oc:runnerOC}]}, {name:'Holder',models:[{...profile,oc:allyOC}]},
 ]});
 const two=apply(one,opponent,{type:'setRoster',roster:[{name:'Opponent',models:[{...profile,oc:rivalOC}]}]});
 const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
 const points=[{x:26,y:25},{x:28,y:27},{x:30,y:25}];
 return {...two,layout:board,firstPlayer:actor,active:actor,phase:2,round:2,setup:{sideWinner:actor,defender:actor,ready:[]},
  models:two.models!.map((m,i)=>({...m,position:points[i]})),missions:{pack,queued:[],players:{
   1:{...common,primary:'Vital Link'},2:{...common,primary:'Destroyer’s Wrath'},
  }}} satisfies Snapshot;
}
function start(s:Snapshot) {
 return apply(s,actor,{type:'beginObjectiveMissionAction',unit:'1-0',objective:1});
}
function finish(s:Snapshot) {
 return apply({...s,phase:4,pending:{type:'transition',approvals:[1],reaction:null}},opponent,{type:'approve'});
}
for(const [rival,expected] of [[4,2],[2,null],[1,1]] as const) {
 test(`Vital Link starts while in range; finish only with friendly control (rival OC ${rival})`,()=>{
  const opening=prepare(rival);
  assert.equal(objectiveControlForState(opening)[1].controller,expected);
  const started=start(opening);
  assert.equal(started.primaryObjectiveActions?.length,1);
  const after=finish(started);
  assert.equal(after.primaryObjectiveActions?.[0]?.completed,expected===actor);
  assert.equal(after.missionObjectiveTokens?.length??0,Number(expected===actor));
 });
}
test('a lost objective never leaves a link token to score after recapture',()=>{
 const lost=finish(start(prepare(4)));
 const regained={...lost,phase:4,active:actor,round:3,scoringByRound:undefined,
  pending:{type:'transition' as const,approvals:[actor],reaction:null,endTurn:true as const},
  models:lost.models?.map(m=>m.owner===opponent?{...m,position:{x:48,y:27}}:m)};
 assert.equal(objectiveControlForState(regained)[1].controller,actor);
 const primary=primaryScoringOption(regained,actor,regained,decisionHistory([],regained,actor));
 assert.equal(primary?.value,2);
});

test('an eligible runner can finish Vital Link with a stronger allied holder, but must contribute',()=>{
 const supporting=start(prepare(3,8));
 const together=finish(supporting);
 assert.equal(together.primaryObjectiveActions?.[0].completed,true);
 assert.equal(together.missionObjectiveTokens?.[0].kind,'link');
 const noContribution=finish(start(prepare(3,8,0)));
 assert.equal(objectiveControlForState(noContribution)[1].controller,actor);
 assert.equal(noContribution.primaryObjectiveActions?.[0].completed,false);
 assert.equal(noContribution.missionObjectiveTokens?.length??0,0);
});


test('the contributor preference changes a legal but non-scoring AI assignment',()=>{
 const original=prepare(3,8,0);
 const opening={...original,models:original.models?.map(model=>model.unit==='Holder'?
   {...model,position:{x:26.5,y:26.4}}:model)};
 assert.equal(objectiveMissionActions(opening,actor).length,2);
 const pick=(missionActorContribution:boolean)=>candidates({
   state:opening,turnStart:opening,actor,layouts:[board],missions:pack,
   ...decisionHistory([],opening,actor),automaticMissionScoring:true,profile:'territory',
   tacticalPolicy:{...activeTacticalPolicy,vitalLinkTeam:false,missionActorOpportunity:false,missionActorContribution},
 }).find(({action})=>action.type==='beginObjectiveMissionAction')?.action;
 const control=pick(false), candidate=pick(true);
 assert.deepEqual(control,{type:'beginObjectiveMissionAction',unit:'1-0',objective:1});
 assert.deepEqual(candidate,{type:'beginObjectiveMissionAction',unit:'1-1',objective:1});
 const base=finish(apply(opening,actor,control!)), experiment=finish(apply(opening,actor,candidate!));
 assert.equal(base.primaryObjectiveActions?.[0].completed,false);
 assert.equal(experiment.primaryObjectiveActions?.[0].completed,true);
 assert.deepEqual(experiment.missionObjectiveTokens?.map(row=>row.objective),[1]);
});

for (const kind of ['resolveReanimation','useNanoscarabProjector'] as const) {
 test(kind+' awards Command primary exactly once when the last reanimation option is resolved',()=>{
  const original=prepare(1);
  const state:Snapshot={...original,phase:0,reanimation:{owner:actor,commandEnd:true,queue:[
    {unit:'1-0',remaining:1,...(kind==='useNanoscarabProjector'?{projectors:['1-1-0-0']}: {})},
  ]}};
  const receipts:string[]=[];
  const out=withMissionScoring((current,timing)=>{
    receipts.push(timing);
    return awardMissionsAtTransition(current,timing,[]).map(row=>row.source);
  },()=>apply(state,actor,{type:kind,unit:'1-0'}));
  assert.deepEqual(receipts,['command']);
  assert.equal(out.phase,1);
  assert.equal(out.reanimation,undefined);
  assert.equal(out.scores?.[actor]?.primary,8);
 });
}
test('reanimation outside Command never injects primary scoring',()=>{
 const state:Snapshot={...prepare(1),reanimation:{owner:actor,commandEnd:false,queue:[{unit:'1-0',remaining:1}]}};
 const out=withMissionScoring(()=>{assert.fail('non-Command reanimation must not score');},()=>apply(state,actor,{type:'resolveReanimation',unit:'1-0'}));
 assert.equal(out.phase,2);
});
