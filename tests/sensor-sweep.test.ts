import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initial,layout,missionPack,objectiveMissionActions,sensorMarkerSetupOptions,sensorSweepRemovalOptions,sensorRelicSecured,type Snapshot,type Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {awardMissionsAtTransition} from '../apps/server/mission-scoring.ts';
import {endOfBattlePrimaryOption,candidates} from '../apps/server/ai-policy.ts';
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
const board=layout.parse({id:'sensor-test',name:'Sensor test',terrain:[],terrainAreas:[rect(3,3,4,4),rect(10,3,4,4),rect(14,3,4,4),rect(25,3,4,4)],zones:{defender:rect(0,0,12,44),attacker:rect(48,0,12,44)},objectives:[{name:'Центральная цель 1',marker:{x:30,y:22}}]});
const pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
const player=(n:Seat)=>({primary:n===1?'Locate and Deny':'Extract Relic',mode:'fixed' as const,active:[],spent:[],earned:{},drawn:[],replaced:false,lastDraw:2+n});
const base:Snapshot={...initial,firstPlayer:1,active:1,layout:board,setup:{defender:1,ready:[1,2],sideWinner:1},missions:{pack,queued:[],players:{1:player(1),2:player(2)}}};
const mini={name:'Test unit',models:[{name:'Infantry',count:1,movement:6,wounds:2,oc:2,keywords:['Infantry'],footprint:{shape:'round' as const,diameter:32}}]};
function state(){
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[mini,mini]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[mini]}).state;
 return {...s,...base,models:s.models!.map((m,i)=>({...m,position:[{x:30,y:22},{x:16,y:5},{x:53,y:32}][i]})),armies:s.armies,sensorOperationMarkers:[{owner:1 as const,area:2},{owner:1 as const,area:3}]};
}
test('Locate and Deny requires every available area when fewer than five lie outside deployment',()=>{
 const s={...base,preBattle:{next:1 as const,passes:0}};
 assert.deepEqual(sensorMarkerSetupOptions(s,1),{areas:[2,3],count:2});
 assert.throws(()=>applyAction(s,[],1,{type:'passPreBattle'}),/Locate and Deny/);
 assert.throws(()=>applyAction(s,[],1,{type:'chooseSensorOperationMarkers',areas:[1,2]}),/Locate and Deny/);
 const after=applyAction(s,[],1,{type:'chooseSensorOperationMarkers',areas:[2,3]}).state;
 assert.deepEqual(after.sensorOperationMarkers,[{owner:1,area:2},{owner:1,area:3}]);
 assert.equal(sensorMarkerSetupOptions(after,1),undefined);
});
test('Sensor Sweep shares the last-marker condition but scores completion only for Extract Relic',()=>{
 let s={...state(),phase:2,round:1,phaseOpening:'1:1:2'};
 const choice=objectiveMissionActions(s,1)[0];assert.ok(choice);
 assert.ok(candidates({state:s,actor:1,turnStart:s,layouts:[board]}).some(x=>x.action.type==='beginObjectiveMissionAction'));
 s=applyAction(s,[],1,{type:'beginObjectiveMissionAction',unit:choice.unit,objective:choice.objective}).state as typeof s;
 assert.deepEqual(objectiveMissionActions(s,1),[]);
 const end:Snapshot={...s,phase:4,pending:{type:'transition',approvals:[],reaction:null,endTurn:true}};
 assert.equal(sensorSweepRemovalOptions(end,1).length,2);
 const selected=applyAction(end,[],1,{type:'resolveSensorSweep',owner:1,area:3}).state;
 assert.equal(sensorSweepRemovalOptions(selected,1).length,0);
 assert.equal(selected.sensorOperationMarkers?.length,2);
 const completed:Snapshot={...selected,sensorOperationMarkers:[{owner:1,area:2}],primaryObjectiveActions:selected.primaryObjectiveActions?.map(a=>({...a,completed:true}))};
 assert.equal(sensorRelicSecured(completed,1),true);
 assert.equal(sensorRelicSecured(completed,2),false);
 assert.equal(endOfBattlePrimaryOption(completed,1)?.points,5);
 assert.equal(awardMissionsAtTransition(completed,'turn',[],s).filter(a=>a.category==='primary').reduce((n,a)=>n+a.delta,0),4);
});
