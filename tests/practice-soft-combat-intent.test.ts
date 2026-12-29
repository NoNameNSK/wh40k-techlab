import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat,Command} from '@techlab/protocol';
import {buildSoftCombatIntents,buildTurnPlan,SOFT_COMBAT_TARGETS_PER_UNIT} from '../apps/server/practice/strategy.ts';
import {generateCandidates} from '../apps/server/practice/candidates.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../apps/server/practice/policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';

type Fixture={id:string;seat:Seat;version:number;snapshot:Snapshot;snapshotHash:string;lastPrefixDigest:string;sourceTapeFileSha256:string};
const rows=(JSON.parse(readFileSync(new URL('./fixtures/practice-soft-combat-disclosed.json',import.meta.url),'utf8')) as {rows:Fixture[]}).rows;
const original=(JSON.parse(readFileSync(new URL('./fixtures/practice-role-allocation-disclosed.json',import.meta.url),'utf8')) as {rows:Fixture[]}).rows;
const get=(id:string)=>structuredClone([...rows,...original].find(x=>x.id===id)!);
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const options={expanded:true,maxCandidates:48,maxEngineProbes:80,seed:0x50524143};
const prefix='experimental target-aware ';
const apply=(s:Snapshot,seat:Seat,a:Command['action'])=>withEvaluationSeed(options.seed,()=>applyAction(structuredClone(s),[],seat,a,s.layout?[s.layout]:[],s.missions?.pack)).state;
const verify=(r:Fixture)=>{
  assert.equal(contentHash(r.snapshot),r.snapshotHash);assert.match(r.sourceTapeFileSha256,/^[0-9a-f]{64}$/);
  assert.equal(r.snapshot.rosterSources,undefined);assert.equal(r.snapshot.setup?.privateFormations,undefined);
};
for(const id of ['opening-movement','assault-lucius','charge-declaration-no-displacement','necron-holder-movement-no-attacks']){
  test(id+': experimental agenda is deterministic, preserves exact legacy plan, printed ranges and public controls',()=>{
    const r=get(id),s=r.snapshot;verify(r);
    const p=buildTurnPlan(s,r.seat),hash=contentHash(p),agenda=buildSoftCombatIntents(s,r.seat,p);
    assert.equal(contentHash(p),hash);assert.deepEqual(buildTurnPlan(s,r.seat),p);
    assert.deepEqual(buildSoftCombatIntents(s,r.seat,p),agenda);
    assert.equal(contentHash(s),r.snapshotHash);assert.ok(agenda.length);
    for(const u of agenda){
      const a=p.assignments.find(x=>x.unit===u.unit);
      assert.equal(u.assignedTask,a?.task);assert.equal(u.assignedObjective,a?.objective);
      assert.deepEqual(u.suggestedReplacements,a?.replacements??[]);
      assert.ok(u.targets.length<=SOFT_COMBAT_TARGETS_PER_UNIT);
      for(const h of u.targets){
        const m=s.models!.find(x=>x.id===h.sourceModel)!,target=s.models!.find(x=>x.id===h.targetModel)!;
        assert.ok(m.position&&m.wounds>0&&target.position&&target.wounds>0&&target.owner!==r.seat);
        assert.equal(unit(target.id),h.targetUnit);assert.equal(h.printedRange,P.boardModelProfile(s,m)?.weapons?.[h.weapon].range);
      }
    }
  });
}
test('actual R3: added ranged alternative retains objective holder and visible printed-range lane; no hit or wound inference',()=>{
  const {snapshot:s,seat}=get('assault-lucius'),plan=buildTurnPlan(s,seat),agenda=buildSoftCombatIntents(s,seat,plan);
  const baseline=generateCandidates(s,seat,options),extra=generateCandidates(s,seat,{...options,combatIntents:agenda});
  const holder=agenda.find(u=>u.unit==='1-0')!;assert.deepEqual(holder.heldObjectives,[1]);assert.equal(holder.assignedTask,'hold');
  const c=extra.find(c=>c.reason.endsWith('retain visible lane')&&c.action.type==='reformUnit'&&unit(c.action.id)===holder.unit)!;
  assert.ok(c&&c.action.type==='reformUnit');assert.ok(!baseline.some(b=>contentHash(b.action)===contentHash(c.action)));
  const n=apply(s,seat,c.action),h=holder.targets.find(x=>x.kind==='ranged'&&c.reason.includes(x.targetUnit))!;
  const source=n.models!.find(x=>x.id===h.sourceModel)!,target=n.models!.find(x=>x.id===h.targetModel)!;
  assert.ok(h.printedRange!==null&&P.baseDistance(source,target)<=h.printedRange&&P.visibleToShooter(n,source,target));
  assert.ok(P.modelInObjectiveRange(source,n.layout!.objectives[1]));assert.equal(P.objectiveControlForState(n)[1].controller,seat);
  assert.deepEqual(n.models!.map(m=>m.wounds),s.models!.map(m=>m.wounds));
  assert.deepEqual(n.lastRangedAttackTurn,s.lastRangedAttackTurn);assert.deepEqual(n.charges,s.charges);
  const old=evaluatePracticeCandidate(s,seat,c.action),opt=evaluatePracticeCandidate(s,seat,c.action,{combatGeneration:'target-aware-v1'});
  assert.equal(old.heuristic,opt.heuristic);assert.deepEqual(old.features,opt.features);
});
test('actual R2 historical declarations without charge displacement: only new movement alternatives, not attack credit',()=>{
  const {snapshot:s,seat}=get('charge-declaration-no-displacement'),agenda=buildSoftCombatIntents(s,seat,buildTurnPlan(s,seat));
  const cs=generateCandidates(s,seat,{...options,combatIntents:agenda});
  const extra=cs.filter(x=>x.reason.startsWith(prefix));assert.ok(extra.length>=2);
  const holder=agenda.find(x=>x.unit==='2-2')!;assert.deepEqual(holder.heldObjectives,[4]);
  for(const c of extra){
    assert.equal(c.action.type,'reformUnit');if(c.action.type!=='reformUnit')continue;
    const action=c.action,n=apply(s,seat,action);assert.deepEqual(n.charges,s.charges);
    assert.deepEqual(n.lastRangedAttackTurn,s.lastRangedAttackTurn);assert.deepEqual(n.models!.map(m=>m.wounds),s.models!.map(m=>m.wounds));
    if(c.reason.includes('charge target lower bound')){
      const h=agenda.find(x=>x.unit===unit(action.id))!.targets.find(h=>c.reason.includes(prefix+h.targetUnit))!;
      assert.ok(P.eligibleChargeTargets(n,seat,n.models!.filter(m=>unit(m.id)===unit(action.id)&&m.position&&m.wounds>0),12).has(h.targetUnit));
    }
    assert.equal(P.objectiveControlForState(n)[4].controller,seat);
  }
});
test('actual Necron R2 previously no attacks: option can open a real visible lane while home remains controlled',()=>{
  const {snapshot:s,seat}=get('necron-holder-movement-no-attacks'),agenda=buildSoftCombatIntents(s,seat,buildTurnPlan(s,seat));
  const extra=generateCandidates(s,seat,{...options,combatIntents:agenda}).filter(c=>c.reason.includes('enter visible printed range'));
  assert.ok(extra.length);
  for(const c of extra){
    assert.ok(c.action.type==='reformUnit');const action=c.action,n=apply(s,seat,action);
    const h=agenda.find(x=>x.unit===unit(action.id))!.targets.find(h=>c.reason.includes(prefix+h.targetUnit))!;
    const source=n.models!.find(m=>m.id===h.sourceModel)!,target=n.models!.find(m=>m.id===h.targetModel)!;
    assert.ok(h.printedRange!==null&&P.baseDistance(source,target)<=h.printedRange&&P.visibleToShooter(n,source,target));
    assert.equal(P.objectiveControlForState(n)[3].controller,seat);
    assert.deepEqual(n.lastRangedAttackTurn,s.lastRangedAttackTurn);assert.deepEqual(n.models!.map(m=>m.wounds),s.models!.map(m=>m.wounds));
  }
});
test('artificial negative controls on actual observation: stale/dead target ignored, final round never promises next move',()=>{
  const {snapshot:s,seat}=get('assault-lucius'),agenda=buildSoftCombatIntents(s,seat,buildTurnPlan(s,seat));
  for(const m of s.models!)if(unit(m.id)==='2-3')m.wounds=0;
  const choices=generateCandidates(s,seat,{...options,combatIntents:agenda});
  assert.ok(choices.length);assert.ok(!choices.some(c=>c.reason.startsWith(prefix+'2-3 ')));
  s.round=5;
  assert.ok(buildSoftCombatIntents(s,seat,buildTurnPlan(s,seat)).flatMap(x=>x.targets).every(h=>h.feasibility!=='later-own-move-lower-bound'));
});
test('actual R3 and R2: same pass and ordinary first rotation, engine validity, bounded probes/candidates/hints',()=>{
  for(const r of rows){
    const s=r.snapshot,agenda=buildSoftCombatIntents(s,r.seat,buildTurnPlan(s,r.seat));let n=0;
    const baseline=generateCandidates(s,r.seat,{...options,maxCandidates:16,maxEngineProbes:16});
    const candidate=generateCandidates(s,r.seat,{...options,maxCandidates:16,maxEngineProbes:16,combatIntents:agenda,onEngineProbe:()=>n++});
    assert.ok(n<=16&&candidate.length<=16);
    const stop=candidate.findIndex(c=>c.reason.startsWith(prefix));
    assert.deepEqual(candidate.slice(0,stop===-1?Math.min(1,candidate.length):stop),baseline.slice(0,stop===-1?Math.min(1,candidate.length):stop));
    for(const c of candidate)assert.doesNotThrow(()=>apply(s,r.seat,c.action));
    assert.ok(candidate.filter(c=>c.reason.startsWith(prefix)).length<=agenda.length*2);assert.equal(contentHash(s),r.snapshotHash);
  }
});
test('lazy agenda is not consulted after immediate fallback exhausts cap/deadline; explicit experiment not allowed with search/model',async()=>{
  const {snapshot:s,seat}=get('assault-lucius');
  let probes=0,calls=0;
  const candidate=generateCandidates(s,seat,{...options,clock:()=>probes?3001:0,hardDeadlineMs:3000,deadlineMs:2850,
    combatIntents:()=>{calls++;return [];},onEngineProbe:()=>probes++});
  assert.equal(probes,1);assert.equal(calls,0);assert.equal(candidate.length,1);
  const old=await choosePracticeAction(s,seat,{maxSimulations:1,clock:()=>0});
  const opt=await choosePracticeAction(s,seat,{maxSimulations:1,clock:()=>0,combatGeneration:'target-aware-v1'});
  assert.ok(opt&&old);assert.equal(opt.combatGenerationUsed,'target-aware-v1');assert.equal(old.combatGenerationUsed,'legacy');
  assert.deepEqual({...opt,combatGenerationUsed:'legacy'},old);assert.ok(!old.combatIntents);
  await assert.rejects(choosePracticeAction(s,seat,{combatGeneration:'target-aware-v1',search:true}),/unmodified legacy/);
});

test('runtime generation mode accepts omitted/default or exact target-aware mode only',async()=>{
  const {snapshot:s,seat}=get('assault-lucius');
  for(const combatGeneration of ['legacy','',null,'unknown'])await assert.rejects(
    choosePracticeAction(s,seat,{maxSimulations:1,clock:()=>0,combatGeneration} as any),/unsupported explicit combatGeneration mode/);
  const opts={maxSimulations:80,clock:()=>0};
  const legacy=await choosePracticeAction(s,seat,opts);
  const experimental=await choosePracticeAction(s,seat,{...opts,combatGeneration:'target-aware-v1'});
  assert.equal(legacy?.combatGenerationUsed,'legacy');assert.equal(legacy?.combatIntents,undefined);
  assert.equal(experimental?.combatGenerationUsed,'target-aware-v1');assert.ok(experimental?.combatIntents?.length);
});
