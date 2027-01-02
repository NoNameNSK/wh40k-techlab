/**
 * Intent feature extractor for the tabletop practice bot. Production copy
 * of the validation-nominated, independently versioned prototype. No outcome labels,
 * actual future dice, authoritative opponent data or external model access.
 * Every exported action is independently engine-checked from the seat view.
 * Printed-profile attack estimates are bounded proxies, not attack resolution.
 */
import * as P from '@techlab/protocol';
import type {Command,Layout,MissionPack,ModelProfile,Seat,Snapshot} from '@techlab/protocol';
import {applyAction} from '../match.ts';
import {withEvaluationSeed} from '../match-random.ts';
import {observePlayer} from './observation.ts';
import {buildTurnPlan,type StrategyStyle,type TurnPlan} from './strategy.ts';
import {decisionOwners,generateCandidates,isPracticeAction,type CandidateOptions} from './candidates.ts';

type Action=Command['action'];
type Model=NonNullable<Snapshot['models']>[number];
type Weapon=NonNullable<ModelProfile['weapons']>[number];
type Point={x:number;y:number;z?:number};
export const INTENT_FEATURE_VERSION='practice-intent-prototype-v3' as const;
export const INTENT_FEATURE_NAMES=[
  'movementIntent','attackIntent','missionIntent','resourceIntent','passIntent',
  'assignedTask','taskProgress','assignedObjectiveOCGain','weightedControlGain',
  'holderCoverageGain','replacementProgress','holdingRisk','combatOpportunityGain',
  'expectedDamageFraction','singleTargetRemovalProbability','singleTargetEstimateAvailable',
  'targetMaterialFraction','targetMissionInterference','targetFocus','targetSupport',
  'missionActionStarted','cpSpent','reserveShortfallGain','advanceAttackCost',
] as const;
export type IntentFeatureName=typeof INTENT_FEATURE_NAMES[number];
export type IntentValues=Record<IntentFeatureName,number>;
export type IntentOptions={layouts?:Layout[];missionPack?:MissionPack;style?:StrategyStyle;plannerSeed?:number};
export type IntentResult={
  featureVersion:typeof INTENT_FEATURE_VERSION;featureNames:typeof INTENT_FEATURE_NAMES;
  features:number[];values:IntentValues;
  diagnostics:{family:string;unit?:string;task?:string;objective?:number;target?:string;
    preview:'engine-checked-observation';estimatedAttack?:{profile:string;expectedDamage:number;singleTargetRemoval?:number;approximation:string};
    assignedGoalGapBefore?:number;assignedGoalGapAfter?:number;priorHolderLost?:boolean};
};
const other=(seat:Seat):Seat=>seat===1?2:1;
const key=(id:string)=>id.split('-').slice(0,2).join('-');
const clamp=(x:number,lo=-1,hi=1)=>Math.max(lo,Math.min(hi,x));
const pos=(x:number)=>clamp(x,0,1);
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y,(a.z??0)-(b.z??0));
const unitModels=(s:Snapshot,id:string,seat:Seat)=>s.models?.filter(m=>m.owner===seat&&key(m.id)===key(id)&&m.wounds>0&&m.position)??[];
const membership=(s:Snapshot,id:string,seat:Seat)=>s.models?.filter(m=>m.owner===seat&&key(m.id)===key(id))??[];
const moveTypes=new Set(['moveUnit','reformUnit','placeModel','deployGrid','arriveUnit','positionSelection','scoutMove','finishFallBack','finishProximityMove','rollAdvance','declareFallBack']);
const attackTypes=new Set(['proposeShot','rollMeleeAttacks','rollCharge']);
const missionTypes=new Set(['beginCleanse','beginPlunder','beginDeathTrap','designateBeacon','assignBurdenGuards','beginObjectiveMissionAction','beginVanguardOperation','drawSecondaries','selectTemptingTarget','settleTurnMissions']);
const resourceTypes=new Set(['rerollAdvance','rerollCharge','useRosterStratagem','useCoreStratagem','useCommandReroll']);
function family(a:Action){
  return moveTypes.has(a.type)?'movement':attackTypes.has(a.type)?'attack':missionTypes.has(a.type)?'mission':
    resourceTypes.has(a.type)||/^use.*(?:Stratagem|Reroll)$/.test(a.type)?'resource':
    /^(request|pass|skip|decline|finishReaction)/.test(a.type)?'pass':'other';
}
function actionUnit(a:Action){
  if('id' in a&&typeof a.id==='string')return key(a.id);
  if('unit' in a&&typeof a.unit==='string')return key(a.unit);
  if('attacker' in a&&typeof a.attacker==='string')return key(a.attacker);
  if('units' in a&&Array.isArray(a.units)&&typeof a.units[0]==='string')return key(a.units[0]);
}
const center=(models:Model[]):Point|undefined=>models.length?{x:models.reduce((n,m)=>n+m.position!.x,0)/models.length,
  y:models.reduce((n,m)=>n+m.position!.y,0)/models.length}:undefined;
