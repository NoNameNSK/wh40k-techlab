import assert from 'node:assert/strict';
import {test} from 'node:test';
import { initial, layout, timedEnemyMarkOptions, visibleToShooter, type Snapshot } from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
const load=async(name:string,model:string,number:number,weapons:string[],hull=false)=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Necrons'],models:{models:{0:{name:model,number,weapons:weapons.map(name=>({name,number:1})),...(hull?{base:{shape:'hull',w:155,h:160}}:{})}}}}}}));
const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
async function fixture(wall=false){
 const own=await load('Obelisk','Obelisk',1,['Tesla sphere','Armoured bulk'],true),rival=await load('Canoptek Spyders','Canoptek Spyder',1,['Automaton claws']);
 let s=applyAction(initial,[],1,{type:'setRoster',roster:own}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:rival}).state;
 return {...s,round:2,active:2,firstPlayer:1,phase:1,phaseOpening:'2:2:1',
  layout:layout.parse({id:'pulse',name:'Test pulse',terrain:wall?[{name:'Opaque',category:'dense',height:12,polygon:rect(21,8,1,24)}]:[],objectives:[]}),
  models:s.models!.map((m,i)=>({...m,angle:0,position:{x:i===0?15:30,y:20}}))
 } as Snapshot;
}
const mark=(s:Snapshot)=>({type:'markForTimedEffect' as const,id:s.models![0].id,target:'2-0',rule:'Gravitic Pulse',visible:true as const});
test('Gravitic Pulse requires actual geometric visibility including live server action',async()=>{
 const s=await fixture(true);
 assert.equal(visibleToShooter(s,s.models![0],s.models![1]),false);
 assert.equal(timedEnemyMarkOptions(s,1,s.models![0].id).length,0);
 assert.throws(()=>applyAction(s,[],1,mark(s)),/Gravitic Pulse/);
});
test('Gravitic Pulse consumes exactly one D6 per committed group move, and D3 only on success',async()=>{
 const s=await fixture(),m=s.models![1],marked=applyAction(s,[],1,mark(s)).state;
 const action={type:'reformUnit' as const,id:m.id,moves:[{id:m.id,position:{x:29,y:20}}]};
 const safe=withRecordedMatchRandom([3],()=>applyAction(marked,[],2,action),true);
 assert.deepEqual(safe.state.diceStats?.[1]?.d6,{count:1,sum:3});
 assert.equal(safe.state.diceStats?.[1]?.d3,undefined);assert.equal(safe.state.models![1].wounds,m.wounds);
 const damage=withRecordedMatchRandom([4,5],()=>applyAction(marked,[],2,action),true);
 assert.deepEqual(damage.state.diceStats?.[1]?.d6,{count:1,sum:4});
 assert.deepEqual(damage.state.diceStats?.[1]?.d3,{count:1,sum:3});assert.equal(damage.state.models![1].wounds,m.wounds-3);
});

test('Gravitic Pulse recognises an actual routed move with the same endpoint',async()=>{
 const s=await fixture(),m=s.models![1],marked=applyAction(s,[],1,mark(s)).state;
 const action={type:'reformUnit' as const,id:m.id,moves:[{id:m.id,position:m.position!,waypoints:[{x:m.position!.x+1.5,y:m.position!.y}]}]};
 const result=withRecordedMatchRandom([4,1],()=>applyAction(marked,[],2,action),true);
 assert.deepEqual(result.state.models![1].position,m.position);
 assert.equal(result.state.models![1].movementUsed?.distance,3);
 assert.equal(result.state.models![1].wounds,m.wounds-1);
 assert.deepEqual(result.state.diceStats?.[1]?.d6,{count:1,sum:4});
});
