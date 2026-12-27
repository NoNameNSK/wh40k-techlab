import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, snapshot, livingUpToLegendTargets, rosterStratagemTargets, baseDistance, visibleToShooter, objectiveControlForState, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

test('Living up to Legend qualifies visibility and distance independently for the same friendly unit', async () => {
  const card=async(name:string,faction:string,model:string,count:number,weapons:string[]) =>
    (await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{0:{name:model,number:count,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
  const gsc='Genestealer Cults';
  const [red,aco,lic]=await Promise.all([
    card('Reductus Saboteur',gsc,'Reductus Saboteur',1,['Remote explosives','Close combat weapon']),
    card('Acolyte Hybrids with Autopistols',gsc,'Acolyte Hybrid',5,['Autopistol','Cult claws and knife']),
    card('Lictor','Tyranids','Lictor',1,['Lictor claws and talons']),
  ]);
  let state=applyAction(initial,[],1,{type:'setRoster',roster:[red,aco],armyFaction:gsc,detachments:['Heroes of the Uprising']}).state;
  state=applyAction(state,[],2,{type:'setRoster',roster:[lic],armyFaction:'Tyranids',detachments:[]}).state;
  const [source,near,far,...others]=state.models!;
  const enemy=others.find(m=>m.owner===2)!;
  for(const m of state.models!){ m.position=null;m.angle=0;}
  source.position={x:20,y:18};
  near.position={x:20,y:31};
  near.position.y+=11.95-baseDistance(source,near);
  far.position={x:22.4,y:near.position.y+0.7};
  near.battleShocked=far.battleShocked=true;
  for(const m of others)m.wounds=0;
  const phase='2:1:2';
  const form={reserves:[],deepStrike:[],passengers:[]};
  const wall=(right:number)=>[{x:18.8,y:near.position!.y-1.5},{x:right,y:near.position!.y-1.5},{x:right,y:near.position!.y-1.25},{x:18.8,y:near.position!.y-1.25}];
  function layout(right:number):Snapshot['layout'] {
    const polygon=wall(right);
    return {id:'test',name:'Test board',terrainAreas:[polygon],terrain:[{name:'Wall',category:'light',height:6,polygon,platforms:[]}],objectives:[{name:'Objective',marker:{...near.position!}}]};
  }
  state={...state,round:2,active:1,phase:2,firstPlayer:1,phaseOpening:phase,
    layout:layout(20.95),setup:{defender:2,sideWinner:1,ready:[1,2],formations:{1:form,2:form}},
    scores:{1:{cp:2,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},
    manualStratagemCasualties:{phase,models:[{id:enemy.id,position:{x:26,y:18},destroyedByUnit:'1-0'}]}};
  const action={type:'useRosterStratagem' as const,rule:'Living up to Legend' as const,units:['1-0']};
  assert.ok(baseDistance(source,near)<=12);
  assert.ok(baseDistance(source,far)>12);
  assert.equal(visibleToShooter(state,source,near),false);
  assert.equal(visibleToShooter(state,source,far),true);
  assert.deepEqual(livingUpToLegendTargets(state,1,'1-0'),['1-1']);
  assert.equal(objectiveControlForState(state)[0].controller,null);
  const paid=snapshot.parse(applyAction(state,[],1,action).state);
  assert.equal(paid.scores?.[1]?.cp,1);
  assert.equal(paid.models!.find(m=>m.id===near.id)?.battleShocked,undefined);
  assert.equal(paid.models!.find(m=>m.id===far.id)?.battleShocked,undefined);
  assert.equal(objectiveControlForState(paid)[0].controller,1);
  assert.throws(()=>applyAction(paid,[],1,action),/Living up to Legend/);
  const hidden=structuredClone(state);hidden.layout=layout(23.5);
  assert.equal(visibleToShooter(hidden,hidden.models![0],hidden.models![2]),false);
  assert.deepEqual(livingUpToLegendTargets(hidden,1,'1-0'),[]);
  assert.throws(()=>applyAction(hidden,[],1,action),/Living up to Legend/);
  const outside=structuredClone(state);
  outside.models![1].position!.y+=0.1;outside.models![2].position!.y+=0.1;
  assert.ok(baseDistance(outside.models![0],outside.models![1])>12);
  assert.deepEqual(livingUpToLegendTargets(outside,1,'1-0'),[]);
  const already=structuredClone(state);already.stratagemTargetsUsed={'1-0':phase};
  assert.equal(rosterStratagemTargets(already,1,'Living up to Legend').length,0);
});
