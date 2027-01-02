import {screenProposal} from '../scripts/practice/screen-proposal.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildTurnPlan, analyzeArmy, scorePosition, scoreCandidate } from '../apps/server/practice/strategy.ts';
import { evaluateVariant, buildBoundaryExercises, buildExercises, exerciseSnapshot, runExercises } from '../apps/server/practice/exercises.ts';
import { observePlayer } from '../apps/server/practice/observation.ts';
import { PracticeSimulator, contentHash } from '../apps/server/practice/simulator.ts';
import { realArmies } from './agent-player-real-rosters.ts';

test('current catalogue profiles produce distinct mission and combat roles', ()=>{
  const [own,enemy]=realArmies();
  const state=exerciseSnapshot(own,enemy,{1:[],2:[]},0,{firstPlayer:undefined});
  const roles=analyzeArmy(state,1);
  assert.ok(roles.every(r=>r.living===1&&r.oc>=0&&r.maxWounds>0&&r.value>0));
  assert.equal(roles.find(r=>r.name==='Exocrine')?.role,'fire-support');
  assert.equal(roles.find(r=>r.name==='Psychophage')?.role,'runner');
  assert.ok(roles.some(r=>r.role==='assault'));
  assert.ok(analyzeArmy(state,2).some(r=>r.meleePower>0));
});

test('Vital Link plan replaces a dead holder with the living backup; no dead actor receives a task',async()=>{
  const cases=await buildExercises(),state=structuredClone(cases.find(c=>c.id==='S05')!.state);
  const holder=state.models!.find(m=>m.owner===1&&m.name==='Psychophage')!;
  const backup=state.models!.find(m=>m.owner===1&&m.name==='Lictor')!;
  holder.wounds=holder.maxWounds;holder.position={x:30,y:22};
  state.missions!.players![1].primary='Vital Link';
  const previous=buildTurnPlan(state,1);
  const old=previous.assignments.find(a=>a.objective===1);
  assert.equal(old?.unit,holder.id.split('-').slice(0,2).join('-'));
  assert.ok(old?.replacements.includes(backup.id.split('-').slice(0,2).join('-')));
  assert.equal(old?.deadline.window,'turn-end');
  holder.wounds=0;holder.position=null;
  const following=buildTurnPlan(state,1,previous);
  assert.equal(following.assignments.find(a=>a.objective===1)?.unit,backup.id.split('-').slice(0,2).join('-'));
  assert.ok(following.assignments.every(a=>a.unit!==old?.unit));
});

test('late lead and deficit change the priority of held and contested objectives; maximising material is not victory',async()=>{
  const ex=(await buildExercises()).find(c=>c.id==='S10')!;
  const ahead=structuredClone(ex.state),behind=structuredClone(ex.state);
  ahead.scores![1].primary=43;behind.scores![1].primary=19;
  // Make the same position for both scoring contexts; one goal currently held.
  ahead.models!.find(m=>m.owner===1)!.position={x:30,y:22};
  behind.models!.find(m=>m.owner===1)!.position={x:30,y:22};
  ahead.objectiveState![1]={controller:1};behind.objectiveState![1]={controller:1};
  const a=buildTurnPlan(ahead,1),b=buildTurnPlan(behind,1);
  assert.equal(a.posture,'protect-lead');assert.equal(b.posture,'recover-deficit');
  assert.ok(a.objectives[1].priority>b.objectives[1].priority);
  assert.ok(b.objectives[2].priority>a.objectives[2].priority);
  const losing=structuredClone(behind);losing.finished='Завершено пять раундов';
  losing.models!.filter(m=>m.owner===2).forEach(m=>m.wounds=0);
  const winning=structuredClone(ahead);winning.finished='Завершено пять раундов';
  winning.models!.filter(m=>m.owner===1).forEach(m=>m.wounds=0);
  assert.ok(scorePosition(winning,1)>scorePosition(losing,1));
});

