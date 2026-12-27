import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {initial, missionPack, resultLabel, type Snapshot, type Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';

const pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
const state=():Snapshot=>({...structuredClone(initial),round:5,phase:4,firstPlayer:1,active:2,finalScoring:true,scores:{1:{primary:20,secondary:20,cp:1},2:{primary:20,secondary:20,cp:1}},missions:{pack,queued:[],players:{1:{primary:'Battlefield Dominance',mode:'fixed',active:['assassination','engage-on-all-fronts'],spent:[],earned:{assassination:3},replaced:false},2:{primary:'Battlefield Dominance',mode:'fixed',active:['assassination','engage-on-all-fronts'],spent:[],earned:{assassination:3},replaced:false}}}});
const apply=(s:Snapshot,n:Seat,a:any)=>applyAction(s,[],n,a).state;
for(const proposer of [1,2] as const)test('final proposal freezes both places until vote or cancel, seat '+proposer,()=>{
 const opponent=proposer===1?2:1;let s=state();
 s=apply(s,proposer,{type:'endMatch',reason:'Итог'});
 assert.deepEqual(s.pending?.approvals,[proposer]);
 for(const n of [1,2] as const)for(const action of [{type:'adjustMissionVP',delta:1},{type:'adjustMissionVP',delta:-1},{type:'adjustMissionVP',card:'assassination',delta:1},{type:'adjustCP',delta:1},{type:'proposeScore',category:'battleReady',value:10}] as const){
  assert.throws(()=>apply(s,n,action),/подтверждение итога/);
 }
 assert.equal(apply(s,opponent,{type:'approve'}).finished,'Итог');
 assert.equal(resultLabel(s),'Ничья');
 s=apply(s,opponent,{type:'cancel'});
 s=apply(s,opponent,{type:'adjustMissionVP',delta:1});
 s=apply(s,opponent,{type:'endMatch',reason:'Итог'});
 s=apply(s,proposer,{type:'approve'});
 assert.equal(resultLabel(s),'Победил игрок '+opponent);
});
