import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,type Roster,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[]):Promise<Roster>=>enrichRegisteredRoster(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}));
test('actual Wraith Form crossing survives grouped reformUnit, moveUnit and individual movement, excludes untouched targets',async()=>{
 const own=await card('Canoptek Wraiths','Necrons',row('Canoptek Wraith',3,'Vicious claws'));
 const enemy=await card('Techmarine','Adeptus Astartes',row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'));
 const run=(s:Snapshot,a:any)=>applyAction(s,[],1,a).state;
 let s=run(initial,{type:'setRoster',roster:own});s=applyAction(s,[],2,{type:'setRoster',roster:[...enemy,...enemy]}).state;
 s={...s,round:2,firstPlayer:1,active:1,phase:1,layout:{id:'wraiths',name:'Wraith board',terrain:[],objectives:[]}};
 const ms=s.models!.filter(x=>x.owner===1),ts=s.models!.filter(x=>x.owner===2);
 ms.forEach((x,i)=>{x.position={x:21,y:18+i*2.5};x.angle=0;});ts[0].position={x:25,y:20.5};ts[1].position={x:25,y:35};
 const sky=run(s,{type:'takeToTheSkies',id:ms[0].id,enabled:true});
 const moves=ms.map(x=>({id:x.id,position:{x:29,y:x.position!.y}}));
 for(const type of ['reformUnit','moveUnit','individual']){
  let moved=structuredClone(sky);
  if(type==='individual'){for(const m of moves)moved=run(moved,{type:'placeModel',...m});moved=run(moved,{type:'checkUnit',id:ms[0].id});}
  else moved=run(moved,type==='reformUnit'?{type,id:ms[0].id,moves}:{type,id:ms[0].id,position:moves[0].position});
  assert.deepEqual(moved.moveImpacts,[{owner:1,source:ms[0].id,rule:'Wraith Form',targets:['2-0']}]);
  assert.throws(()=>run(moved,{type:'resolveMoveImpact',target:'2-1'}));
  assert.equal(run(moved,{type:'resolveMoveImpact'}).moveImpacts,undefined);
 }
});
