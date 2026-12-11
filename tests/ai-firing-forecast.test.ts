import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, layout, type ModelProfile, type Snapshot } from '@techlab/protocol';
import { firingOpportunity } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';

const board = layout.parse({id:'test',name:'Test',terrain:[],objectives:[
  {name:'Центральная цель 1',marker:{x:30,y:22}},{name:'Домашняя цель защитника 2',marker:{x:20,y:40}}]});
const model: ModelProfile = {name:'Infantry',count:1, movement:8, oc:2, wounds:3, toughness:4,save:5,keywords:['INFANTRY'],
  footprint:{shape:'round',diameter:32}};
const gun = {name:'Plasma – Standard',range:24,attacks:2,hit:4,strength:4,ap:0,damage:1,count:1,keywords:[]};
const supercharge = {...gun,name:'Plasma – Supercharge',strength:5,damage:2};
const rifle = {...gun,name:'Rifle'};
const make = (weapons: NonNullable<ModelProfile['weapons']>, targets = 1): Snapshot => {
  const a = applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Shooter',points:80,models:[{...model,weapons}]}]}).state;
  const b = applyAction(a,[],2,{type:'setRoster',roster:[{name:'Target',points:100,models:[{...model,count:targets}]}]}).state;
  return {...b,layout:board, firstPlayer:1,active:1,round:2,phase:1,models:b.models!.map((m,i)=>
    ({...m, position:i === 0 ? {x:16,y:22} : {x:25+i,y:22}}))};
};
const estimate = (s: Snapshot) => {
  const [first,...target]=s.models!.flatMap(m=>m.position ? [{...m,position:m.position}] : []);
  return firingOpportunity(s,first,[target]);
};
test('the bot forecasts one profile of a plasma gun, while a separate rifle still contributes', () => {
  const strong = estimate(make([supercharge]));
  assert.ok(strong>0);
  assert.equal(estimate(make([gun,supercharge])),strong);
  assert.ok(estimate(make([gun,supercharge,rifle]))>strong);
});
test('a short-ranged weapon gets credit against a nearer member, not just the first model', () => {
  const short = {...rifle,name:'Short carbine',range:8};
  const placeSecondNear = (state: Snapshot) => ({...state,models:state.models!.map((m,i)=>
    i===2 ? {...m,position:{x:22,y:22}} : m)});
  const far = make([rifle,short],2);
  assert.equal(estimate(far),estimate(make([rifle],2)));
  const close = placeSecondNear(far);
  const swapped = {...close,models:[close.models[0],close.models[2],close.models[1]]};
  assert.ok(estimate(close)>estimate(placeSecondNear(make([rifle],2))));
  assert.equal(estimate(close),estimate(swapped));
});
