/** Opt-in source-visible target package ranking. No authority dispatch,
 * simulated outcome, match RNG, private data, model fit or default integration.
 * Expected printed throughput is a planning proxy, NOT damage or kill odds. */
import * as P from '@techlab/protocol';
import {observePlayer} from './observation.ts';
import {buildTurnPlan,type TurnPlan,type SoftCombatTarget,type UnitRole} from './strategy.ts';
type Model=NonNullable<P.Snapshot['models']>[number];
type Profile=NonNullable<ReturnType<typeof P.boardModelProfile>>;
type Weapon=NonNullable<Profile['weapons']>[number];
const unit=(id:string)=>id.split('-').slice(0,2).join('-');const key=(a:string,b:string)=>a<b?-1:a>b?1:0;const other=(s:P.Seat):P.Seat=>s===1?2:1;
const uniq=<T>(v:T[])=>[...new Set(v)];
export const TARGET_PACKAGE_LIMITS=Object.freeze({targets:8,sourceUnits:8,sourceModels:3,targetModels:6,weapons:6,protocolChecks:32,packageUnits:2,returned:3});
export type PlannedRangedWitness={attacker:string;target:string;weapon:number;weaponName:string;weaponCount:number};
export type PrintedPressure={ordinary:number;cover:number;uncertainties:string[]};
export type TargetPackageLink={unit:string;witness:SoftCombatTarget;weaponName:string;printedCopies:number;distance:number;pressure:PrintedPressure;missionCommitmentConflict:number[];protocolWitness:'direct-target-predicate'};
export type TargetPackage={targetUnit:string;targetName:string;role:UnitRole;points:number|null;remainingWounds:number;links:TargetPackageLink[];
  objectiveContribution:{objective:number;territory:string;priority:number;soleContributor:boolean;staticRemovalChangesControl:boolean;missionRelevant:boolean}[];
  pressure:{ordinary:number;cover:number;fraction:number;material:number;threat:number;mission:number;rank:number};uncertainties:string[];missionConflicts:number};
export type TargetPackageReport={packages:TargetPackage[];considered:TargetPackage[];shortlistedTargets:string[];protocolChecks:number;unverifiedPairs:number;complete:boolean;notes:string[]};
const probability=(threshold:number)=>Math.max(0,Math.min(5/6,(7-threshold)/6));
function meanDice(v:number|string|undefined):number|undefined{if(typeof v==='number'&&Number.isFinite(v)&&v>=0)return v;if(typeof v!=='string')return;const m=/^(\d*)D([36])(?:\+(\d+))?$/i.exec(v);if(!m)return;return (Number(m[1])||1)*(Number(m[2])+1)/2+Number(m[3]||0);}
function printedFnp(p:Profile){const rules=p.rules??[];const thresholds=rules.flatMap(r=>{const match=/^Feel No Pain\s+([2-6])\+$/i.exec(r.trim());return match?[Number(match[1])]:[];});return thresholds.length?Math.min(...thresholds):undefined;}
function hasStealth(p:Profile){return (p.rules??[]).some(r=>/^Stealth$/i.test(r.trim()));}
/** Per one equipped weapon copy. Mixed-bodyguard allocation evaluated across
 * all current living target profiles; pessimistic/optimistic scenario is not
 * a mathematical bound across unknown buffs, saves, or actual allocation. */
