import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, postShotStratagemPayments, type Snapshot } from '@techlab/protocol';
import { prepareRoster } from '../apps/server/roster.ts';
import { applyAction } from '../apps/server/match.ts';

test('Avenge requires destruction of the attached unit in the correct phase', async () => {
  const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
  const card=async(name:string,model:ReturnType<typeof row>)=>
    (await prepareRoster({armyData:{card:{name,models:{models:{0:model}}}}}))[0];
  const [magus,gargoyles,prime]=await Promise.all([
    card('Magus',row('Magus',1,'Autopistol','Force stave')),
    card('Gargoyles',row('Gargoyles',10,'Fleshborer','Blinding venom')),
    card('Winged Tyranid Prime',row('Winged Tyranid Prime',1,'Prime talons')),
  ]);
  const roster=[magus,gargoyles,{...prime,attachedTo:1}];
  const origin=applyAction(initial,[],1,{type:'setRoster',roster,detachments:['Final Day'],armyFaction:'Genestealer Cults'}).state;
  const victim=origin.models!.find(m=>m.name==='Winged Tyranid Prime')!;
  const group=(s:Snapshot)=>s.models!.map(m=>({...m,wounds:0}));
  const state:Snapshot={...origin,round:2,active:2,phase:2,scores:{1:{primary:0,secondary:0,cp:1}},
    models:origin.models!.map(m=>({...m,position:{x:10,y:10},wounds:m.id===victim.id?0:m.wounds}))};
  const options=(s:Snapshot)=>postShotStratagemPayments(s,1,victim.id,'Avenge the Star Children');
  assert.equal(options(state).length,0);
  const lost={...state,models:group(state)};
  assert.deepEqual(options(lost),[{discount:undefined,label:'1 CP'}]);
  for(const active of [1,2] as const)assert.equal(options({...lost,phase:4,active}).length,1);
  assert.equal(options({...lost,active:1}).length,0);
  for(const phase of [0,1,3] as const)assert.equal(options({...lost,phase}).length,0);
});