test('seat-visible strategic plan and candidate scoring invariant to sealed enemy mission/formation choices',async()=>{
  const input=structuredClone((await buildExercises())[1].state);
  const changed=structuredClone(input);
  input.missions!.privateChoices={2:{disposition:'Take and Hold',mode:'tactical',fixed:[]}};
  changed.missions!.privateChoices={2:{disposition:'Disruption',mode:'fixed',fixed:['assassination','bring-it-down']}};
  input.setup!.privateFormations={2:{reserves:[],passengers:[]}};
  changed.setup!.privateFormations={2:{reserves:[0],passengers:[]}};
  const v1=observePlayer(input,1),v2=observePlayer(changed,1);
  assert.deepEqual(buildTurnPlan(v1,1),buildTurnPlan(v2,1));
  assert.equal(scorePosition(v1,1),scorePosition(v2,1));
  const a=(await buildExercises())[1];
  const one=new PracticeSimulator(a.config,input,43),two=new PracticeSimulator(a.config,changed,73);
  // Use the same legal movement in both different random conditions.
  const action=a.variants[0].steps[0].action;
  const x=await one.dispatch(1,action),y=await two.dispatch(1,action);
  assert.deepEqual(scoreCandidate(v1,observePlayer(x.after,1),1,action),scoreCandidate(v2,observePlayer(y.after,1),1,action));
});

test('ten tactical competencies tested using engine actions; final score, CP and response are preserved',async()=>{
  const scenarios=await buildExercises();
  const before=scenarios.map(c=>contentHash(c.state));
  const report=await runExercises(scenarios);
  assert.deepEqual(scenarios.map(c=>contentHash(c.state)),before);
  assert.equal(report.length,10);
  assert.deepEqual(report.filter(r=>!r.passed).map(r=>({id:r.id,variants:r.variants})),[]);
  const deployment=report.find(r=>r.id==='S01')!;
  assert.match(deployment.variants[1].rejected[0],/границы поля/);
  const screen=report.find(r=>r.id==='S03')!;
  assert.match(screen.variants[0].rejected[0],/сквозь эту модель/);
  assert.equal(screen.variants[1].rejected.length,0);
  const cp=report.find(r=>r.id==='S08')!;
  assert.deepEqual(cp.variants[0].vp,cp.variants[1].vp);
  assert.equal(cp.variants[0].cp! - cp.variants[1].cp!,1);
  const denial=report.find(r=>r.id==='S09')!;
  assert.ok(denial.variants[0].vp!.theirs<denial.variants[1].vp!.theirs);
  const last=report.find(r=>r.id==='S10')!;
  assert.ok(last.variants.every(v=>v.finished));
  assert.ok(last.variants[0].vp!.ours>last.variants[0].vp!.theirs);
  assert.ok(last.variants[1].vp!.ours<last.variants[1].vp!.theirs);
  console.log(JSON.stringify({competencies:report.map(r=>({id:r.id,pass:r.passed,metric:r.variants.map(v=>v.metric)})),
    commands:report.flatMap(r=>r.variants).reduce((sum,v)=>sum+v.actualCommands,0)}));
});


test('every competence has a boundary exercise: exact geometry, CP, tied OC and terminal tie',async()=>{
  const scenarios=await buildBoundaryExercises();
  const report=await runExercises(scenarios);
  assert.equal(report.length,10);
  assert.deepEqual(report.filter(r=>!r.passed),[]);
  assert.match(report.find(r=>r.id==='B02')!.variants[1].rejected[0],/12.05/);
  // A temporary movement draft may be accepted; the engine must reject
  // finishing the phase with its end position in engagement range.
  assert.match(report.find(r=>r.id==='B03')!.variants[1].rejected[0],/Конечная позиция в зоне боя/);
  assert.match(report.find(r=>r.id==='B06')!.variants[1].rejected[0],/Lone Operative/);
  assert.match(report.find(r=>r.id==='B08')!.variants[1].rejected[0],/Переброс Advance сейчас недоступен/);
  const terminal=report.find(r=>r.id==='B10')!;
  assert.deepEqual(terminal.variants[0].vp,{ours:48,theirs:48});
  assert.equal(terminal.variants[0].finished,true);
  console.log(JSON.stringify({boundary:report.map(r=>({id:r.id,pass:r.passed,metric:r.variants.map(v=>v.metric)})),
    commands:report.flatMap(r=>r.variants).reduce((sum,v)=>sum+v.actualCommands,0)}));
});


