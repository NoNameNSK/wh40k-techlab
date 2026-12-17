import { test } from 'node:test';
import assert from 'node:assert/strict';
import { initial, layout, missionPack, type MatchEvent, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy as stock } from '../apps/server/ai-tactical-policy.ts';
import { neutralShot, orderShots, shotMenu } from '../apps/server/ai-shooting-policy.ts';
import { changeSchema } from '../apps/server/ai-package.ts';
import { tournamentBlock } from '../scripts/training/coordinator.ts';
import type { Plan } from '../scripts/training/cycle.ts';
import { transferScenario } from '../scripts/ai-transfer.ts';
import { digest } from '../scripts/training/journal.ts';
import { fitShots } from '../scripts/training/shot-optimizer.ts';
import { groups, learn, policyVariant, simulate, visibleFrame, type Trace } from '../scripts/training/learning.ts';

const weak=policyVariant(stock,'shootingWeights',{...neutralShot,value:-2});

function scene(index:number,held=false):Trace {
  const primary=held?'Death Trap':'Vital Link';
  const board=layout.parse({id:'range-'+index,name:'Range',terrain:[],objectives:[
    {name:'Home',marker:{x:9,y:20}}, {name:'Center',marker:{x:29,y:20}}, {name:'Far',marker:{x:51,y:20}},
  ]});
  const pack=missionPack.parse({name:'Practice',dispositions:['A','B'],
    primary:{A:{A:primary,B:primary},B:{A:primary,B:primary}},
    secondary:[{id:'centre-ground',name:'Centre Ground'},{id:'cleanse',name:'Cleanse'}],
    scoring:{primaryMax:45,primaryPerRound:15,secondaryMax:45}});
  const player=()=>({mode:'tactical' as const,disposition:'A',primary,active:[],spent:[],earned:{},replaced:false});
  const unit=(name:string,points:number,gun=false)=>({name,points,models:[{
    name,count:1,movement:6,wounds:3,oc:1,save:5,toughness:4,leadership:7,keywords:['INFANTRY'],
    footprint:{shape:'round' as const,diameter:32},weapons:gun?[{
      name:'Test',count:1,range:30,attacks:12,hit:2,strength:8,ap:-4,damage:2,keywords:[],
    }]:[],
  }]});
  let roster=applyAction(initial,[],1,{type:'setRoster',roster:[unit('Shooter',90,true)]},[board],pack).state;
  const expensive=unit('Specialist',held?190:230);
  const cheap=unit('Scout',held?55:40);
  roster=applyAction(roster,[],2,{type:'setRoster',roster:index%2?[cheap,expensive]:[expensive,cheap]},[board],pack).state;
  const state:Snapshot={...roster,layout:board,round:5,firstPlayer:2,active:1,phase:2,pending:null,
    armyFactions:held?{1:'Orks',2:'Necrons'}:{1:'Tyranids',2:'Astra Militarum'},
    setup:{sideWinner:1,defender:1,ready:[],declared:[]},
    missions:{pack,queued:[],players:{1:player(),2:player()}},
    scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
    models:roster.models!.map((model,i)=>({...model,position:i?{x:37,y:i===1?16:24}:{x:17+index/10,y:20}})),
  };
  const version=200+index;
  const events:MatchEvent[]=[{actor:1,after:state,version,voided:false,label:'Start'}];
  const d=candidates({...visibleFrame(state,events,1),tacticalPolicy:weak})[0];
  assert.equal(d?.action.type,'proposeShot');
  const result=applyAction(state,events,1,d.action,[board],pack);
  events.push({actor:1,after:result.state,version:version+1,voided:false,label:result.label});
  const applied:Trace['applied']=[];
  applied[1]=d;
  return {events,applied,hash:digest(JSON.stringify(events)),scenario:transferScenario(state)};
}

