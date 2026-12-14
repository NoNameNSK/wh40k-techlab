import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { deploymentOptions } from '../apps/server/ai-deployment.ts';
import { applyAction } from '../apps/server/match.ts';

const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const board=layout.parse({id:'planned-placement',name:'Planned placement',terrain:[],zones:{
  defender:rect(0,32,60,12),attacker:rect(0,0,60,12)
},objectives:[
  {name:'Домашняя цель защитника',marker:{x:20,y:38}},
  {name:'Домашняя цель атакующего',marker:{x:35,y:6}},
]});
const model: ModelProfile={name:'Candidate',count:1,movement:6,wounds:2,oc:1,keywords:['INFANTRY'],footprint:{shape:'round',diameter:32},toughness:4,save:4,leadership:7};
test('an unsupported deployment assignment cannot prevent a legal setup',()=>{
  const action={type:'setRoster' as const,roster:[{name:model.name,models:[model]}]};
  const one=applyAction(initial,[],1,action).state;
  const two=applyAction(one,[],2,action).state;
  const formation={reserves:[],passengers:[]};
  const state:Snapshot={...two,layout:board,setup:{sideWinner:1,defender:1,ready:[], formations:{1:formation,2:formation},
    deployment:{next:1,completed:[],skip:[]}}};
  const possible=deploymentOptions(state,1,false,0,new Map([['1-0',{home:true,objective:0}]]));
  assert.ok(possible.length>0);
  assert.ok(possible.every(option=>!option.reason.includes('задача расстановки недоступна')));
  const impossible=deploymentOptions(state,1,false,0,new Map([['1-0',{home:true,objective:1}]]));
  assert.ok(impossible.length>0);
  assert.ok(impossible.every(option=>option.reason.includes('задача расстановки недоступна')));
  assert.ok(applyAction(state,[],1,impossible[0].action,[board]).state.models?.[0]?.position);
});