// Regression uses actual engine action options, not a mocked reward or victory.
// Home names are taken from Armageddon layouts; both own-home and the enemy
// home are checked, because only the former is excluded by the engine.
test('Secure Asset and Cleanse do not assign a mission action on own home',async()=>{
  const {objectiveMissionActions,cleanseOptions,objectiveControlForState,cpTurn}=await import('@techlab/protocol');
  const source=(await buildExercises()).find(c=>c.id==='S05')!;
  const s=structuredClone(source.state);
  s.setup={...s.setup!,defender:1};
  s.missions!.players![1].primary='Secure Asset';
  s.missions!.players![1].mode='tactical';
  s.missions!.players![1].active=['cleanse'];
  s.round=3;s.active=1;s.pending=null;
  const home=s.layout!.objectives.findIndex(o=>o.name.startsWith('Домашняя цель защитника'));
  const forward=s.layout!.objectives.findIndex(o=>o.name.startsWith('Центральная'));
  assert.ok(home>=0&&forward>=0,'fixture needs the real named objectives');
  const actor=s.models!.find(m=>m.owner===1&&m.position&&m.wounds>0&&m.oc>0)!;
  const homePoint=s.layout!.objectives[home].marker!;
  actor.position={...homePoint};
  s.models!.filter(m=>m.id!==actor.id).forEach(m=>{m.position=null;});
  s.objectiveState=objectiveControlForState(s).map(row=>({controller:row.controller}));
  for(const phase of [0,1,2]){
    s.phase=phase;const plan=buildTurnPlan(s,1);
    assert.equal(plan.objectives[home].action,undefined);
    assert.equal(plan.objectives[forward].action,'Secure Asset');
    assert.ok(!plan.assignments.some(a=>a.objective===home&&a.task==='mission'));
  }
  assert.ok(!objectiveMissionActions(s,1).some(o=>o.objective===home));
  assert.ok(!cleanseOptions(s,1,actor.id).includes(home));
  const enemyHome=s.layout!.objectives.findIndex(o=>o.name.startsWith('Домашняя цель атакующего'));
  assert.equal(buildTurnPlan(s,1).objectives[enemyHome].action,'Secure Asset');
  // Positive control: moving the same available unit to a non-home marker
  // produces an engine-known legal action, not just a planner label.
  actor.position={...s.layout!.objectives[forward].marker!};
  s.objectiveState=objectiveControlForState(s).map(row=>({controller:row.controller}));
  const eligible=objectiveMissionActions(s,1).find(entry=>entry.objective===forward);
  assert.ok(eligible);
  const plan=buildTurnPlan(s,1);
  assert.ok(plan.assignments.some(a=>a.unit===eligible.unit&&a.objective===forward&&a.task==='mission'));
  s.primaryObjectiveActions=[{owner:1,unit:eligible.unit,objective:forward,turn:cpTurn(s),mission:'Secure Asset'}];
  s.unitActions={[eligible.unit]:cpTurn(s)};
  assert.ok(!objectiveMissionActions(s,1).length);
  assert.ok(!buildTurnPlan(s,1).objectives.some(o=>o.action==='Secure Asset'));
});

