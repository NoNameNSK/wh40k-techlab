import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {objectiveControlForState,objectiveMissionActions,cleanseOptions,modelInObjectiveRange,type Snapshot,type Seat} from '@techlab/protocol';
import {buildTurnPlan,scoreCandidate,type TurnPlan} from '../apps/server/practice/strategy.ts';
import {buildExercises,buildBoundaryExercises} from '../apps/server/practice/exercises.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../apps/server/practice/policy.ts';
import {loadPracticeScenario} from '../apps/server/practice/scenarios.ts';

type Fixture={id:string;seat:Seat;round:number;source:string;prefixEntries:number;snapshotHash:string;snapshot:Snapshot;sourceTapeFileSha256:string;lastPrefixDigest:string};
const saved=JSON.parse(readFileSync(new URL('./fixtures/practice-role-allocation-disclosed.json',import.meta.url),'utf8')) as {version:string;rows:Fixture[]};
const fixture=(id:string)=>structuredClone(saved.rows.find(r=>r.id===id)!);
const plan=(s:Snapshot,seat:Seat,prev?:TurnPlan)=>buildTurnPlan(s,seat,prev,'balanced','role-aware-candidate');
function verifyPlan(row:Fixture){
  const s=row.snapshot,before=contentHash(s);
  assert.equal(before,row.snapshotHash);assert.match(row.sourceTapeFileSha256,/^[a-f0-9]{64}$/);
  assert.equal(row.lastPrefixDigest,before); // all four battle checkpoints are publicly revealed
  assert.equal(s.rosterSources,undefined);assert.equal(s.setup?.privateFormations,undefined);
  assert.equal(s.missions?.privateChoices,undefined);assert.equal(s.missions?.privateDispositions,undefined);
  const p=plan(s,row.seat);
  assert.equal(contentHash(s),before);
  assert.deepEqual(p,plan(s,row.seat));
  assert.equal(new Set(p.assignments.map(a=>a.unit)).size,p.assignments.length);
  return p;
}
test('actual 3-unit opening: secure home, attainable forward role, preserve meaningful assault',()=>{
  const row=fixture('opening-three-units-home-and-combat'),s=row.snapshot,p=verifyPlan(row);
  const old=buildTurnPlan(s,row.seat);
  assert.equal(old.assignments.filter(a=>a.objective!==undefined).length,3);
  assert.ok(!old.assignments.some(a=>p.objectives[a.objective??-1]?.territory==='home'));
  const home=p.objectives.find(o=>o.territory==='home')!;
  const hold=p.assignments.find(a=>a.objective===home.objective);
  assert.ok(hold&&hold.task==='hold'&&hold.coverageEssential&&hold.feasibility==='occupant');
  assert.ok(s.models!.some(m=>m.owner===row.seat&&m.id.startsWith(hold.unit+'-')&&modelInObjectiveRange(m,s.layout!.objectives[home.objective])));
  const forward=p.assignments.find(a=>a.objective!==undefined&&p.objectives[a.objective].territory==='forward');
  assert.ok(forward&&forward.feasibility==='normal-lower-bound');
  const reserve=p.assignments.find(a=>a.combatReserved);
  assert.ok(reserve&&reserve.objective===undefined&&reserve.task==='engage'&&reserve.targetUnit);
  assert.equal(p.assignments.length,3);
});
test('actual R4 deficit drops remote low-value objective while preserving home and attainable scoring',()=>{
  const row=fixture('late-behind-unreachable-remote'),p=verifyPlan(row);
  assert.equal(p.posture,'recover-deficit');assert.equal(p.score.margin,-15);
  assert.equal(p.assignments.filter(a=>a.combatReserved).length,0);
  assert.ok(p.assignments.some(a=>a.feasibility==='occupant'&&a.objective!==undefined&&p.objectives[a.objective].territory==='home'));
  assert.ok(p.assignments.some(a=>a.task==='deny'&&a.feasibility==='normal-lower-bound'));
  assert.ok(p.assignments.every(a=>a.objective===undefined||a.feasibility!==undefined));
});
test('actual R5 lead: preserve indispensable three holders, do not force combat reserve or impossible last-turn capture',()=>{
  const row=fixture('late-ahead-protect-holders'),p=verifyPlan(row);
  assert.equal(p.posture,'protect-lead');assert.equal(p.score.margin,14);
  assert.equal(p.assignments.filter(a=>a.task==='hold'&&a.feasibility==='occupant').length,3);
  assert.equal(p.assignments.filter(a=>a.combatReserved).length,0);
  assert.ok(p.assignments.some(a=>a.objective!==undefined&&p.objectives[a.objective].territory==='home'));
});
test('actual R5 deficit: no false OC capture, synthetic attainable contested control restores mission allocation',()=>{
  const row=fixture('last-turn-contested-deficit'),s=row.snapshot,p=verifyPlan(row);
  assert.equal(p.score.margin,-3);assert.ok(!p.assignments.some(a=>a.combatReserved));
  const centre=p.objectives.find(o=>o.ours===2&&o.theirs===3)!;assert.ok(centre);
  // Both available infantry contribute only OC1 each; the Mauler holds home.
  assert.ok(p.assignments.some(a=>a.task==='hold'&&a.objective!==undefined&&p.objectives[a.objective].territory==='home'));
  assert.ok(!p.assignments.some(a=>a.objective===centre.objective&&a.task==='capture'));
  const targetUnit=s.models!.find(m=>m.owner===row.seat&&m.position&&m.wounds>0&&modelInObjectiveRange(m,s.layout!.objectives[centre.objective]))!;
  targetUnit.oc=4;
  s.objectiveState=objectiveControlForState(s).map(x=>({controller:x.controller}));
  const attainable=plan(s,row.seat);
  assert.ok(attainable.assignments.some(a=>a.objective===centre.objective&&a.task==='hold'));
  assert.ok(!attainable.assignments.some(a=>a.combatReserved));
});
test('dead prior holder requires successor; legal Secure Asset action and home exclusion survive role candidate',async()=>{
  const e=(await buildExercises()).find(c=>c.id==='S05')!;
  const s=structuredClone(e.state),dead=s.models!.find(m=>m.owner===1&&m.name==='Psychophage')!;
  const backup=s.models!.find(m=>m.owner===1&&m.name==='Lictor')!;
  s.missions!.players![1].primary='Vital Link';dead.position={x:30,y:22};dead.wounds=dead.maxWounds;
  s.objectiveState=objectiveControlForState(s).map(x=>({controller:x.controller}));
  const prior=plan(s,1);dead.wounds=0;dead.position=null;
  s.objectiveState=objectiveControlForState(s).map(x=>({controller:x.controller}));
  const after=plan(s,1,prior);
  assert.ok(after.assignments.some(a=>a.unit===backup.id.split('-').slice(0,2).join('-')&&a.objective===1));
  assert.ok(!after.assignments.some(a=>a.unit===dead.id.split('-').slice(0,2).join('-')));
  assert.ok(!after.assignments.some(a=>a.combatReserved));
  s.missions!.players![1].primary='Secure Asset';s.missions!.players![1].active=['cleanse'];
  s.phase=2;s.round=3;s.pending=null;
  const home=s.layout!.objectives.findIndex(o=>o.name.startsWith('Домашняя цель защитника'));
  backup.position={...s.layout!.objectives[home].marker!};
  s.objectiveState=objectiveControlForState(s).map(x=>({controller:x.controller}));
  let a=plan(s,1);assert.equal(a.objectives[home].action,undefined);
  assert.ok(!a.assignments.some(x=>x.objective===home&&x.task==='mission'));
  assert.ok(!objectiveMissionActions(s,1).some(x=>x.objective===home));assert.ok(!cleanseOptions(s,1,backup.id).includes(home));
  backup.position={...s.layout!.objectives[1].marker!};
  s.objectiveState=objectiveControlForState(s).map(x=>({controller:x.controller}));
  const option=objectiveMissionActions(s,1).find(x=>x.objective===1);assert.ok(option);
  a=plan(s,1);assert.ok(a.assignments.some(x=>x.unit===option.unit&&x.objective===1&&x.task==='mission'));
  assert.ok(!a.assignments.some(x=>x.combatReserved));
  const sim=new PracticeSimulator(e.config,s,23);
  const event=await sim.dispatch(1,{type:'beginObjectiveMissionAction',unit:option.unit,objective:1});
  assert.ok(event.after.primaryObjectiveActions?.length);
});
test('real Secure Asset masked Necron fixtures: candidate never assigns illegal home or nonlegal shooting mission',()=>{
  const data=JSON.parse(readFileSync(new URL('./fixtures/practice-secure-asset-real.json',import.meta.url),'utf8'));
  for(const r of data.rows){
    const s=r.observation as Snapshot,p=plan(s,data.seat);
    assert.equal(p.objectives[r.homeObjective].action,undefined);
    assert.ok(!p.assignments.some(a=>a.objective===r.homeObjective&&a.task==='mission'));
    assert.ok(p.objectives.some(o=>o.objective!==r.homeObjective&&o.action==='Secure Asset'));
    if(s.phase===2){
      const legal=objectiveMissionActions(s,data.seat);
      for(const a of p.assignments.filter(a=>a.task==='mission')){
        const o=p.objectives[a.objective!];
        assert.ok(o.action==='Guard'||o.action==='Cleanse'&&cleanseOptions(s,data.seat,a.unit).includes(o.objective)||
          legal.some(x=>x.unit===a.unit&&x.objective===o.objective&&x.name===o.action));
      }
    }
    assert.equal(contentHash(s),r.maskedObservationSha);
  }
});
test('actual opening movement: role-aware policy chooses and executes an engine-legal displacement',async()=>{
  const row=fixture('opening-movement'),s=row.snapshot,p=verifyPlan(row);
  assert.equal(s.phase,1);assert.equal(s.active,row.seat);
  const scenario=await loadPracticeScenario(),opts={layouts:scenario.layouts,missionPack:scenario.missionPack,plannerSeed:11,budgetMs:6000,maxSimulations:256,roleAllocation:'role-aware-candidate' as const};
  const sim=new PracticeSimulator(scenario.config,s,127531);
  const source=sim.snapshot(),decision=await choosePracticeAction(source,row.seat,opts);
  assert.ok(decision);assert.equal(decision.action.type,'reformUnit',JSON.stringify(decision.explanation));
  assert.equal(decision.fallback,false);
  const event=await sim.dispatch(row.seat,decision.action);
  assert.notDeepEqual(event.before.models?.map(m=>m.position),event.after.models?.map(m=>m.position));
  const home=p.objectives.find(o=>o.territory==='home')!;
  assert.equal(objectiveControlForState(event.after)[home.objective]?.controller,row.seat);
  assert.equal(contentHash(source),row.snapshotHash);
});

