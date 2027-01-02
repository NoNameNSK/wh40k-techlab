/** Disclosed movement-only two-response experiment. Never reads independent
 * evaluation or new source decisions. --declare seals all 11 fixed old slots
 * without simulations; --run requires explicit corrected runtime commit. */
import {mkdir,readFile,readdir,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Tape,type TapeEntry,type Action,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {practiceActionId} from '../../apps/server/practice/league.ts';
import {analyzeArmy,type StrategyStyle,type RoleAllocationMode} from '../../apps/server/practice/strategy.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,writePracticeComparisons,PRACTICE_FEATURE_VERSION,type PracticeComparison,type PracticeOutcome} from '../../apps/server/practice/learning.ts';
import {objectiveControlForState,modelInObjectiveRange,type Snapshot,type Seat} from '@techlab/protocol';

const args=process.argv.slice(2),opt=(name:string)=>{const i=args.indexOf(name);return i<0?undefined:args[i+1];};
const dir=opt('--out')??'.practice-artifacts/long-horizon-movement-v1';
const declare=args.includes('--declare'),run=args.includes('--run');
if(declare===run)throw Error('choose exactly --declare or --run');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const shaFile=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const write=async(name:string,data:unknown)=>writeFile(join(dir,name),canonicalJson(data)+'\n',{flag:'wx'});
const sourceDefs=[
 {comparisonDir:'.practice-artifacts/role-onpolicy-opportunity-v1',parentDir:'.practice-artifacts/role-onpolicy-v1-run',datasetSha:'cd2d4b662dc6194a7f0dd62742851f844e375a4f94f58a79da98605586c3c438',expected:5,mode:'mixed-recorded'},
 {comparisonDir:'.practice-artifacts/diversity-movement-opportunity-v1',parentDir:'.practice-artifacts/diversity-v4',datasetSha:'c5190a5f626f1b97a705c397b5c7ea7367834b206761bfa811ada420e9bb0c4e',expected:6,mode:'legacy'},
] as const;
const sources=[];const fixed:any[]=[];const parents:any[]=[];
for(const def of sourceDefs){
 const manifest=await read(join(def.parentDir,'split.json')),sourcePlan=await read(join(def.parentDir,'plan.json')),summary=await read(join(def.comparisonDir,'summary.json'));
 const dataFile=join(def.comparisonDir,'comparisons.json');
 if(await shaFile(dataFile)!==def.datasetSha||createPracticeSplitManifest(manifest.parents).sha256!==manifest.sha256||manifest.parents.some((p:any)=>p.split==='closed'))throw Error('source dataset/split mismatch');
 const slots=[];
 for(const filename of (await readdir(def.comparisonDir)).filter(p=>p.endsWith('.audit.json')).sort()){
   const auditPath=join(def.comparisonDir,filename),audit=await read(auditPath),s=audit.selection;
   // All and only the fixed actual reform versus phase request slots; no
   // outcomes, prior wins, or informativeness are used for selection.
   if(![s.actual.type,s.alt.type].includes('reformUnit')||![s.actual.type,s.alt.type].includes('request'))continue;
   if(!audit.row.complete||audit.row.exact!==4||audit.result.audit.length!==4)throw Error('source movement audit not complete');
   const assignment=manifest.parents.find((p:any)=>p.parentGameId===s.assignment.parentGameId&&p.scenarioId===s.assignment.scenarioId&&p.split===s.assignment.split);
   if(!assignment)throw Error('source split mismatch');
   const move=s.actual.type==='reformUnit'?s.actual:s.alt;
   const unit=move.id.split('-').slice(0,2).join('-');
   const goal=s.alternativeGoal??s.turnPlan?.assignments.find((a:any)=>a.unit===unit&&a.objective!==undefined);
   if(!goal||goal.objective===undefined||goal.unit!==unit)throw Error('missing fixed assigned goal');
   const parentFile=join(def.parentDir,s.assignment.parentGameId+'.json'),game=await read(parentFile);
   if(!game.row.finished||game.row.illegal||!game.row.exactReplay||contentHash(game.tape)!==game.row.tapeSha)throw Error('not exact terminal source parent');
   const roleSeat=def.mode==='mixed-recorded'?s.assignment.roleSeat:undefined;
   const execution={style:s.execution.style,roleAllocation:roleSeat===s.actor?'role-aware-candidate':'legacy',opponentStyle:def.mode==='mixed-recorded'?(roleSeat===s.actor?s.assignment.opponentStyle:'balanced'):s.execution.opponentStyle,
    opponentRoleAllocation:roleSeat!==undefined&&roleSeat!==s.actor?'role-aware-candidate':'legacy',plannerSeed:s.execution.plannerSeed};
   const row={id:def.mode+'-'+s.assignment.parentGameId+'-v'+s.sourceVersion,sourceAuditPath:auditPath,sourceAuditFileSha256:await shaFile(auditPath),
    parentFile,parentFileSha256:await shaFile(parentFile),parentTapeSha:game.row.tapeSha,parentGameId:assignment.parentGameId,scenarioId:assignment.scenarioId,split:assignment.split,
    sourceVersion:s.sourceVersion,index:s.index,actor:s.actor,actual:s.actual,alternative:s.alt,actualActionId:practiceActionId(s.actual),alternativeActionId:practiceActionId(s.alt),
    sourcePrefixSha:s.sourceTapeSha256,maskedObservationSha:contentHash(s.observation),execution,goal:{unit,objective:goal.objective,task:goal.task,role:goal.role}};
   slots.push(row);fixed.push(row);
 }
 if(slots.length!==def.expected)throw Error('incorrect fixed slot count '+def.comparisonDir);
 parents.push(...manifest.parents);
 sources.push({...def,manifestSha:manifest.sha256,sourcePlanFileSha:await shaFile(join(def.parentDir,'plan.json')),summaryFileSha:await shaFile(join(def.comparisonDir,'summary.json'))});
}
if(new Set(fixed.map(s=>s.id)).size!==11||fixed.length!==11)throw Error('incorrect or duplicate movement positions');
const dedup=new Map(parents.map(p=>[p.parentGameId,p]));
if(dedup.size!==parents.length)throw Error('source parent duplicate across runs');
const manifest=createPracticeSplitManifest([...dedup.values()]);
const declaration={version:'long-horizon-movement-v1',purpose:'separate disclosed training diagnosis; no tuning current candidate, no fit or admission',sources,splitSha:manifest.sha256,
 fixed,commonNewSeeds:[1197651,1197699],policyPlannerSeed:'recorded independent preview seed; never derive from match entropy',
 endpoint:'count complete opponent turn-ending scoring transitions (phase4 to other active/round change), after actual first action; stop after two opponent turn ends or actual match terminal. Require same endpoint type across both actions/all common seeds. Terminal compared only with terminal, never substitute VP snapshot for unfinished endpoint.',
 budgetMs:600,maxBranchCommands:420,timeoutMs:180000,maxBranches:44,actualArrival:'engine modelInObjectiveRange and objectiveControlForState, assigned unit alive/on board, contributing, and actual control; track source/action/after each own and enemy scoring window/endpoint. VP and terminal are separate outcome labels. Distance only supporting diagnosis, not a substitute label.',
 replay:'exact previous source parent provenance; under corrected runtime replay every selected source prefix and compare full event digests/VP and acting masked observation; validate both exact recorded actions; preserve discrepancy as exclusion, never replace. Branch from independent copy with seeded RNG and full source history. Exact prefix+branch replay required before any group admitted. No partial group if any branch incomplete, endpoint mismatch or replay mismatch.'};
await mkdir(dir,{recursive:true});
if(declare){
 await write('declaration.json',declaration);writePracticeSplitManifest(join(dir,'split.json'),manifest);
 console.log(JSON.stringify({declarationSha:contentHash(declaration),splitSha:manifest.sha256,slots:fixed.length,train:fixed.filter(s=>s.split==='train').length,validation:fixed.filter(s=>s.split==='validation').length,maxBranches:declaration.maxBranches,sourceIds:fixed.map(s=>s.id)}));
 process.exit(0);
}
const old=await read(join(dir,'declaration.json'));
if(canonicalJson(old)!==canonicalJson(declaration))throw Error('sealed declaration changed');
const commitArg=opt('--commit');
if(!commitArg)throw Error('explicit approved corrected runtime commit required');
const commit=execFileSync('git',['rev-parse',commitArg],{encoding:'utf8'}).trim();execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const paths=['scripts/practice/long-horizon-movement.ts','apps/server/practice/policy.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/intent-model.ts','apps/server/practice/learning.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','apps/server/mission-options.ts','apps/server/roster.ts','apps/server/army-reference.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(paths.map(async p=>[p,await shaFile(p)])));
const fingerprint=await sourceHashes();
const base=await loadPracticeScenario(),pf=await read('.practice-artifacts/diversity-v4/preflight.json');
const plan={declarationSha:contentHash(declaration),runtimeCommit:commit,sourceHashes:fingerprint,rulesVersion:base.config.rulesVersion,featureVersion:PRACTICE_FEATURE_VERSION};
await write('execution-plan.json',plan);
const other=(s:Seat):Seat=>s===1?2:1;
const score=(s:Snapshot,seat:Seat)=>{const v=s.scores?.[seat];return(v?.primary??0)+(v?.secondary??0)+(v?.battleReady??0);};
const margin=(s:Snapshot,seat:Seat)=>score(s,seat)-score(s,other(seat));
function goalMetrics(s:Snapshot,sel:any){
 const objective=s.layout?.objectives[sel.goal.objective],members=(s.models??[]).filter(m=>m.id.startsWith(sel.goal.unit+'-')&&m.owner===sel.actor&&m.position&&m.wounds>0);
 const control=objectiveControlForState(s)[sel.goal.objective];
 const inRange=!!objective&&members.some(m=>modelInObjectiveRange(m,objective));
 const contributing=control?.contributing?.some(id=>id.startsWith(sel.goal.unit+'-'))??false;
 return {round:s.round,phase:s.phase,active:s.active,unitAliveOnBoard:members.length>0,inRange,contributing,controller:control?.controller??null,
  assignedGoalMet:inRange&&contributing&&control?.controller===sel.actor,vpDiff:margin(s,sel.actor),score:{ours:score(s,sel.actor),theirs:score(s,other(sel.actor))}};
}
function outcome(origin:Snapshot,end:Snapshot,seat:Seat):PracticeOutcome{
 const material=(s:Snapshot)=>analyzeArmy(s,seat).reduce((n,u)=>n+u.value,0)-analyzeArmy(s,other(seat)).reduce((n,u)=>n+u.value,0);
 return {vpDiff:margin(end,seat),lossDiff:material(end)-material(origin),terminal:!!end.finished,...(end.finished?{win:margin(end,seat)>0?1:margin(end,seat)<0?0:.5}:{})};
}
type Branch={actionId:string;seed:number;status:'complete'|'incomplete';endpoint?:'two-opponent-turn-ends'|'terminal';reason?:string;commands:number;steps:TapeEntry[];windows:any[];opponentWindows:number;ownWindows:number;outcome?:PracticeOutcome;exact?:boolean};
async function branch(source:PracticeSimulator,sel:any,action:Action,seed:number):Promise<Branch>{
 const sim=source.fork(seed),start=performance.now(),origin=source.snapshot(),startCount=sim.tape().entries.length;
 let opponentWindows=0,ownWindows=0;const windows:any[]=[{type:'source',metrics:goalMetrics(origin,sel)}];
 const finish=(status:Branch['status'],endpoint?:Branch['endpoint'],reason?:string):Branch=>{
   const steps=sim.tape().entries.slice(startCount);const end=sim.snapshot();
   return {actionId:practiceActionId(action),seed,status,endpoint,reason,commands:steps.length,steps,opponentWindows,ownWindows,
    windows:[...windows,{type:'endpoint',metrics:goalMetrics(end,sel)}],...(status==='complete'?{outcome:outcome(origin,end,sel.actor)}:{})};
 };
 try{
   await sim.dispatch(sel.actor,action);
   windows.push({type:'after-original-action',metrics:goalMetrics(sim.snapshot(),sel)});
   for(let n=1;n<declaration.maxBranchCommands;n++){
     const before=sim.snapshot();if(before.finished)return finish('complete','terminal');
     if(performance.now()-start>declaration.timeoutMs)return finish('incomplete',undefined,'branch time cap');
     let chosen:{seat:Seat;action:Action}|undefined;
     for(const seat of [before.active,other(before.active)]){
       const obs=sim.observe(seat);
       if(!decisionOwners(obs,{layouts:sim.config.layouts,missionPack:sim.config.missionPack}).includes(seat))continue;
       const own=seat===sel.actor;
       const mode=(own?sel.execution.roleAllocation:sel.execution.opponentRoleAllocation) as RoleAllocationMode;
       const style=(own?sel.execution.style:sel.execution.opponentStyle) as StrategyStyle;
       const decision=await choosePracticeAction(obs,seat,{layouts:sim.config.layouts,missionPack:sim.config.missionPack,style,roleAllocation:mode,budgetMs:600,plannerSeed:sel.execution.plannerSeed});
       if(decision&&decision.roleAllocationUsed!==mode)throw Error('role dispatch mismatch');
       if(decision){chosen={seat,action:decision.action};break;}
     }
     if(!chosen||!isPracticeAction(chosen.action))return finish('incomplete',undefined,'no legal policy action');
     await sim.dispatch(chosen.seat,chosen.action);
     const after=sim.snapshot();
     if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
       if(before.active===sel.actor){ownWindows++;windows.push({type:'own-turn-end',number:ownWindows,metrics:goalMetrics(after,sel)});}
       else {opponentWindows++;windows.push({type:'opponent-turn-end',number:opponentWindows,metrics:goalMetrics(after,sel)});}
     }
     if(after.finished)return finish('complete','terminal');
     if(opponentWindows>=2)return finish('complete','two-opponent-turn-ends');
   }
   return finish('incomplete',undefined,'branch command cap');
 }catch(error){return finish('incomplete',undefined,String(error));}
}
const results:any[]=[],groups:PracticeComparison[]=[];
for(const sel of fixed){
 const source=await read(sel.sourceAuditPath),game=await read(sel.parentFile),tape=game.tape as Tape;
 const scenario=pf.scenarios.find((s:any)=>s.id===sel.scenarioId);
 const layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash||scenario.rulesVersion!==base.config.rulesVersion)throw Error('scenario config drift');
 const config:PracticeConfig={...base.config,layouts},prefix=tape.entries.slice(0,sel.index),sim=new PracticeSimulator(config,tape.initial);
 let failure:string|undefined,verifiedPrefix=0;
 for(const e of prefix){
   try{const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('prefix digest or VP mismatch');verifiedPrefix++;}
   catch(error){failure='prefix step '+(verifiedPrefix+1)+': '+String(error);break;}
 }
 if(!failure&&(contentHash(sim.tape())!==sel.sourcePrefixSha||contentHash(sim.observe(sel.actor))!==sel.maskedObservationSha))failure='source mask or tape differs';
 const branches:Branch[]=[];
 if(!failure){
   for(const action of [sel.actual,sel.alternative])try{await sim.fork(sel.execution.plannerSeed).dispatch(sel.actor,action);}catch(error){failure='recorded first action no longer legal: '+String(error);break;}
 }
 if(!failure){
   for(const seed of declaration.commonNewSeeds)for(const action of [sel.actual,sel.alternative]){
     const b=await branch(sim,sel,action,seed);
     if(b.status==='complete')b.exact=(await replayTape(config,{...tape,entries:[...prefix,...b.steps]})).ok;
     branches.push(b);
   }
 }
 const admitted=!failure&&branches.length===4&&branches.every(b=>b.status==='complete'&&b.exact)&&new Set(branches.map(b=>b.endpoint)).size===1;
 if(admitted){
   const obs=sim.observe(sel.actor),measure=[sel.actual,sel.alternative].map((action:Action)=>{
     const f=evaluatePracticeCandidate(obs,sel.actor,action,{layouts,missionPack:config.missionPack,roleAllocation:sel.execution.roleAllocation,style:sel.execution.style,plannerSeed:sel.execution.plannerSeed});
     return {actionId:practiceActionId(action),features:f.features,heuristic:f.heuristic};
   });
   for(const seed of declaration.commonNewSeeds)groups.push({id:contentHash([sel.id,seed,'long-horizon-movement-v1']),parentGameId:sel.parentGameId,scenarioId:sel.scenarioId,split:sel.split,
    rulesVersion:config.rulesVersion,generatorVersion:'long-horizon-movement-v1',opponentVersion:sel.execution.opponentRoleAllocation+'-'+sel.execution.opponentStyle+'-long-horizon-v1',decisionId:sel.id,seed,
    alternatives:measure.map(m=>({...m,outcome:branches.find(b=>b.seed===seed&&b.actionId===m.actionId)!.outcome}))});
 }
 const row={id:sel.id,parentGameId:sel.parentGameId,split:sel.split,verifiedPrefix,expectedPrefix:prefix.length,admitted,failure,branches:branches.length,exactBranches:branches.filter(b=>b.exact).length,
  commands:branches.reduce((n,b)=>n+b.commands,0),endpoints:[...new Set(branches.map(b=>b.endpoint))],actualArrival:branches.map(b=>({seed:b.seed,actionId:b.actionId,windows:b.windows,outcome:b.outcome}))};
 await write(sel.id+'.audit.json',{selection:sel,maskedObservation:source.selection.observation,branches,row});
 results.push(row);console.log(JSON.stringify({id:row.id,admitted,failure,branches:row.branches,exactBranches:row.exactBranches,commands:row.commands,endpoints:row.endpoints}));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during longer horizon pass');
const saved=groups.length?writePracticeComparisons(join(dir,'long-horizon-comparisons.json'),groups,manifest):undefined;
await write('summary.json',{planSha:contentHash(plan),declarationSha:contentHash(declaration),results,admitted:results.filter(r=>r.admitted).length,groups:saved?.exportedGroups??0,datasetSha:saved?.sha256,
 branches:results.reduce((n,r)=>n+r.branches,0),exactBranches:results.reduce((n,r)=>n+r.exactBranches,0),commands:results.reduce((n,r)=>n+r.commands,0),noFit:true});