export function printedWeaponPressure(w:Weapon,target:Profile,targetWounds:number,distance:number,targetCount:number,keywords:readonly string[]|undefined):PrintedPressure|undefined{
 if(w.range===null||!Number.isFinite(distance)||distance>w.range+1e-7||!P.supportsAutomaticShooting(w))return;
 const a=P.automaticWeaponAbilities(w,keywords??[]),attacks=meanDice(w.attacks),damage=meanDice(w.damage),toughness=target.toughness,save=target.save;
 if(!a||attacks===undefined||damage===undefined||typeof toughness!=='number'||typeof save!=='number'||!Number.isFinite(toughness)||!Number.isFinite(save)||targetWounds<=0||a.oneShot)return;
 const uncertainty=['Printed-profile proxy; no attack/damage/kill probability, unknown external modifiers, stratagems or rerolls.'];
 if(a.conversion||a.devastatingWounds||a.psychicAssassin||a.precision||a.hazardous||a.supaHazardous||a.heavy||a.psychic||a.lance)uncertainty.push('Special attack/defence effects not fully modeled; ordinary printed component only.');
 const rapid=distance<=w.range/2+1e-7?(a.rapidFire??meanDice(a.rapidFireDice)??0):0;
 const count=attacks+rapid+(a.blast??0)*Math.floor(targetCount/5);
 const hit=a.torrent?1:probability((w.hit??7)+(hasStealth(target)?1:0));if(!a.torrent&&w.hit===null)return;
 const critical=a.torrent?0:Math.min(hit,1/6),lethal=a.lethalHits?critical:0,sustained=critical*(a.sustainedHitsD3?2:a.sustainedHits??0);
 const anti=a.anti&&P.weaponTargetMatches(a.anti.keyword,keywords??[])?a.anti.threshold:7;
 let wound=probability(Math.min(P.woundThreshold(w.strength,toughness),anti));if(a.twinLinked)wound+=wound*(1-wound);
 const woundsPerAttack=lethal+(Math.max(0,hit-lethal)+sustained)*wound;
 const armor=save-w.ap,inv=target.invulnerable??7;
 const coverArmor=a.ignoresCover||w.ap===0&&save<=3?armor:Math.max(2,armor-1);
 const afterFnp=1-probability(printedFnp(target)??7);
 const harm=Math.min(targetWounds,damage+(distance<=w.range/2+1e-7?(a.melta??0):0))*afterFnp;
 const ordinary=count*woundsPerAttack*(1-probability(Math.min(armor,inv)))*harm;
 const cover=count*woundsPerAttack*(1-probability(Math.min(coverArmor,inv)))*harm;
 return {ordinary,cover,uncertainties:uncertainty};
}
function effective(s:P.Snapshot,i:number,cs:ReturnType<typeof P.objectiveControlForState>){const saved=s.objectiveState?.[i];return saved?.override?saved.override.controller:cs[i]?.controller??saved?.secured??null;}
function living(s:P.Snapshot,seat?:P.Seat,id?:string){return (s.models??[]).filter(m=>m.position&&m.wounds>0&&(seat===undefined||m.owner===seat)&&(!id||unit(m.id)===id));}
function contribution(s:P.Snapshot,plan:TurnPlan,target:string,controls:ReturnType<typeof P.objectiveControlForState>){const enemy=other(plan.seat);
 // No current controlled contribution means no removal counterfactual is
 // needed. The source control map is the same immutable observation.
 const relevant=plan.objectives.filter(o=>effective(s,o.objective,controls)===enemy&&controls[o.objective]?.contributing.some(id=>unit(id)===target));
 if(!relevant.length)return [];
 const absent={...s,models:(s.models??[]).map(m=>m.owner===enemy&&unit(m.id)===target?{...m,position:null}:m)},without=P.objectiveControlForState(absent);
 return relevant.map(o=>({objective:o.objective,territory:o.territory,priority:o.priority,soleContributor:controls[o.objective].contributing.every(id=>unit(id)===target),staticRemovalChangesControl:effective(absent,o.objective,without)!==enemy,missionRelevant:!!o.action}));
}
function conflicts(s:P.Snapshot,plan:TurnPlan,source:string,controls:ReturnType<typeof P.objectiveControlForState>){return plan.objectives.filter(o=>o.action&&o.territory!=='home'&&effective(s,o.objective,controls)===plan.seat&&controls[o.objective]?.contributing.some(id=>unit(id)===source)&&controls[o.objective].contributing.every(id=>unit(id)===source)).map(o=>o.objective);}
function mixedPressure(profileFor:(m:Model)=>Profile|undefined,w:Weapon,targets:Model[],distance:number){const rows=targets.flatMap(m=>{const profile=profileFor(m),v=profile&&printedWeaponPressure(w,profile,m.wounds,distance,targets.length,m.keywords??[]);return v?[v]:[];});if(rows.length!==targets.length||!rows.length)return;
  return {ordinary:w.count*Math.max(...rows.map(r=>r.ordinary)),cover:w.count*Math.min(...rows.map(r=>r.cover)),uncertainties:uniq([...rows.flatMap(r=>r.uncertainties),...(new Set(rows.map(r=>r.cover)).size>1?['Mixed unit allocation: compare pessimistic covered and optimistic ordinary printed scenarios across living members.']:[])])};
}
/** Explicit planning tradeoff, not fitted weights: printed material pressure
 * (remaining roster value × damage fraction), enemy threat pressure (2 per
 * unit fraction), mission pressure (6 × source objective priority × fraction
 * only when static full removal changes control). First avoid consuming sole
 * current mission contributor if another package exists. */
