import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,type Snapshot,type Roster} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {deploymentRoleSlots} from '../apps/server/practice/deployment-roles.ts';
const unit=(name:string,rules:string[],points:number)=>({name,points,models:[{name,count:1,movement:8,wounds:4,toughness:4,save:3,leadership:7,oc:1,
 keywords:['INFANTRY'],rules,footprint:{shape:'round' as const,diameter:32},weapons:[]}]});
test('support roles in rear, two mission lone operatives split, scout slot forward and preserve reserve exclusions',()=>{
 const units=[unit('CP support',['Strategic Commander'],120),unit('mines',['Seed Spore Mines'],60),unit('lone A',['Lone Operative','Infiltrators'],80),unit('lone B',['Lone Operative','Infiltrators'],80),unit('scout',['Scouts 8"'],150),unit('reserved scout',['Scouts 8"'],150)] as Roster;
 let s=applyAction(initial,[],1,{type:'setRoster',roster:units}).state;
 const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 s={...s,layout:{id:'role-map',name:'Role map',terrain:[],objectives:[{name:'Домашняя цель защитника 1',marker:{x:10,y:22}},{name:'Цель расширения 2',marker:{x:24,y:7}},{name:'Центральная цель 3',marker:{x:30,y:22}},{name:'Цель расширения 4',marker:{x:24,y:37}}],zones:{defender:rect(0,0,12,44),attacker:rect(48,0,12,44)}},setup:{sideWinner:1,defender:1,ready:[],declared:[1,2],formations:{1:{reserves:[5],passengers:[]},2:{reserves:[],passengers:[]}},deployment:{next:1,completed:[],skip:[]}}} as Snapshot;
 const slots=deploymentRoleSlots(s,1);
 assert.equal(slots.get('1-0')?.role,'rear-support');assert.equal(slots.get('1-1')?.role,'rear-support');
 assert.ok(slots.get('1-0')!.target.x<12&&slots.get('1-1')!.target.x<12);
 assert.notEqual(slots.get('1-0')!.target.y,slots.get('1-1')!.target.y);
 assert.equal(slots.get('1-2')?.role,'lone-mission');assert.equal(slots.get('1-3')?.role,'lone-mission');
 assert.ok((slots.get('1-2')!.target.y-22)*(slots.get('1-3')!.target.y-22)<0);
 assert.equal(slots.get('1-4')?.role,'scout');assert.equal(slots.get('1-4')?.objective,2);
 assert.equal(slots.has('1-5'),false);
});