const objectiveGap=(models:Model[],goal:Layout['objectives'][number])=>{
  const accepted=models.some(m=>P.modelInObjectiveRange(m,goal));
  if(accepted)return 0;
  const d=Math.min(...models.map(m=>P.distanceToObjective(m,goal)));
  if(!Number.isFinite(d))return undefined;
  // Explicitly distinguish an area objective from a circular marker.
  return Math.max(0,d-(P.objectiveAreas(goal).length?0:3));
};
function goalGap(s:Snapshot,seat:Seat,id:string,objective?:number,target?:Point){
  const members=unitModels(s,id,seat);
  if(!members.length)return;
  const o=objective===undefined?undefined:s.layout?.objectives[objective];
  if(o)return objectiveGap(members,o);
  const c=center(members);
  if(c&&target)return distance(c,target);
}
const d6=(threshold:number)=>pos((7-Math.max(2,Math.min(7,threshold)))/6);
type Distribution=Array<{value:number;probability:number}>;
function diceValues(raw:number|string|null|undefined):Distribution{
  if(typeof raw==='number'&&Number.isFinite(raw)&&raw>=0)return [{value:Math.min(256,Math.floor(raw)),probability:1}];
  if(typeof raw!=='string')return [];
  const m=/^(\d*)D([36])(?:\s*\+\s*(\d+))?$/i.exec(raw);
  if(!m)return [];
  const count=Math.min(8,Math.max(1,Number(m[1]||1))),sides=Number(m[2]),plus=Math.min(128,Number(m[3]??0));
  let values=[1];
  for(let d=0;d<count;d++){
    const next=Array(values.length+sides).fill(0) as number[];
    for(let i=0;i<values.length;i++)for(let j=1;j<=sides;j++)next[i+j]+=values[i]/sides;
    values=next;
  }
  return values.flatMap((probability,n)=>probability>0?[{value:n+plus,probability}]:[]);
}
const expected=(d:Distribution)=>d.reduce((sum,x)=>sum+x.value*x.probability,0);
function printedDamageProxy(w:Weapon,t:ModelProfile|undefined,targetModel:Model,weaponCount?:number){
  const attacks=diceValues(w.attacks),damage=diceValues(w.damage);
  if(!attacks.length||!damage.length||!t||typeof t.toughness!=='number'||typeof t.save!=='number'||!Number.isFinite(t.toughness)||!Number.isFinite(t.save)||!Number.isFinite(w.strength))return;
  const keywords=w.keywords.map(k=>k.toLowerCase());
  const torrent=keywords.some(k=>k.includes('torrent'));
  const lethal=keywords.some(k=>k.includes('lethal hits'));
  const twin=keywords.some(k=>k.includes('twin-linked'));
  const sustained=keywords.map(k=>/^sustained hits\s+(d3|\d+)$/i.exec(k)).find(Boolean)?.[1];
  const extraHits=sustained?.toLowerCase()==='d3'?2:Math.min(6,Number(sustained??0)||0);
  const hit=torrent?1:d6(w.hit??4),critical=torrent?0:Math.min(hit,1/6);
  const wound0=d6(P.woundThreshold(w.strength,t.toughness));
  const wound=twin?wound0+(1-wound0)*wound0:wound0;
  const unsaved=1-d6(Math.min(t.save-w.ap,t.invulnerable??7));
  const normalHitWound=(hit-(lethal?critical:0))*wound+(lethal?critical:0);
  const count=Math.max(1,Math.min(64,weaponCount??w.count??1));
  const expectedDamage=expected(attacks)*count*(normalHitWound+critical*extraHits*wound)*unsaved*expected(damage);
  // Single-model only. Bounded independent attack approximation; sustained
  // hits are represented by mean extra attacks => removal proxy, not exact
  // distribution. Ignore unmodeled situational rerolls, cover, FNP, dev
  // wounds, allocation, reactive stratagems and damage modifiers.
  const hp=Math.max(1,Math.floor(targetModel.wounds));
  let singleRemoval:number|undefined;
  if(hp<=60&&count<=16&&attacks.every(a=>a.value*count<=160)){
    // At least one damage packet per successful attack. Additional sustained
    // hits influence the expectation, but not this conservative removal proxy.
    const p=pos(normalHitWound*unsaved),maxN=Math.max(...attacks.map(a=>a.value))*count;
    // Treat separate copies of a variable-attacks weapon as independent.
    let nDist=[1];
    for(let k=0;k<count;k++){
      const nNext=Array(nDist.length+Math.max(...attacks.map(a=>a.value))).fill(0) as number[];
      nDist.forEach((mass,n)=>attacks.forEach(a=>{nNext[n+a.value]+=mass*a.probability;}));
      nDist=nNext;
    }
    let dp=Array(hp+1).fill(0) as number[];dp[0]=1;let removal=nDist[0]*dp[hp];
    for(let n=1;n<=maxN;n++){
      const next=Array(hp+1).fill(0) as number[];
      dp.forEach((mass,x)=>{
        next[x]+=mass*(1-p);
        damage.forEach(a=>{next[Math.min(hp,x+a.value)]+=mass*p*a.probability;});
      });
      dp=next;removal+=(nDist[n]??0)*dp[hp];
    }
    singleRemoval=pos(removal);
  }
  return {expectedDamage:Math.max(0,expectedDamage),singleRemoval};
}
function chargeReach(source:Model,target:Model){
  const gap=P.baseDistance(source,target);
  if(!Number.isFinite(gap))return 0;
  // Optimistic straight-line geometry approximation only: the engine
  // remains authoritative on path, terrain, modifiers, and engagement.
  const required=Math.max(2,Math.ceil(gap-2-1e-7));
  let success=0;for(let a=1;a<=6;a++)for(let b=1;b<=6;b++)success+=Number(a+b>=required);
  return success/36;
}
function attackOpportunity(s:Snapshot,seat:Seat,id:string){
  const own=unitModels(s,id,seat).slice(0,3);
  const enemies=s.models?.filter(m=>m.owner!==seat&&m.wounds>0&&m.position)??[];
  if(!own.length||!enemies.length)return 0;
  let total=0;
  for(const source of own){
    const p=P.boardModelProfile(s,source);if(!p)continue;
    // A finite, deterministic local sample of visible enemy models. Use
    // cheap expectation and reachability rather than resolution/dice here.
    const targets=enemies.slice().sort((a,b)=>P.baseDistance(source,a)-P.baseDistance(source,b)||(a.id<b.id?-1:1)).slice(0,3);
    let best=0;
    for(const target of targets){
      const t=P.boardModelProfile(s,target);if(!t||typeof t.toughness!=='number'||typeof t.save!=='number'||!Number.isFinite(t.toughness)||!Number.isFinite(t.save))continue;
      for(const w of p.weapons??[]){
        const attacks=expected(diceValues(w.attacks)),damage=expected(diceValues(w.damage));
        const probability=(w.keywords.some(k=>/torrent/i.test(k))?1:d6(w.hit??4))*d6(P.woundThreshold(w.strength,t.toughness))*(1-d6(Math.min(t.save-w.ap,t.invulnerable??7)));
        const chance=w.range===null?chargeReach(source,target):
          P.baseDistance(source,target)<=w.range+1e-7&&P.visibleToShooter(s,source,target)?1:0;
        best=Math.max(best,Math.min(target.wounds,Math.max(0,attacks*damage*probability*w.count))*chance);
      }
    }
    total+=best;
  }
  return total;
}
function controlAt(s:Snapshot,index:number,controls:ReturnType<typeof P.objectiveControlForState>){
  const status=s.objectiveState?.[index];return status?.override?status.override.controller:controls[index]?.controller??null;
}
function readIntent(before:Snapshot,after:Snapshot,seat:Seat,action:Action,plan:TurnPlan):IntentResult {
  const name=family(action),id=actionUnit(action),assigned=id?plan.assignments.find(a=>a.unit===id):undefined;
  const own=id?plan.own.find(u=>u.unit===id):undefined;
  const values=Object.fromEntries(INTENT_FEATURE_NAMES.map(k=>[k,0])) as IntentValues;
  values.movementIntent=Number(name==='movement');values.attackIntent=Number(name==='attack');
  values.missionIntent=Number(name==='mission');values.resourceIntent=Number(name==='resource');values.passIntent=Number(name==='pass');
  values.assignedTask=Number(!!assigned);
  const b=P.objectiveControlForState(before),a=P.objectiveControlForState(after);
  const ctrl=(v:Seat|null)=>v===seat?1:v===other(seat)?-1:0;
  const totalWeight=Math.max(1,plan.objectives.reduce((n,o)=>n+Math.max(0,o.priority),0));
  values.weightedControlGain=clamp(plan.objectives.reduce((n,o)=>n+(ctrl(controlAt(after,o.objective,a))-ctrl(controlAt(before,o.objective,b)))*Math.max(0,o.priority),0)/(2*totalWeight));
  const diagnostics:IntentResult['diagnostics']={family:name,unit:id,task:assigned?.task,objective:assigned?.objective,preview:'engine-checked-observation'};
  if(id&&assigned){
    const pre=goalGap(before,seat,id,assigned.objective,assigned.target),post=goalGap(after,seat,id,assigned.objective,assigned.target);
    diagnostics.assignedGoalGapBefore=pre;diagnostics.assignedGoalGapAfter=post;
    if(pre!==undefined&&post!==undefined)values.taskProgress=clamp((pre-post)/Math.max(1,own?.movement??8));
    if(assigned.objective!==undefined){
      const i=assigned.objective,previous=b[i],next=a[i];
      if(previous&&next){
        values.assignedObjectiveOCGain=clamp(((next.oc[seat]-next.oc[other(seat)])-(previous.oc[seat]-previous.oc[other(seat)]))/
          Math.max(2,previous.oc[seat]+previous.oc[other(seat)],next.oc[seat]+next.oc[other(seat)]));
        const bc=controlAt(before,i,b),ac=controlAt(after,i,a);
        values.holderCoverageGain=Number(ac===seat)-Number(bc===seat);
        const prior=before.previousPhaseObjectiveUnits?.[i]??[];
        const lost=prior.some(u=>u.startsWith(seat+'-')&&membership(before,u,seat).length>0&&!membership(before,u,seat).some(m=>m.wounds>0&&m.position));
        diagnostics.priorHolderLost=lost;
        if(lost&&ac===seat&&bc!==seat)values.replacementProgress=1;
        else if(lost)values.replacementProgress=pos(values.taskProgress);
        if(bc===seat&&ac!==seat)values.holdingRisk=1;
      }
    }
    if(moveTypes.has(action.type))values.combatOpportunityGain=clamp((attackOpportunity(after,seat,id)-attackOpportunity(before,seat,id))/Math.max(2,(own?.rangedPower??0)+(own?.meleePower??0)));
    if(action.type==='rollAdvance'){
      const opportunity=attackOpportunity(before,seat,id);
      // Intent cost only: normal advance restriction may be overridden by
      // legal abilities. Do not claim a particular future shot is forbidden.
      values.advanceAttackCost=pos(opportunity/Math.max(2,(own?.rangedPower??0)+(own?.meleePower??0)));
    }
  }
  const targetId='target' in action&&typeof action.target==='string'?action.target:
    'targets' in action&&Array.isArray(action.targets)&&typeof action.targets[0]==='string'?action.targets[0]:undefined;
  if(targetId&&attackTypes.has(action.type)){
    const targetGroup=unitModels(before,targetId,other(seat));
    const target=targetGroup.find(m=>m.id===targetId)??targetGroup[0];
    const targetAnalysis=plan.enemy.find(u=>u.unit===key(targetId));
    if(target&&targetAnalysis){
      diagnostics.target=key(targetId);
      const rank=plan.focusTargets.indexOf(key(targetId));values.targetFocus=rank<0?0:1/(rank+1);
      values.targetSupport=Number(targetAnalysis.support);
      let harm=0,removal=0;
      if(action.type==='proposeShot'||action.type==='rollMeleeAttacks'){
        const source=before.models?.find(m=>m.id===action.attacker&&m.owner===seat&&m.wounds>0&&m.position);
        const profile=source&&P.boardModelProfile(before,source),w=profile?.weapons?.[action.weapon];
        const profileTarget=P.boardModelProfile(before,target);
        const estimate=w&&printedDamageProxy(w,profileTarget,target,action.type==='proposeShot'?action.weaponCount:undefined);
        if(estimate){
          harm=pos(estimate.expectedDamage/Math.max(1,targetAnalysis.wounds));
          if(targetGroup.length===1&&estimate.singleRemoval!==undefined){removal=estimate.singleRemoval;values.singleTargetEstimateAvailable=1;}
          diagnostics.estimatedAttack={profile:w!.name,expectedDamage:estimate.expectedDamage,
            ...(values.singleTargetEstimateAvailable?{singleTargetRemoval:removal}:{}),
            approximation:'printed-profile probability proxy; no actual dice/approval, FNP, cover or situational reactions'};
        }
      } else if(action.type==='rollCharge'&&id){
        // Charge declaration intent is reachability, not damage or kill.
        harm=0;
        const source=unitModels(before,id,seat)[0];
        if(source)values.combatOpportunityGain=chargeReach(source,target);
      }
      values.expectedDamageFraction=harm;values.singleTargetRemovalProbability=removal;
      values.targetMaterialFraction=pos(harm*targetAnalysis.value/250);
      // Observe which controlled/contested markers the target occupies,
      // plus explicitly pending mission action. OC is a priority proxy; no
      // hypothetical kill or VP is manufactured in the engine snapshot.
      const priorities=plan.objectives.filter(o=>targetGroup.some(m=>P.modelInObjectiveRange(m,before.layout!.objectives[o.objective]))&&
        (b[o.objective]?.oc[other(seat)]??0)>0).map(o=>Math.max(0,o.priority)*(o.projectedControl===other(seat)?1:.65));
      const activeMission=before.primaryObjectiveActions?.some(x=>x.owner===other(seat)&&key(x.unit)===key(targetId)&&!x.completed);
      const unitAction=before.unitActions?.[key(targetId)]===before.round*2+other(seat);
      const disruption=pos(Math.max(0,...priorities)/Math.max(1,...plan.objectives.map(o=>o.priority))*.8+((activeMission||unitAction)? .5 : 0));
      values.targetMissionInterference=pos(Math.max(harm,removal)*disruption);
    }
  }
  const beforeCP=before.scores?.[seat]?.cp??0,afterCP=after.scores?.[seat]?.cp??0;
  values.cpSpent=pos((beforeCP-afterCP)/3);
  values.reserveShortfallGain=clamp((Math.max(0,plan.resources.reserveCP-afterCP)-Math.max(0,plan.resources.reserveCP-beforeCP))/3);
  // Explicit action intent is distinct from actual awarded VP. Only legal
  // declarations with a recognized performer/mission count as started.
  const missionStartTypes=new Set(['beginCleanse','beginPlunder','beginDeathTrap','designateBeacon','beginObjectiveMissionAction','beginVanguardOperation']);
  values.missionActionStarted=Number(missionStartTypes.has(action.type)&&!!id);
  const features=INTENT_FEATURE_NAMES.map(k=>{
    const n=values[k];
    if(!Number.isFinite(n)||n<-1-1e-7||n>1+1e-7)throw Error('non-finite/out-of-bounds intent feature '+k);
    values[k]=Object.is(n,-0)?0:n;return values[k];
  });
  return {featureVersion:INTENT_FEATURE_VERSION,featureNames:INTENT_FEATURE_NAMES,features,values,diagnostics};
}
function preview(observation:Snapshot,seat:Seat,action:Action,options:IntentOptions){
  const parsed=P.command.shape.action.parse(action);
  if(!isPracticeAction(parsed))throw Error('not an automated practice action');
  if(!decisionOwners(observation,{layouts:options.layouts,missionPack:options.missionPack}).includes(seat))throw Error('seat does not own decision');
  return withEvaluationSeed(options.plannerSeed??0x50524143,()=>applyAction(structuredClone(observation),[],seat,parsed,
    options.layouts??(observation.layout?[observation.layout]:[]),options.missionPack??observation.missions?.pack).state);
}
/** Evaluate an independently engine-checkable action on the seat observation.
 * Throws on illegal/unpreviewable actions; never substitute a zero state or
 * use rejected commands as labels. */