test('candidate preserves the prescribed first-action preference in all 20 actual school cases',async()=>{
  const cases=[...await buildExercises(),...await buildBoundaryExercises()];
  for(const c of cases){
    const values:number[]=[];
    for(const v of c.variants){
      const sim=new PracticeSimulator(c.config,c.state,c.seed),step=v.steps[0],before=sim.observe(c.seat),p=plan(before,c.seat);
      try{await sim.dispatch(step.seat,step.action);values.push(scoreCandidate(before,sim.observe(c.seat),c.seat,step.action,p).score);}
      catch(e){if(!step.mayReject)throw e;values.push(-Infinity);}
    }
    assert.ok(values[0]>=values[1],c.id+' first-action ranking '+JSON.stringify(values));
  }
});

test('role allocation is opt-in and cannot silently use a model trained under prior plan semantics',async()=>{
  const row=fixture('opening-three-units-home-and-combat');
  const old=buildTurnPlan(row.snapshot,row.seat);
  assert.deepEqual(old,buildTurnPlan(row.snapshot,row.seat,undefined,'balanced','legacy'));
  assert.notDeepEqual(old,plan(row.snapshot,row.seat));
  await assert.rejects(choosePracticeAction(row.snapshot,row.seat,{roleAllocation:'role-aware-candidate',
    model:{version:'practice-linear-ranker-v1'} as import('../apps/server/practice/learning.ts').PracticeModel}),/fresh feature\/model training/);
});
