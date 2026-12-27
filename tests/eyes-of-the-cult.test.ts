import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, snapshot, touchesZone, fitsZone, rosterStratagemTargets, increasedDetectionRange, visibleToShooter, baseDistance, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

test('Eyes of the Cult accepts a unit within either terrain area without requiring every model wholly inside',async()=>{
 const card=async(name:string,faction:string,model:string,count:number,weapons:string[]) =>
   (await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{0:{name:model,number:count,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
 const gsc='Genestealer Cults',am='Astra Militarum',rule='Eyes of the Cult';
 const [neo,ridge,cad]=await Promise.all([
   card('Neophyte Hybrids',gsc,'Neophyte Hybrid',10,['Hybrid firearm','Autopistol','Close combat weapon']),
   card('Achilles Ridgerunners',gsc,'Achilles Ridgerunner',1,['Heavy mining laser','Twin heavy stubber']),
   card('Cadian Shock Troops',am,'Shock Trooper',10,['Lasgun','Close combat weapon'])
 ]);
 const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 const areas=[rect(30,14,10,10),rect(30,25,10,9)];
 for(const mode of ['partial','tangent','outside','both'] as const){
   let state=applyAction(initial,[],1,{type:'setRoster',roster:[neo,ridge],armyFaction:gsc,detachments:['Xenocult Masses']}).state;
   state=applyAction(state,[],2,{type:'setRoster',roster:[cad,cad],armyFaction:am,detachments:[]}).state;
   const [a,b]=state.models!,shooter=state.models!.find(m=>m.id.startsWith('1-1-'))!,target=state.models!.find(m=>m.id.startsWith('2-0-'))!,other=state.models!.find(m=>m.id.startsWith('2-1-'))!;
   for(const m of state.models!){m.angle=0;if(![a,b,shooter,target,other].includes(m)){m.position=null;m.wounds=0;}}
   a.position={x:mode==='partial'?29.9:mode==='both'?31:30-a.width/50.8-(mode==='outside'?.05:0),y:mode==='both'?23.7:16};
   b.position=mode==='both'?{x:31,y:25.3}:{x:a.position.x-1.45,y:16};
   shooter.position={x:13,y:21};target.position={x:35,y:21};other.position={x:35,y:29};
   const form={reserves:[],deepStrike:[],passengers:[]};
   state={...state,round:2,active:1,firstPlayer:1,phase:2,phaseOpening:'2:1:2',scores:{1:{cp:2,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},setup:{defender:1,sideWinner:1,ready:[1,2],formations:{1:form,2:form}},layout:{id:'test',name:'Board',terrainAreas:areas,terrain:[{name:'Light 1',category:'light',height:1,polygon:rect(38.5,22.5,1,1),platforms:[]},{name:'Light 2',category:'light',height:1,polygon:rect(38.5,32,1,1),platforms:[]}],objectives:[]}};
   assert.ok(baseDistance(shooter,target)>15&&baseDistance(shooter,target)<21);
   assert.equal(fitsZone(a,a.position,0,areas[0]),false);
   assert.equal(touchesZone(a,a.position,0,areas[0]),mode!=='outside');
   assert.equal(visibleToShooter(state,shooter,target),false);
   const options=rosterStratagemTargets(state,1,rule);
   const pay={type:'useRosterStratagem' as const,rule,units:['1-0'],terrainTarget:0};
   if(mode==='outside'){assert.equal(options.length,0);assert.throws(()=>applyAction(state,[],1,pay),/Eyes of the Cult/);continue;}
   assert.deepEqual(options[0].terrainTargets,mode==='both'?[0,1]:[0]);
   const paid=snapshot.parse(applyAction(state,[],1,pay).state);
   assert.equal(paid.scores?.[1]?.cp,1);
   assert.equal(increasedDetectionRange(paid,1,target),6);
   assert.equal(increasedDetectionRange(paid,1,other),0);
   assert.equal(visibleToShooter(paid,shooter,target),true);
   assert.equal(increasedDetectionRange({...paid,phase:3},1,target),0);
   assert.equal(increasedDetectionRange({...paid,round:3,phase:2},1,target),0);
   assert.throws(()=>applyAction(paid,[],1,pay),/Eyes of the Cult/);
   if(mode==='both'){const selected=snapshot.parse(applyAction(state,[],1,{...pay,terrainTarget:1}).state);assert.equal(increasedDetectionRange(selected,1,target),0);assert.equal(increasedDetectionRange(selected,1,other),6);}
 }
});
