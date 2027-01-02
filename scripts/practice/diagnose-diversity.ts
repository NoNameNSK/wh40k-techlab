/** Read-only case diagnosis, fixed training game only, do not tune on validation. */
import {readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson} from '../../apps/server/practice/simulator.ts';
import {objectiveControlForState,objectiveMissionActions} from '@techlab/protocol';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {generateCandidates} from '../../apps/server/practice/candidates.ts';
const dir='.practice-artifacts/diversity-v4';
const raw=JSON.parse(await readFile(dir+'/diversity-v2-game-2.json','utf8'));
if(raw.row.assignment.split!=='train'||raw.row.tapeSha!==contentHash(raw.tape))throw Error('wrong training tape');
const base=await loadPracticeScenario();
const config={...base.config,layouts:base.layouts.filter(l=>l.id==='armageddon-v1.3-p21')};
const sim=new PracticeSimulator(config,raw.tape.initial);
const phases:any[]=[],actions:any[]=[],awards:any[]=[];
const count:Record<string,number>={};
for(const [i,e] of raw.tape.entries.entries()){
  const before=sim.snapshot();
  const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
  if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('replay differs '+i);
  const s=ev.after;
  const key=e.actor+':'+e.action.type;
  count[key]=(count[key]??0)+1;
  if(e.vp?.length)awards.push({version:ev.version,round:before.round,active:before.active,phase:before.phase,vp:e.vp});
  if(before.firstPlayer&&e.actor===1&&['reformUnit','moveUnit','rollAdvance','proposeShot','rollCharge','beginObjectiveMissionAction'].includes(e.action.type))
    actions.push({version:ev.version,round:before.round,phase:before.phase,action:e.action});
  if(s.firstPlayer&&!s.preBattle&&(s.phase!==before.phase||s.active!==before.active||s.round!==before.round||!before.firstPlayer||before.preBattle)){
    const control=objectiveControlForState(s).map((c,index)=>({index,name:s.layout?.objectives[index]?.name,controller:c.controller,oc:c.oc}));
    const plan=buildTurnPlan(sim.observe(s.active),s.active,undefined,s.active===1?'balanced':'defensive');
    const missionActions=s.active===1&&s.phase===2?objectiveMissionActions(s,1):[];
    const candidates=s.active===1&&s.phase===2?generateCandidates(sim.observe(1),1,{layouts:config.layouts,missionPack:config.missionPack,maxCandidates:48,maxEngineProbes:192,expanded:true}):[];
    phases.push({version:ev.version,round:s.round,active:s.active,phase:s.phase,firstPlayer:s.firstPlayer,posture:plan.posture,primary:plan.primary,secondaries:plan.secondaries,score:plan.score,control,
      own:plan.own.map(m=>({unit:m.unit,name:m.name,role:m.role,centre:m.centre,wounds:m.wounds,oc:m.oc,board:m.board})),assignments:plan.assignments.map(a=>({unit:a.unit,task:a.task,objective:a.objective,priority:a.priority})),
      legalMissionActions:missionActions,attackAlternatives:candidates.filter(c=>c.action.type==='proposeShot').map(c=>c.action),missionAlternatives:candidates.filter(c=>c.action.type==='beginObjectiveMissionAction').map(c=>c.action)});
  }
}
const report={version:'diagnose-diversity-v4-game-2',sourceTapeSha:raw.row.tapeSha,exactReplay:sim.finished,commands:raw.tape.entries.length,counts:count,actions,awards,phases};
await writeFile(dir+'/game-2-diagnosis.json',canonicalJson(report)+'\n',{flag:'wx'});
console.log(JSON.stringify({commands:report.commands,phaseCount:phases.length,actions,awards,seat1Shooting:phases.filter(x=>x.active===1&&x.phase===2).map(p=>({round:p.round,control:p.control.map((c:any)=>c.controller),own:p.own,assignments:p.assignments,legalMissionActions:p.legalMissionActions,attackAlternatives:p.attackAlternatives.length}))}));
