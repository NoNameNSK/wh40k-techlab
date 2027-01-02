import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {decisionOwners,generateCandidates} from '../apps/server/practice/candidates.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
const real=JSON.parse(readFileSync(new URL('./fixtures/practice-round-commander-real.json',import.meta.url),'utf8')) as P.Snapshot;
const modeActions=(s:P.Snapshot,seat:P.Seat)=>generateCandidates(observePlayer(s,seat),seat).map(x=>x.action);
test('actual Daemons/Knights v43: inactive Be’lakor round mode required before active Methodical Destruction',()=>{
 const before=structuredClone(real), id='1-0-0-0',hunter='2-1-0-0';
 const opts=P.commanderModeOptions(real,1,id);assert.equal(opts?.config.rule,'Shadow Form Abilities');
 assert.equal(P.huntedUnitOptions(real,2,hunter)?.rule.rule,'Methodical Destruction');
 assert.throws(()=>applyAction(real,[],2,{type:'selectHuntedUnit',id:hunter,target:'1-0'}),/Shadow Form Abilities/);
 assert.deepEqual(decisionOwners(real),[1]);assert.deepEqual(modeActions(real,2),[]);
 const choices=modeActions(real,1);assert.deepEqual(choices,opts!.config.modes.map(mode=>({type:'selectCommanderMode',id,mode})));
 for(const a of choices){
  assert.throws(()=>applyAction(real,[],2,a));
  const next=applyAction(real,[],1,a).state;
  assert.equal(P.commanderModeOptions(next,1,id),undefined);
  assert.throws(()=>applyAction(next,[],1,a));
  assert.deepEqual(decisionOwners(next),[2]);
  const hunts=modeActions(next,2).filter(a=>a.type==='selectHuntedUnit'&&a.id===hunter);
  assert.equal(hunts.length,8);
  for(const hunt of hunts)assert.doesNotThrow(()=>applyAction(next,[],2,hunt));
 }
 assert.deepEqual(real,before);
});
function simple(name:string,rules:string[]):P.Roster{
 return [{name,models:[{name,count:1,movement:6,wounds:6,toughness:6,save:3,leadership:6,oc:2,rules,keywords:['MONSTER'],footprint:{shape:'round',diameter:32},weapons:[]}]}];
}
function state(commander:P.Seat,huntRule:string,active:P.Seat){
 const enemy=commander===1?2:1;
 let s=applyAction(P.initial,[],commander,{type:'setRoster',roster:simple('Be’lakor',['Shadow Form Abilities'])}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:simple('Hunter',[huntRule])}).state;
 return {...s,round:1,firstPlayer:active,active,phase:0,phaseOpening:'1:'+active+':0',pending:null,
  models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))} as P.Snapshot;
}
for(const commander of [1,2] as const){
 const active=commander===1?2:1;
 test('native round commander owner '+commander+' preserves Stalker before mode; mode before other hunt',()=>{
  const s=state(commander,'Stalker',active),id=commander+'-0-0-0',hunter=active+'-0-0-0';
  assert.equal(P.commanderModeOptions(s,commander,id)?.config.timing,'round');
  assert.equal(P.huntedUnitOptions(s,active,hunter)?.rule.rule,'Stalker');
  assert.deepEqual(decisionOwners(s),[active]);
  const hunt=modeActions(s,active).find(a=>a.type==='selectHuntedUnit')!;
  assert.ok(hunt);const n=applyAction(s,[],active,hunt).state;
  assert.deepEqual(decisionOwners(n),[commander]);
  assert.equal(modeActions(n,commander).length,3);
  const ordinary=state(commander,'Focused Hunters',active);
  assert.ok(P.huntedUnitOptions(ordinary,active,hunter));
  assert.deepEqual(decisionOwners(ordinary),[commander]);
  const a=modeActions(ordinary,commander)[0];const after=applyAction(ordinary,[],commander,a).state;
  assert.deepEqual(decisionOwners(after),[active]);
  assert.ok(modeActions(after,active).some(a=>a.type==='selectHuntedUnit'));
  assert.throws(()=>applyAction(after,[],commander,a));
  const off=state(commander,'Focused Hunters',commander);
  assert.deepEqual(decisionOwners(off),[active]); // inactive hunter remains legal
  assert.ok(modeActions(off,active).some(a=>a.type==='selectHuntedUnit'));
  const later={...ordinary,phase:1,phaseOpening:'1:'+active+':1'};
  assert.equal(P.commanderModeOptions(later,commander,id),undefined);
  assert.ok(!modeActions(later,commander).some(a=>a.type==='selectCommanderMode'));
 });
}

