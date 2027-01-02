import test from 'node:test';
import assert from 'node:assert/strict';
import {initial, reservePointsStatus, type Snapshot, type Roster} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {reserveFormationAlternatives,reservePreferences} from '../apps/server/practice/deployment-reserves.ts';
const unit=(name:string,points:number,rule:string,extra:string[]=[]) =>({name,points,models:[{name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,
 keywords:['INFANTRY',...extra],rules:['Deep Strike',rule].filter(Boolean),footprint:{shape:'round' as const,diameter:32},weapons:[]}]});
test('consider combined source-backed ingress advantages, not arbitrary first three deep strike options',()=>{
 const units=[unit('plain one',100,''),unit('plain two',100,''),unit('plain three',100,''),unit('ingress discount',160,'Hypersensory Array'),unit('ingress shooting',260,'Meteoric Descent'),unit('screen',80,'Scouts 8″',['BATTLELINE'])] as Roster;
 const s=applyAction(initial,[],1,{type:'setRoster',roster:units}).state;
 const preferred=reservePreferences(s,1);
 assert.deepEqual(preferred.map(p=>p.index),[3,4]);
 assert.deepEqual(reserveFormationAlternatives(s,1,{reserves:[],passengers:[]}),[],'unknown point limit not inferred');
 const result=reserveFormationAlternatives(s,1,{pointLimit:2000,reserves:[],passengers:[]});
 assert.deepEqual(result[0]?.reserves,[3,4]);assert.deepEqual(result[0]?.deepStrike,[3,4]);
 assert.ok(result.every(f=>reservePointsStatus(f,units)==='valid'));
 const smaller=reserveFormationAlternatives(s,1,{pointLimit:1000,reserves:[0],deepStrike:[0],passengers:[]});
 assert.ok(smaller.every(f=>!(f.reserves.includes(3)&&f.reserves.includes(4))&&f.reserves.includes(0)));
 assert.deepEqual(reserveFormationAlternatives({...s,firstPlayer:1} as Snapshot,1,{pointLimit:2000,reserves:[],passengers:[]}),[]);
});
