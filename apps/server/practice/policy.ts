import {performance} from 'node:perf_hooks';
import {deploymentReviewScore} from './deployment-review-score.ts';
import type {Command,Layout,MissionPack,Seat,Snapshot} from '@techlab/protocol';
import {applyAction} from '../match.ts';
import {withEvaluationSeed} from '../match-random.ts';
import {observePlayer} from './observation.ts';
import {generateCandidates,decisionOwners,isPracticeAction,type Candidate} from './candidates.ts';
import {buildSoftCombatIntents,type SoftCombatIntent,buildTurnPlan,buildTurnPlanAndPositionFeatures,positionFeatures,scoreCandidate,scorePosition,scoreFromFeatures,type StrategyStyle,type TurnPlan,type RoleAllocationMode} from './strategy.ts';
import {practiceFeatureVector,scorePracticeFeatures} from './learning.ts';
import {INTENT_FEATURE_NAMES,intentFeaturesFromPreview} from './intent-features-v3.ts';
import {rerankChargeTarget,type ChargeRankingTrace} from './charge-target-ranking.ts';
import type {HierarchySession,HierarchyTrace} from './hierarchical-session.ts';
import {rankTaskCandidates,taskExecutionAdvice,preservesTaskObligations} from './task-execution.ts';
import {rankValidatedHyperAdaptation,type HyperAdaptationRanking} from './hyper-adaptation-ranking.ts';
import {isPracticeIntentModel,isPracticeRolePolicy,isTargetAwareGenerationPolicy,assertLoadedTargetAwareGenerationPolicy,isLegacyCorrectedIntentModel,PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION,scoreIntentResidual,type AnyPracticeModel} from './intent-model.ts';

export type PracticePolicyOptions={layouts?:Layout[];missionPack?:MissionPack;formationPointLimit?:1000|2000|3000;style?:StrategyStyle;roleAllocation?:RoleAllocationMode;
  collectAlternatives?:boolean;
  /** Generation-only heuristic experiment; default and pinned models unchanged. */
  deploymentReview?:true|'v3';
  combatGeneration?:'target-aware-v1';chargeTargetRanking?:'target-specific-v1';hyperAdaptationRanking?:'matchup-v1';
  /** Explicit development-only ordinary Shooting assigned-target augmentation. */
  assignedShootingProposal?:'assigned-target-v1';
  /** Optional disclosed-screen audit of the actual scored same-unit charge choices. */
  auditChargeChoices?:true;budgetMs?:number;maxSimulations?:number;model?:AnyPracticeModel;search?:boolean;expanded?:boolean;plan?:TurnPlan;
  /** Explicit experiment only: turn-level intent with actual accepted-event feedback. */
  hierarchy?:{session:HierarchySession;version:number};
  /** planner stream independent of match RNG */ plannerSeed?:number;signal?:AbortSignal;
  /** Monotonic clock seam for deterministic deadline controls. */ clock?:()=>number};
export type ChargeChoiceAudit={baseline:Command['action'];legalTargets:{action:Command['action'];score:number}[]};
type HyperMode=Extract<Command['action'],{type:'selectHyperAdaptation'}>['mode'];
export type HyperAdaptationRankingTrace={version:'matchup-v1';incumbent:HyperMode;legalModes:HyperMode[];scoredModes:HyperMode[];status:'applied'|'incumbent'|'incomplete'|'deadline'|'no-evidence';changed:boolean;elapsedMs:number;reason:string;recommendation?:HyperMode;scores?:HyperAdaptationRanking['scores'];coverage?:HyperAdaptationRanking['coverage']};
export type PracticeDecision={action:Command['action']; explanation:string[]; elapsedMs:number;fallback:boolean;simulations:number;plan:TurnPlan;heuristic:number;features:number[];completedReplyComparisons?:number;searchChanged?:boolean;
  alternatives?:Command['action'][];
  intentScored?:boolean;intentFallback?:boolean;intentFeatures?:number[];intentResidual?:number;roleAllocationUsed?:RoleAllocationMode;combatGenerationUsed?:'legacy'|'target-aware-v1';combatIntents?:SoftCombatIntent[];chargeTargetRankingUsed?:'target-specific-v1';chargeRankingTrace?:ChargeRankingTrace;chargeChoiceAudit?:ChargeChoiceAudit;hyperAdaptationRankingUsed?:'matchup-v1';hyperAdaptationRankingTrace?:HyperAdaptationRankingTrace;assignedShootingProposalUsed?:'assigned-target-v1';hierarchyTrace?:HierarchyTrace};
