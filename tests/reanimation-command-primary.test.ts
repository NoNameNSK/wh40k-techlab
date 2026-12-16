import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,layout,missionPack,type Command,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {candidates} from '../apps/server/ai-policy.ts';
import {awardMissionsAtTransition} from '../apps/server/mission-scoring.ts';
import {withMissionScoring} from '../apps/server/mission-scoring-hook.ts';

const board=layout.parse({id:'command-primary',name:'Command primary',terrain:[],objectives:[
 {name:'Домашняя цель защитника 1',marker:{x:12,y:14}},
 {name:'Центральная цель 2',marker:{x:30,y:26}},
 {name:'Домашняя цель атакующего 3',marker:{x:48,y:37}},
]});
const pack=missionPack.parse({name:'Command primary',dispositions:['A','B'],primary:{A:{A:'Vital Link',B:'Vital Link'},B:{A:'Vital Link',B:'Vital Link'}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'beacon',name:'Beacon'}]});
const roster:Command['action']={type:'setRoster',roster:[{name:'Holder',models:[{
 name:'Holder',count:1,wounds:1,oc:2,leadership:6,movement:6,footprint:{shape:'round',diameter:25.4},keywords:['INFANTRY'],
}]}]};
const apply=(state:Snapshot,action:Command['action'])=>applyAction(state,[],1,action,[board],pack).state;
function fixture(commandEnd:boolean,projector:boolean):Snapshot {
 const setup=apply(initial,roster);
 const seat={mode:'tactical' as const,primary:'Vital Link',active:[],spent:[],earned:{},replaced:false};
 return {...setup,phase:commandEnd?0:2,round:2,active:1,firstPlayer:1,pending:null,layout:board,
  models:setup.models?.map(model=>({...model,position:{x:30,y:26}})),
  missions:{pack,queued:[],players:{1:seat,2:seat}},
  reanimation:{owner:1,commandEnd,queue:[{unit:'1-0',remaining:1,...(projector?{projectors:['1-2-0-0']}: {})}]},
 };
}
test('AI resolves command reanimation before moving into the next phase',()=>{
 const state=fixture(true,false);
 const frame={state,turnStart:state,layouts:[board],missions:pack};
 assert.deepEqual(candidates({...frame,actor:2}),[]);
 const [decision]=candidates({...frame,actor:1});
 assert.equal(decision.action.type,'resolveReanimation');
 const next=apply(state,decision.action);
 assert.equal(next.reanimation,undefined);
 assert.equal(next.phase,1);
});
for(const kind of ['resolveReanimation','useNanoscarabProjector'] as const) test(kind+' settles the same Command scoring window once',()=>{
 const seen:string[]=[];
 const result=withMissionScoring((state,timing)=>{
  seen.push(timing);assert.equal(state.phase,0);assert.equal(state.reanimation,undefined);
  return awardMissionsAtTransition(state,timing,[]).map(award=>award.source);
 },()=>apply(fixture(true,kind==='useNanoscarabProjector'),{type:kind,unit:'1-0'}));
 assert.deepEqual(seen,['command']);assert.equal(result.phase,1);assert.equal(result.scores?.[1]?.primary,8);
});
test('an ordinary reanimation does not score primary',()=>{
 const result=withMissionScoring(()=>{assert.fail('not a Command exit');},()=>apply(fixture(false,false),{type:'resolveReanimation',unit:'1-0'}));
 assert.equal(result.phase,2);assert.equal(result.scores?.[1]?.primary??0,0);
});
