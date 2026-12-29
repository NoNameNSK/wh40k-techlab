/** Selection only: actual incumbent movement vs a distinct opt-in
 * target-aware engine-legal destination of the same unit. No pass, no
 * branch outcomes, no independent evaluation input. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,type Tape,type Action,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {generateCandidates,decisionOwners,isPracticeAction,type Candidate} from '../../apps/server/practice/candidates.ts';
import {buildTurnPlan,buildSoftCombatIntents,type SoftCombatTarget,type SoftCombatIntent,type StrategyStyle} from '../../apps/server/practice/strategy.ts';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {practiceActionId} from '../../apps/server/practice/league.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,PRACTICE_FEATURE_VERSION} from '../../apps/server/practice/learning.ts';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';

const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const src=opt('--parents')??'.practice-artifacts/attack-staging-parents-v1',out=opt('--out')??'.practice-artifacts/attack-staging-opportunities-v1',pinned=opt('--commit');
if(!args.includes('--select')||!pinned)throw Error('selection-only explicit --select --commit required');
const commit=execFileSync('git',['rev-parse',pinned],{encoding:'utf8'}).trim();execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const parentPlan=await read(join(src,'plan.json')),summary=await read(join(src,'summary.json')),manifest=await read(join(src,'split.json'));
if(parentPlan.version!=='attack-staging-parents-v1'||contentHash(parentPlan)!=='462fb1679020a7e527ccc0f0238e0ea6ab0806f1e2ae9c3d8e62475ec0296843'||summary.planSha!==contentHash(parentPlan)||
 await sha(join(src,'summary.json'))!=='13b71eef0d8f4e5cb573d4fa5aec572f9f74dc2f78e874eb344b7e148bb68f01'||manifest.sha256!=='01b9d05f7d2d85399303a1cdcbd8e4fc90c98078567aafe0524851abc406502a'||
 createPracticeSplitManifest(manifest.parents).sha256!==manifest.sha256||parentPlan.assignments.length!==16||manifest.parents.some((p:any)=>p.split==='closed'))throw Error('wrong fixed source parent lineage');
const base=await loadPracticeScenario(),fields=['scripts/practice/attack-staging-opportunities.ts','apps/server/practice/league.ts',...Object.keys(parentPlan.sourceHashes)];
const sourceHashes=async()=>Object.fromEntries(await Promise.all([...new Set(fields)].map(async p=>[p,await sha(p)])));
const fingerprint=await sourceHashes();
const parents=await Promise.all(parentPlan.assignments.map(async (assignment:any)=>{
 const scenario=parentPlan.scenarioRows.find((s:any)=>s.id===assignment.scenarioId),layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash||scenario.rulesVersion!==base.config.rulesVersion)throw Error('scenario config drift');
 const filename=join(src,assignment.parentGameId+'.json'),game=await read(filename),row=summary.rows.find((r:any)=>r.assignment.parentGameId===assignment.parentGameId);
 if(canonicalJson(row)!==canonicalJson(game.row)||canonicalJson(row.assignment)!==canonicalJson(assignment)||contentHash(game.tape)!==row.tapeSha||!manifest.parents.some((p:any)=>p.parentGameId===assignment.parentGameId&&p.scenarioId===assignment.scenarioId&&p.split===assignment.split))throw Error('parent source identity mismatch');
 return {assignment,game,parentFileSha:await sha(filename),config:{...base.config,layouts} as PracticeConfig};
}));
await mkdir(out,{recursive:true});
const write=(name:string,v:unknown)=>writeFile(join(out,name),canonicalJson(v)+'\n',{flag:'wx'});
const plan={version:'attack-staging-opportunities-v1',runtimeCommit:commit,sourcePlanSha:contentHash(parentPlan),sourceSummaryFileSha:await sha(join(src,'summary.json')),sourceSplitSha:manifest.sha256,sourceHashes:fingerprint,
 parents:parents.map(({assignment,game,parentFileSha})=>({assignment,tapeSha:game.row.tapeSha,parentFileSha})),familyQuotas:parentPlan.comparison.familyQuotas,
 plannerSeed:parentPlan.plannerSeed,featureVersion:PRACTICE_FEATURE_VERSION,rulesVersion:base.config.rulesVersion,comparison:parentPlan.comparison,
 selector:{
  windows:'First 12 actual assessed-seat owned normal reformUnit movements (phase1; no pending, fightMove, Advance, Fall Back or prebattle). Actual both actions independently validated with fixed seed referee. Full parent exact replay under current runtime before selecting.',
  generator:'Opt-in target-aware engine-bound candidate generation, same observed legacy style turn plan, lazy buildSoftCombatIntents on same snapshot. No override/search/model/role allocator; expanded:false, maxCandidates64,maxEngineProbes192, fixed planner seed. No wall-clock cutoff in offline deterministic pool. Only candidates with reason prefix experimental target-aware and same moved unit, no pass/request or ordinary alternative.',
  distinct:'Anchor endpoint separation >=1 inch. Match generator stated target unit to explicit visible soft combat hint source model / target model / printed weapon; require independent preview viability (current printed ranged lane/charge lower bound, or conditional later own move lower bound) and difference from original in current/future viability or ≥.25 inch target gap. Future conditional is not an actual combat result. Mission family additionally requires assigned nonhome objective and alternate arrival or >=.25 inch positive objective progress with actual-vs-alternate objective range/progress difference. No family substitution.',
  ranking:'Earliest eligible actual source version; then highest existing legacy heuristic of legal alternate on same masked state, then action SHA, then canonical target-hint SHA. No learned residual, no new heuristic score, no result label.',
  proof:'Store actual and alternative action IDs, authoritative identical seed preview digests, visible evidence before/actual/alternate, assigned legacy task/objective/target, printed profile and combat target IDs, complete masked observation/prefix hash, original parent full replay count; report missing parents/windows, not outcomes.'
 }};
await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
type Model=NonNullable<Snapshot['models']>[number];
type Reform=Extract<Action,{type:'reformUnit'}>;
const pos=(s:Snapshot,id:string)=>(s.models??[]).find(m=>m.id===id&&m.position&&m.wounds>0);
const distance=(a:{x:number,y:number},b:{x:number,y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
function endpoint(action:Reform,id:string){return action.moves.find(m=>m.id===id)?.position;}
function targetEvidence(obs:Snapshot,seat:Seat,h:SoftCombatTarget){
 const source=pos(obs,h.sourceModel),target=pos(obs,h.targetModel);
 if(!source?.position||!target?.position||source.owner!==seat||target.owner===seat||unit(target.id)!==h.targetUnit)return;
 const weapon=P.boardModelProfile(obs,source)?.weapons?.[h.weapon];
 if(!weapon?.count||weapon.range!==h.printedRange||h.kind==='ranged'&&(weapon.range===null||!P.supportsAutomaticShooting(weapon))||h.kind==='charge'&&(weapon.range!==null||!P.supportsAutomaticMelee(weapon)))return;
 const members=(obs.models??[]).filter(m=>m.owner===seat&&unit(m.id)===unit(source.id)&&m.position&&m.wounds>0);
 const range=weapon.range??12,normal=Math.max(0,Math.min(...members.map(m=>P.movementCharacteristic(obs,m,true))));
 const ranged=h.kind==='ranged',gap=ranged?P.baseDistance(source,target):P.chargeDistance([source],[target]);
 const los=ranged&&P.visibleToShooter(obs,source,target);
 const current=ranged?los&&gap<=range+1e-7:P.eligibleChargeTargets(obs,seat,members,12).has(h.targetUnit);
 const conditionalFuture=obs.round<5&&(ranged?los:true)&&gap<=range+normal+1e-7;
 return {sourceModel:h.sourceModel,targetModel:h.targetModel,targetUnit:h.targetUnit,weaponIndex:h.weapon,weapon:{name:weapon.name,range:weapon.range,attacks:weapon.attacks,hit:weapon.hit,strength:weapon.strength,ap:weapon.ap,damage:weapon.damage,keywords:weapon.keywords},kind:h.kind,
  printedRange:h.printedRange,sourceFeasibility:h.feasibility,gap,visibleLane:los,current,conditionalFuture};
}
function objectiveEvidence(obs:Snapshot,seat:Seat,id:string,index:number){
 const objective=obs.layout?.objectives[index],members=(obs.models??[]).filter(m=>m.owner===seat&&unit(m.id)===id&&m.position&&m.wounds>0);
 if(!objective||!members.length)return;
 const control=P.objectiveControlForState(obs)[index],gap=Math.min(...members.map(m=>P.distanceToObjective(m,objective)));
 return {index,name:objective.name,gap,inRange:members.some(m=>P.modelInObjectiveRange(m,objective)),controller:control?.controller??null,contributing:control?.contributing?.some(mid=>unit(mid)===id)??false};
}
const selected:any[]=[],rows:any[]=[];
for(const {assignment,game,config} of parents){
 const tape=game.tape as Tape,seat=assignment.actor as Seat,style=(seat===1?assignment.style1:assignment.style2) as StrategyStyle;
 const sim=new PracticeSimulator(config,tape.initial);let failure:string|undefined,verified=0,windows=0,probes=0,prototypeCandidates=0,viableCandidates=0;
 let earliest:any|undefined;
 if(!game.row.finished||!game.row.exactReplay||game.row.illegal||game.row.roleMismatch)failure='original parent not exact terminal';
 if(!failure)for(const [index,e] of tape.entries.entries()){
  try{
   const obs=sim.observe(seat),a=e.action;
   if(!earliest&&windows<12&&e.actor===seat&&a.type==='reformUnit'&&!a.fightMove&&obs.firstPlayer&&!obs.preBattle&&obs.active===seat&&obs.phase===1&&!obs.pending&&
     !P.advanceFor(obs,unit(a.id))&&!P.fallBackFor(obs,unit(a.id))&&decisionOwners(obs,{layouts:config.layouts,missionPack:config.missionPack}).includes(seat)){
    windows++;
    const turn=buildTurnPlan(obs,seat,undefined,style,'legacy'),task=turn.assignments.find(x=>x.unit===unit(a.id));
    const missionFamily=assignment.family==='mission-staging';
    const home='Домашняя цель '+(obs.setup?.defender===seat?'защитника':'атакующего');
    const objective=task?.objective!==undefined&&['capture','deny','mission'].includes(task.task)&&!obs.layout?.objectives[task.objective]?.name.startsWith(home)?task.objective:undefined;
    if(!missionFamily||objective!==undefined){
     let intents:readonly SoftCombatIntent[]|undefined;
     const generated=generateCandidates(obs,seat,{layouts:config.layouts,missionPack:config.missionPack,expanded:false,maxCandidates:64,maxEngineProbes:192,seed:plan.plannerSeed,
       combatIntents:(stopped)=>intents??=buildSoftCombatIntents(obs,seat,turn,stopped),onEngineProbe:()=>probes++});
     const relevant=intents?.find(i=>i.unit===unit(a.id));
     const actualEnd=endpoint(a,a.id);
     const candidates=generated.filter(c=>isPracticeAction(c.action)&&c.action.type==='reformUnit'&&c.action.id===a.id&&c.reason.startsWith('experimental target-aware ')&&practiceActionId(c.action)!==practiceActionId(a)) as (Candidate&{action:Reform})[];
     prototypeCandidates+=candidates.length;
     if(relevant&&actualEnd&&candidates.length){
      const actual=sim.fork(plan.plannerSeed);await actual.dispatch(seat,a);
      const actualObs=actual.observe(seat),actualPreviewSha=contentHash(actual.snapshot()),options:any[]=[];
      for(const c of candidates){
       const altEnd=endpoint(c.action,a.id);if(!altEnd||distance(actualEnd,altEnd)<1)continue;
       try{
        const alt=sim.fork(plan.plannerSeed);await alt.dispatch(seat,c.action);
        const altObs=alt.observe(seat);
        const named=c.reason.split(' ')[2];
        const matching=relevant.targets.filter(h=>h.targetUnit===named);
        for(const h of matching){
         const before=targetEvidence(obs,seat,h),actualTarget=targetEvidence(actualObs,seat,h),alternateTarget=targetEvidence(altObs,seat,h);
         if(!before||!actualTarget||!alternateTarget)continue;
         const currentReason=!c.reason.includes('conditional next move lower bound');
         if(currentReason&&!alternateTarget.current||!currentReason&&!alternateTarget.conditionalFuture)continue;
         if(c.reason.includes('charge target')&&h.kind!=='charge'||c.reason.includes('visible')&&h.kind!=='ranged')continue;
         if(actualTarget.current===alternateTarget.current&&actualTarget.conditionalFuture===alternateTarget.conditionalFuture&&Math.abs(actualTarget.gap-alternateTarget.gap)<.25)continue;
         const objectiveBefore=objective===undefined?undefined:objectiveEvidence(obs,seat,unit(a.id),objective);
         const objectiveActual=objective===undefined?undefined:objectiveEvidence(actualObs,seat,unit(a.id),objective);
         const objectiveAlt=objective===undefined?undefined:objectiveEvidence(altObs,seat,unit(a.id),objective);
         if(missionFamily&&(!objectiveBefore||!objectiveActual||!objectiveAlt||
           (!objectiveAlt.inRange&&objectiveBefore.gap-objectiveAlt.gap<.25)||
           (objectiveActual.inRange===objectiveAlt.inRange&&objectiveActual.controller===objectiveAlt.controller&&Math.abs(objectiveActual.gap-objectiveAlt.gap)<.25)))continue;
         const scored=evaluatePracticeCandidate(obs,seat,c.action,{layouts:config.layouts,missionPack:config.missionPack,style,roleAllocation:'legacy',plannerSeed:plan.plannerSeed});
         viableCandidates++;
         options.push({assignment,index,actor:seat,family:assignment.family,actual:a,alternative:c.action,actualActionId:practiceActionId(a),alternativeActionId:practiceActionId(c.action),
           sourceVersion:sim.version,sourcePrefixSha:contentHash(sim.tape()),maskedObservation:obs,maskedObservationSha:contentHash(obs),turnPlan:turn,
           execution:{roleAllocation:'legacy',style,opponentStyle:seat===1?assignment.style2:assignment.style1,plannerSeed:plan.plannerSeed,combatGenerationAlternative:'target-aware-v1'},
           goal:{unit:unit(a.id),assignedTask:task?.task,assignedObjective:objective,assignedTargetUnit:task?.targetUnit,role:task?.role},
           combatTarget:h,actualPreviewSha,alternatePreviewSha:contentHash(alt.snapshot()),
           evidence:{prototypeReason:c.reason,endpointSeparation:distance(actualEnd,altEnd),before,actualTarget,alternateTarget,objectiveBefore,objectiveActual,objectiveAlt,
             actualEnd,alternateEnd:altEnd,alternateHeuristic:scored.heuristic}});
        }
       }catch(error){console.log(JSON.stringify({stage:'candidate-reject',parent:assignment.parentGameId,index,reason:String(error)}));}
      }
      options.sort((a,b)=>b.evidence.alternateHeuristic-a.evidence.alternateHeuristic||a.alternativeActionId.localeCompare(b.alternativeActionId)||contentHash(a.combatTarget).localeCompare(contentHash(b.combatTarget)));
      if(options.length)earliest=options[0];
     }
    }
   }
   const event=await sim.dispatch(e.actor,a,{exactRandom:e.random,human:true});
   if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('parent state/VP digest mismatch');
   verified++;
  }catch(error){failure='step '+(index+1)+': '+String(error);break;}
 }
 const exact=!failure&&sim.finished&&verified===tape.entries.length;
 if(exact&&earliest)selected.push(earliest);
 const row={assignment,fullReplayExact:exact,verified,expected:tape.entries.length,failure,windows,engineProbes:probes,prototypeCandidates,viableCandidates,
  selected:exact&&earliest?{sourceVersion:earliest.sourceVersion,actualActionId:earliest.actualActionId,alternativeActionId:earliest.alternativeActionId,target:earliest.combatTarget.targetUnit,weapon:earliest.evidence.alternateTarget.weapon.name,reason:earliest.evidence.prototypeReason}:null};
 rows.push(row);console.log(JSON.stringify(row));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during selection');
await write('selections.json',{planSha:contentHash(plan),rows,selected});
const count=Object.fromEntries(['train','validation'].map(split=>[split,Object.fromEntries(['attack-staging','mission-staging'].map(f=>[f,selected.filter(s=>s.assignment.split===split&&s.family===f).length]))]));
await write('selection-summary.json',{planSha:contentHash(plan),selectionFileSha:await sha(join(out,'selections.json')),sourceSplitSha:manifest.sha256,exactParents:rows.filter(r=>r.fullReplayExact).length,replayCommands:rows.reduce((n,r)=>n+r.verified,0),selected: selected.length,counts:count,noBranchOutcomes:true});
console.log(JSON.stringify({planSha:contentHash(plan),selected:selected.length,counts:count,noBranchOutcomes:true}));
