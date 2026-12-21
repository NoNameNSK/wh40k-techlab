import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,objectiveControlForState,objectiveStratagemTargets,type Command,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';

const use=(s:Snapshot,seat:1|2,a:Command['action'])=>applyAction(s,[],seat,a).state;
test('No Retreat! uses established marker control, not a current OC lead or terrain objective',async()=>{
  const row=(name:string,number:number,...ws:string[])=>({name,number,weapons:ws.map(name=>({name,number:1}))});
  const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,
    models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
  const krieg=await card('Death Korps of Krieg',row('Death Korps Watchmaster',1,'Laspistol','Chainsword'),row('Death Korps Trooper',9,'Lasgun','Close combat weapon'));
  const ready=use(initial,1,{type:'setRoster',roster:[krieg]});
  const state:Snapshot={...ready,round:2,firstPlayer:1,active:1,phase:0,armyFactions:{1:'Astra Militarum'},
    rosterDetachments:{1:['Grizzled Company']}, guardOrders:{'1-0':['Duty and Honour!']}, scores:{1:{cp:2,primary:0,secondary:0}},
    models:ready.models!.map((m,i)=>({...m,position:{x:20+(i%5)*1.2,y:20+Math.floor(i/5)*1.2}})),
    layout:{id:'no-retreat',name:'No Retreat',terrain:[],objectives:[{name:'Marker',marker:{x:20,y:20}},
      {name:'Area',area:[{x:17,y:18},{x:27,y:18},{x:27,y:24},{x:17,y:24}]}]},
    objectiveState:[{controller:null},{controller:1}]};
  const rule='No Retreat!', unit='1-0';
  const act=(s:Snapshot,objective:number)=>use(s,1,{type:'useObjectiveStratagem',rule,unit,objective});
  assert.equal(objectiveControlForState(state,false)[0].controller,1);
  assert.deepEqual(objectiveStratagemTargets(state,1,rule),[]);
  assert.throws(()=>act(state,0),/No Retreat!/);
  assert.throws(()=>act(state,1),/No Retreat!/);
  const ours:Snapshot={...state,objectiveState:[{controller:1},{controller:1}]};
  const paid=act(ours,0);
  assert.equal(paid.scores?.[1]?.cp,1);
  assert.deepEqual(paid.objectiveState?.[0],{controller:1,secured:1,securedControl:undefined,securedEffect:undefined});
  assert.equal(paid.objectiveState?.[1].secured,undefined);
  assert.throws(()=>act(paid,0),/No Retreat!/);
});
