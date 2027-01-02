import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot,Command,ModelProfile} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {generateCandidates,decisionOwners} from '../apps/server/practice/candidates.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
const profile=(name:string,tyr:boolean):ModelProfile=>({name,count:1,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords:tyr?['TYRANIDS','INFANTRY']:['ADEPTUS ASTARTES','INFANTRY'],footprint:{shape:'round',diameter:32},weapons:[{name:'Rifle',range:24,attacks:1,hit:3,strength:5,ap:0,damage:1,count:1,keywords:[]},{name:'Blade',range:null,attacks:1,hit:3,strength:5,ap:0,damage:1,count:1,keywords:[]}]});
function fixture(def:Seat,detachment='Invasion Fleet',cp=1,phase=2,attackerBoost=false){
 const atk=(3-def) as Seat;
 let s=applyAction(P.initial,[],def,{type:'setRoster',detachments:[detachment],roster:[{name:'Target brood',models:[profile('Target',true)]},{name:'Untargeted brood',models:[profile('Other',true)]}]}).state;
 s=applyAction(s,[],atk,{type:'setRoster',...(attackerBoost?{detachments:["Forgefather's Seekers"]}:{}),roster:[{name:'Shooter',models:[profile('Shooter',false)]}]}).state;
 s={...s,firstPlayer:atk,active:atk,round:2,phase,pending:null,preBattle:undefined,scores:{1:{primary:0,secondary:0,cp:def===1?cp:1},2:{primary:0,secondary:0,cp:def===2?cp:1}},layout:{id:'plain',name:'Plain',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===atk?20:m.id.startsWith(def+'-0-')?(phase===4?21.5:24):30,y:20}}))};
 const shooter=s.models!.find(m=>m.owner===atk)!,target=s.models!.find(m=>m.id.startsWith(def+'-0-'))!;
 if(phase===4)s={...s,fightMovement:{phase:`2:${atk}:4`,pileIn:{passes:[atk,def],moved:[atk+'-0',def+'-0']},consolidate:{passes:[],moved:[]},initialEngagement:[atk+'-0',def+'-0']}};
 return {s:applyAction(s,[],atk,{type:'proposeShot',attacker:shooter.id,target:target.id,weapon:phase===4?1:0,...(phase===4?{mode:'melee' as const}:{})}).state,def,atk,target,shooter};
}
const pay=(def:Seat):Command['action']=>({type:'useRosterStratagem',rule:'Rapid Regeneration',units:[def+'-0']});
const got=(s:Snapshot,def:Seat,maxEngineProbes=256)=>generateCandidates(observePlayer(s,def),def,{maxEngineProbes,clock:()=>0}).map(c=>c.action);
for(const def of [1,2] as const){
 test('Rapid Regeneration legal optional defence, free approval preserved, seat '+def,async()=>{
  const {s,atk,target}=fixture(def),before=contentHash(s);
  assert.deepEqual(decisionOwners(s),[def]);assert.deepEqual(got(s,atk),[]);assert.deepEqual(got(s,def),[{type:'approve'},pay(def)]);
  assert.deepEqual(got(s,def,1),[{type:'approve'}]);assert.equal(contentHash(s),before);
  const sim=new PracticeSimulator({rulesVersion:'test',layouts:[s.layout!]},s,123);
  const paid=await sim.dispatch(def,pay(def),{exactRandom:[]});assert.deepEqual(paid.random,[]);assert.equal(paid.after.scores![def]!.cp,0);assert.equal(paid.after.pending?.type,'shot');assert.equal(P.feelNoPainThreshold(paid.after,target),6);assert.deepEqual(got(sim.snapshot(),def),[{type:'approve'}]);
 });
 test('Rapid Regeneration excludes non-target/no CP/non-Invasion/without declaration/used target, seat '+def,()=>{
  const {s}=fixture(def);
  assert.deepEqual(P.rosterStratagemTargets(s,def,'Rapid Regeneration',true).map(x=>x.unit),[def+'-0']);
  assert.deepEqual(got(fixture(def,'Invasion Fleet',0).s,def),[{type:'approve'}]);
  assert.deepEqual(got(fixture(def,'Assimilation Swarm').s,def),[{type:'approve'}]);
  assert.ok(!got({...s,pending:null},def).some(a=>a.type==='useRosterStratagem'&&a.rule==='Rapid Regeneration'));
  const used=applyAction(s,[],def,pay(def)).state;
  const replenished={...used,scores:{...used.scores,[def]:{...used.scores![def],cp:2}}};
  assert.deepEqual(got(replenished,def),[{type:'approve'}]);
  assert.throws(()=>applyAction(s,[],def,{type:'useRosterStratagem',rule:'Rapid Regeneration',units:[def+'-1']}));
 });
}

for(const def of [1,2] as const){
 test('Rapid Regeneration legal Fight target, seat '+def,()=>{
  const {s}=fixture(def,'Invasion Fleet',1,4);assert.deepEqual(got(s,def),[{type:'approve'},pay(def)]);
  assert.equal(applyAction(s,[],def,pay(def)).state.scores![def]!.cp,0);
 });
 test('Attacker after-target stratagem resolves before Rapid Regeneration, seat '+def,()=>{
  const {s,atk}=fixture(def,'Invasion Fleet',1,2,true);
  assert.ok(P.pendingAttackStratagemOptions(s).some(o=>o.rule==='Crucible of Battle'));
  assert.deepEqual(decisionOwners(s),[atk]);assert.deepEqual(got(s,def),[]);
  const attackChoices=got(s,atk);assert.ok(attackChoices.some(a=>a.type==='useRosterStratagem'&&a.rule==='Crucible of Battle'));
  assert.ok(attackChoices.some(a=>a.type==='declineAttackStratagem'));
  const declined=applyAction(s,[],atk,{type:'declineAttackStratagem'}).state;
  assert.deepEqual(decisionOwners(declined),[def]);assert.deepEqual(got(declined,def),[{type:'approve'},pay(def)]);
 });
}

