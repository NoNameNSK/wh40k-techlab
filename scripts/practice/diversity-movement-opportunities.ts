/** Movement / roster plan execution opportunities, disclosed diversity V4 only.
 * Selection is sealed from current visible geometry before any branch outcome.
 * Never read closed/pilot artifacts, fit a model, or rerun an eligible parent.
 */
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Action,type Tape,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {generateCandidates,decisionOwners,isPracticeAction,type Candidate} from '../../apps/server/practice/candidates.ts';
import {buildTurnPlan,type StrategyStyle,type TurnPlan,type UnitAssignment} from '../../apps/server/practice/strategy.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {comparePracticeAlternatives,practiceActionId} from '../../apps/server/practice/league.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,writePracticeComparisons,PRACTICE_FEATURE_VERSION,type PracticeComparison,type PracticeParentAssignment} from '../../apps/server/practice/learning.ts';

type ParentAssignment=PracticeParentAssignment&{scenario:number;seed:number;style:StrategyStyle;swap:boolean;split:'train'|'validation'};
type Point={x:number;y:number;z?:number};
type Move=Extract<Action,{type:'reformUnit'}>;
type Goal={unit:string;objective:number;role:string;task:string;priority:number;startGap:number;endGap:number;progress:number;entered:boolean;to:Point};
type Selection={assignment:ParentAssignment;index:number;actor:Seat;actual:Action;alt:Move;actualGoal?:Goal;alternativeGoal:Goal;observation:Snapshot;sourceVersion:number;sourceTapeSha256:string;kind:'missed-forward-request'|'distinct-movement';execution:{style:StrategyStyle;opponentStyle:StrategyStyle;plannerSeed:number;budgetMs:number;maxSimulations:number;search:false;expanded:false}};
const root='.practice-artifacts/diversity-v4',already='.practice-artifacts/diversity-opportunity-v1/selections.json',out='.practice-artifacts/diversity-movement-opportunity-v1';
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const write=async(path:string,data:unknown)=>writeFile(join(out,path),canonicalJson(data)+'\n',{flag:'wx'});
const parentPlan=await read(join(root,'plan.json')),preflight=await read(join(root,'preflight.json')),manifest=await read(join(root,'split.json'));
const priorSelection=await read(already);
if(contentHash(parentPlan)!=='69213933fa7053b5b4c47fe454ab9d5052a8167eaf5c108500c14e278368da9f'||
   contentHash(preflight)!==parentPlan.preflightSha||createPracticeSplitManifest(manifest.parents).sha256!==manifest.sha256||
   manifest.parents.some((p:any)=>p.split==='closed')||parentPlan.assignments.length!==6)throw Error('invalid disclosed source');
if(priorSelection.selected.some((s:any)=>!manifest.parents.some((p:any)=>p.parentGameId===s.assignment.parentGameId&&p.split===s.assignment.split)))throw Error('unexpected previous source');
const excluded=new Set<string>(priorSelection.selected.map((s:any)=>s.assignment.parentGameId+':'+s.sourceVersion));
const base=await loadPracticeScenario();
const sourceFiles=['scripts/practice/diversity-movement-opportunities.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/intent-model.ts','apps/server/practice/learning.ts','apps/server/practice/league.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/command-step.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/mission-options.ts','apps/server/roster.ts','apps/server/army-reference.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/sight.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,contentHash(await readFile(p,'utf8'))])));
const fingerprint=await sourceHashes();
const parents=await Promise.all((parentPlan.assignments as ParentAssignment[]).map(async assignment=>{
 const game=await read(join(root,assignment.parentGameId+'.json'));
 if(canonicalJson(game.row.assignment)!==canonicalJson(assignment)||!game.row.finished||game.row.illegal||!game.row.exactReplay||contentHash(game.tape)!==game.row.tapeSha)
   throw Error('invalid parent tape '+assignment.parentGameId);
 const scenario=preflight.scenarios.find((s:any)=>s.id===assignment.scenarioId);
 if(!scenario||!manifest.parents.some((p:any)=>p.parentGameId===assignment.parentGameId&&p.split===assignment.split&&p.scenarioId===scenario.id))throw Error('wrong parent split');
 const layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash||scenario.rulesVersion!==base.config.rulesVersion)throw Error('config drift');
 return {assignment,tape:game.tape as Tape,tapeSha:game.row.tapeSha as string,config:{...base.config,layouts} as PracticeConfig};
}));
const seeds=[905751,905799],plannerSeed=0x50524143,budgetMs=600,maxSimulations=256;
if(seeds.some(s=>[905651,905699,plannerSeed,...(parentPlan.assignments as ParentAssignment[]).map(a=>a.seed)].includes(s)))throw Error('seed collision');
await mkdir(out,{recursive:true});
const plan={version:'diversity-movement-opportunity-v1',runtimeCommit:'e2d1462',purpose:'movement and assigned-objective execution development data; no fitting, no closed/pilot',
 sourcePlanSha:contentHash(parentPlan),sourceSplitSha:manifest.sha256,priorSelectionSha:contentHash(priorSelection),excludedSourceVersions:[...excluded].sort(),
 sourceHashes:fingerprint,rulesVersion:base.config.rulesVersion,featureVersion:PRACTICE_FEATURE_VERSION,seeds,plannerSeed,parents:parents.map(({assignment,tapeSha})=>({assignment,tapeSha})),
 rule:'One distinct movement decision per disclosed parent. Replay every original entry exactly. Among ordinary own active Movement decisions excluding prior slots: prefer earliest actual request with non-home assigned capture/deny/mission goal outside scoring range and legal reformUnit reducing base-to-scoring gap >=1 inch or entering range. Otherwise earliest actual reformUnit vs legal productive reformUnit at different assigned objective/unit, or same unit whose endpoint differs >=2 inches and objective progress improves >=1 inch or enters scoring range unlike actual. Alternative must advance assigned non-home goal, not arbitrary jitter. Rank by enters range then gap reduction then assignment priority then canonical action id. Authoritatively check actual and alternate with independent preview seed. Scan at most 10 request and 24 movement source decisions per parent, no later scanning once first viable for category found. Seal all selections before any labels, no replacement on failure. Exclude entire parent on replay mismatch. Opponent reply endpoint or terminal, all four branches same endpoint and exact replay for admission; all labels retained incl ties.',
 budgetMs,maxSimulations,maxBranchCommands:220,timeoutPerBranchMs:90000,absoluteBranchCap:24,maxRequestScans:10,maxMovementScans:24,probeCap:192,candidateCap:64,goalMetrics:'source assigned objective(s), fixed for both alternatives; observed end control, surviving unit in range, base-edge gap, no claims from projected movement'};
