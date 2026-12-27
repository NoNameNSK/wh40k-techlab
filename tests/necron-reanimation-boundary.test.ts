import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {initial,baseDistance,type Snapshot} from '@techlab/protocol';
const name='Nekrosor Ammentar',beam='Canoptek Reanimator',faction='Necrons';
const card=async(unit:string,weapons:{name:string,number:number}[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name:unit,factionKeywords:[faction],models:{models:{a:{name:unit,number:1,weapons}}}}}})))[0];
test('Nanoscarab Reanimation Beam includes the exact translated 3-inch gap without extending it',async()=>{
 const [nek,reanimator]=await Promise.all([card(name,[]),card(beam,[{name:'Atomiser beam',number:2},{name:'Reanimator’s claws',number:1}])]);
 const ready=applyAction(initial,[],1,{type:'setRoster',roster:[nek,reanimator],armyFaction:faction}).state;
 function run(distance:number,x:number){
  const s:Snapshot={...structuredClone(ready),round:2,firstPlayer:1,active:1,phase:0,phaseOpening:'2:1:0',pending:{type:'transition',reaction:null,approvals:[1]}};
  const [a,b]=s.models!;a.wounds=5;a.position={x,y:20};a.angle=0;b.position={x:x+distance+(a.width+b.width)/50.8,y:20};b.angle=0;
  assert.ok(Math.abs(baseDistance(a,b)-distance)<1e-9);
  const result=withEvaluationSeed(686,()=>applyAction(s,[],2,{type:'approve'})).state;
  return result;
 }
 for(const x of [5,20]){const r=run(3,x);assert.equal(r.diceStats?.[1]?.d3?.count,2);}
 assert.equal(run(3.05,5).diceStats?.[1]?.d3?.count,1);
});