const other=(s:Seat):Seat=>s===1?2:1;
const isPass=(a:Command['action'])=>/^(?:pass|decline|skip|finishReaction|request)/.test(a.type);
const scorePart=(s:Snapshot,seat:Seat,k:'primary'|'secondary')=>(s.scores?.[seat]?.[k]??0)-(s.scores?.[other(seat)]?.[k]??0);
const passivePriority=(a:Command['action'])=>a.type==='approve'?3:a.type==='settleTurnMissions'?4:a.type==='resolveAttackRoll'?3:
  a.type==='drawSecondaries'?3:isPass(a)?-.2:0;
function hypothetical(s:Snapshot,seat:Seat,a:Command['action'],opts:PracticePolicyOptions):Snapshot|undefined{
  try{return withEvaluationSeed(opts.plannerSeed??0x50524143,()=>applyAction(structuredClone(s),[],seat,a,
    opts.layouts??(s.layout?[s.layout]:[]),opts.missionPack??s.missions?.pack).state);}
  catch{return undefined;}
}
const standardLegacyTrapCredit=(opts:PracticePolicyOptions)=>!opts.model&&!opts.plan&&!opts.search&&!opts.expanded&&
  opts.combatGeneration===undefined&&opts.chargeTargetRanking===undefined&&opts.hyperAdaptationRanking===undefined&&opts.assignedShootingProposal===undefined&&
  !opts.auditChargeChoices&&(opts.roleAllocation===undefined||opts.roleAllocation==='legacy');
function evaluateVisibleCandidate(s:Snapshot,seat:Seat,action:Command['action'],opts:PracticePolicyOptions={},prepared?:{next:Snapshot;before:ReturnType<typeof positionFeatures>},
  legacyCompletedTerrainTrap=standardLegacyTrapCredit(opts)){
  const style=opts.style??'balanced',plan=opts.plan??buildTurnPlan(s,seat,undefined,style,opts.roleAllocation);
  const next=prepared?.next??hypothetical(s,seat,action,opts)??s;
  const before=prepared?.before??positionFeatures(s,seat,style),after=positionFeatures(next,seat,style);
  const {score,reasons,calibratedScore}=scoreCandidate(s,next,seat,action,plan,style,{before,after},legacyCompletedTerrainTrap?{legacyCompletedTerrainTrap:true}:undefined);
  const heuristic=score+passivePriority(action);
  const features=practiceFeatureVector({
    scoreDiff:after.margin,primaryDiff:scorePart(next,seat,'primary'),secondaryDiff:scorePart(next,seat,'secondary'),
    projectedVpDiff:after.objectives+after.mission,controlDiff:after.objectives,cpDiff:after.cp,
    materialDiff:after.resources,mobilityDiff:after.staging,synergyDiff:after.mission,
    lossRisk:after.threat,roleFit:(calibratedScore??score)+passivePriority(action),taskFeasibility:after.objectives-before.objectives,
    enemyReplyRisk:Math.max(0,after.threat-before.threat),roundsRemaining:Math.max(0,5-next.round),
  });
  return {features,heuristic,reasons,next};
}
export function evaluatePracticeCandidate(input:Snapshot,seat:Seat,action:Command['action'],opts:PracticePolicyOptions={}){
  return evaluateVisibleCandidate(observePlayer(input,seat),seat,action,opts);
}
function publicWindowScore(c:Candidate){
  const a=c.action;
  if(a.type==='resolveAttackRoll'){
    if(a.choice==='pass'||a.choice==='keep')return 1;
    return 2;
  }
  return passivePriority(a);
}
/** Start optional probes early enough to reserve bounded synchronous
 * engine/valuation/return headroom. Not a prediction or time clamp. A
 * probe already running cannot be preempted, so a genuine overrun is still
 * visible to the evaluator. Tiny budgets keep their single best-effort
 * legality fallback rather than silently inventing an action. */
