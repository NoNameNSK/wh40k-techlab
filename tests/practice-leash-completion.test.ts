import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withCommandMatchRandom} from '../apps/server/match-random.ts';
import {decisionOwners,generateCandidates,isPracticeAction} from '../apps/server/practice/candidates.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {automatedActionAllowed} from '../apps/server/practice/simulator.ts';
type Action=P.Command['action'];
const rule='Leash of the Masters' as const;
const decline={type:'declineShootingCompletionStratagem'} as const;
const pay=(unit:string):Action=>({type:'useRosterStratagem',rule,units:[unit]});
const isLeash=(action:Action)=>action.type===decline.type||action.type==='useRosterStratagem'&&action.rule===rule;
const rows=(s:P.Snapshot,seat:P.Seat,cap=256)=>generateCandidates(observePlayer(s,seat),seat,{clock:()=>0,maxEngineProbes:cap});
function run(s:P.Snapshot,seat:P.Seat,a:Action){
 const random:number[]=[];const state=withCommandMatchRandom(random,()=>applyAction(structuredClone(s),[],seat,a,s.layout?[s.layout]:[],s.missions?.pack)).state;
 assert.deepEqual(random,[],'Leash window commands do not consume entropy');return state;
}
function verify(s:P.Snapshot,seat:P.Seat,unit:string){
 const enemy=seat===1?2:1,before=structuredClone(s),a=pay(unit);
 assert.deepEqual(P.shootingCompletionStratagemOptions(s,seat).map(x=>[x.rule,x.target.unit,x.payment.label]),[[rule,unit,'1 CP']]);
 assert.deepEqual(decisionOwners(s),[seat]);assert.deepEqual(rows(s,enemy),[]);
 const actual=rows(s,seat);assert.deepEqual(actual.map(x=>x.action),[decline,a]);assert.ok(actual.every(x=>x.validation==='engine'));
 assert.deepEqual(rows(s,seat,1).map(x=>x.action),[decline]);assert.ok([decline,a].every(x=>isPracticeAction(x)&&automatedActionAllowed(x)));
 assert.throws(()=>run(s,enemy,a));assert.throws(()=>run(s,enemy,decline));assert.throws(()=>run(s,seat,pay(enemy+'-0')));
 const free=run(s,seat,decline),paid=run(s,seat,a);
 assert.equal(free.scores?.[seat]?.cp,s.scores?.[seat]?.cp);assert.equal(free.shootingCompletionStratagemWindow,undefined);
 assert.equal(paid.scores?.[seat]?.cp,(s.scores?.[seat]?.cp??0)-1);
 assert.equal(P.unitActionPermissions(free,unit).afterShooting,false);assert.equal(P.unitActionPermissions(paid,unit).afterShooting,true);
 assert.equal(P.unitActionPermissions(paid,enemy+'-0').afterShooting,false);assert.equal(P.unitActionPermissions({...paid,phase:3},unit).afterShooting,false);
 for(const n of [free,paid]){
  assert.deepEqual(P.shootingCompletionStratagemOptions(n,seat),[]);assert.throws(()=>run(n,seat,a));assert.throws(()=>run(n,seat,decline));
  assert.ok(!rows(n,seat).some(c=>isLeash(c.action)));
 }
 assert.deepEqual(s,before);return {free,paid};
}
test('actual disclosed seed0/free v101: explicit optional Leash unlocks real Death Trap action without dice',()=>{
 const s=P.snapshot.parse(JSON.parse(readFileSync(new URL('./fixtures/practice-leash-completion-real.json',import.meta.url),'utf8')));
 assert.equal(s.active,2);assert.equal(s.phase,2);assert.equal(s.shootingCompletionStratagemWindow?.unit,'2-5');
 assert.deepEqual(P.deathTrapOptions(s,2,'2-5'),[]);
 const {free,paid}=verify(s,2,'2-5');
 assert.deepEqual(P.deathTrapOptions(free,2,'2-5'),[]);assert.deepEqual(P.deathTrapOptions(paid,2,'2-5'),[11]);
 assert.throws(()=>run(free,2,{type:'beginDeathTrap',unit:'2-5',area:11}));
 assert.doesNotThrow(()=>run(paid,2,{type:'beginDeathTrap',unit:'2-5',area:11}));
 assert.ok(rows(paid,2).some(c=>c.action.type==='beginDeathTrap'&&c.action.unit==='2-5'&&c.action.area===11));
});
function roster(name:string,keywords:string[]):P.Roster{return [{name,models:[{name,count:1,movement:8,wounds:12,toughness:10,save:3,leadership:7,oc:3,keywords,footprint:{shape:'round',diameter:100},weapons:[{name:'Stubber',range:24,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]}];}
function mirror(seat:P.Seat):P.Snapshot{
 const enemy=seat===1?2:1;
 let s=applyAction(P.initial,[],seat,{type:'setRoster',detachments:['Hunting Warpack'],roster:roster('War Dog witness',['CHAOS KNIGHTS','WAR DOG'])}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:roster('Enemy witness',['INFANTRY'])}).state;
 return {...s,firstPlayer:seat,active:seat,round:1,phase:2,pending:null,
  scores:{1:{primary:0,secondary:0,cp:1},2:{primary:0,secondary:0,cp:1}},
  layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===seat?20:30,y:20}})),
  shootingCompletionStratagemWindow:{unit:seat+'-0',phase:'1:'+seat+':2'}};
}
for(const seat of [1,2] as const)test('native Leash owner '+seat+', no CP/stale/ineligible windows do not emit',()=>{
 const s=mirror(seat),unit=seat+'-0',a=pay(unit);verify(s,seat,unit);
 const noCP=structuredClone(s);noCP.scores![seat]!.cp=0;
 const stale={...s,shootingCompletionStratagemWindow:{unit,phase:'2:'+seat+':2'}};
 const wrongPhase={...s,phase:3};const absent={...s,shootingCompletionStratagemWindow:undefined};
 const wrongDetachment={...s,rosterDetachments:{...s.rosterDetachments,[seat]:['Iconoclast Fiefdom']}};
 const dead={...s,models:s.models!.map(m=>m.owner===seat?{...m,wounds:0}:m)};
 for(const n of [noCP,stale,wrongPhase,absent,wrongDetachment,dead]){
  assert.deepEqual(P.shootingCompletionStratagemOptions(n,seat),[]);assert.throws(()=>run(n,seat,a));assert.throws(()=>run(n,seat,decline));
  assert.ok(!rows(n,seat).some(c=>isLeash(c.action)));
 }
 // A pending shot is a prior decision, not a Leash offer. No change to its owner.
 const shot=applyAction({...s,shootingCompletionStratagemWindow:undefined},[],seat,{type:'proposeShot',attacker:unit+'-0-0',target:(seat===1?2:1)+'-0-0-0',weapon:0}).state;
 const preceding={...shot,shootingCompletionStratagemWindow:s.shootingCompletionStratagemWindow};
 assert.deepEqual(P.shootingCompletionStratagemOptions(preceding,seat),[]);assert.ok(!rows(preceding,seat).some(c=>isLeash(c.action)));
});