test('short episodes recover a deliberately inverted target preference on unseen boards',t=>{
  const train=[1,2,3,4].map(i=>scene(i));
  const validation=[5,6,7,8].map(i=>scene(i,true));
  const fit=learn('shootingWeights',weak,train,validation);
  t.diagnostic(JSON.stringify({train:fit.samples.length,complete:fit.evidence.complete,
    weights:fit.candidate.shootingWeights,results:fit.independent.map(p=>[p.before,p.after])}));
  assert.ok(fit.accepted);
  assert.equal(tournamentBlock({base:weak,group:'shootingWeights'} as Plan,fit),undefined);
  assert.equal(fit.samples.length,4);
  assert.equal(fit.independent.length,4);
  assert.ok(fit.samples.every(p=>p.horizon==='shot'&&p.options.length===2&&p.verdict==='evaluation'));
  assert.ok(fit.independent.every(p=>p.horizon==='turn'&&p.after>p.before));
  for(const p of [...fit.samples,...fit.independent]){
    assert.equal(p.options[0].outcomes.length,3);
    assert.deepEqual(p.options[0].outcomes.map(o=>o.seed),p.options[1].outcomes.map(o=>o.seed));
  }
  for(const trace of validation){
    const event=trace.events[0];
    const frame=visibleFrame(event.after,[event],1);
    const strong=candidates({...frame,tacticalPolicy:fit.candidate})[0];
    assert.notDeepEqual(strong.action,trace.applied[1].action);
    assert.deepEqual(strong.action,candidates({...frame,tacticalPolicy:stock})[0].action);
  }
});

test('unchanged choices, tied rewards and repeated traces cannot enter a tournament',()=>{
  assert.equal(groups[0],'shootingWeights');
  const train=[1,2,3,4].map(i=>scene(i));
  const fit=learn('shootingWeights',stock,train,[]);
  assert.equal(fit.candidate,stock);
  assert.equal(fit.accepted,false);
  assert.equal(learn('shootingWeights',weak,train,train).evidence.complete,false);
  assert.equal(learn('shootingWeights',weak,train,[scene(10)]).evidence.complete,false);
  const neutral=[{aim:neutralShot,reward:2},{aim:{...neutralShot,value:1},reward:2}];
  assert.equal(fitShots([neutral]),neutralShot);
  assert.equal(policyVariant(stock,'shootingWeights',neutralShot),stock);
  assert.throws(()=>changeSchema.parse({group:'shootingWeights',value:{...neutralShot,objective:2.1}}));
  assert.throws(()=>changeSchema.parse({group:'shootingWeights',value:{...neutralShot,extra:0}}));
});

test('shot horizon resolves a volley, preserves its source and cannot skip a pending decision',()=>{
  const trace=scene(1);
  const h=[trace.events[0]], state=h[0].after, original=structuredClone(h);
  const d=trace.applied[1], steps:number[]=[];
  const one=simulate(h,1,d,20,stock,v=>steps.push(v),'shot');
  const turnSteps:number[]=[];
  const turn=simulate(h,1,d,20,stock,v=>turnSteps.push(v),'turn');
  assert.ok(one && turn && one.materialDelta>0);
  assert.ok(steps.length>=2 && turnSteps.length>steps.length);
  assert.deepEqual(simulate(h,1,d,20,stock,undefined,'shot'),one);
  assert.deepEqual(h,original);
  assert.equal(simulate(h,2,d,20,stock,undefined,'shot'),undefined);
  assert.equal(simulate(trace.events,1,d,20,stock,undefined,'shot'),undefined);
  assert.equal(simulate(h,1,{action:{type:'approve'}},20,stock,undefined,'shot'),undefined);
  const choices=candidates({...visibleFrame(state,h,1),tacticalPolicy:stock});
  const stop={action:{type:'approve' as const}};
  assert.equal(shotMenu([stop,...choices]).length,0);
  assert.deepEqual(orderShots([choices[0],stop,choices[1]],weak.shootingWeights),[choices[0],stop,choices[1]]);
  assert.equal(orderShots(choices),choices);
  assert.deepEqual(orderShots(choices,weak.shootingWeights)[0].action,d.action);
});
