import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as P from '@techlab/protocol';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {buildHierarchicalPlans} from '../apps/server/practice/hierarchical-strategy.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {printedWeaponPressure,rankVisibleTargetPackages,TARGET_PACKAGE_LIMITS} from '../apps/server/practice/target-package-quality.ts';
const read=(n:string)=>JSON.parse(fs.readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8'));
test('exact disclosed v61 source ranks printed gun suitability against mission-relevant alternative, not actual outcome',()=>{
 const s=read('practice-hierarchy-target-v61-public.json') as P.Snapshot,sha=contentHash(s);assert.equal(sha,'0475c78bff7f71b19b8dbe27b531c8ae66fdb7342affed515170f7e3d84dc05c');
 const prior=buildHierarchicalPlans(s,1).alternatives.find(a=>a.mode==='assault-interference');assert.equal(prior?.evidence.targetWitnesses[0]?.targetUnit,'2-6');
 const result=rankVisibleTargetPackages(s,1,buildTurnPlan(s,1),{reservedUnits:prior?.evidence.protectedHomeUnits});assert.equal(contentHash(s),sha);assert.ok(result.shortlistedTargets.includes('2-4'),'actual sole central control must be considered beyond focus six');
 console.log(JSON.stringify({v61:result}));assert.ok(result.packages.length>=2);assert.equal(result.packages[0].targetUnit,'2-4');const lead=result.packages[0];assert.ok(lead.objectiveContribution.some(o=>o.objective===1&&o.soleContributor&&o.staticRemovalChangesControl&&o.missionRelevant));assert.ok(lead.links.some(l=>l.witness.sourceModel==='1-3-0-0'&&l.witness.weapon===2));assert.ok(result.protocolChecks<=TARGET_PACKAGE_LIMITS.protocolChecks);assert.ok(lead.pressure.cover>0&&lead.pressure.fraction<1,'no predicted kill');
 const improved=buildHierarchicalPlans(s,1,undefined,{targetPackages:true}).alternatives.find(a=>a.mode==='assault-interference');
 assert.equal(improved?.evidence.targetPackage?.targetUnit,'2-4');
 assert.ok(improved?.tasks.filter(t=>t.kind==='attack').every(t=>t.targetUnit==='2-4'));
 const stopped=buildHierarchicalPlans(s,1,undefined,{targetPackages:true,stopped:()=>true}).alternatives.find(a=>a.mode==='assault-interference');
 assert.equal(stopped,undefined,'quality deadline does not start the unbounded legacy target scan');
 const old=result.considered.find(p=>p.targetUnit==='2-6');assert.ok(old);assert.ok(old.objectiveContribution.some(o=>o.objective===4&&!o.soleContributor&&!o.staticRemovalChangesControl));assert.ok(old.pressure.rank<lead.pressure.rank);
});
test('actual other-family Necron/Tyranid shooting snapshots and bounded unknown controls',()=>{
 const r=read('practice-secure-asset-real.json') as {seat:P.Seat;rows:{observation:P.Snapshot}[]};let found=0;
 for(const row of r.rows.filter(row=>row.observation.phase===2)){const s=row.observation,before=contentHash(s),a=rankVisibleTargetPackages(s,r.seat);assert.equal(contentHash(s),before);assert.ok(a.packages.length<=3&&a.protocolChecks<=32);for(const p of a.packages){assert.ok(p.pressure.cover<=p.pressure.ordinary+1e-9&&p.pressure.fraction>=0&&p.pressure.fraction<=1);assert.ok(p.links.every(l=>l.protocolWitness==='direct-target-predicate'&&l.witness.printedRange!==null));}found+=a.packages.length;}
 assert.ok(found>0,'at least one exact other family public target');
 const s=r.rows.find(row=>row.observation.phase===2)!.observation,cut=rankVisibleTargetPackages(s,r.seat,undefined,{stopped:()=>true});assert.equal(cut.complete,false);assert.equal(cut.protocolChecks,0);assert.equal(cut.packages.length,0);assert.ok(cut.unverifiedPairs>0);
 assert.equal(rankVisibleTargetPackages({...s,active:r.seat===1?2:1},r.seat).packages.length,0);
});
test('printed weapon pressure explains target toughness/save/stealth/FNP and unsupported one-shot uncertainty',()=>{
 const s=read('practice-hierarchy-target-v61-public.json') as P.Snapshot,shooter=s.models!.find(m=>m.id==='1-3-0-0')!,vehicle=s.models!.find(m=>m.id==='2-6-0-0')!,lieutenant=s.models!.find(m=>m.id==='2-4-0-0')!,w=P.boardModelProfile(s,shooter)!.weapons![2],v=P.boardModelProfile(s,vehicle)!,l=P.boardModelProfile(s,lieutenant)!;
 const victim=printedWeaponPressure(w,v,vehicle.wounds,P.baseDistance(shooter,vehicle),1,vehicle.keywords)!,support=printedWeaponPressure(w,l,lieutenant.wounds,P.baseDistance(shooter,lieutenant),1,lieutenant.keywords)!;
 assert.ok(victim.cover>0&&support.cover>0);assert.ok(support.cover/lieutenant.wounds>victim.cover/vehicle.wounds);assert.ok(printedWeaponPressure(w,{...l,rules:[]},lieutenant.wounds,P.baseDistance(shooter,lieutenant),1,lieutenant.keywords)!.cover>support.cover);
 assert.equal(printedWeaponPressure({...w,keywords:[...w.keywords,'One Shot']},v,vehicle.wounds,10,1,vehicle.keywords),undefined);assert.equal(printedWeaponPressure(w,v,vehicle.wounds,25,1,vehicle.keywords),undefined);
 assert.ok(support.uncertainties.length>0);
});