test('mixed active Methodical Destruction and Stalker retain actual legal Stalker at one probe, both seats',()=>{
 for(const commander of [1,2] as const){
  const active=commander===1?2:1;
  let s=applyAction(P.initial,[],commander,{type:'setRoster',roster:simple('Be’lakor',['Shadow Form Abilities'])}).state;
  s=applyAction(s,[],active,{type:'setRoster',roster:[...simple('Methodical',['Methodical Destruction']),...simple('Stalker',['Stalker'])]}).state;
  s={...s,round:1,firstPlayer:active,active,phase:0,phaseOpening:'1:'+active+':0',pending:null,
    models:s.models!.map(m=>({...m,position:{x:m.owner===commander?12:28,y:m.id.startsWith(active+'-1')?16:12}}))};
  const target=commander+'-0',method={type:'selectHuntedUnit' as const,id:active+'-0-0-0',target},stalker={...method,id:active+'-1-0-0'};
  assert.ok(P.commanderModeOptions(s,commander,commander+'-0-0-0'));
  assert.throws(()=>applyAction(s,[],active,method),/Shadow Form Abilities/);
  assert.doesNotThrow(()=>applyAction(s,[],active,stalker));
  const obs=observePlayer(s,active);assert.deepEqual(decisionOwners(obs),[active]);
  let probes=0;
  const tiny=generateCandidates(obs,active,{clock:()=>0,maxEngineProbes:1,onEngineProbe:()=>probes++});
  assert.deepEqual(tiny.map(c=>c.action),[stalker]);assert.equal(probes,1);
  const all=generateCandidates(obs,active,{clock:()=>0,maxEngineProbes:256});assert.deepEqual(all.map(c=>c.action),[stalker]);
  const after=applyAction(s,[],active,stalker).state;assert.deepEqual(decisionOwners(after),[commander]);
  const selected=modeActions(after,commander)[0],done=applyAction(after,[],commander,selected).state;
  assert.ok(modeActions(done,active).some(a=>a.type==='selectHuntedUnit'&&a.id===method.id));
 }
});

test('actual opposite seat v41: Be’lakor round mode before active Tyranid Singular Purpose',()=>{
 const s=JSON.parse(readFileSync(new URL('./fixtures/practice-round-commander-singular-real.json',import.meta.url),'utf8')) as P.Snapshot;
 const id='2-0-0-0',singular='1-9-0-0',before=structuredClone(s);
 const mode=P.commanderModeOptions(s,2,id);assert.equal(mode?.config.rule,'Shadow Form Abilities');
 assert.ok(P.canSelectSingularPurpose(s,1,singular));
 assert.throws(()=>applyAction(s,[],1,{type:'selectSingularPurpose',id:singular,purpose:{objective:0}}),/Shadow Form Abilities/);
 assert.deepEqual(decisionOwners(s),[2]);assert.deepEqual(modeActions(s,1),[]);
 const choices=modeActions(s,2);assert.deepEqual(choices,mode!.config.modes.map(mode=>({type:'selectCommanderMode',id,mode})));
 for(const a of choices){
  assert.throws(()=>applyAction(s,[],1,a));
  const next=applyAction(s,[],2,a).state;
  assert.equal(P.commanderModeOptions(next,2,id),undefined);
  assert.throws(()=>applyAction(next,[],2,a));
  assert.deepEqual(decisionOwners(next),[1]);
  const legal=modeActions(next,1).filter(a=>a.type==='selectSingularPurpose'&&a.id===singular);
  assert.equal(legal.length,13);for(const choice of legal)assert.doesNotThrow(()=>applyAction(next,[],1,choice));
 }
 assert.deepEqual(s,before);
});
test('native inactive Singular Purpose retains legal independent precedence before round mode',()=>{
 for(const commander of [1,2] as const){
  const inactive=commander===1?2:1, id=commander+'-0-0-0', source=inactive+'-0-0-0';
  const s=state(commander,'Singular Purpose',commander);
  assert.ok(P.canSelectSingularPurpose(s,inactive,source));
  assert.ok(P.commanderModeOptions(s,commander,id));
  assert.deepEqual(decisionOwners(s),[inactive]);
  const a=modeActions(s,inactive).find(a=>a.type==='selectSingularPurpose');
  assert.ok(a);const n=applyAction(s,[],inactive,a).state;
  assert.deepEqual(decisionOwners(n),[commander]);
 }
});

