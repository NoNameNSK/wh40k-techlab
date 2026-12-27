import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Royal Warden',gun='Relic gauss blaster',melee='Close combat weapon';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Royal Warden registers both mandatory weapons and a singleton, idempotently',async()=>{
 for(const w of [[],[gun],[melee],[gun,melee]]){
   const [r]=await get(row(name,1,...w)),m=r.models[0];assert.deepEqual(m.weapons!.map(w=>w.name),[gun,melee]);
   assert.ok(m.rules!.includes('Adaptive Strategy'));assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,gun)],[row(name,1),row(name,1)],[row('Lokhust Destroyer',1)],[row(name,1,gun,gun)],[row(name,1,melee,melee)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Royal Warden/);
});
import {applyAction} from '../apps/server/match.ts';
import {canShootAfterRetreat,cpTurn,declareChargeIssue,initial,unitActionPermissions,type Snapshot} from '@techlab/protocol';
import {retreatShootingForecast} from '../apps/server/ai-aow-retreat.ts';
test('Royal Warden enables actual attached unit to shoot and charge after retreat, not advance or actions',async()=>{
 const [leader]=await get(row(name,1,gun,melee));
 const [body]=await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name:'Necron Warriors',factionKeywords:['Necrons'],models:{models:{a:row('Necron Warrior',10,'Gauss flayer','Close combat weapon')}}}}}));
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[body,{...leader,attachedTo:0}],armyFaction:'Necrons',detachments:[]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[leader],armyFaction:'Necrons',detachments:[]}).state;
 const state:Snapshot={...s,firstPlayer:1,active:1,phase:3,round:2,models:s.models!.map((m,i)=>({...m,position:{x:m.owner===1?10+(i%2)*1.5:30,y:m.owner===1?10+Math.floor(i/2)*1.5:20}}))};
 const group=state.models!.filter(m=>m.owner===1),src=group.find(m=>m.name===name)!,war=group[0],unit='1-0';
 state.fallBacks={[unit]:{turn:cpTurn(state),mode:'ordered',moved:true}};
 assert.ok(group.every(m=>canShootAfterRetreat(state,m)));
 assert.equal(declareChargeIssue(state,1,group),undefined);assert.equal(unitActionPermissions(state,unit).retreated,false);
 assert.equal(retreatShootingForecast({...state,firstPlayer:2,active:2},unit).canShootAfterRetreat,true);
 const dead={...state,models:state.models!.map(m=>m.id===src.id?{...m,wounds:0,position:null}:m)};
 assert.equal(canShootAfterRetreat(dead,war),false);assert.match(declareChargeIssue(dead,1,group.filter(m=>m.id!==src.id))!,/отступ/);
 const advance={...state,fallBacks:undefined,advances:{[unit]:{turn:cpTurn(state),roll:3}}};
 assert.equal(canShootAfterRetreat(advance,war),false);assert.match(declareChargeIssue(advance,1,group)!,/Advance/);
});
