import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,layout,missionPack,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';
import {candidates} from '../apps/server/ai-policy.ts';
const board=layout.parse({id:'necron-reroll',name:'Necron audit',terrain:[],objectives:[]});
const pack=missionPack.parse({name:'Audit',dispositions:['A','B'],primary:{A:{A:'Vital Link',B:'Vital Link'},B:{A:'Vital Link',B:'Vital Link'}},secondary:[{id:'cleanse',name:'Cleanse'},{id:'beacon',name:'Beacon'}]});
const profile=async()=> (await prepareRoster({armyData:{w:{name:'Necron Warriors',factionKeywords:['Necrons'],models:{models:{x:{name:'Necron Warrior',number:10,weapons:[{name:'Gauss flayer',number:1},{name:'Close combat weapon',number:1}]}}}}}}))[0];
for(const m of [{dead:5,expected:true},{dead:3,expected:false}] as const)test('Their Number is Legion AI chooses useful wounds cap '+m.dead,async()=>{
 const setup=applyAction(initial,[],1,{type:'setRoster',roster:[await profile()],armyFaction:'Necrons'},[board],pack).state;
 const models=setup.models!.map((x,i)=>({...x,wounds:i<m.dead?0:x.maxWounds,position:i<m.dead?null:{x:15+(i%3)*1.7,y:20+Math.floor(i/3)*1.7}}));
 const state:Snapshot={...setup,models,layout:board,active:2,firstPlayer:2,round:2,phase:2,pending:null,
   reanimation:{owner:1,commandEnd:false,queue:[{unit:'1-0',remaining:3,reroll:{sides:3,base:1,bonus:2}}]}};
 const frame={state,turnStart:state,layouts:[board],missions:pack};
 assert.deepEqual(candidates({...frame,actor:2}),[]);
 const [choice]=candidates({...frame,actor:1});
 assert.deepEqual(choice.action,{type:'resolveReanimation',unit:'1-0',reroll:m.expected});
});
test('Protocol of the Undying Legions is a reaction in opponent Shooting, not an opening permission',async()=>{
 const setup=applyAction(initial,[],1,{type:'setRoster',roster:[await profile()],armyFaction:'Necrons',detachments:['Awakened Dynasty']},[board],pack).state;
 const models=setup.models!.map((x,i)=>({...x,wounds:i===0?0:x.maxWounds,position:i===0?null:{x:15+(i%3)*1.7,y:20+Math.floor(i/3)*1.7}}));
 const state:Snapshot={...setup,models,layout:board,active:2,firstPlayer:2,round:2,phase:2,pending:null,scores:{1:{primary:0,secondary:0,cp:1},2:{primary:0,secondary:0,cp:0}},rosterStratagemEffects:{'Protocol of the Undying Legions trigger:1-0':'2:2:2'}};
 const {rosterStratagemTargets}=await import('@techlab/protocol');
 assert.ok(rosterStratagemTargets(state,1,'Protocol of the Undying Legions').some(t=>t.unit==='1-0'));
 assert.equal(rosterStratagemTargets({...state,rosterStratagemEffects:{}},1,'Protocol of the Undying Legions').length,0);
 assert.equal(rosterStratagemTargets({...state,active:1},1,'Protocol of the Undying Legions').length,0);
 assert.equal(rosterStratagemTargets(state,2,'Protocol of the Undying Legions').length,0);
});