export function rankVisibleTargetPackages(input:P.Snapshot,seat:P.Seat,provided?:TurnPlan,opts:{reservedUnits?:readonly string[];stopped?:()=>boolean}={}):TargetPackageReport{
 const s=observePlayer(input,seat),plan=provided??buildTurnPlan(s,seat),notes=['Ordinary own Shooting only; direct current public target predicates, no full reducer legality. No actual attack, dice, VP or inferred kill.'];
 const empty={packages:[],considered:[],shortlistedTargets:[],protocolChecks:0,unverifiedPairs:0,complete:true,notes};if(!s.firstPlayer||s.preBattle||s.finished||s.finalScoring||s.active!==seat||s.phase!==2||s.pending||plan.seat!==seat||plan.round!==s.round)return empty;
 const enemy=plan.enemy.filter(u=>u.living&&u.board),enemyIds=new Set(enemy.map(u=>u.unit));
 const controls=P.objectiveControlForState(s),soleRelevant=plan.objectives.filter(o=>o.action&&o.territory!=='home'&&effective(s,o.objective,controls)===other(seat)).flatMap(o=>{const ids=uniq((controls[o.objective]?.contributing??[]).map(unit));return ids.length===1?ids:[];});
 const targets=uniq([...soleRelevant,...plan.focusTargets]).filter(t=>enemyIds.has(t)).slice(0,TARGET_PACKAGE_LIMITS.targets);
 const conflictCache=new Map<string,number[]>(),profileCache=new Map<string,Profile|undefined>();
 const conflictFor=(id:string)=>{if(!conflictCache.has(id))conflictCache.set(id,conflicts(s,plan,id,controls));return conflictCache.get(id)!;};
 const profileFor=(m:Model)=>{if(!profileCache.has(m.id))profileCache.set(m.id,P.boardModelProfile(s,m));return profileCache.get(m.id);};
 const reserved=new Set(opts.reservedUnits??[]),sources=plan.own.filter(u=>u.board&&u.living&&!reserved.has(u.unit)&&!P.unitStartedAction(s,u.unit)&&!P.timedShootingBan(s,u.unit)&&!P.unitShotThisPhase(s,u.unit)&&s.lastRangedAttackTurn?.[u.unit]!==P.cpTurn(s)).sort((a,b)=>Number(conflictFor(a.unit).length>0)-Number(conflictFor(b.unit).length>0)||b.rangedPower-a.rangedPower||key(a.unit,b.unit)).slice(0,TARGET_PACKAGE_LIMITS.sourceUnits);
 const board=living(s),byTarget=new Map<string,TargetPackageLink[]>(),geometryModels=s.layout?P.fightGeometryModels(s):undefined;
 const sightCache=new Map<string,ReturnType<typeof P.sightGeometry>>();let checks=0,unverified=0,stopped=false;
 const stoppedNow=()=>checks>=TARGET_PACKAGE_LIMITS.protocolChecks||!!opts.stopped?.();
 for(const target of targets){const defenders=living(s,other(seat),target);if(!defenders.length)continue;for(const source of sources){
  if(stoppedNow()){unverified++;stopped=true;continue;}const members=living(s,seat,source.unit);if(members.some(m=>P.inMeleeRange(m,board)))continue;
  const shortlist:{m:Model;w:Weapon;weapon:number;defender:Model;distance:number;pressure:PrintedPressure}[]=[];
  for(const m of members.slice(0,TARGET_PACKAGE_LIMITS.sourceModels)){if(opts.stopped?.()){stopped=true;break;}const profile=profileFor(m);if(!profile)continue;
    if(P.fallBackFor(s,source.unit)&&!P.canShootAfterRetreat(s,m))continue;
    if(geometryModels&&!sightCache.has(m.id))sightCache.set(m.id,P.sightGeometry(s.layout,geometryModels,m,m.id));
    const nearest=defenders.slice().sort((a,b)=>P.baseDistance(m,a)-P.baseDistance(m,b)||key(a.id,b.id));
    let defender:Model|undefined;for(const d of nearest.slice(0,TARGET_PACKAGE_LIMITS.targetModels)){if(opts.stopped?.()){stopped=true;break;}if(P.visibleToShooter(s,m,d,sightCache.get(m.id),m.id)){defender=d;break;}}
    if(!defender){if(nearest.length>TARGET_PACKAGE_LIMITS.targetModels)unverified++;continue;}const distance=P.baseDistance(m,defender);
    for(const [weapon,w] of (profile.weapons??[]).slice(0,TARGET_PACKAGE_LIMITS.weapons).entries()){
      if(w.range===null||!w.count||!P.supportsAutomaticShooting(w)||distance>w.range+1e-7||P.advanceFor(s,source.unit)&&!P.automaticWeaponAbilities(w)?.assault)continue;
      const pressure=mixedPressure(profileFor,w,defenders,distance);if(!pressure)continue;shortlist.push({m,w,weapon,defender,distance,pressure});
    }
  }
  shortlist.sort((a,b)=>b.pressure.cover-a.pressure.cover||b.pressure.ordinary-a.pressure.ordinary||key(a.m.id,b.m.id)||a.weapon-b.weapon);
  // Top two per unit-target; each distinct source unit contributes one
  // printed equipped weapon profile (copies explicit), never summing mutually exclusive modes.
  for(const c of shortlist.slice(0,2)){
    if(stoppedNow()){unverified++;stopped=true;break;}checks++;
    if(P.integratedTacticsTargetIssue(s,c.m.id,target)||!P.integratedTacticsWeaponCanTarget(s,c.m,c.w,defenders)||!P.nearestAttackTarget(s,c.m,c.defender.id,c.w,{visibleOnly:true}))continue;
    const witness:SoftCombatTarget={targetUnit:target,sourceModel:c.m.id,targetModel:c.defender.id,weapon:c.weapon,kind:'ranged',printedRange:c.w.range,feasibility:'observed-range-los'};
    const link:TargetPackageLink={unit:source.unit,witness,weaponName:c.w.name,printedCopies:c.w.count,distance:c.distance,pressure:c.pressure,missionCommitmentConflict:conflictFor(source.unit),protocolWitness:'direct-target-predicate'};
    byTarget.set(target,[...(byTarget.get(target)??[]),link]);break;
  }
 }}
 const packages:TargetPackage[]=[];
 for(const [targetUnit,all] of byTarget){const t=enemy.find(u=>u.unit===targetUnit)!;
   const nonconflicting=all.filter(l=>!l.missionCommitmentConflict.length);
   const links=(nonconflicting.length?nonconflicting:all).slice().sort((a,b)=>b.pressure.cover-a.pressure.cover||key(a.unit,b.unit)).slice(0,TARGET_PACKAGE_LIMITS.packageUnits);
   const ordinary=links.reduce((sum,l)=>sum+l.pressure.ordinary,0),cover=links.reduce((sum,l)=>sum+l.pressure.cover,0),fraction=Math.min(1,cover/Math.max(1,t.wounds)),objectiveContribution=contribution(s,plan,targetUnit,controls);
   const material=fraction*t.value,threat=fraction*(t.rangedPower+t.meleePower),mission=fraction*objectiveContribution.reduce((sum,o)=>sum+(o.staticRemovalChangesControl?o.priority:0),0);
   packages.push({targetUnit,targetName:t.name,role:t.role,points:t.points,remainingWounds:t.wounds,links,objectiveContribution,pressure:{ordinary,cover,fraction,material,threat,mission,rank:material+2*threat+6*mission},uncertainties:uniq(links.flatMap(l=>l.pressure.uncertainties)),missionConflicts:links.filter(l=>l.missionCommitmentConflict.length>0).length});
 }
 packages.sort((a,b)=>a.missionConflicts-b.missionConflicts||b.pressure.rank-a.pressure.rank||key(a.targetUnit,b.targetUnit));
 return {packages:packages.slice(0,TARGET_PACKAGE_LIMITS.returned),considered:packages,shortlistedTargets:targets,protocolChecks:checks,unverifiedPairs:unverified,complete:!stopped&&unverified===0,notes:[...notes,'Bounded candidates only; unknown untested pairs are not ineligible. Complete means bounded scan not interrupted, not global legality. Static full-removal control witness is not a probability of destruction.']};
}
