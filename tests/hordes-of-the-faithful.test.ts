import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, snapshot, reanimationTargets, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates } from '../apps/server/ai-policy.ts';

const bodyguard: ModelProfile = {name:'Neophyte Hybrid', count:10, movement:6,wounds:1,oc:2,save:5,toughness:3,leadership:7,
  footprint:{shape:'round',diameter:25},keywords:['GENESTEALER CULTS','NEOPHYTE HYBRIDS','INFANTRY','BATTLELINE']};
const primus:ModelProfile={...bodyguard,name:'Primus',count:1,wounds:4,keywords:['GENESTEALER CULTS','PRIMUS','CHARACTER','INFANTRY'],footprint:{shape:'round',diameter:32}};
const foe:ModelProfile={...bodyguard,name:'Guard',count:1,keywords:['ASTRA MILITARUM','INFANTRY']};
function state(mode:'normal'|'attached'|'leader-only'|'outside'|'other-detachment' = 'normal') {
  let s=applyAction(initial,[],1,{type:'setRoster', armyFaction:'Genestealer Cults',detachments:[mode==='other-detachment'?'Host of Ascension':'Xenocult Masses'],
    roster:[{name:'Neophyte Hybrids',models:[bodyguard]},...(mode==='attached'||mode==='leader-only'?[{name:'Primus',attachedTo:0,models:[primus]}]:[])]}).state;
  s=applyAction(s,[],2,{type:'setRoster',roster:[{name:'Guard',models:[foe]}]}).state;
  const models=s.models!;
  for(const m of models){m.position=null;m.wounds=0;}
  const group=models.filter(m=>m.owner===1&&m.name==='Neophyte Hybrid');
  if(mode!=='leader-only')group.slice(0,3).forEach((m,i)=>{m.position={x:(mode==='outside'?20:31)+i*1.35,y:16};m.wounds=1;});
  const leader=models.find(m=>m.name==='Primus');if(leader){leader.position={x:31,y:17.5};leader.wounds=mode==='attached'?2:4;}
  const enemy=models.find(m=>m.owner===2)!;enemy.position={x:52,y:36};enemy.wounds=1;
  const terrainArea=[{x:30,y:14},{x:43,y:14},{x:43,y:31},{x:30,y:31}];
  return {...s,firstPlayer:2,active:2,round:2,phase:4,layout:layout.parse({id:'hordes',name:'Hordes',terrain:[],terrainAreas:[terrainArea],objectives:[]}),
    pending:{type:'transition',approvals:[2],reaction:null,endTurn:true}} as Snapshot;
}
test('Hordes of the Faithful returns up to 3 models in Command and bot resolves the queue',()=>{
  let s=applyAction(state(),[],1,{type:'approve'}).state;
  assert.equal(s.active,1);assert.equal(s.phase,0);
  assert.deepEqual(s.reanimation?.queue,[{unit:'1-0',remaining:3,rule:'Hordes of the Faithful'}]);
  assert.equal(snapshot.safeParse(s).success,true);
  assert.equal(reanimationTargets(s,'1-0').size,7);
  for(let n=0;n<3;n++){
    const d=candidates({state:s,actor:1} as Parameters<typeof candidates>[0]).find(d=>d.action.type==='resolveReanimation')!;
    assert.ok(d);assert.equal(d.action.type,'resolveReanimation');assert.ok(d.action.target);
    s=applyAction(s,[],1,d.action).state;
  }
  assert.equal(s.models!.filter(m=>m.owner===1&&m.wounds>0).length,6);
  assert.equal(s.reanimation,undefined);
});
test('Hordes heals attached living wounds first but cannot resurrect a destroyed bodyguard unit',()=>{
  const attached=applyAction(state('attached'),[],1,{type:'approve'}).state;
  assert.equal(attached.models!.find(m=>m.name==='Primus')!.wounds,4);
  assert.equal(attached.reanimation?.queue[0].remaining,1);
  for(const mode of ['leader-only','outside','other-detachment'] as const)
    assert.equal(applyAction(state(mode),[],1,{type:'approve'}).state.reanimation,undefined,mode);
});
