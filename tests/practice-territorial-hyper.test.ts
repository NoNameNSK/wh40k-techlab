import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {initial,canSelectHyperAdaptation,movementPhaseKey,rosterStratagemPayments,type Snapshot,type Seat,type Command,type Roster} from '@techlab/protocol';
import {applyAction,previewOpeningRosterOptions} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {maskSnapshot} from '../apps/server/replay-view.ts';
import {decisionOwners,generateCandidates,mustWait} from '../apps/server/practice/candidates.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
const rule='Territorial Infection' as const;
const decline={type:'declineOpeningRosterStratagem',rule} as const;
const modes=['Swarming Instincts','Hyper-aggression','Hive Predators'] as const;
const hyper=modes.map(mode=>({type:'selectHyperAdaptation',mode} as const));
const other=(seat:Seat)=>(3-seat) as Seat;
const apply=(s:Snapshot,seat:Seat,action:Command['action'])=>withRecordedMatchRandom([],()=>applyAction(structuredClone(s),[],seat,action,s.layout?[s.layout]:[],s.missions?.pack)).state;
const offer=(s:Snapshot,seat:Seat)=>previewOpeningRosterOptions(s,seat).find(x=>x.rule===rule);
const vp=(s:Snapshot)=>[1,2].map(n=>({primary:s.scores?.[n as Seat]?.primary,secondary:s.scores?.[n as Seat]?.secondary}));
function verifyWindow(s:Snapshot,tyr:Seat){
 const dg=other(tyr),before=contentHash(s),available=offer(s,dg);assert.ok(available&&available.targets.length>0);assert.equal(canSelectHyperAdaptation(s,tyr),true);
 for(const h of hyper)assert.throws(()=>apply(s,tyr,h),/Territorial Infection/);
 assert.deepEqual(decisionOwners(maskSnapshot(s,tyr)),[dg]);assert.deepEqual(decisionOwners(maskSnapshot(s,dg)),[dg]);assert.ok(mustWait(s,tyr));assert.deepEqual(generateCandidates(maskSnapshot(s,tyr),tyr),[]);
 const tiny=generateCandidates(maskSnapshot(s,dg),dg,{maxEngineProbes:1,maxCandidates:1});assert.deepEqual(tiny.map(x=>x.action),[decline]);assert.equal(tiny[0].validation,'engine');
 const choices=generateCandidates(maskSnapshot(s,dg),dg,{maxEngineProbes:32,maxCandidates:16});assert.deepEqual(choices[0].action,decline);
 const paid=choices.slice(1);assert.ok(paid.length&&paid.every(x=>x.action.type==='useRosterStratagem'&&x.action.rule===rule&&available.targets.some(t=>x.action.type==='useRosterStratagem'&&x.action.units[0]===t.unit)));
 // Every lawful payment at the actual opening is certified by the real reducer;
 // generation preserves the existing bounded first-three payer search quota.
 const allPaid=available.targets.flatMap(t=>rosterStratagemPayments(s,dg,[t.unit],rule).map(p=>({type:'useRosterStratagem',rule,units:[t.unit],discount:p.discount} satisfies Command['action'])));
 assert.ok(paid.every(x=>allPaid.some(a=>contentHash(a)===contentHash(x.action))));
 const forks=[];
 for(const action of [decline,...allPaid]){
  assert.throws(()=>apply(s,tyr,action));const next=apply(s,dg,action);assert.equal(offer(next,dg),undefined);assert.deepEqual(vp(next),vp(s));
  if(action.type==='declineOpeningRosterStratagem')assert.equal(next.scores?.[dg]?.cp,s.scores?.[dg]?.cp);
  else assert.equal(next.scores?.[dg]?.cp,(s.scores?.[dg]?.cp??0)-1);
  assert.throws(()=>apply(next,dg,action));assert.deepEqual(decisionOwners(maskSnapshot(next,dg)),[tyr]);assert.deepEqual(generateCandidates(maskSnapshot(next,dg),dg),[]);
  const hs=generateCandidates(maskSnapshot(next,tyr),tyr);assert.deepEqual(hs.map(x=>x.action),hyper);assert.ok(hs.every(x=>x.validation==='engine'));
  const adaptations=[];for(const h of hyper){const done=apply(next,tyr,h);assert.equal(done.hyperAdaptations?.[tyr],h.mode);assert.deepEqual(vp(done),vp(s));assert.throws(()=>apply(done,tyr,h));adaptations.push({mode:h.mode,afterSha:contentHash(done)});}
  forks.push({action,afterSha:contentHash(next),cp:next.scores?.[dg]?.cp,adaptations});
 }
 assert.equal(contentHash(s),before);
 return {targets:available.targets.map(t=>t.unit),emitted:choices.map(x=>x.action),allPaid:allPaid.length,forks};
}
function unit(name:string,keywords:string[]):Roster{return [{name,models:[{name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords,footprint:{shape:'round',diameter:32},weapons:[{name:'Synthetic',range:12,attacks:1,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]}];}
function mirror(tyr:Seat,withCard=true,cp=2,character=true){const dg=other(tyr);let s=apply(initial,tyr,{type:'setRoster',roster:unit('Tyranid',['TYRANIDS','INFANTRY']),armyFaction:'Tyranids',detachments:['Invasion Fleet']});s=apply(s,dg,{type:'setRoster',roster:unit('Plague Character',['DEATH GUARD',...(character?['CHARACTER']:[]),'INFANTRY']),armyFaction:'Death Guard',detachments:withCard?['Paragons of Putrescence']:[]});return {...s,firstPlayer:tyr,active:tyr,round:1,phase:0,phaseOpening:`1:${tyr}:0`,scores:{[tyr]:{primary:0,secondary:0,cp:2},[dg]:{primary:0,secondary:0,cp}},layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))} as Snapshot;}
for(const tyr of [1,2] as const)test(`mirror seat${tyr}: inactive actual optional Territorial Infection before active adaptation; decline first and paid valid`,()=>{const s=mirror(tyr);const proof=verifyWindow(s,tyr);assert.equal(proof.targets.length,1);});
for(const tyr of [1,2] as const)test(`mirror seat${tyr}: missing detachment, no CP, non-character, or closed opening do not defer Hyper`,()=>{
 const dg=other(tyr);for(const s of [mirror(tyr,false),mirror(tyr,true,0),mirror(tyr,true,2,false),{...mirror(tyr),phaseOpening:undefined}]){assert.equal(offer(s,dg),undefined);assert.deepEqual(decisionOwners(s),[tyr]);assert.deepEqual(generateCandidates(s,tyr).map(x=>x.action),hyper);assert.throws(()=>apply(s,dg,decline));}
});
test('unrelated Blooming Pestilence opening keeps prior paid-first resource ordering',()=>{
 let s=apply(initial,1,{type:'setRoster',roster:unit('Plague Terminator',['DEATH GUARD','TERMINATOR','INFANTRY']),armyFaction:'Death Guard',detachments:['Death Lord’s Chosen']});s=apply(s,2,{type:'setRoster',roster:unit('Opponent',['INFANTRY'])});s={...s,firstPlayer:1,active:1,phase:0,phaseOpening:'1:1:0',scores:{1:{cp:1,primary:0,secondary:0}},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))};
 assert.ok(previewOpeningRosterOptions(s,1).some(o=>o.rule==='Blooming Pestilence'));const choices=generateCandidates(s,1,{maxEngineProbes:2});assert.equal(choices[0].action.type,'useRosterStratagem');assert.ok(choices[0].action.type==='useRosterStratagem'&&choices[0].action.rule==='Blooming Pestilence');assert.equal(choices[1].action.type,'declineOpeningRosterStratagem');
});
test('immutable actual fourth DG/Tyr source v39 public mask: legal inactive four-target offer before active adaptation, exact zero-entropy forks only',()=>{
 const fixture=JSON.parse(readFileSync(new URL('./fixtures/practice-territorial-hyper-real.json',import.meta.url),'utf8'));
 assert.equal(fixture.sourceStopSha,'3386353783b5544e0cf46f9ed89528848375ccda48a3ae19067699fa171bea30');assert.equal(fixture.version,39);assert.equal(contentHash(fixture.mask),'e0167dce0141a5b9d23d2a32bd0e7df5c1de0f20d6cb9b97107451c605c57fa0');
 const proof=verifyWindow(fixture.mask as Snapshot,1);assert.deepEqual(proof.targets,['2-0','2-1','2-2','2-3']);assert.equal(proof.allPaid,4);assert.equal(proof.emitted.length,4);
 console.log('actual-public-source-proof '+JSON.stringify(proof));
});
