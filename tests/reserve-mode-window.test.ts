import assert from 'node:assert/strict';
import { test } from 'node:test';
import { battleTurnIndex, closeDeepStrikeOptions, initial, mayEnterReserveInFirstRound, sporeMineProfile, type Snapshot } from '@techlab/protocol';
import { reserveArrivalMenuOptions } from '../apps/web/reserve-arrival-menu.ts';
import { applyAction } from '../apps/server/match.ts';

function fixture(round: number): Snapshot {
  const own = applyAction(initial, [], 1, {type:'setRoster', detachments:['Daemonic Incursion'], roster:[
    {name:'Reserve', models:[{...sporeMineProfile,name:'Reserve',rules:['Deep Strike'],keywords:['Legiones Daemonica','Khorne']}]},
    {name:'Bloodthirster', models:[{...sporeMineProfile,name:'Bloodthirster',keywords:['Legiones Daemonica','Khorne','Character']}]},
  ]}).state;
  const s = applyAction(own, [], 2, {type:'setRoster', roster:[{name:'Enemy',models:[{...sporeMineProfile,name:'Enemy'}]}]}).state;
  s.models![1].position={x:16,y:12};
  s.models![2].position={x:12,y:21};
  return {...s,round,firstPlayer:1,active:1,phase:1,setup:{sideWinner:1,defender:1,ready:[1,2],
    formations:{1:{reserves:[0],deepStrike:[0],passengers:[]},2:{reserves:[],passengers:[]}}}};
}
const id='1-0-0-0',action={type:'arriveUnit',id,closeDeepStrike:'Warp Rifts',placements:[{id,position:{x:12,y:12},angle:0}]} as const;

test('normal round-one dropdown excludes Warp Rifts when the real reducer rejects arrival timing',()=>{
  const s=fixture(1);
  assert.ok(closeDeepStrikeOptions(s,1,id).includes('Warp Rifts'));
  assert.deepEqual(reserveArrivalMenuOptions(s,1,id),[]);
  assert.throws(()=>applyAction(s,[],1,{...action,placements:[...action.placements]}),/со второго раунда/);
});

test('round-two dropdown keeps Warp Rifts and the real reducer accepts the close reserve placement',()=>{
  const s=fixture(2);
  assert.ok(reserveArrivalMenuOptions(s,1,id).includes('Warp Rifts'));
  assert.equal(applyAction(s,[],1,{...action,placements:[...action.placements]}).state.arrivals?.['1-0']?.closeDeepStrike,'Warp Rifts');
});

test('round-one exception is preserved in the dropdown and real reducer',()=>{
  const s=fixture(1);
  s.earlyGateIngress={'1-0':battleTurnIndex(s)};
  assert.equal(mayEnterReserveInFirstRound(s,id),true);
  assert.ok(reserveArrivalMenuOptions(s,1,id).includes('Warp Rifts'));
  assert.equal(applyAction(s,[],1,{...action,placements:[...action.placements]}).state.arrivals?.['1-0']?.closeDeepStrike,'Warp Rifts');
});

test('manual override retains the existing capability menu, without changing anyone else’s turn',()=>{
 const s=fixture(1);
 assert.ok(reserveArrivalMenuOptions(s,1,id,true).includes('Warp Rifts'));
 assert.deepEqual(reserveArrivalMenuOptions({...s,active:2},1,id,true),[]);
});