test('actual R3 v239 round commander mode precedes all six blocked Beacon candidates',()=>{
 const s=JSON.parse(readFileSync(new URL('./fixtures/practice-round-commander-beacon-real.json',import.meta.url),'utf8')) as P.Snapshot;
 const before=structuredClone(s),id='2-0-0-0',mode=P.commanderModeOptions(s,2,id),beacon=P.beaconDesignationOptions(s,2);
 assert.equal(mode?.config.rule,'Shadow Form Abilities');assert.equal(mode?.period,3);assert.equal(beacon.size,6);
 for(const unit of beacon.keys())assert.throws(()=>applyAction(s,[],2,{type:'designateBeacon',unit}),/Shadow Form Abilities/);
 assert.deepEqual(decisionOwners(s),[2]);assert.deepEqual(modeActions(s,1),[]);
 const candidates=modeActions(s,2);assert.deepEqual(candidates,mode!.config.modes.map(mode=>({type:'selectCommanderMode',id,mode})));
 for(const a of candidates){
  assert.throws(()=>applyAction(s,[],1,a));const n=applyAction(s,[],2,a).state;
  assert.throws(()=>applyAction(n,[],2,a));assert.deepEqual(decisionOwners(n),[2]);
  const next=modeActions(n,2);assert.deepEqual(next,[...beacon.keys()].map(unit=>({type:'designateBeacon',unit})));
  for(const b of next){const done=applyAction(n,[],2,b).state;assert.equal(done.missions?.players?.[2].beaconUnit,(b as Extract<P.Command['action'],{type:'designateBeacon'}>).unit);}
 }
 assert.deepEqual(s,before);
});
test('fresh Beacon defers exact round commander in all active/owner orientations, no late or dead mode block',()=>{
 const pack=P.missionPack.parse({name:'Audit',dispositions:['A','B'],primary:{A:{A:'Vital Link',B:'Vital Link'},B:{A:'Vital Link',B:'Vital Link'}},secondary:[{id:'beacon',name:'Beacon'},{id:'cleanse',name:'Cleanse'}]});
 for(const active of [1,2] as const)for(const commander of [1,2] as const){
  const s=state(commander,'No hunt',active);
  s.round=3;s.phaseOpening='3:'+active+':0';
  const mission={mode:'tactical' as const,primary:'Vital Link',active:[],spent:[],earned:{},replaced:false};
  s.missions={pack,queued:[],players:{1:{...mission},2:{...mission}}};
  s.missions.players![active]={...mission,active:['beacon'],drawn:['beacon'],lastDraw:P.cpTurn(s)};
  const id=commander+'-0-0-0',unit=active+'-0',action={type:'designateBeacon' as const,unit};
  assert.ok(P.beaconDesignationOptions(s,active).has(unit));
  assert.equal(P.commanderModeOptions(s,commander,id)?.period,3);
  assert.throws(()=>applyAction(s,[],active,action),/Shadow Form Abilities/);
  assert.deepEqual(decisionOwners(s),[commander]);
  let probes=0;const tiny=generateCandidates(observePlayer(s,commander),commander,{clock:()=>0,maxEngineProbes:1,onEngineProbe:()=>probes++});
  assert.equal(tiny.length,1);assert.equal(tiny[0].action.type,'selectCommanderMode');assert.equal(probes,1);
  const n=applyAction(s,[],commander,tiny[0].action).state;
  assert.deepEqual(decisionOwners(n),[active]);assert.deepEqual(modeActions(n,active),[action]);
  assert.equal(applyAction(n,[],active,action).state.missions?.players?.[active].beaconUnit,unit);
  const late={...s,firstPlayer:active===1?2:1};
  assert.equal(P.commanderModeOptions(late,commander,id),undefined);assert.deepEqual(modeActions(late,active),[action]);
  if(commander!==active){const dead={...s,models:s.models!.map(m=>m.id===id?{...m,wounds:0}:m)};assert.equal(P.commanderModeOptions(dead,commander,id),undefined);assert.deepEqual(modeActions(dead,active),[action]);}
 }
});
