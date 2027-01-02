/** Exact continuation-only collector for the immutable competing endpoint
 * selection. All branches continue with the same actual legacy policies.
 * No re-selection, retries, closed outcomes, learned model or live promotion. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Action,type Tape,type TapeEntry,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {analyzeArmy,type StrategyStyle} from '../../apps/server/practice/strategy.ts';
import {practiceActionId} from '../../apps/server/practice/league.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,writePracticeComparisons,PRACTICE_FEATURE_VERSION,type PracticeComparison,type PracticeOutcome} from '../../apps/server/practice/learning.ts';
import * as P from '@techlab/protocol';
import type {Snapshot,Seat} from '@techlab/protocol';

const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const src='.practice-artifacts/contrast-curriculum-selection-v1',parentDir='.practice-artifacts/contrast-curriculum-v1',
 out=opt('--out')??'.practice-artifacts/contrast-curriculum-branches-v1';
const selectionSha=opt('--selection-sha'),summarySha=opt('--summary-sha');
if(!args.includes('--run')||!selectionSha||!summarySha)throw Error('explicit continuation authorization and exact selected summary/selection SHA required');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const selectionPath=join(src,'selections.json'),summaryPath=join(src,'summary.json');
if(await sha(selectionPath)!==selectionSha||await sha(summaryPath)!==summarySha)throw Error('immutable selection/summary mismatch');
const sealed=await read(selectionPath),selectorPlan=await read(join(src,'plan.json')),summary=await read(summaryPath),
 parentPlan=await read(join(parentDir,'plan.json')),manifest=await read(join(src,'split.json'));
if(sealed.planSha!==contentHash(selectorPlan)||summary.planSha!==sealed.planSha||summary.selectionFileSha!==selectionSha||
 !sealed.enough||!summary.enough||!sealed.noLabels||!summary.noLabels||summary.selected!==sealed.selected.length||
 contentHash(parentPlan)!==selectorPlan.sourcePlanSha||selectorPlan.sourceSplitSha!==manifest.sha256||createPracticeSplitManifest(manifest.parents).sha256!==manifest.sha256||
 manifest.parents.length!==24||manifest.parents.some((p:any)=>p.split==='closed')||
 new Set(sealed.selected.map((s:any)=>s.assignment.parentGameId)).size!==sealed.selected.length)throw Error('selector lineage/coverage mismatch');
for(const [p,h] of Object.entries(selectorPlan.sourceHashes))if(await sha(p)!==h)throw Error('runtime drift from sealed selector '+p);
const base=await loadPracticeScenario(),fields=['scripts/practice/contrast-curriculum-branches.ts',selectionPath,summaryPath,join(src,'plan.json'),join(src,'split.json'),...Object.keys(selectorPlan.sourceHashes)];
const sourceHashes=async()=>Object.fromEntries(await Promise.all([...new Set(fields)].map(async p=>[p,await sha(p)]))),fingerprint=await sourceHashes();
const seeds=[1939003,1939033]; // original earliest source plan seeds; later contradictory suggestion withdrawn before execution
if(canonicalJson(seeds)!==canonicalJson(parentPlan.comparison.seeds)||canonicalJson(seeds)!==canonicalJson(selectorPlan.comparison.seeds))throw Error('original common seed mismatch');
const parents=await Promise.all(sealed.selected.map(async (raw:any)=>{
 const sel={...raw,goal:{...raw.goal,assignedObjective:raw.evidence.mission.actual.assignedObjective??undefined},
  combatTarget:raw.evidence.attack?.target??null};
 const declared=selectorPlan.parents.find((p:any)=>p.assignment.parentGameId===sel.assignment.parentGameId),filename=join(parentDir,sel.assignment.parentGameId+'.json');
 const game=await read(filename),s=parentPlan.scenarioRows.find((s:any)=>s.id===sel.assignment.scenarioId),layouts=base.layouts.filter(l=>l.id===s.layout);
 if(!declared?.sourceComplete||await sha(filename)!==declared.sourceFileSha||contentHash(game.tape)!==declared.tapeSha||canonicalJson(game.row.assignment)!==canonicalJson(sel.assignment)||
  contentHash(layouts)!==s.layoutHash||contentHash(base.missionPack)!==s.missionPackHash||s.rulesVersion!==base.config.rulesVersion||
  sel.actual.type!=='reformUnit'||sel.alternative.type!=='reformUnit'||sel.actual.id!==sel.alternative.id||
  practiceActionId(sel.actual)!==sel.actualActionId||practiceActionId(sel.alternative)!==sel.alternativeActionId||
  sel.execution.combatGenerationAlternative!==(sel.evidence.targetAware?'target-aware-v1':'ordinary')||
  (sel.family==='attack-staging'&&!sel.combatTarget)||(sel.family==='mission-staging'&&sel.goal.assignedObjective===undefined))throw Error('source parent/selection proof mismatch');
 return {sel,game,config:{...base.config,layouts} as PracticeConfig};
}));
await mkdir(out,{recursive:true});
const write=(name:string,v:unknown)=>writeFile(join(out,name),canonicalJson(v)+'\n',{flag:'wx'});
const plan={version:'contrast-curriculum-branches-v1',sourceHashes:fingerprint,selectorPlanSha:contentHash(selectorPlan),selectionFileSha:selectionSha,selectorSummaryFileSha:summarySha,
 splitSha:manifest.sha256,featureVersion:PRACTICE_FEATURE_VERSION,rulesVersion:base.config.rulesVersion,seeds,parents:parents.map(({sel,game})=>({assignment:sel.assignment,sourceVersion:sel.sourceVersion,actualActionId:sel.actualActionId,alternativeActionId:sel.alternativeActionId,alternativeMode:sel.execution.combatGenerationAlternative,tapeSha:game.row.tapeSha})),
 maxBranches:parents.length*4,maxCommands:420,timeoutMs:180000,budgetMs:600,maxSimulations:256,policy:'both sides same recorded legacy styles; selected original action is forced, actual ordinary versus sealed ordinary or target-aware alternate; thereafter no model/search or target-aware generation',
 endpoint:'Second completed opponent scoring/turn-end after original movement or real terminal; same endpoint type across all four branches; all exact complete or entire comparison excluded. No retries or reselection.',
 metrics:'Exact matched declaration and resolved attacks, exact attribution only for all-matched pools, actual charge success false→true transition and model displacement, actual target remaining wounds/loss and objective controller/contributors/holder/successor at source and completed windows, CP/material/VP/terminal separately.'};
await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
const other=(s:Seat):Seat=>s===1?2:1,unit=(id:string)=>id.split('-').slice(0,2).join('-');
const score=(s:Snapshot,seat:Seat)=>{const p=s.scores?.[seat];return(p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0);};
const margin=(s:Snapshot,seat:Seat)=>score(s,seat)-score(s,other(seat));
const distance=(a:{x:number,y:number},b:{x:number,y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const actualModels=(s:Snapshot,seat:Seat)=>{const ms=(s.models??[]).filter(m=>m.owner===seat);return {wounds:ms.reduce((n,m)=>n+Math.max(0,m.wounds),0),living:ms.filter(m=>m.wounds>0).length,destroyed:ms.filter(m=>m.wounds<=0).length};};
function metrics(s:Snapshot,sel:any,sourceHolders:string[],combat:{declarations:number;resolved:number;attributedHits:number;attributedWounds:number;attributedLosses:number;charges:number;successfulCharges:number}){
 const seat=sel.actor as Seat,u=sel.goal.unit,index=sel.goal.assignedObjective;
 const members=(s.models??[]).filter(m=>m.owner===seat&&unit(m.id)===u&&m.position&&m.wounds>0);
 const objective=index===undefined?undefined:s.layout?.objectives[index],control=index===undefined?undefined:P.objectiveControlForState(s)[index];
 const contributors=(control?.contributing??[]).filter(id=>s.models?.some(m=>m.id===id&&m.owner===seat));
 const holderUnits=[...new Set(contributors.map(unit))].sort(),inRange=!!objective&&members.some(m=>P.modelInObjectiveRange(m,objective)),contributing=holderUnits.includes(u);
 const successorUnits=control?.controller===seat&&!contributing?holderUnits.filter(k=>k!==u&&!sourceHolders.includes(k)):[];
 const objectiveContexts=(sel.evidence.mission.actual.weighted??[]).filter((o:any)=>o.essential||o.index===index).map((o:any)=>{
  const c=P.objectiveControlForState(s)[o.index],ids=(c?.contributing??[]).filter(id=>s.models?.some(m=>m.id===id&&m.owner===seat));
  return {index:o.index,essential:o.essential,controller:c?.controller??null,oc:c?.oc??null,contributing:ids.some(id=>unit(id)===u),holderUnits:[...new Set(ids.map(unit))].sort()};
 });
 const targetMembers=(s.models??[]).filter(m=>m.owner===other(seat)&&unit(m.id)===sel.combatTarget?.targetUnit);
 return {objectiveContexts,targetMaterial:sel.combatTarget?{unit:sel.combatTarget.targetUnit,living:targetMembers.filter(m=>m.wounds>0).length,wounds:targetMembers.reduce((n,m)=>n+Math.max(0,m.wounds),0),destroyed:targetMembers.filter(m=>m.wounds<=0).length}:null,round:s.round,phase:s.phase,active:s.active,unitAliveOnBoard:members.length>0,unitWounds:members.reduce((n,m)=>n+m.wounds,0),
  objective:index,objectiveInRange:inRange,contributing,controller:control?.controller??null,objectiveContributors:contributors,holderUnits,sourceHolders,successorUnits,
  assignedObjectiveMet:!!objective&&inRange&&contributing&&control?.controller===seat,
  combat:{...combat},cp:{ours:s.scores?.[seat]?.cp??0,theirs:s.scores?.[other(seat)]?.cp??0},
  actualMaterial:{ours:actualModels(s,seat),theirs:actualModels(s,other(seat))},vpDiff:margin(s,seat),score:{ours:score(s,seat),theirs:score(s,other(seat))}};
}
function label(origin:Snapshot,end:Snapshot,seat:Seat):PracticeOutcome{
 const mat=(s:Snapshot)=>analyzeArmy(s,seat).reduce((n,u)=>n+u.value,0)-analyzeArmy(s,other(seat)).reduce((n,u)=>n+u.value,0);
 return {vpDiff:margin(end,seat),lossDiff:mat(end)-mat(origin),terminal:!!end.finished,...(end.finished?{win:margin(end,seat)>0?1:margin(end,seat)<0?0:.5}:{})};
}
type ShotLike={attacker:string;target:string;weapon:number;additionalWeapons?:{attacker:string;target:string;weapon:number}[]};
const shotPairs=(p:ShotLike)=>[{attacker:p.attacker,target:p.target,weapon:p.weapon},...(p.additionalWeapons??[])];
function matchedPair(p:ShotLike,sel:any){return !!sel.combatTarget&&shotPairs(p).some(x=>unit(x.attacker)===sel.goal.unit&&unit(x.target)===sel.combatTarget?.targetUnit);}
const chargeTargets=(a:{target?:string;targets?:string[]})=>[...(a.targets??[]),...(a.target?[a.target]:[])].map(unit);
type Branch={actionId:string;seed:number;status:'complete'|'incomplete';endpoint?:'two-opponent-turn-ends'|'terminal';reason?:string;commands:number;steps:TapeEntry[];windows:any[];combatEvents:any[];opponentWindows:number;ownWindows:number;outcome?:PracticeOutcome;exact?:boolean;partialReplayExact?:boolean};
async function branch(source:PracticeSimulator,sel:any,action:Action,seed:number):Promise<Branch>{
 const sim=source.fork(seed),start=performance.now(),origin=source.snapshot(),startCount=sim.tape().entries.length,seat=sel.actor as Seat,u=sel.goal.unit,target=sel.combatTarget?.targetUnit;
 const objective=sel.goal.assignedObjective,sourceHolders=objective===undefined?[]:[...new Set((P.objectiveControlForState(origin)[objective]?.contributing??[]).filter(id=>origin.models?.some(m=>m.id===id&&m.owner===seat)).map(unit))].sort();
 const combat={declarations:0,resolved:0,attributedHits:0,attributedWounds:0,attributedLosses:0,charges:0,successfulCharges:0};
 const windows:any[]=[{type:'source',metrics:metrics(origin,sel,sourceHolders,combat)}],combatEvents:any[]=[];
 let opponentWindows=0,ownWindows=0;
 let chargeStart:Record<string,{x:number,y:number}>|undefined,chargePhase:string|undefined;
 const finish=(status:Branch['status'],endpoint?:Branch['endpoint'],reason?:string):Branch=>{
   const steps=sim.tape().entries.slice(startCount),end=sim.snapshot();
   return {actionId:practiceActionId(action),seed,status,endpoint,reason,commands:steps.length,steps,windows:[...windows,{type:'endpoint',metrics:metrics(end,sel,sourceHolders,combat)}],combatEvents,opponentWindows,ownWindows,...(status==='complete'?{outcome:label(origin,end,seat)}:{})};
 };
 try{
   await sim.dispatch(seat,action);windows.push({type:'after-original-action',metrics:metrics(sim.snapshot(),sel,sourceHolders,combat)});
   for(let n=1;n<420;n++){
     const before=sim.snapshot();if(before.finished)return finish('complete','terminal');
     if(performance.now()-start>180000)return finish('incomplete',undefined,'branch time cap');
     let chosen:{seat:Seat;action:Action}|undefined;
     for(const actor of [before.active,other(before.active)]){
       const obs=sim.observe(actor);
       if(!decisionOwners(obs,{layouts:sim.config.layouts,missionPack:sim.config.missionPack}).includes(actor))continue;
       const style=(actor===seat?sel.execution.style:sel.execution.opponentStyle) as StrategyStyle;
       const d=await choosePracticeAction(obs,actor,{layouts:sim.config.layouts,missionPack:sim.config.missionPack,style,roleAllocation:'legacy',budgetMs:600,maxSimulations:256,plannerSeed:sel.execution.plannerSeed});
       if(d&&d.roleAllocationUsed!=='legacy')throw Error('legacy policy mismatch');
       if(d){chosen={seat:actor,action:d.action};break;}
     }
     if(!chosen||!isPracticeAction(chosen.action))return finish('incomplete',undefined,'no legal policy action');
     const event=await sim.dispatch(chosen.seat,chosen.action),a=chosen.action,after=event.after;
     if(chosen.seat===seat&&a.type==='proposeShot'&&matchedPair(a,sel)){
       combat.declarations++;combatEvents.push({type:'matched-attack-declaration',version:event.version,round:before.round,phase:before.phase,action:a,matched:shotPairs(a).filter(p=>unit(p.attacker)===u&&unit(p.target)===target),exactPrintedPair:shotPairs(a).filter(p=>p.attacker===sel.combatTarget?.sourceModel&&p.target===sel.combatTarget?.targetModel&&p.weapon===sel.combatTarget?.weapon)});
     }
     // The actual resolved lastShot sequence increments only when referee
     // settles attack. Source/target IDs are taken from exact pending state,
     // not printed names; mixed pool attribution stays explicitly unknown.
     if(after.lastShot&&(after.lastShot.sequence??0)!==(before.lastShot?.sequence??0)&&before.pending?.type==='shot'&&before.pending.player===seat&&matchedPair(before.pending,sel)){
       combat.resolved++;
       const pairs=shotPairs(before.pending),allMatched=pairs.every(p=>unit(p.attacker)===u&&unit(p.target)===target);
       const declarations=after.lastShot.declarations??[],targetIdsExact=declarations.every(d=>unit(d.targetId)===target);
       const exactPoolAttribution=allMatched&&targetIdsExact&&!!after.lastShot.dicePools?.length;
       const pools=after.lastShot.dicePools??[];
       const hits=exactPoolAttribution?pools.reduce((n,p)=>n+p.hits,0):null,wounds=exactPoolAttribution?pools.reduce((n,p)=>n+p.wounds,0):null;
       // Loss IDs remain exact even with mixed pool attribution; do not
       // assign mixed-source damage to chosen attacker without proof.
       const losses=exactPoolAttribution?pools.flatMap(p=>p.damage).filter(d=>unit(d.id)===target).reduce((n,d)=>n+d.lost,0):null;
       if(hits!==null)combat.attributedHits+=hits;if(wounds!==null)combat.attributedWounds+=wounds;if(losses!==null)combat.attributedLosses+=losses;
       combatEvents.push({type:'matched-attack-resolved',version:event.version,round:before.round,phase:before.phase,pending:before.pending,poolAttribution:exactPoolAttribution?'exact-all-matched':'mixed/unresolved',
         hits,wounds,losses,exactPrintedPair:pairs.filter(p=>p.attacker===sel.combatTarget?.sourceModel&&p.target===sel.combatTarget?.targetModel&&p.weapon===sel.combatTarget?.weapon),rawLastShot:after.lastShot});
     }
     const c=after.charges?.[u],prior=before.charges?.[u];
     const relevant=!!target&&!!c&&chargeTargets(c).includes(target);
     const positions=(s:Snapshot):Record<string,{x:number,y:number}>=>Object.fromEntries((s.models??[]).filter(m=>m.owner===seat&&unit(m.id)===u&&m.position&&m.wounds>0).map(m=>[m.id,m.position!]));
     if(chosen.seat===seat&&'id' in a&&typeof a.id==='string'&&unit(a.id)===u&&['rollCharge','rollCountercharge','chooseChargeTargets','rerollCharge'].includes(a.type)){
       if(a.type==='rollCharge'||a.type==='rollCountercharge'||chargePhase!==c?.phase){chargeStart=positions(before);chargePhase=c?.phase;}
       if(relevant){if(a.type==='rollCharge'||a.type==='rollCountercharge')combat.charges++;combatEvents.push({type:'matched-charge-state',version:event.version,round:before.round,action:a,charge:c,positions:positions(after)});}
     }
     if(relevant&&c.successful&&!prior?.successful){
       const start=chargeStart??positions(before),end=positions(after);
       const displacement=Object.entries(end).filter(([id])=>!!start[id]).map(([id,to])=>({id,from:start[id],to,distance:distance(start[id],to)}));
       combat.successfulCharges++;
       combatEvents.push({type:'actual-successful-matched-charge-movement',version:event.version,round:before.round,action:a,charge:c,chargeStartRecorded:!!chargeStart,displacement});
     }
     if(relevant&&c.failed&&!prior?.failed)combatEvents.push({type:'actual-failed-matched-charge',version:event.version,round:before.round,action:a,charge:c});
     if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
       if(before.active===seat){ownWindows++;windows.push({type:'own-turn-end',number:ownWindows,metrics:metrics(after,sel,sourceHolders,combat)});}
       else{opponentWindows++;windows.push({type:'opponent-turn-end',number:opponentWindows,metrics:metrics(after,sel,sourceHolders,combat)});}
     }
     if(after.finished)return finish('complete','terminal');if(opponentWindows>=2)return finish('complete','two-opponent-turn-ends');
   }
   return finish('incomplete',undefined,'branch command cap');
 }catch(error){return finish('incomplete',undefined,String(error));}
}
const rows:any[]=[],groups:PracticeComparison[]=[];
for(const {sel,game,config} of parents){
 const tape=game.tape as Tape,prefix=tape.entries.slice(0,sel.index),sim=new PracticeSimulator(config,tape.initial);
 let failure:string|undefined,verified=0;
 const parentReplay=await replayTape(config,tape);
 if(!parentReplay.ok||parentReplay.steps!==tape.entries.length)failure='full parent exact replay mismatch';
 if(!failure)for(const e of prefix)try{const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('prefix differs');verified++;}catch(error){failure=String(error);break;}
 if(!failure&&(contentHash(sim.tape())!==sel.sourcePrefixSha||contentHash(sim.observe(sel.actor))!==sel.maskedObservationSha))failure='source mask/prefix mismatch';
 if(!failure){
   for(const [a,h] of [[sel.actual,sel.actualPreviewSha],[sel.alternative,sel.alternatePreviewSha]])try{const f=sim.fork(sel.execution.plannerSeed);await f.dispatch(sel.actor,a);if(contentHash(f.snapshot())!==h)throw Error('sealed first action preview differs');}catch(error){failure=String(error);break;}
 }
 const branches:Branch[]=[];
 if(!failure)for(const seed of seeds)for(const a of [sel.actual,sel.alternative]){
   const b=await branch(sim,sel,a,seed),exact=await replayTape(config,{...tape,entries:[...prefix,...b.steps]});
   if(b.status==='complete')b.exact=exact.ok;else b.partialReplayExact=exact.ok;
   branches.push(b);
 }
 const admitted=!failure&&branches.length===4&&branches.every(b=>b.status==='complete'&&b.exact)&&new Set(branches.map(b=>b.endpoint)).size===1;
 if(admitted){
   const values=[sel.actual,sel.alternative].map((a:Action)=>{const f=evaluatePracticeCandidate(sim.observe(sel.actor),sel.actor,a,{layouts:config.layouts,missionPack:config.missionPack,style:sel.execution.style,roleAllocation:'legacy',plannerSeed:sel.execution.plannerSeed});
    return {actionId:practiceActionId(a),features:f.features,heuristic:f.heuristic};});
   for(const seed of seeds)groups.push({id:contentHash([sel.assignment.parentGameId,sel.sourceVersion,seed,plan.version]),parentGameId:sel.assignment.parentGameId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,
    rulesVersion:config.rulesVersion,generatorVersion:plan.version,opponentVersion:'legacy-'+sel.execution.opponentStyle+'-contrast-curriculum-v1',decisionId:'contrast-curriculum-v1-'+sel.sourceVersion,seed,
    alternatives:values.map(v=>({...v,outcome:branches.find(b=>b.seed===seed&&b.actionId===v.actionId)!.outcome}))});
 }
 const informative=admitted?seeds.filter(seed=>{const a=branches.filter(b=>b.seed===seed);return new Set(a.map(b=>b.outcome?.terminal?b.outcome.win:b.outcome?.vpDiff)).size>1;}).length:0;
 const row={alternativeMode:sel.execution.combatGenerationAlternative,parentGameId:sel.assignment.parentGameId,split:sel.assignment.split,family:sel.family,admitted,failure,verified,branches:branches.length,exact:branches.filter(b=>b.exact).length,partialExact:branches.filter(b=>b.partialReplayExact).length,
  commands:branches.reduce((n,b)=>n+b.commands,0),endpoints:[...new Set(branches.map(b=>b.endpoint))],informative};
 await write(sel.assignment.parentGameId+'.audit.json',{selection:sel,fullParentReplay:parentReplay,branches,row});rows.push(row);console.log(JSON.stringify(row));
 if(global.gc)global.gc();
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during branches');
const saved=groups.length?writePracticeComparisons(join(out,'comparisons.json'),groups,manifest):undefined;
await write('summary.json',{planSha:contentHash(plan),selectionFileSha:selectionSha,splitSha:manifest.sha256,rows,admitted:rows.filter(r=>r.admitted).length,groups:saved?.exportedGroups??0,datasetSha:saved?.sha256,branches:rows.reduce((n,r)=>n+r.branches,0),exact:rows.reduce((n,r)=>n+r.exact,0),partialExact:rows.reduce((n,r)=>n+r.partialExact,0),commands:rows.reduce((n,r)=>n+r.commands,0),informative:rows.reduce((n,r)=>n+r.informative,0),noFit:true});
