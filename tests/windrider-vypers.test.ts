import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, type Snapshot, type Seat, reserveIngressRound, mayEnterReserveInFirstRound, closeDeepStrikeOptions, reservePointsStatus, hasKeyword } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const f='Asuryani',det='Windrider Host';
const build=async()=>enrichRegisteredRoster(await prepareRoster({armyData:{u:{name:'Vyper',factionKeywords:[f],points:75,models:{models:{m:{name:'Vyper',number:1,weapons:['Bright lance','Wraithbone hull'].map(name=>({name,number:1}))}}}}}}));
for(const owner of [1,2] as const)test('Vypers real registered plural receives Windrider ingress/access on R1 seat '+owner,async()=>{
 const r=await build(),state=applyAction(initial,[],owner,{type:'setRoster',roster:r,armyFaction:f,detachments:[det]}).state;
 const m=state.models![0];assert.ok(m.keywords?.includes('VYPERS'));assert.ok(!hasKeyword(m.keywords,'VYPER'));
 m.position=null;state.firstPlayer=owner;state.active=owner;state.phase=1;state.round=1;state.setup={defender:owner,sideWinner:owner,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}};state.setup.formations![owner].reserves=[0];state.scores={1:{cp:2,primary:0,secondary:0},2:{cp:2,primary:0,secondary:0}};
 assert.equal(reserveIngressRound(state,m.id),2);assert.ok(mayEnterReserveInFirstRound(state,m.id));assert.ok(closeDeepStrikeOptions(state,owner,m.id).includes('Daring Riders'));
 const detOther:Snapshot={...state,rosterDetachments:{1:[],2:[]}};
 assert.equal(reserveIngressRound(detOther,m.id),1);assert.equal(closeDeepStrikeOptions(detOther,owner,m.id).length,0);
 assert.equal(reservePointsStatus({reserves:[0],passengers:[],pointLimit:100},r,[det]),'valid');
 assert.equal(reservePointsStatus({reserves:[0],passengers:[],pointLimit:100},r,[]),'exceeded');
});