export function decisionBudgetWindow(started:number,budgetMs:number){
  const budget=Math.max(1,budgetMs),reserve=Math.min(150,budget*.05);
  const returnReserve=Math.min(25,reserve/5);
  return {hardDeadline:started+budget,probeDeadline:started+budget-reserve,
    rankDeadline:started+budget-returnReserve,tinyInitialProbeGrace:budget<=5};
}
export async function choosePracticeAction(input:Snapshot,seat:Seat,opts:PracticePolicyOptions={}):Promise<PracticeDecision|undefined>{
  // Preserve the legacy/default-only scope before deterministic model
  // descriptors are normalized into heuristic options below.
  const legacyFeatureReuse=!opts.model&&(opts.roleAllocation===undefined||opts.roleAllocation==='legacy');
  const legacyCompletedTerrainTrap=standardLegacyTrapCredit(opts);
  if(opts.combatGeneration!==undefined&&opts.combatGeneration!=='target-aware-v1')throw Error('unsupported explicit combatGeneration mode');
  if(opts.assignedShootingProposal!==undefined&&(opts.assignedShootingProposal!=='assigned-target-v1'||opts.model!==undefined||opts.search||opts.plan||opts.expanded||
    opts.combatGeneration!==undefined||opts.chargeTargetRanking!==undefined||opts.hyperAdaptationRanking!==undefined||opts.auditChargeChoices||
    (opts.roleAllocation!==undefined&&opts.roleAllocation!=='legacy')))throw Error('assigned-target proposal requires unmodified legacy heuristic');
  if(opts.hierarchy&&(opts.hierarchy.session.seat!==seat||opts.model||opts.plan||opts.search||opts.expanded||opts.combatGeneration||opts.chargeTargetRanking||opts.hyperAdaptationRanking||opts.assignedShootingProposal||opts.auditChargeChoices||opts.roleAllocation==='role-aware-candidate'))throw Error('hierarchy requires a dedicated unmodified heuristic session');
  const now=opts.clock??(()=>performance.now()),started=now();
  const {hardDeadline,probeDeadline,rankDeadline,tinyInitialProbeGrace}=decisionBudgetWindow(started,opts.budgetMs??2000);
  if(opts.chargeTargetRanking&&(opts.chargeTargetRanking!=='target-specific-v1'||opts.model||opts.search||opts.plan||opts.expanded||opts.combatGeneration||opts.roleAllocation==='role-aware-candidate'))throw Error('target-specific charge ranking requires unmodified legacy heuristic');
  if(opts.hyperAdaptationRanking!==undefined&&(opts.hyperAdaptationRanking!=='matchup-v1'||opts.model!==undefined||opts.search||opts.plan||opts.expanded||opts.combatGeneration!==undefined||opts.chargeTargetRanking!==undefined||opts.auditChargeChoices||(opts.roleAllocation!==undefined&&opts.roleAllocation!=='legacy')))throw Error('matchup HyperAdaptation ranking requires unmodified legacy heuristic');
  if(isTargetAwareGenerationPolicy(opts.model)){
    assertLoadedTargetAwareGenerationPolicy(opts.model);
    if(opts.search||opts.plan||opts.expanded||(opts.roleAllocation!==undefined&&opts.roleAllocation!=='legacy')||
      (opts.combatGeneration!==undefined&&opts.combatGeneration!=='target-aware-v1'))
      throw Error('incompatible deterministic target-aware generation policy options');
    // Resolve the pinned descriptor before the experimental guard. The only
    // allowed dispatch is the screened legacy heuristic with extra generation.
    opts={...opts,model:undefined,roleAllocation:'legacy',combatGeneration:'target-aware-v1'};
  }
  if(opts.combatGeneration&&(opts.model||opts.search||opts.plan||opts.roleAllocation==='role-aware-candidate'))throw Error('target-aware generation requires unmodified legacy heuristic');
  if(isPracticeRolePolicy(opts.model)){
    if(opts.search||opts.roleAllocation==='legacy')throw Error('incompatible deterministic role policy options');
    // A pinned descriptor dispatches the exact tested heuristic allocator,
    // never a learned score. Ignore caller-supplied plans to prevent bypass.
    opts={...opts,model:undefined,roleAllocation:'role-aware-candidate',plan:undefined};
  }
  if(isLegacyCorrectedIntentModel(opts.model)){
    if((opts.roleAllocation!==undefined&&opts.roleAllocation!=='legacy')||opts.model.roleAllocation!=='legacy'||
      opts.model.featureVersion!==PRACTICE_LEGACY_CORRECTED_INTENT_FEATURE_VERSION||
      JSON.stringify(opts.model.featureNames)!==JSON.stringify(INTENT_FEATURE_NAMES))
      throw Error('incompatible legacy corrected V4 role allocation or feature metadata');
    // A caller-supplied TurnPlan has no allocator provenance. Recompute the
    // exact corrected legacy prior so role-aware plans cannot bypass pinning.
    opts={...opts,roleAllocation:'legacy',plan:undefined};
  }
  if(opts.roleAllocation==='role-aware-candidate'&&opts.model)throw Error('role allocation candidate requires fresh feature/model training; use heuristic only');
  const observation=observePlayer(input,seat);
  const hierarchyQueue=opts.hierarchy?.session.prepare(observation,opts.hierarchy.version,()=>now()>=started+(probeDeadline-started)*.6||!!opts.signal?.aborted);
  const style=opts.style??'balanced';
  // Only the currently awaiting defender's ordinary shot response reuses
  // the just-built internal legacy plan. Models, role-aware allocation,
  // external plans and other decision windows retain independent features.
  const prepared=legacyFeatureReuse&&!opts.plan&&!opts.model&&(opts.roleAllocation===undefined||opts.roleAllocation==='legacy')&&observation.pending?.type==='shot'&&observation.pending.player!==seat&&!observation.pending.approvals.includes(seat)
    ? buildTurnPlanAndPositionFeatures(observation,seat,style,opts.roleAllocation):undefined;
  const freshPlan=opts.plan??prepared?.plan??buildTurnPlan(observation,seat,undefined,style,opts.roleAllocation);
  const plan=hierarchyQueue&&opts.hierarchy?opts.hierarchy.session.project(freshPlan,observation,hierarchyQueue):freshPlan;
  const hierarchyAdvice=hierarchyQueue?taskExecutionAdvice(hierarchyQueue,observation):undefined;
  if(opts.signal?.aborted)return;
  let simulations=0,finished=0;
  const maxSimulations=Math.max(1,opts.maxSimulations??256);
  const beforeFeatures=prepared?.features??positionFeatures(observation,seat,style);
  type Ranked={candidate:Candidate;score:number;detail?:ReturnType<typeof evaluateVisibleCandidate>;intent?:{features:number[];residual:number};intentFallback?:boolean};
  const ranked:Ranked[]=[];
  let best:Ranked|undefined;
  const config={layouts:opts.layouts,missionPack:opts.missionPack,formationPointLimit:opts.formationPointLimit,expanded:opts.expanded,deploymentReview:opts.deploymentReview,maxCandidates:opts.expanded?48:24,
    seed:opts.plannerSeed??0x50524143,deadlineMs:probeDeadline,hardDeadlineMs:hardDeadline,tinyInitialProbeGrace,clock:now,
    maxEngineProbes:Math.max(1,Math.floor(maxSimulations*(opts.search?.55:.9))),onEngineProbe:()=>{simulations++;}};
  // Stream valuation when a legal probe completes. The same independently
  // seeded hypothetical successor is reused rather than applying the move a
  // second time after exhaustive geometry. The time cap cannot consume all
  // computation in enumeration while leaving legal productive moves unranked.
  let combatIntents:SoftCombatIntent[]|undefined;
  const choices=generateCandidates(observation,seat,{
    ...config,...(hierarchyAdvice?.ready.length?{hierarchyTasks:hierarchyAdvice.ready.map(t=>({unit:t.unit,target:t.target,targetUnit:t.targetUnit,rangedWitness:t.rangedWitness}))}:{}),...(opts.assignedShootingProposal&&observation.phase===2?{assignedShootingTargets:Object.fromEntries(plan.assignments.filter(a=>a.targetUnit!==undefined).map(a=>[a.unit,a.targetUnit!]))}:{}),
    ...(opts.combatGeneration?{combatIntents:(stopped:()=>boolean)=>combatIntents??=buildSoftCombatIntents(observation,seat,plan,stopped)}:{}),onLegalCandidate(c:Candidate,next?:Snapshot){
      if(opts.signal?.aborted||!isPracticeAction(c.action))return;
      // Rank an already-authorized completed probe before the separate
      // rank/return cutoff. Never start new scoring after the external
      // cap; if the completed synchronous probe ran too long, its legal
      // action remains available as an honest fallback.
      if(now()>=rankDeadline)return;
      const detail=next?evaluateVisibleCandidate(observation,seat,c.action,{...opts,plan},{next,before:beforeFeatures},legacyCompletedTerrainTrap):undefined;
      let score=detail?detail.heuristic:publicWindowScore(c);
      if(opts.deploymentReview&&detail){
        const review=deploymentReviewScore(observation,detail.next,seat,c.action,opts.deploymentReview==='v3');
        score=opts.deploymentReview==='v3'&&c.action.type==='deployGrid'?review+score*.15:score+review;
      }
      let intent:Ranked['intent'],intentFallback=false;
      if(detail&&opts.model){
        if(isPracticeIntentModel(opts.model)){
          try{
            // Reuse the same independently seeded legal engine preview and
            // existing visible turn plan. No additional probe or hidden roll.
            const {features}=intentFeaturesFromPreview(observation,detail.next,seat,c.action,plan);
            const adjusted=scoreIntentResidual(opts.model,detail.heuristic,features);
            if(!Number.isFinite(adjusted))throw Error('nonfinite intent residual');
            intent={features,residual:adjusted-detail.heuristic};score=adjusted;
          }catch(error){
            // V4 is a specifically versioned, validated dispatch. A failed
            // ordinary feature extraction must invalidate evaluation rather
            // than silently turning this candidate into the incumbent.
            if(isLegacyCorrectedIntentModel(opts.model))throw Error('legacy corrected V4 intent scoring failed: '+String(error));
            // A legal engine action must not disappear because the experimental
            // feature vector is unsupported. Keep its verified baseline score.
            intentFallback=true;
          }
        }else if(!isPracticeRolePolicy(opts.model)&&!isTargetAwareGenerationPolicy(opts.model)) score=scorePracticeFeatures(opts.model,detail.features);
      }
      if(!Number.isFinite(score))return;
      const item:Ranked={candidate:c,score,detail,...(intent?{intent}:{}),...(intentFallback?{intentFallback}:{})};ranked.push(item);
      if(!best||score>best.score)best=item;
      finished++;
    }
  }).filter(c=>isPracticeAction(c.action));
  if(opts.signal?.aborted||!choices.length)return;
  const first=choices.find(c=>isPass(c.action))??choices[0];
  let selected:Ranked=best??{candidate:first,score:-Infinity};
  // Record the actual legal/ranked search envelope before reranking. No
  // second policy run, hypothetical chosen action or post-hoc time estimate.
  let chargeChoiceAudit:ChargeChoiceAudit|undefined;
  if(opts.auditChargeChoices&&best?.candidate.action.type==='rollCharge'){
    const base=best.candidate.action,unit=base.id.split('-').slice(0,2).join('-');
    chargeChoiceAudit={baseline:structuredClone(base),legalTargets:ranked.filter(x=>{
      const a=x.candidate.action;return a.type==='rollCharge'&&a.id.split('-').slice(0,2).join('-')===unit&&a.targets?.length===1&&x.candidate.validation==='engine';
    }).map(x=>({action:structuredClone(x.candidate.action),score:x.score}))};
  }
  let chargeRankingTrace:ChargeRankingTrace|undefined;
  if(opts.chargeTargetRanking&&best&&selected.detail&&now()<probeDeadline){
    const result=rerankChargeTarget(observation,seat,selected,ranked,plan,{layouts:opts.layouts,missionPack:opts.missionPack,
      seed:opts.plannerSeed??0x50524143,budget:{remaining:()=>Math.max(0,maxSimulations-simulations),
        stopped:()=>now()>=probeDeadline||!!opts.signal?.aborted,clock:now,deadline:probeDeadline,onProbe:()=>simulations++}});
    selected=result.selected;chargeRankingTrace=result.trace;
  }

  let hyperAdaptationRankingTrace:HyperAdaptationRankingTrace|undefined;
  if(opts.hyperAdaptationRanking&&selected.candidate.action.type==='selectHyperAdaptation'){
    const startedRanking=now();
    const legal=choices.flatMap(c=>c.action.type==='selectHyperAdaptation'&&c.validation==='engine'?[c.action.mode]:[]);
    const scored=ranked.filter(r=>r.candidate.action.type==='selectHyperAdaptation'&&r.candidate.validation==='engine'&&r.detail!==undefined);
    const scoredModes=scored.flatMap(r=>r.candidate.action.type==='selectHyperAdaptation'?[r.candidate.action.mode]:[]);
    const incumbent=selected.candidate.action.mode;
    const trace:HyperAdaptationRankingTrace={version:'matchup-v1',incumbent,legalModes:legal,scoredModes,status:'incomplete',changed:false,elapsedMs:0,reason:'Incomplete actually engine-validated/scored adaptation set; incumbent retained.'};
    // No rerun, no additional engine probe, no alternate plan: only the
    // already bounded legal/scored candidates and the existing masked plan.
    // The same optional-work deadline reserves sync valuation/return time.
    const stopped=()=>now()>=probeDeadline||!!opts.signal?.aborted;
    if(stopped()){trace.status='deadline';trace.reason='No remaining optional matchup-ranking time; incumbent retained.';}
    else if(best&&selected.detail&&legal.length===3&&scoredModes.length===3){
      const result=rankValidatedHyperAdaptation(observation,seat,scored.map(r=>r.candidate),plan,{stopped});
      if(stopped()||result.status==='deadline'){trace.status='deadline';trace.reason=result.status==='deadline'?result.reason:'Completed estimate crossed optional ranking deadline; incumbent retained.';}
      else if(result.complete){
        trace.scores=result.scores;trace.coverage=result.coverage;trace.reason=result.reason;
        const preferred=result.recommendation&&scored.find(r=>r.candidate.action.type==='selectHyperAdaptation'&&r.candidate.action.mode===result.recommendation);
        if(preferred&&result.recommendation){trace.recommendation=result.recommendation;trace.changed=preferred!==selected;trace.status=trace.changed?'applied':'incumbent';selected=preferred;}
        else trace.status='no-evidence';
      }
    }
    trace.elapsedMs=now()-startedRanking;hyperAdaptationRankingTrace=trace;
  }

  // Only complete reply branches on the same endpoint utility compete,
  // including the immediate winner. Reuse engine-probed successors here
  // too. A timeout leaves the best ranked immediate choice intact.
  let completedReplyComparisons=0,searchChanged=false;
  if(opts.search && selected.detail && now()<probeDeadline && simulations<maxSimulations){
    const incumbent=selected;
    const compared:{item:Ranked;replyUtility:number}[]=[];
    const shortlist=[incumbent,...ranked.filter(r=>r!==incumbent).sort((a,b)=>b.score-a.score)].slice(0,4);
    const baselinePosition=scoreFromFeatures(observation,beforeFeatures,style);
    for(const item of shortlist){
      if(now()>=probeDeadline||simulations>=maxSimulations||opts.signal?.aborted)break;
      const d=item.detail;
      if(!d||d.next===observation||d.next.attackRollWindow||d.next.setup?.privateFormations||d.next.missions?.privateChoices||d.next.missions?.privateDispositions)continue;
      const responding=decisionOwners(d.next,config)[0];if(!responding||simulations>=maxSimulations)continue;
      let replyValue=responding===seat?-Infinity:Infinity,replyCount=0;
      const replies=generateCandidates(d.next,responding,{...config,tinyInitialProbeGrace:false,maxCandidates:3,maxEngineProbes:Math.max(1,maxSimulations-simulations),onLegalCandidate(_reply:Candidate,next?:Snapshot){
        if(!next||now()>=rankDeadline||opts.signal?.aborted)return;
        const value=scorePosition(next,seat,style)-baselinePosition;
        replyValue=responding===seat?Math.max(value,replyValue):Math.min(value,replyValue);
        replyCount++;
      }}).filter(a=>a.validation==='engine');
      if(replies.length&&replyCount===replies.length&&now()<rankDeadline&&Number.isFinite(replyValue))compared.push({item,replyUtility:replyValue});
    }
    completedReplyComparisons=compared.length;
    if(compared.length>=2&&compared.some(c=>c.item===incumbent)){
      compared.sort((a,b)=>b.replyUtility-a.replyUtility||b.item.score-a.item.score);
      selected=compared[0].item;searchChanged=selected!==incumbent;
    }
  }
  // The opt-in executor may prefer an already evaluated authority-approved
  // action for a committed task. The preview is advisory only; the session
  // observes actual dispatch events separately. Never invent extra probes,
  // and preserve the baseline when no safe supported task candidate exists.
  let hierarchyTrace:HierarchyTrace|undefined;
  if(opts.hierarchy){
    hierarchyTrace=opts.hierarchy.session.trace(opts.hierarchy.version);
    if(hierarchyQueue&&best&&now()<rankDeadline&&!opts.signal?.aborted){
      const alternatives=ranked.map(r=>({...r,next:r.detail?.next}));
      const mandatory=alternatives.some(r=>r.candidate.validation==='public-window'||r.candidate.kind==='decision')||!!observation.attackRollWindow;
      const tradeoff=opts.hierarchy.session.tradeoffEvidence();
      const taskChoice=mandatory?undefined:rankTaskCandidates(observation,hierarchyQueue,alternatives,tradeoff);
      const chosen=taskChoice&&ranked.find(r=>r.candidate===taskChoice.candidate);
      let protectedAlternative:Ranked|undefined;
      if(!mandatory&&!chosen&&now()<rankDeadline&&!preservesTaskObligations(observation,hierarchyQueue,{...selected,next:selected.detail?.next},tradeoff)){
        const safe=alternatives.filter(r=>Number.isFinite(r.score)).sort((a,b)=>b.score-a.score);
        for(const row of safe){
          if(now()>=rankDeadline||opts.signal?.aborted)break;
          if(preservesTaskObligations(observation,hierarchyQueue,row,tradeoff)){
            protectedAlternative=ranked.find(r=>r.candidate===row.candidate);break;
          }
        }
      }
      if(now()>=rankDeadline){hierarchyTrace.selection='deadline';}
      else if(chosen){hierarchyTrace.changed=chosen!==selected;hierarchyTrace.selection='task';selected=chosen;}
      else if(protectedAlternative){hierarchyTrace.changed=protectedAlternative!==selected;hierarchyTrace.selection='protected-alternative';selected=protectedAlternative;}
      else hierarchyTrace.selection='baseline';
    }
  }
  if(opts.signal?.aborted)return;
  const fallback=finished===0;const result=selected.candidate;
  const intentMode=Boolean(opts.model&&isPracticeIntentModel(opts.model));
  const decision:PracticeDecision={action:result.action,explanation:[result.reason,...(selected.detail?.reasons??[]),...(selected.intent?['bounded intent residual '+selected.intent.residual.toFixed(4)]:[]),...(selected.intentFallback?['intent preview unavailable; baseline score retained']:[]),...(isLegacyCorrectedIntentModel(opts.model)&&!selected.intent&&!selected.detail?['legacy corrected V4 unavailable for public-only decision or budget fallback']:[]),...(fallback?['budget exhausted before ranking']:[]),...(chargeRankingTrace?.changed?['experimental same-unit charge target: stationary-board route witness, not actual success']:[]),...(hyperAdaptationRankingTrace?[hyperAdaptationRankingTrace.reason]:[]),...(opts.search?['completed reply comparisons '+completedReplyComparisons+'; changed '+searchChanged]:[])],
    elapsedMs:0,fallback,simulations,plan,...(hierarchyTrace?{hierarchyTrace}:{}),...(opts.assignedShootingProposal?{assignedShootingProposalUsed:opts.assignedShootingProposal}:{}),...(chargeChoiceAudit?{chargeChoiceAudit}:{}),...(opts.chargeTargetRanking?{chargeTargetRankingUsed:opts.chargeTargetRanking,...(chargeRankingTrace?{chargeRankingTrace}: {})}:{}),...(opts.hyperAdaptationRanking?{hyperAdaptationRankingUsed:opts.hyperAdaptationRanking,...(hyperAdaptationRankingTrace?{hyperAdaptationRankingTrace}: {})}:{}),...(combatIntents?{combatIntents}:{}),completedReplyComparisons,searchChanged,roleAllocationUsed:opts.roleAllocation??'legacy',combatGenerationUsed:opts.combatGeneration??'legacy',heuristic:selected.detail?.heuristic??publicWindowScore(result),
    ...(intentMode?{intentScored:Boolean(selected.intent),intentFallback:Boolean(selected.intentFallback),...(selected.intent?{intentFeatures:selected.intent.features,intentResidual:selected.intent.residual}:{})}:{}),
    features:selected.detail?.features??practiceFeatureVector({scoreDiff:plan.score.margin,primaryDiff:scorePart(observation,seat,'primary'),secondaryDiff:scorePart(observation,seat,'secondary'),
      projectedVpDiff:plan.score.estimate-plan.score.margin,controlDiff:0,cpDiff:(observation.scores?.[seat]?.cp??0)-(observation.scores?.[other(seat)]?.cp??0),
      materialDiff:0,mobilityDiff:0,synergyDiff:0,lossRisk:0,roleFit:0,taskFeasibility:0,enemyReplyRisk:0,roundsRemaining:Math.max(0,5-observation.round)})};
  if(opts.collectAlternatives&&!fallback){
    decision.alternatives=ranked.filter(r=>r!==selected&&r.detail&&r.candidate.action.type===result.action.type)
      .sort((a,b)=>b.score-a.score).map(r=>r.candidate.action);
  }
  decision.elapsedMs=now()-started;
  return decision;
}