await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
const styleOf=(a:ParentAssignment,seat:Seat):StrategyStyle=>seat===1?'balanced':a.style;
const other=(s:Seat):Seat=>s===1?2:1;
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0));
function gap(snapshot:Snapshot,seat:Seat,id:string,index:number):number|undefined{
 const goal=snapshot.layout?.objectives[index];
 const members=snapshot.models?.filter(m=>m.owner===seat&&unit(m.id)===id&&m.position&&m.wounds>0);
 if(!goal||!members?.length)return;
 if(members.some(m=>P.modelInObjectiveRange(m,goal)))return 0;
 const g=Math.min(...members.map(m=>P.distanceToObjective(m,goal)));
 if(!Number.isFinite(g))return;
 return Math.max(0,g-(P.objectiveAreas(goal).length?0:3));
}
function eligibleGoal(s:Snapshot,seat:Seat,plan:TurnPlan,id:string):UnitAssignment|undefined{
 const a=plan.assignments.find(g=>g.unit===id);
 if(!a||a.objective===undefined||!['capture','deny','mission'].includes(a.task))return;
 const o=s.layout?.objectives[a.objective],ownHome='Домашняя цель '+(s.setup?.defender===seat?'защитника':'атакующего');
 if(!o||o.name.startsWith(ownHome)||plan.objectives[a.objective]?.territory==='home')return;
 return a;
}
function moveGoal(s:Snapshot,seat:Seat,plan:TurnPlan,a:Move,after?:Snapshot):Goal|undefined{
 if(a.fightMove||a.override)return;
 const id=unit(a.id),assignment=eligibleGoal(s,seat,plan,id);
 if(!assignment||assignment.objective===undefined)return;
 const beforeGap=gap(s,seat,id,assignment.objective);if(beforeGap===undefined)return;
 const moves=new Map(a.moves.map(m=>[m.id,m]));
 const projected=after??{...s,models:s.models?.map(m=>{const q=moves.get(m.id);return q?{...m,position:q.position,angle:q.angle??m.angle}:m;})};
 const afterGap=gap(projected,seat,id,assignment.objective),to=moves.get(a.id)?.position;
 if(!to||afterGap===undefined)return;
 return {unit:id,objective:assignment.objective,role:assignment.role,task:assignment.task,priority:assignment.priority,startGap:beforeGap,endGap:afterGap,progress:beforeGap-afterGap,entered:beforeGap>1e-5&&afterGap<=1e-5,to};
}
const productive=(g:Goal)=>g.startGap>1e-5&&(g.entered||g.progress>=1-1e-5);
function distinct(actual:Move,actualGoal:Goal|undefined,alt:Move,altGoal:Goal){
 if(unit(actual.id)!==unit(alt.id))return !actualGoal||actualGoal.objective!==altGoal.objective||actualGoal.role!==altGoal.role;
 const t=actual.moves.find(m=>m.id===actual.id)?.position;
 return !!t&&distance(t,altGoal.to)>=2-1e-5&&(!actualGoal||altGoal.progress-actualGoal.progress>=1-1e-5||altGoal.entered&&!actualGoal.entered);
}
const selections:Selection[]=[],parentRows:any[]=[];
for(const {assignment,tape,config} of parents){
 const sim=new PracticeSimulator(config,tape.initial);
 let request:Selection|undefined,movement:Selection|undefined,requestScans=0,movementScans=0,verified=0,failure:string|undefined;
 for(const [index,e] of tape.entries.entries()){
  try{
   const actual=e.action,seat=e.actor;
   if(!request&&sim.snapshot().firstPlayer&&!sim.finished&&!excluded.has(assignment.parentGameId+':'+sim.version)){
    const s=sim.observe(seat);
    const eligible=s.active===seat&&s.phase===1&&!s.pending&&!s.preBattle&&decisionOwners(s,config).includes(seat);
    const isRequest=eligible&&actual.type==='request'&&requestScans<plan.maxRequestScans;
    const isMove=eligible&&!movement&&actual.type==='reformUnit'&&!actual.fightMove&&!actual.override&&movementScans<plan.maxMovementScans;
    if(isRequest||isMove){
     if(isRequest)requestScans++;else movementScans++;
     const style=styleOf(assignment,seat),turnPlan=buildTurnPlan(s,seat,undefined,style);
     const actualGoal=actual.type==='reformUnit'?moveGoal(s,seat,turnPlan,actual):undefined;
     const hasForward=turnPlan.assignments.some(a=>a.objective!==undefined&&eligibleGoal(s,seat,turnPlan,a.unit)&&
       (gap(s,seat,a.unit,a.objective)??0)>1e-5);
     if(hasForward){
      const pool:{action:Move;goal:Goal}[]=[];
      generateCandidates(s,seat,{...config,expanded:true,maxCandidates:64,maxEngineProbes:192,seed:plannerSeed,onLegalCandidate(c,next){
       if(c.action.type!=='reformUnit'||!next||!isPracticeAction(c.action)||practiceActionId(c.action)===practiceActionId(actual))return;
       const goal=moveGoal(s,seat,turnPlan,c.action,next);
       if(!goal||!productive(goal)||(actual.type==='reformUnit'&&!distinct(actual,actualGoal,c.action,goal)))return;
       pool.push({action:c.action,goal});
      }});
      pool.sort((a,b)=>Number(b.goal.entered)-Number(a.goal.entered)||b.goal.progress-a.goal.progress||b.goal.priority-a.goal.priority||
       practiceActionId(a.action).localeCompare(practiceActionId(b.action)));
      for(const candidate of pool.slice(0,3)){
       try{
        for(const action of [actual,candidate.action])await sim.fork(plannerSeed).dispatch(seat,action);
        const selection:Selection={assignment,index,actor:seat,actual,alt:candidate.action,actualGoal,alternativeGoal:candidate.goal,observation:s,
         sourceVersion:sim.version,sourceTapeSha256:contentHash(sim.tape()),kind:isRequest?'missed-forward-request':'distinct-movement',
         execution:{style,opponentStyle:styleOf(assignment,other(seat)),plannerSeed,budgetMs,maxSimulations,search:false,expanded:false}};
        if(isRequest)request=selection;else movement=selection;
        break;
       }catch(error){console.log(JSON.stringify({stage:'candidate-rejected',parent:assignment.parentGameId,index,reason:String(error)}));}
      }
     }
    }
   }
   const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
   if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('snapshot/VP digest mismatch');
   verified++;
  }catch(error){failure='step '+(index+1)+': '+String(error);break;}
 }
 const admitted=!failure&&sim.finished&&verified===tape.entries.length;
 const selection=admitted?(request??movement):undefined;if(selection)selections.push(selection);
 const row={assignment,verified,expected:tape.entries.length,admitted,failure,requestScans,movementScans,
  selected:selection?{sourceVersion:selection.sourceVersion,actor:selection.actor,kind:selection.kind,type:selection.actual.type,alternativeGoal:selection.alternativeGoal}:null};
 parentRows.push(row);console.log(JSON.stringify({stage:'parent',...row}));
}
await write('selections.json',{planSha:contentHash(plan),selections,parentRows});
if(selections.length>6||canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift or selection cap');
const results:any[]=[],groups:PracticeComparison[]=[];
function observedGoal(s:Snapshot,seat:Seat,g:Goal){
 const own=s.models?.filter(m=>m.owner===seat&&unit(m.id)===g.unit&&m.wounds>0&&m.position)??[];
 const objective=s.layout?.objectives[g.objective];
 const present=!!objective&&own.some(m=>P.modelInObjectiveRange(m,objective));
 const control=P.objectiveControlForState(s)[g.objective]?.controller??null;
 return {unit:g.unit,objective:g.objective,role:g.role,task:g.task,aliveOnBoard:own.length>0,inRange:present,control,
  endGap:gap(s,seat,g.unit,g.objective)??null,sourceGap:g.startGap,met:present&&(g.task==='deny'?control!==other(seat):control===seat)};
}
for(const sel of selections){
 const parent=parents.find(p=>p.assignment.parentGameId===sel.assignment.parentGameId)!;
 const tape=parent.tape,prefix=tape.entries.slice(0,sel.index),sim=new PracticeSimulator(parent.config,tape.initial);
 for(const e of prefix)await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
 if(contentHash(sim.tape())!==sel.sourceTapeSha256||canonicalJson(sim.observe(sel.actor))!==canonicalJson(sel.observation))throw Error('selected prefix mismatch');
 const candidates:Candidate[]=[sel.actual,sel.alt].map((action,i)=>({action,reason:i===0?'actual parent movement decision':'verified productive assigned-goal alternative',kind:action.type==='request'?'pass':'movement',validation:'engine'}));
 const execution=sel.execution;
 const result=await comparePracticeAlternatives(sim,sel.actor,{parentGameId:sel.assignment.parentGameId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,
  decisionId:'diversity-movement-opportunity-v1-'+sel.sourceVersion,generatorVersion:'diversity-movement-opportunity-v1-'+contentHash(plan).slice(0,16),
  opponent:{id:execution.opponentStyle,style:execution.opponentStyle,version:'diversity-movement-opportunity-v1-'+execution.opponentStyle},learnerStyle:execution.style,
  selectedAction:sel.actual,seeds,
  policy:(obs,seat,options)=>choosePracticeAction(obs,seat,{...options,maxSimulations,plannerSeed,expanded:false,search:false}),
  measure:(obs,seat,action,config)=>{const {features,heuristic}=evaluatePracticeCandidate(obs,seat,action,{...config,style:execution.style,plannerSeed});return {features,heuristic};},
  generate:()=>structuredClone(candidates),maxAlternatives:2,ordinaryLimit:2,expandedLimit:2,maxCommands:220,timeoutMs:90000,budgetMs});
 let exact=0;const goalMetrics:any[]=[];
 for(const audit of result.audit){
  if(audit.status!=='complete'){goalMetrics.push({actionId:audit.actionId,seed:audit.seed,status:audit.status,reason:audit.reason});continue;}
  const replay=await replayTape(parent.config,{...tape,entries:[...prefix,...audit.steps]});
  if(replay.ok){
   exact++;
   const s=replay.snapshot;
   goalMetrics.push({actionId:audit.actionId,seed:audit.seed,status:audit.status,endpoint:audit.endpoint,exactReplay:true,
    alternativeAssignedGoal:observedGoal(s,sel.actor,sel.alternativeGoal),
    ...(sel.actualGoal?{actualAssignedGoal:observedGoal(s,sel.actor,sel.actualGoal)}:{})});
  }else goalMetrics.push({actionId:audit.actionId,seed:audit.seed,status:audit.status,exactReplay:false,reason:replay.reason});
 }
 const complete=result.diagnosis.status==='verified-comparison'&&exact===4;
 const informative=complete?result.groups.filter(g=>new Set(g.alternatives.map(a=>a.outcome?.terminal?a.outcome.win:a.outcome?.vpDiff)).size>1).length:0;
 if(complete)groups.push(...result.groups);
 const row={parent:sel.assignment.parentGameId,split:sel.assignment.split,actor:sel.actor,index:sel.index,sourceVersion:sel.sourceVersion,kind:sel.kind,type:sel.actual.type,
  exact,branches:result.audit.length,commands:result.audit.reduce((n,a)=>n+a.commands,0),complete,informative,endpoint:result.diagnosis.endpoint,
  reason:result.diagnosis.reason??(!complete?'exact replay mismatch':null),goalMetrics};
 await write(sel.assignment.parentGameId+'.audit.json',{selection:sel,result,row});
 results.push(row);console.log(JSON.stringify({stage:'comparison',...row}));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during labels');
const saved=groups.length?writePracticeComparisons(join(out,'comparisons.json'),groups,manifest):undefined;
const summary={planSha:contentHash(plan),sourceSplitSha:manifest.sha256,parentRows,results,selected:selections.length,complete:results.filter(r=>r.complete).length,
 actualBranches:results.reduce((n,r)=>n+r.branches,0),exactBranches:results.reduce((n,r)=>n+r.exact,0),commands:results.reduce((n,r)=>n+r.commands,0),
 informative:results.reduce((n,r)=>n+r.informative,0),groups:saved?.exportedGroups??0,datasetSha:saved?.sha256,noFit:true};
await write('summary.json',summary);console.log(JSON.stringify(summary));