test('Leash never preempts an earlier after-shot choice or required casualty allocation',()=>{
 const s=mirror(2);
 const post:P.Snapshot={...s,postShotChoice:[{owner:2,source:'2-0-0-0',rule:'Driven from Cover',targets:['1-0']}]};
 assert.deepEqual(P.shootingCompletionStratagemOptions(post,2),[]);assert.deepEqual(decisionOwners(post),[2]);
 assert.ok(!rows(post,2).some(c=>isLeash(c.action)));
 const damage:P.Snapshot={...post,floatingDeathDamage:{target:'1-0',wounds:1,rule:'Hazardous'}};
 assert.deepEqual(P.shootingCompletionStratagemOptions(damage,2),[]);assert.deepEqual(decisionOwners(damage),[1]);
 assert.deepEqual(rows(damage,2),[]);const c=rows(damage,1);assert.ok(c.some(x=>x.action.type==='allocateFloatingDeath'));assert.ok(!c.some(x=>isLeash(x.action)));
});

test('actual automated simulator accepts only completed owner choice and exact zero-entropy replay',async()=>{
 const {PracticeSimulator,contentHash}=await import('../apps/server/practice/simulator.ts');
 const s=P.snapshot.parse(JSON.parse(readFileSync(new URL('./fixtures/practice-leash-completion-real.json',import.meta.url),'utf8')));
 const config={rulesVersion:'leash-audit',layouts:[s.layout!],missionPack:s.missions?.pack};
 for(const a of [decline,pay('2-5')]){
  const sim=new PracticeSimulator(config,s,2412001,101),other=new PracticeSimulator(config,s,2412001,101);
  await assert.rejects(sim.dispatch(1,a));assert.equal(sim.version,101);
  const event=await sim.dispatch(2,a,{version:101});assert.deepEqual(event.random,[]);assert.equal(sim.version,102);
  await assert.rejects(sim.dispatch(2,a));assert.equal(sim.version,102);
  const replay=await other.dispatch(2,a,{version:101,exactRandom:event.random});assert.equal(contentHash(replay.after),contentHash(event.after));
  assert.deepEqual(P.shootingCompletionStratagemOptions(sim.snapshot(),2),[]);
 }
});