// Real, replay-verified training checkpoints. The fixture holds only the
// acting player's masked observation and provenance digests, not the tape,
// hidden choices, future random stream, or the independent holdout.
test('Secure Asset real R3/R5 Necron plans preserve forward objectives without impossible home mission',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {objectiveMissionActions,cleanseOptions,snapshot}=await import('@techlab/protocol');
  type Row={sourceVersion:number;sourceTapePrefixSha:string;maskedObservationSha:string;round:number;phase:number;
    homeObjective:number;previousImpossibleMissionUnit:string|null;observation:import('@techlab/protocol').Snapshot};
  const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-secure-asset-real.json',import.meta.url),'utf8')) as {
    version:string;sourceTapeSha:string;seat:1|2;rows:Row[]};
  assert.equal(fixture.version,'practice-secure-asset-real-v1');
  assert.match(fixture.sourceTapeSha,/^[a-f0-9]{64}$/);
  assert.deepEqual(fixture.rows.map(r=>r.sourceVersion),[31,106,114,187,197]);
  const seat=fixture.seat;assert.equal(seat,1);
  for(const row of fixture.rows){
    const s=row.observation,context='source version '+row.sourceVersion;
    const parsed=snapshot.safeParse(s);
    assert.ok(parsed.success,context+' valid snapshot');
    assert.equal(contentHash(s),row.maskedObservationSha,context+' exact source observation');
    assert.match(row.sourceTapePrefixSha,/^[a-f0-9]{64}$/);
    assert.equal(s.round,row.round,context);assert.equal(s.phase,row.phase,context);
    assert.equal(s.active,seat,context);
    assert.equal(s.missions?.players?.[seat]?.primary,'Secure Asset',context);
    assert.equal(s.rosterSources,undefined,context);
    assert.equal(s.setup?.privateFormations,undefined,context);
    assert.equal(s.missions?.privateChoices,undefined,context);
    assert.equal(s.missions?.privateDispositions,undefined,context);
    assert.equal(s.attackRollWindow,undefined,context);
    assert.equal(s.layout?.objectives[row.homeObjective].name.startsWith('Домашняя цель атакующего'),true,context);
    if(row.round===3||row.round===5)assert.equal(row.previousImpossibleMissionUnit,'1-0',context+' reproduced Overlord defect');
    const plan=buildTurnPlan(s,seat);
    const home=plan.objectives[row.homeObjective];
    assert.equal(home.action,undefined,context+' neither Secure Asset nor Cleanse applies on own home');
    assert.ok(home.priority>0,context+' retain legitimate home control and denial value');
    assert.ok(!plan.assignments.some(a=>a.objective===home.objective&&a.task==='mission'),context+' no impossible home mission');
    const eligible=plan.objectives.filter(o=>o.objective!==home.objective&&o.action==='Secure Asset');
    assert.ok(eligible.length>0,context+' a real non-home primary goal remains');
    assert.ok(plan.assignments.some(a=>a.objective!==undefined&&eligible.some(o=>o.objective===a.objective)&&
      ['capture','deny','hold','mission'].includes(a.task)),context+' forward primary objective is assigned');
    if(s.phase===2){
      const primary=objectiveMissionActions(s,seat);
      assert.equal(primary.length,0,context+' no action is immediately legal in actual recorded position');
      for(const assigned of plan.assignments.filter(a=>a.task==='mission')){
        const objective=plan.objectives[assigned.objective!];
        const legal=objective.action==='Cleanse'?cleanseOptions(s,seat,assigned.unit).includes(objective.objective):
          primary.some(entry=>entry.unit===assigned.unit&&entry.objective===objective.objective&&entry.name===objective.action);
        assert.ok(legal,context+' a shooting-phase mission actor must be accepted by the real predicate');
      }
    }
    assert.equal(contentHash(s),row.maskedObservationSha,context+' planner does not mutate observation');
  }
});

test('exercise verdict is independent of variant order and abstains on equal scores',async()=>{
  const c=(await buildExercises()).find(x=>x.id==='S02')!;
  c.variants.reverse();
  const [ordered]=await runExercises([c]);
  assert.equal(ordered.chosen,'positive');
  assert.equal(ordered.passed,true);
  c.variants[0].steps=structuredClone(c.variants[1].steps);
  const [tie]=await runExercises([c]);
  assert.equal(tie.chosen,undefined);
  assert.equal(tie.passed,false);
});

test('an unrelated reply rejection cannot count as a successful screen',async()=>{
  const c=(await buildExercises()).find(x=>x.id==='S03')!;
  c.target=c.state.models!.find(m=>m.owner===c.seat)!.id;
  const [result]=await runExercises([c]);
  assert.equal(result.passed,false);
  assert.ok(result.variants.every(v=>!v.completed && v.error && v.metric===undefined));
});

test('screen proposal blocks the reply from either flank and ignores an aligned unit',async()=>{
  const c=(await buildExercises()).find(x=>x.id==='S03')!;
  const actor=c.state.models!.find(m=>m.owner===c.seat)!;
  const action=c.variants[0].steps[0].action;
  for (const y of [16,28]) {
    actor.position={x:23,y};
    const view=new PracticeSimulator(c.config,c.state,c.seed).observe(c.seat);
    const before=contentHash(view);
    const proposal=screenProposal(view,c.seat,action);
    assert.ok(proposal);
    assert.equal(contentHash(view),before);
    const result=await evaluateVariant(c,{id:'policy',steps:[{seat:c.seat,action:proposal}]},'balanced');
    assert.equal(result.metric,1);
    assert.equal(result.completed,true);
    assert.equal(screenProposal(view,2,action),undefined);
    assert.equal(screenProposal(view,1,{type:'request'}),undefined);
  }
  actor.position={x:23,y:22};
  assert.equal(screenProposal(c.state,c.seat,action),undefined);
});