export function evaluateIntentFeaturesV3(input:Snapshot,seat:Seat,action:Action,options:IntentOptions={}):IntentResult {
  const observation=observePlayer(input,seat),plan=buildTurnPlan(observation,seat,undefined,options.style??'balanced');
  const after=observePlayer(preview(observation,seat,action,options),seat);
  return readIntent(observation,after,seat,action,plan);
}
/** Efficient engine-validated enumeration: reuse the actual hypothetical
 * successor of each accepted candidate. Public-window actions lacking an
 * independently checked successor are excluded from this prototype. */
export function generateIntentFeaturesV3(input:Snapshot,seat:Seat,options:IntentOptions&Pick<CandidateOptions,'expanded'|'maxCandidates'|'maxEngineProbes'>={}){
  const observation=observePlayer(input,seat),plan=buildTurnPlan(observation,seat,undefined,options.style??'balanced');
  const out:Array<{action:Action;result:IntentResult;reason:string}>=[];
  generateCandidates(observation,seat,{layouts:options.layouts,missionPack:options.missionPack,
    seed:options.plannerSeed??0x50524143,maxCandidates:options.maxCandidates??24,maxEngineProbes:options.maxEngineProbes??192,expanded:options.expanded,
    onLegalCandidate(candidate,next){
      if(!next||candidate.validation!=='engine'||!isPracticeAction(candidate.action))return;
      out.push({action:candidate.action,reason:candidate.reason,result:readIntent(observation,observePlayer(next,seat),seat,candidate.action,plan)});
    }});
  return out;
}

/** Hot-path adapter: the caller already has a seat-limited engine-validated
 * successor and a TurnPlan built from the source observation. No additional
 * engine command, RNG draw or candidate enumeration is performed here.
 * Re-mask both input snapshots as an extra boundary guard. */
export function intentFeaturesFromPreview(observation:Snapshot,next:Snapshot,seat:Seat,action:Action,plan:TurnPlan):IntentResult {
  if(plan.seat!==seat)throw Error('intent plan seat mismatch');
  if(!isPracticeAction(action))throw Error('not an automated practice action');
  return readIntent(observePlayer(observation,seat),observePlayer(next,seat),seat,action,plan);
}
