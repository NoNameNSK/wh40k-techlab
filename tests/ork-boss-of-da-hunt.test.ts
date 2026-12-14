import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, loneOperativeDistance, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const rifle = { name: 'Rifle', range: 36, count: 1, attacks: 3, hit: 3, strength: 8, ap: -2, damage: 3, keywords: [] };
const choppa = { ...rifle, range: null, name: 'Choppa' };
const model: ModelProfile = { name: 'Fixture', count: 1, movement: 6, leadership: 7, oc: 1,
  toughness: 5, save: 4, wounds: 4, keywords: [], rules: [], weapons: [choppa], footprint: {shape:'round',diameter:25.4} };
const boss = { ...model, name:'Beastboss on Squigosaur', wounds: 10, keywords:['ORKS','BEAST SNAGGA','MONSTER','CHARACTER'], rules:['Boss of da Hunt'] };
const boy = { ...model, name:'Beast Snagga Boy', keywords:['ORKS','BEAST SNAGGA','INFANTRY'] };
const gunner = { ...model, name:'Gunner', movement:1, keywords:['INFANTRY'], weapons:[rifle] };
const board = layout.parse({id:'escort', name:'Escort fixture', terrain:[], objectives:[
  {name:'Домашняя цель защитника',marker:{x:10,y:10}},
  {name:'Цель расширения',marker:{x:24,y:25}},
  {name:'Домашняя цель атакующего',marker:{x:40,y:30}},
]});
function setup(escortX: number, enemyX=38) {
  const one=applyAction(initial,[],1,{type:'setRoster',roster:[{name:boss.name,points:160,models:[boss]},
    {name:'Beast Snagga Boyz',points:80,models:[boy]}]}).state;
  const two=applyAction(one,[],2,{type:'setRoster',roster:[{name:gunner.name,points:140,models:[gunner]}]}).state;
  const xy=[{x:20,y:20},{x:escortX,y:20},{x:enemyX,y:20}];
  return {...two, active:1, firstPlayer:1, round:2, phase:1, layout:board,
    models:two.models!.map((m,i)=>({...m,position:xy[i]}))} as Snapshot;
}
test('Boss of da Hunt: only live friendly Beast Snagga escorts within 3 inches grant the 12-inch restriction',()=>{
  const state=setup(16);
  const [squig,snagga,enemy]=state.models!;
  assert.equal(loneOperativeDistance(state,[squig]),12);
  for(const invalid of [
    {...snagga,position:{x:15.9,y:20}}, {...snagga,wounds:0}, {...snagga,position:null},
    {...snagga,owner:2 as const}, {...snagga,id:'1-0-0-1'},
    {...snagga,keywords:[...(snagga.keywords ?? []),'MONSTER','CHARACTER']},
  ]) assert.equal(loneOperativeDistance({...state,models:[squig,invalid,enemy]},[squig]),undefined);
  const shooting={...state,active:2 as const,phase:2};
  assert.throws(()=>applyAction(shooting,[],2,{type:'proposeShot',attacker:enemy.id,target:squig.id,weapon:0},[board]));
  const unprotected={...shooting,models:[squig,{...snagga,position:{x:15,y:20}},enemy]};
  assert.equal(applyAction(unprotected,[],2,{type:'proposeShot',attacker:enemy.id,target:squig.id,weapon:0},[board]).state.pending?.type,'shot');
});
