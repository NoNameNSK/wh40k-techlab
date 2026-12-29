import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {applyAction,previewOpeningRosterOptions} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';
import {withExactMatchRandom,withCommandMatchRandom} from '../apps/server/match-random.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {decisionOwners,generateCandidates} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const rule='Territorial Infection' as const;
const expectedMaskSha='ae1f414639f5607adc00bb4ecd1be71600e430e1d93a8d57f81e4f5b84beeb90';
const actual=JSON.parse(readFileSync(new URL('./fixtures/practice-beacon-territorial-public.json',import.meta.url),'utf8')) as Snapshot;
const enemy=(seat:Seat)=>(3-seat) as Seat;
async function apply(s:Snapshot,seat:Seat,action:Command['action']){
 return (await withExactMatchRandom([],()=>applyAction(s,[],seat,action,s.layout?[s.layout]:[],s.missions?.pack))).state;
}
function generate(s:Snapshot,seat:Seat){
 const tape:number[]=[],diagnostics:unknown[]=[];
 const rows=withCommandMatchRandom(tape,()=>generateCandidates(s,seat,{clock:()=>0,maxCandidates:24,maxEngineProbes:192,
  layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,diagnostic:d=>diagnostics.push(d)}));
 assert.deepEqual(tape,[]);
 return {rows,diagnostics};
}
async function verify(s:Snapshot,active:Seat,label:string){
 const dg=enemy(active),before=contentHash(s);
 assert.equal(s.active,active);assert.equal(s.phase,0);assert.equal(s.phaseOpening,P.movementPhaseKey(s));assert.equal(s.pending,null);
 const beacon=P.beaconDesignationOptions(s,active);
 const offer=previewOpeningRosterOptions(s,dg).find(o=>o.rule===rule);
 assert.ok(offer);assert.ok(beacon.size>0);
 assert.deepEqual(P.openingRosterStratagemOptions(s,dg).find(o=>o.rule===rule),offer);
 // Verify every exact native Beacon target is blocked by the actual inactive
 // DG opening, even though its own mission option is otherwise legitimate.
 for(const id of beacon.keys()){
  const old=contentHash(s);
  await assert.rejects(()=>apply(s,active,{type:'designateBeacon',unit:id}),/Territorial Infection/);
  assert.equal(contentHash(s),old);
 }
 const currentOwners=decisionOwners(s);
 // On the unpatched active1 mask this is a real no-legal-candidate path.
 // For the mirrored active2 ordering, inactive DG1 is already visited first.
 const current=generate(observePlayer(s,currentOwners[0]),currentOwners[0]);
 const free={type:'declineOpeningRosterStratagem' as const,rule};
 const closed=await apply(s,dg,free);
 assert.equal(closed.phaseOpening,s.phaseOpening);assert.equal(closed.scores?.[dg]?.cp,s.scores?.[dg]?.cp);
 assert.ok(!previewOpeningRosterOptions(closed,dg).some(o=>o.rule===rule));
 await assert.rejects(()=>apply(closed,dg,free));
 const id=[...beacon.keys()][0];
 const selected=await apply(closed,active,{type:'designateBeacon',unit:id});
 assert.equal(selected.missions?.players?.[active]?.beaconUnit,id);
 // Also verify every actual eligible target with its ordinary 1CP payment,
 // all isolated from the same unchanged pre-closure public state.
 const paid=[];
 for(const t of offer.targets){
  const payment=P.rosterStratagemPayments(s,dg,[t.unit],rule).find(p=>!p.discount);
  assert.ok(payment);
  const paidState=await apply(s,dg,{type:'useRosterStratagem',rule,units:[t.unit]});
  assert.equal(paidState.phaseOpening,s.phaseOpening);
  assert.equal(paidState.scores?.[dg]?.cp,(s.scores?.[dg]?.cp??0)-1);
  assert.ok(!previewOpeningRosterOptions(paidState,dg).some(o=>o.rule===rule));
  const next=await apply(paidState,active,{type:'designateBeacon',unit:id});
  assert.equal(next.missions?.players?.[active]?.beaconUnit,id);
  paid.push({unit:t.unit,sha:contentHash(paidState),selected:contentHash(next)});
 }
 assert.equal(contentHash(s),before);
 const nextOwners=decisionOwners(closed),next=generate(observePlayer(closed,active),active);
 assert.deepEqual(nextOwners,[active]);
 assert.ok(next.rows.some(c=>c.action.type==='designateBeacon'));
 console.log('BEACON_TERRITORIAL_SOURCE_PROOF',JSON.stringify({label,active,dg,before,openingTargets:offer.targets.map(t=>t.unit),beaconTargets:[...beacon.keys()],currentOwners,currentActions:current.rows.map(c=>c.action),diagnostics:current.diagnostics,freeSha:contentHash(closed),selectedSha:contentHash(selected),paid,nextOwners,nextActions:next.rows.map(c=>c.action)}));
 // Correct behavior. The existing owner iteration will fail this only when
 // BA/active seat1 gets visited before the qualifying inactive DG seat2.
 assert.deepEqual(currentOwners,[dg]);
 assert.ok(current.rows.some(c=>c.action.type==='declineOpeningRosterStratagem'&&c.action.rule===rule));
}
test('actual exact replicated public mask: DG Territorial opens before BA Beacon',async()=>{
 assert.equal(contentHash(actual),expectedMaskSha);
 assert.equal(contentHash(observePlayer(actual,1)),expectedMaskSha);
 assert.equal(actual.missions?.players?.[1]?.lastDraw,P.cpTurn(actual));
 await verify(actual,1,'actual-pair4-v41');
});
const prince=await prepareRoster({order:['u'],armyData:{u:{name:'Daemon Prince of Nurgle',points:170,models:{models:{m:{name:'Daemon Prince of Nurgle',number:1,weapons:[{name:'Infernal cannon',number:1},{name:'Hellforged weapons',number:1}]}}}}}});
const infantry={name:'Synthetic infantry',count:1,movement:6,wounds:2,oc:1,toughness:4,save:3,leadership:6,keywords:['INFANTRY'],footprint:{shape:'round' as const,diameter:32}};
const pack=P.missionPack.parse({name:'Audit',dispositions:['A','B'],primary:{A:{A:'Vital Link',B:'Vital Link'},B:{A:'Vital Link',B:'Vital Link'}},secondary:[{id:'beacon',name:'Beacon'},{id:'cleanse',name:'Cleanse'}]});
const common={mode:'tactical' as const,active:[],spent:[],earned:{},replaced:false};
for(const active of [1,2] as const)test(`synthetic mirror active seat${active} Beacon defers until inactive DG Territorial Infection`,async()=>{
 const dg=enemy(active);
 let s=await apply(P.initial,dg,{type:'setRoster',roster:structuredClone(prince),armyFaction:'Death Guard',detachments:['Paragons of Putrescence']});
 s=await apply(s,active,{type:'setRoster',roster:[{name:'Observer',models:[structuredClone(infantry)]}]});
 s={...s,active,firstPlayer:active,round:1,phase:0,phaseOpening:'1:'+active+':0',scores:{1:{primary:0,secondary:0,cp:2},2:{primary:0,secondary:0,cp:2}},missions:{pack,queued:[],players:{1:{...common,primary:'Vital Link',...(active===1?{active:['beacon'],drawn:['beacon'],lastDraw:2+active}:{})},2:{...common,primary:'Vital Link',...(active===2?{active:['beacon'],drawn:['beacon'],lastDraw:2+active}:{})}}}};
 s.models!.find(m=>m.owner===dg)!.position={x:18,y:20};
 s.models!.find(m=>m.owner===active)!.position={x:42,y:20};
 await verify(s,active,'mirror-seat'+active);
});
test('actual public mask: wrong owner refused, unavailable Territorial does not defer Beacon',async()=>{
 const s=structuredClone(actual),before=contentHash(s);
 const offer=previewOpeningRosterOptions(s,2).find(o=>o.rule===rule)!;
 assert.ok(offer.targets.length);
 await assert.rejects(()=>apply(s,1,{type:'declineOpeningRosterStratagem',rule}));
 await assert.rejects(()=>apply(s,1,{type:'useRosterStratagem',rule,units:[offer.targets[0].unit]}));
 assert.equal(contentHash(s),before);
 const noCP=structuredClone(s);noCP.scores![2]!.cp=0;
 assert.ok(!previewOpeningRosterOptions(noCP,2).some(o=>o.rule===rule));
 assert.deepEqual(decisionOwners(noCP),[1]);
 const id=[...P.beaconDesignationOptions(noCP,1).keys()][0];
 assert.ok(id);assert.equal((await apply(noCP,1,{type:'designateBeacon',unit:id})).missions?.players?.[1]?.beaconUnit,id);
});
