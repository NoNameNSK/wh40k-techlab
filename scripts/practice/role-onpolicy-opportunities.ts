/** Subsequent on-policy comparison collector. Reads only an explicitly
 * identified, completed role-onpolicy training run. No model fitting, no
 * evaluation pool inputs. Never execute before parent games are sealed. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Action,type Tape,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {generateCandidates,decisionOwners,isPracticeAction,type Candidate} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {buildTurnPlan} from '../../apps/server/practice/strategy.ts';
import {comparePracticeAlternatives,practiceActionId} from '../../apps/server/practice/league.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,writePracticeComparisons,PRACTICE_FEATURE_VERSION,type PracticeComparison} from '../../apps/server/practice/learning.ts';
import type {Snapshot,Seat} from '@techlab/protocol';

const args=process.argv.slice(2);
const option=(key:string)=>{const i=args.indexOf(key);return i<0?undefined:args[i+1];};
const src=option('--parent-directory'),out=option('--output-directory'),commitArg=option('--commit');
if(!src||!out||!commitArg)throw Error('explicit parent directory, new output directory and frozen commit required');
const runtimeCommit=execFileSync('git',['rev-parse',commitArg],{encoding:'utf8'}).trim();
execFileSync('git',['merge-base','--is-ancestor',runtimeCommit,'HEAD']);
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const shaFile=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const parentPlan=await read(join(src,'plan.json')),manifest=await read(join(src,'split.json')),summary=await read(join(src,'summary.json')),preflight=await read(join(src,'preflight.json'));
if(parentPlan.version!=='role-onpolicy-v1'||parentPlan.runtimeCommit!==runtimeCommit||summary.planSha!==contentHash(parentPlan)||
  preflight.planSha!==summary.planSha||parentPlan.splitSha!==manifest.sha256||createPracticeSplitManifest(manifest.parents).sha256!==manifest.sha256||
  manifest.parents.some((p:any)=>p.split==='closed')||parentPlan.assignments.length!==6||summary.rows.length!==6)throw Error('not a sealed matching role-onpolicy parent run');
for(const [file,sha] of Object.entries(parentPlan.sourceHashes))if(await shaFile(file)!==sha)throw Error('parent source drift '+file);
const base=await loadPracticeScenario(),seeds=[955651,955699],plannerSeed=parentPlan.plannerSeed;
if(seeds.some(s=>parentPlan.assignments.some((a:any)=>a.seed===s)||parentPlan.preflightSeed===s))throw Error('fresh continuation seed collision');
const paths=['scripts/practice/role-onpolicy-opportunities.ts','apps/server/practice/league.ts',...Object.keys(parentPlan.sourceHashes)];
const sourceHashes=async()=>Object.fromEntries(await Promise.all([...new Set(paths)].map(async p=>[p,await shaFile(p)])));
const fingerprint=await sourceHashes();
const rows=await Promise.all(parentPlan.assignments.map(async (assignment:any)=>{
 const scenario=parentPlan.scenarios.find((s:any)=>s.id===assignment.scenarioId);
 const layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash||scenario.rulesVersion!==base.config.rulesVersion)throw Error('scenario config drift');
 const expected=summary.rows.find((r:any)=>r.assignment.parentGameId===assignment.parentGameId);
 const game=await read(join(src,assignment.parentGameId+'.json'));
 if(canonicalJson(expected)!==canonicalJson(game.row)||canonicalJson(game.row.assignment)!==canonicalJson(assignment)||contentHash(game.tape)!==game.row.tapeSha)throw Error('parent tape/checkpoint identity mismatch');
 if(!manifest.parents.some((p:any)=>p.parentGameId===assignment.parentGameId&&p.split===assignment.split&&p.scenarioId===assignment.scenarioId))throw Error('parent split mismatch');
 return {assignment,game,config:{...base.config,layouts} as PracticeConfig};
}));
await mkdir(out,{recursive:true});
const write=async(path:string,v:unknown)=>writeFile(join(out,path),canonicalJson(v)+'\n',{flag:'wx'});
const plan={version:'role-onpolicy-opportunities-v1',runtimeCommit,purpose:'role-aware heuristic on-policy training, no evaluation inputs/fitting',
 sourceHashes:fingerprint,sourcePlanSha:contentHash(parentPlan),sourceSummarySha:await shaFile(join(src,'summary.json')),sourceSplitSha:manifest.sha256,
 parents:rows.map(({assignment,game})=>({assignment,tapeSha:game.row.tapeSha})),seeds,plannerSeed,featureVersion:PRACTICE_FEATURE_VERSION,
 rulesVersion:base.config.rulesVersion,branchBudgetMs:600,maxBranchCommands:220,timeoutMs:90000,probeCap:192,candidateCap:64,maxBranches:48,
 rule:'One role-aware and one legacy decision per parent maximum. For even parent indices prioritize movement, then combat/mission; odd parent indices prioritize combat/mission then movement. Among each category take earliest owned legal source window: actual proposeShot vs different same-mode target/weapon/attacker; beginObjectiveMissionAction vs different legal objective/action/shot; request/pass in own movement vs real assigned objective advance; actual reformUnit vs legal phase pass, with >=.25 inch progress toward feasible non-home assigned objective. Combat/mission first 12 eligible source windows, movement first 12. Exact engine validate both, skip unpreviewable candidates, tie-break SHA; no outcome-based choice. No failed parent data or partial branch admitted. Each branch uses recorded role-aware side balanced and recorded legacy side style regardless of which side acts. Common endpoint next opponent turn end or terminal. All features measure same acting allocator/style; raw masked observations and actual plan retained for later role feature schema.'};
await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
const category=(a:Action)=>a.type==='proposeShot'?0:a.type==='beginObjectiveMissionAction'?1:99;
const isMove=(a:Action)=>a.type==='reformUnit';
const isPass=(a:Action)=>a.type==='request';
const dist=(a:{x:number,y:number},b:{x:number,y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const preference=(a:Action,b:Action):number|undefined=>{
 if(a.type==='proposeShot'&&b.type==='proposeShot'&&a.mode===b.mode){
   if(a.attacker===b.attacker&&a.target!==b.target)return 0;
   if(a.attacker===b.attacker&&a.weapon!==b.weapon)return 1;
   if(a.attacker!==b.attacker)return 2;
 }
 if(a.type==='beginObjectiveMissionAction'){
   if(b.type==='beginObjectiveMissionAction'&&(a.unit!==b.unit||a.objective!==b.objective))return 0;
   if(b.type==='proposeShot')return 1;
 }
};
function progress(obs:Snapshot,seat:Seat,action:Action,turnPlan:ReturnType<typeof buildTurnPlan>,roleAware:boolean){
 if(action.type!=='reformUnit')return -Infinity;
 const unit=action.id.split('-').slice(0,2).join('-'),assignment=turnPlan.assignments.find(a=>a.unit===unit);
 if(!assignment?.target||assignment.objective===undefined||(roleAware&&!assignment.feasibility)||!['capture','deny','mission'].includes(assignment.task))return -Infinity;
 const home='Домашняя цель '+(obs.setup?.defender===seat?'защитника':'атакующего');
 if(obs.layout?.objectives[assignment.objective]?.name.startsWith(home))return -Infinity;
 // Feasibility is a planner field, not observed outcome; require a
 // currently assigned route with a measurable, legal displacement.
 const m=obs.models?.find(m=>m.id===action.id),to=action.moves.find(m=>m.id===action.id)?.position;
 if(!m?.position||!to)return -Infinity;
 return dist(m.position,assignment.target)-dist(to,assignment.target);
}
const selected:any[]=[],parentRows:any[]=[];
for(const {assignment,game,config} of rows){
 const tape=game.tape as Tape,sim=new PracticeSimulator(config,tape.initial);
 const combatIndices=new Set<number>();
 for(const seat of [1,2] as const)for(const item of tape.entries.map((e,index)=>({e,index})).filter(({e})=>e.actor===seat&&category(e.action)<99).sort((a,b)=>category(a.e.action)-category(b.e.action)||a.index-b.index).slice(0,12))combatIndices.add(item.index);
 const moveWindows:Record<Seat,number>={1:0,2:0};
 let verified=0,failure:string|undefined;
 const combat:any[]=[],movement:any[]=[];
 if(!game.row.finished||game.row.illegal||!game.row.exactReplay||game.row.dispatchMismatches)failure='original parent not admitted under actual role policy';
 if(!failure)for(const [index,e] of tape.entries.entries()){
   try{
    const seat=e.actor as Seat,roleAware=seat===assignment.roleSeat,style=roleAware?'balanced':assignment.opponentStyle,mode=roleAware?'role-aware-candidate':'legacy';
    const obs=sim.observe(seat);
    const movementWindow=obs.firstPlayer&&!obs.preBattle&&obs.active===seat&&obs.phase===1&&!obs.pending&&(isMove(e.action)||isPass(e.action))&&moveWindows[seat]<12;
    if(movementWindow)moveWindows[seat]++;
    if(obs.firstPlayer&&!obs.preBattle&&(combatIndices.has(index)||movementWindow)&&decisionOwners(obs,{layouts:config.layouts,missionPack:config.missionPack}).includes(seat)){
      const turnPlan=buildTurnPlan(obs,seat,undefined,style,mode);
      const generated=generateCandidates(obs,seat,{layouts:config.layouts,missionPack:config.missionPack,expanded:true,maxCandidates:64,maxEngineProbes:192,seed:plannerSeed});
      const alternativeRecords=generated.filter(c=>isPracticeAction(c.action)&&practiceActionId(c.action)!==practiceActionId(e.action)).flatMap(c=>{
        if(combatIndices.has(index)){const p=preference(e.action,c.action);return p===undefined?[]:[{c,p}];}
        if(isPass(e.action)&&isMove(c.action)){const p=progress(obs,seat,c.action,turnPlan,roleAware);return p>=.25?[{c,p:-p}]:[];}
        if(isMove(e.action)&&isPass(c.action)&&progress(obs,seat,e.action,turnPlan,roleAware)>=.25)return [{c,p:0}];
        return [];
      }).sort((a,b)=>a.p-b.p||practiceActionId(a.c.action).localeCompare(practiceActionId(b.c.action)));
      for(const alternative of alternativeRecords.slice(0,3)){
        try{
          for(const action of [e.action,alternative.c.action])await sim.fork(plannerSeed).dispatch(seat,action);
          const data={assignment,index,actor:seat,execution:{roleAllocation:mode,style,plannerSeed},actual:e.action,alt:alternative.c.action,observation:obs,turnPlan,sourceVersion:sim.version,sourceTapeSha256:contentHash(sim.tape())};
          (combatIndices.has(index)?combat:movement).push(data);break;
        }catch(error){console.log(JSON.stringify({stage:'candidate-reject',parentGameId:assignment.parentGameId,index,reason:String(error)}));}
      }
    }
    const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('parent digest/VP mismatch');
    verified++;
   }catch(error){failure='step '+(index+1)+': '+String(error);break;}
 }
 const admitted=!failure&&sim.finished&&verified===tape.entries.length;
 if(admitted){
   combat.sort((a,b)=>category(a.actual)-category(b.actual)||a.index-b.index);
   const even=Number(assignment.parentGameId.split('-').at(-1))%2===0;
   for(const seat of [1,2] as const){
     const c=combat.find(x=>x.actor===seat),m=movement.find(x=>x.actor===seat);
     const s=even?m??c:c??m;
     if(s)selected.push(s);
   }
 }
 const row={assignment,verified,expected:tape.entries.length,admitted,failure,combatWindows:combatIndices.size,moveWindows,combatOpportunities:combat.length,movementOpportunities:movement.length,selected:admitted?selected.filter(x=>x.assignment.parentGameId===assignment.parentGameId).map(x=>({index:x.index,actor:x.actor,roleAllocation:x.execution.roleAllocation,style:x.execution.style,type:x.actual.type,alternativeType:x.alt.type})):[]};
 parentRows.push(row);console.log(JSON.stringify({stage:'parent',...row}));
}
await write('selections.json',{planSha:contentHash(plan),selected,parentRows});
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift after selection');
const results:any[]=[],groups:PracticeComparison[]=[];
for(const sel of selected){
 const parent=rows.find(p=>p.assignment.parentGameId===sel.assignment.parentGameId)!;
 const tape=parent.game.tape as Tape,prefix=tape.entries.slice(0,sel.index),sim=new PracticeSimulator(parent.config,tape.initial);
 for(const e of prefix)await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
 if(contentHash(sim.tape())!==sel.sourceTapeSha256||canonicalJson(sim.observe(sel.actor))!==canonicalJson(sel.observation))throw Error('source prefix mismatch');
 const candidates:Candidate[]=[sel.actual,sel.alt].map((action,i)=>({action,reason:i===0?'actual role-policy parent action':'predeclared opportunity',kind:'decision',validation:'engine'}));
 const result=await comparePracticeAlternatives(sim,sel.actor,{parentGameId:sel.assignment.parentGameId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,
 decisionId:'role-opportunity-v1-'+sel.sourceVersion,generatorVersion:'role-opportunity-v1-'+contentHash(plan).slice(0,16),
 opponent:{id:sel.actor===sel.assignment.roleSeat?sel.assignment.opponentStyle:'role-aware',style:sel.actor===sel.assignment.roleSeat?sel.assignment.opponentStyle:'balanced',version:(sel.actor===sel.assignment.roleSeat?'legacy-'+sel.assignment.opponentStyle:'role-aware-balanced')+'-role-opportunity-v1'},learnerStyle:sel.execution.style,
 selectedAction:sel.actual,seeds,generate:()=>structuredClone(candidates),maxAlternatives:2,ordinaryLimit:2,expandedLimit:2,maxCommands:220,timeoutMs:90000,budgetMs:600,
 policy:async (observation,seat,opts)=>{
   const mode=seat===sel.assignment.roleSeat?'role-aware-candidate':'legacy';
   const d=await choosePracticeAction(observation,seat,{...opts,roleAllocation:mode,plannerSeed});
   if(d&&d.roleAllocationUsed!==mode)throw Error('continuation role dispatch mismatch');return d;
 },
 measure:(observation,seat,action,cfg)=>{
   const d=evaluatePracticeCandidate(observation,seat,action,{layouts:cfg.layouts,missionPack:cfg.missionPack,roleAllocation:sel.execution.roleAllocation,style:sel.execution.style,plannerSeed});
   return {features:d.features,heuristic:d.heuristic};
 }});
 let exact=0;for(const audit of result.audit)if(audit.status==='complete'&&(await replayTape(parent.config,{...tape,entries:[...prefix,...audit.steps]})).ok)exact++;
 const complete=result.diagnosis.status==='verified-comparison'&&exact===4;
 const informative=complete?result.groups.filter(g=>new Set(g.alternatives.map(a=>a.outcome?.terminal?a.outcome.win:a.outcome?.vpDiff)).size>1).length:0;
 if(complete)groups.push(...result.groups);
 const row={parentGameId:sel.assignment.parentGameId,split:sel.assignment.split,actor:sel.actor,execution:sel.execution,index:sel.index,type:sel.actual.type,alternativeType:sel.alt.type,exact,branches:result.audit.length,
  commands:result.audit.reduce((n,a)=>n+a.commands,0),complete,informative,reason:result.diagnosis.reason??(!complete?'exact replay mismatch':null)};
 await write(sel.assignment.parentGameId+'-version-'+sel.sourceVersion+'.audit.json',{selection:sel,result,row});results.push(row);console.log(JSON.stringify({stage:'comparison',...row}));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during branches');
const saved=groups.length?writePracticeComparisons(join(out,'comparisons.json'),groups,manifest):undefined;
await write('summary.json',{planSha:contentHash(plan),parentRows,results,selected:selected.length,complete:results.filter(r=>r.complete).length,
 actualBranches:results.reduce((n,r)=>n+r.branches,0),exactBranches:results.reduce((n,r)=>n+r.exact,0),commands:results.reduce((n,r)=>n+r.commands,0),informative:results.reduce((n,r)=>n+r.informative,0),groups:saved?.exportedGroups??0,datasetSha:saved?.sha256,noFit:true});