test('pending defender within-call plan analysis reuse is exact for both seats, CP, styles and differing postures',async()=>{
 const {buildTurnPlan,positionFeatures,buildTurnPlanAndPositionFeatures}=await import('../apps/server/practice/strategy.ts');
 const {choosePracticeAction}=await import('../apps/server/practice/policy.ts');
 for(const def of [1,2] as const)for(const cp of [0,1]){
  const {s,atk}=fixture(def,'Invasion Fleet',cp);const obs=observePlayer(s,def),before=contentHash(obs);
  for(const style of ['balanced','defensive','aggressive','missions'] as const){
   for(const round of [2,5]){
    const state={...obs,round,scores:{...obs.scores,[def]:{...obs.scores![def],primary:round===5?10:0}}};
    const oldPlan=buildTurnPlan(state,def,undefined,style,'legacy'),oldFeatures=positionFeatures(state,def,style),current=buildTurnPlanAndPositionFeatures(state,def,style,'legacy');
    assert.deepEqual(current.plan,oldPlan);assert.deepEqual(current.features,oldFeatures);
    const featureHash=contentHash(current.features);
    if(current.plan.own.length)current.plan.own[0].value+=100000;
    assert.equal(contentHash(current.features),featureHash); // no mutable result alias
   }
  }
  const options={layouts:[obs.layout!],style:'balanced' as const,clock:()=>0,budgetMs:3000,maxSimulations:256,plannerSeed:0x1357f00d};
  // Externally provided matching plan exercises the original independent
  // feature path; the internal path must produce the same exact decision.
  const plan=buildTurnPlan(obs,def,undefined,'balanced','legacy');
  const old=await choosePracticeAction(obs,def,{...options,plan});
  const reused=await choosePracticeAction(obs,def,options);
  assert.ok(old&&reused);assert.deepEqual(reused,old);
  const stale=structuredClone(plan);stale.own[0].value+=100000;
  const provided=await choosePracticeAction(obs,def,{...options,plan:stale});
  assert.ok(provided);assert.deepEqual(provided.features,old.features);
  assert.deepEqual(got(obs,def),cp?[{type:'approve'},pay(def)]:[{type:'approve'}]);
  assert.deepEqual(got(obs,def,1),[{type:'approve'}]);
  assert.equal(await choosePracticeAction(obs,atk,options),undefined);
  assert.equal(contentHash(obs),before);
 }
});

test('pending defender fitted-model and role-aware modes retain their independent feature path',async()=>{
 const {buildTurnPlan}=await import('../apps/server/practice/strategy.ts');
 const {choosePracticeAction}=await import('../apps/server/practice/policy.ts');
 const {INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION}=await import('../apps/server/practice/intent-features-v3.ts');
 const {PRACTICE_INTENT_MODEL_VERSION,isPracticeIntentModel}=await import('../apps/server/practice/intent-model.ts');
 const n=INTENT_FEATURE_NAMES.length;
 const model:import('../apps/server/practice/intent-model.ts').PracticeIntentModel={
  version:PRACTICE_INTENT_MODEL_VERSION,featureVersion:INTENT_FEATURE_VERSION,featureNames:[...INTENT_FEATURE_NAMES],
  rulesVersion:'test',datasetSha256:'a'.repeat(64),splitManifestSha256:'b'.repeat(64),
  cap:2,epochs:1,learningRate:.15,l2:.1,trainingPairs:1,mean:Array(n).fill(0),scale:Array(n).fill(1),weights:Array(n).fill(0),
  metrics:{},parity:[],sha256:'c'.repeat(64)};
 assert.ok(isPracticeIntentModel(model));
 for(const def of [1,2] as const){
  const {s}=fixture(def),obs=observePlayer(s,def),before=contentHash(obs);
  const options={layouts:[obs.layout!],style:'balanced' as const,clock:()=>0,budgetMs:3000,maxSimulations:256,plannerSeed:0x1357f00d};
  const rolePlan=buildTurnPlan(obs,def,undefined,'balanced','role-aware-candidate');
  const explicitlyIndependent=await choosePracticeAction(obs,def,{...options,roleAllocation:'role-aware-candidate',plan:rolePlan});
  const role=await choosePracticeAction(obs,def,{...options,roleAllocation:'role-aware-candidate'});
  assert.ok(role&&explicitlyIndependent);assert.equal(role.roleAllocationUsed,'role-aware-candidate');assert.deepEqual(role,explicitlyIndependent);
  const legacyPlan=buildTurnPlan(obs,def,undefined,'balanced','legacy');
  const modelIndependent=await choosePracticeAction(obs,def,{...options,model,plan:legacyPlan});
  const fitted=await choosePracticeAction(obs,def,{...options,model});
  assert.ok(fitted&&modelIndependent);assert.equal(fitted.intentScored,true);assert.equal(fitted.intentFallback,false);
  assert.equal(fitted.intentResidual,0);assert.deepEqual(fitted,modelIndependent);
  assert.equal(contentHash(obs),before);
 }
});
