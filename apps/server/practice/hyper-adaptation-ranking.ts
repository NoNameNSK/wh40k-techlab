/** Opt-in disclosed-development prototype only. Not imported by the default
 * policy, model loader or registry. Scores are local rule-aware approximations
 * of opportunity, not actual combat probabilities or evidence of strength. */
import * as P from '@techlab/protocol';
import {generateCandidates,type CandidateOptions,type Candidate} from './candidates.ts';
import {observePlayer} from './observation.ts';
import {buildTurnPlan,type UnitRole,type TurnPlan} from './strategy.ts';
import {contentHash} from './simulator.ts';

type Mode=Extract<P.Command['action'],{type:'selectHyperAdaptation'}>['mode'];
type BoardModel=NonNullable<P.Snapshot['models']>[number];
type Weapon=NonNullable<P.ModelProfile['weapons']>[number];
const modes:readonly Mode[]=['Swarming Instincts','Hyper-aggression','Hive Predators'];
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const clamp=(x:number,l:number,h:number)=>Math.min(h,Math.max(l,x));
const pD6=(n:number)=>clamp((7-n)/6,0,5/6);
function mean(v:string|number|null|undefined):number{
 if(typeof v==='number')return v;if(typeof v!=='string')return 0;
 const m=/^(\d*)D([36])(?:\+(\d+))?$/i.exec(v);return m?(Number(m[1])||1)*(Number(m[2])+1)/2+Number(m[3]||0):0;
}
type Group={unit:string;models:BoardModel[];keywords:string[];points:number|null;wounds:number;oc:number;role?:UnitRole;focus:boolean};
function groupModels(s:P.Snapshot,seat:P.Seat,plan:TurnPlan):Group[]{
 const rows=new Map<string,BoardModel[]>();for(const m of s.models??[])if(m.owner===seat&&m.wounds>0)rows.set(unit(m.id),[...(rows.get(unit(m.id))??[]),m]);
 const own=seat===plan.seat?plan.own:plan.enemy;
 return [...rows.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([id,models])=>({unit:id,models,
  keywords:[...new Set(models.flatMap(m=>m.keywords??[]))],points:s.armies?.[seat]?.[Number(id.split('-')[1])]?.points??null,
  wounds:models.reduce((n,m)=>n+m.wounds,0),oc:models.reduce((n,m)=>n+(m.battleShocked?0:m.oc),0),
  role:own.find(m=>m.unit===id)?.role,focus:plan.focusTargets.slice(0,4).includes(id)}));
}
type KnownTarget={model:BoardModel;profile:P.ModelProfile};
function hitWoundEV(w:Weapon,target:KnownTarget,keywords:string[]){
 const abilities=P.automaticWeaponAbilities(w,keywords);
 if(!abilities||w.hit===null||abilities.torrent||!target.profile.toughness||!target.profile.save||!mean(w.attacks)||!mean(w.damage)||!w.strength)return;
 // Printed profile only: no speculative hit/critical modifiers or future
 // stratagems. Anti can lower the wound threshold and critical wounds bypass
 // a normal save only when the printed weapon actually has Devastating.
 const threshold=P.woundThreshold(w.strength,target.profile.toughness);
 const anti=abilities.anti&&P.weaponTargetMatches(abilities.anti.keyword,keywords)?abilities.anti.threshold:6;
 let wound=pD6(Math.min(threshold,anti)),critical=pD6(anti);
 if(abilities.twinLinked){const fail=1-wound;critical*=1+fail;wound*=1+fail;}
 const failed=1-pD6(Math.min(target.profile.save-w.ap,target.profile.invulnerable??7));
 const damage=Math.min(mean(w.damage),target.model.maxWounds);
 const savedWound=failed*damage;
 const normalHit=wound*savedWound+(abilities.devastatingWounds?critical*(damage-savedWound):0);
 const crit=1/6,hit=pD6(w.hit),count=mean(w.attacks)*w.count;
 const criticalHitEV=abilities.lethalHits?savedWound:normalHit;
 const baseline=count*((hit-crit)*normalHit+crit*criticalHitEV+crit*(abilities.sustainedHitsD3?2:abilities.sustainedHits??0)*normalHit);
 return {abilities,baseline,lethal:count*crit*(abilities.lethalHits?0:savedWound-normalHit),
  sustained:count*crit*(abilities.sustainedHitsD3||abilities.sustainedHits?0:normalHit),
  criticalRedirect:count*crit*criticalHitEV};
}
const roleWeight:Record<UnitRole,number>={'assault':1,'fire-support':1,'runner':.65,'holder':.55,'screen':.45,'support':.5,'transport':.45};
function opportunity(attacker:BoardModel,target:Group,w:Weapon,role:UnitRole|undefined):number{
 // Broad battle-long exposure, not current legal reach or LOS. Unknown
 // locations/reserves receive an explicit conservative constant; never
 // extrapolate a hidden future position. Role keeps holder/screen weapons
 // relevant without assuming those units abandon their assigned tasks.
 const distances=attacker.position?target.models.filter(m=>!!m.position).map(m=>P.baseDistance(attacker,m)):[];
 const distance=distances.length?Math.min(...distances):undefined;
 const span=Math.max(18,(w.range??0)+attacker.movement*3);
 const access=distance===undefined?.48:clamp(1-Math.max(0,distance-(w.range??attacker.movement))/span*.55,.35,1);
 const use=w.range===null?role==='fire-support'?.5:.85:role==='assault'?.75:1;
 return access*use*(role?roleWeight[role]:.6);
}
function importance(target:Group,meanPoint:number){
 // Points are a bounded supporting term. Unit presence, current public OC,
 // mission role and plan focus contribute independently of expensive models.
 const value=target.points===null||meanPoint<=0?1:clamp(target.points/meanPoint,0,2);
 return .8+.2*value+.2*clamp(target.oc/10,0,1)+.12*(target.focus?1:0)+.1*(target.role==='runner'||target.role==='holder'?1:0);
}
type Contribution={baseline:number;lethal:number;sustained:number;precision:number};
const empty=()=>({baseline:0,lethal:0,sustained:0,precision:0});
function add(a:Contribution,b:Contribution){a.baseline+=b.baseline;a.lethal+=b.lethal;a.sustained+=b.sustained;a.precision+=b.precision;}
function modelContribution(attacker:BoardModel,profile:P.ModelProfile,own:Group,target:Group,representative:KnownTarget,leader:KnownTarget|undefined):Contribution{
 const melee=new Map<string,Contribution>(),ranged=new Map<string,Contribution>(),extras=new Map<string,Contribution>();
 for(const w of profile.weapons??[]){const e=hitWoundEV(w,representative,target.keywords);if(!e)continue;
  const weight=opportunity(attacker,target,w,own.role);const p=leader?hitWoundEV(w,leader,target.keywords):undefined;
  // Precision only redirects a Critical Hit against an exposed character
  // protected by other models; a lone character already receives wounds.
  // Discount speculative future visibility rather than fabricate a LOS.
  const support=leader?.profile.rules?.some(r=>/aura|leader|synapse|repair|command|heal/i.test(r))||P.hasKeyword(leader?.model.keywords,'WARLORD','SYNAPSE');
  const precision=leader&&p&&!p.abilities.precision?Math.min(leader.model.wounds,p.criticalRedirect)*(.9+(support ? .3 : 0)+(target.focus ? .1 : 0)):0;
  const value={baseline:e.baseline*weight,lethal:e.lethal*weight,sustained:e.sustained*weight,precision:precision*weight};
  const name=w.modeGroup??w.name.replace(/\s*[-–—]\s*(?:standard|supercharge|frag|krak|strike|sweep|focused|dispersed).*$/i,'');
  const map=w.range!==null?ranged:e.abilities.extraAttacks?extras:melee;
  const prior=map.get(name);if(!prior||value.baseline>prior.baseline)map.set(name,value);
 }
 // One primary melee weapon, plus explicit Extra Attacks. Printed alternate
 // modes are never summed; choose the strongest unadapted mode, conservatively.
 const total=empty();for(const x of ranged.values())add(total,x);for(const x of extras.values())add(total,x);
 const best=[...melee.values()].sort((a,b)=>b.baseline-a.baseline)[0];if(best)add(total,best);return total;
}
export type HyperAdaptationRanking={mode:'composition-v1';observationSha:string;legalModes:Mode[];recommendation?:Mode;complete:boolean;status:'incomplete'|'deadline'|'no-evidence'|'recommended';
  scores:Record<Mode,number>;categories:{vehicleMonster:{units:number;knownPoints:number},infantrySwarm:{units:number;knownPoints:number},protectedCharacters:{units:number;knownPoints:number}};
  coverage:{ownEligibleModels:number;enemyKnownUnits:number;unknownEnemyUnits:number};targets:{unit:string;weight:number;lethal:number;sustained:number;precision:number}[];reason:string};
/** Standalone explicit opt-in. Only actual engine-validated choices can be
 * recommended. Abstain if a different mandatory window owns the decision,
 * an incomplete legality probe, no useful profile evidence, or a near tie. */
export function rankHyperAdaptation(input:P.Snapshot,seat:P.Seat,mode:'composition-v1',options:Pick<CandidateOptions,'layouts'|'missionPack'>={}):HyperAdaptationRanking{
 if(mode!=='composition-v1')throw Error('unknown HyperAdaptation prototype');
 const s=observePlayer(input,seat);
 const choices=P.canSelectHyperAdaptation(s,seat)?generateCandidates(s,seat,{...options,maxCandidates:3,maxEngineProbes:8}):[];
 const plan=choices.length===modes.length&&choices.every(c=>c.action.type==='selectHyperAdaptation'&&c.validation==='engine')?buildTurnPlan(s,seat,undefined,'balanced','legacy'):undefined;
 return rankValidatedHyperAdaptation(s,seat,choices,plan);
}
/** Policy-only scorer of a previously masked observation, its already-built
 * public plan and actual completed legal engine choices. This function
 * never calls the engine or regenerates actions, nor reads private data.
 * Cooperative checks occur before each expensive profile/pair calculation;
 * a synchronous overrun is measured by the caller and never clamped. */
export function rankValidatedHyperAdaptation(s:P.Snapshot,seat:P.Seat,choices:readonly Candidate[],plan:TurnPlan|undefined,
  control:{stopped?:()=>boolean}={}):HyperAdaptationRanking{
 const other=seat===1?2:1;
 const legalModes=choices.flatMap(c=>c.action.type==='selectHyperAdaptation'&&c.validation==='engine'?[c.action.mode]:[]);
 const out:HyperAdaptationRanking={mode:'composition-v1',observationSha:contentHash(s),legalModes,complete:false,status:'incomplete',scores:{'Swarming Instincts':0,'Hyper-aggression':0,'Hive Predators':0},
  categories:{vehicleMonster:{units:0,knownPoints:0},infantrySwarm:{units:0,knownPoints:0},protectedCharacters:{units:0,knownPoints:0}},coverage:{ownEligibleModels:0,enemyKnownUnits:0,unknownEnemyUnits:0},targets:[],reason:'No complete legal adaptation choice.'};
 const stopped=()=>control.stopped?.()===true;
 const deadline=()=>{out.status='deadline';out.reason='Optional matchup estimate hit the decision deadline; keep engine-validated incumbent.';return out;};
 if(stopped())return deadline();
 if(!P.canSelectHyperAdaptation(s,seat)||!plan||plan.seat!==seat||plan.round!==s.round||plan.phase!==s.phase||legalModes.length!==modes.length||modes.some(m=>!legalModes.includes(m)))return out;
 const own=groupModels(s,seat,plan),enemy=groupModels(s,other,plan);
 const ownProfiles:{group:Group;model:BoardModel;profile:P.ModelProfile}[]=[];
 for(const group of own)for(const model of group.models){if(stopped())return deadline();const profile=P.boardModelProfile(s,model);
  if(profile&&P.hasKeyword([...(model.keywords??[]),...(profile.keywords??[])],'TYRANIDS'))ownProfiles.push({group,model,profile});}
 out.coverage.ownEligibleModels=ownProfiles.length;
 const points=enemy.flatMap(g=>g.points!==null?[g.points]:[]);const meanPoint=points.length?points.reduce((n,p)=>n+p,0)/points.length:0;
 for(const target of enemy){
  if(stopped())return deadline();
  const categories={lethal:P.hasKeyword(target.keywords,'MONSTER','VEHICLE'),sustained:P.hasKeyword(target.keywords,'INFANTRY','SWARM')};
  const models:KnownTarget[]=[];for(const model of target.models){if(stopped())return deadline();const profile=P.boardModelProfile(s,model);if(profile&&profile.toughness&&profile.save)models.push({model,profile});}
  const bodyguard=models.filter(m=>!P.hasKeyword(m.model.keywords,'CHARACTER'));
  const characters=models.filter(m=>P.hasKeyword(m.model.keywords,'CHARACTER'));
  // sourceUnit marks a joined leader in actual formed public roster data;
  // an ordinary standalone Character is never a Precision benefit.
  const leaders=bodyguard.length?characters.filter(m=>!!m.profile.sourceUnit):[];
  leaders.sort((a,b)=>Number(P.hasKeyword(b.model.keywords,'WARLORD'))-Number(P.hasKeyword(a.model.keywords,'WARLORD'))||b.model.wounds-a.model.wounds||a.model.id.localeCompare(b.model.id));
  const leader=leaders[0];
  for(const [yes,category] of [[categories.lethal,out.categories.vehicleMonster],[categories.sustained,out.categories.infantrySwarm],[!!leader,out.categories.protectedCharacters]] as const)if(yes){category.units++;category.knownPoints+=target.points??0;}
  if(!models.length){out.coverage.unknownEnemyUnits++;continue;}out.coverage.enemyKnownUnits++;
  // Prefer the most common available bodyguard profile, not an arbitrary
  // expensive leader profile, when estimating ordinary target resilience.
  const pool=bodyguard.length?bodyguard:models;
  const keys=new Map<string,number>();for(const m of pool){const k=`${m.profile.toughness}:${m.profile.save}:${m.profile.invulnerable??7}`;keys.set(k,(keys.get(k)??0)+1);}
  const rep=[...pool].sort((a,b)=>(keys.get(`${b.profile.toughness}:${b.profile.save}:${b.profile.invulnerable??7}`)??0)-(keys.get(`${a.profile.toughness}:${a.profile.save}:${a.profile.invulnerable??7}`)??0)||a.model.id.localeCompare(b.model.id))[0];
  const total=empty();for(const a of ownProfiles){if(stopped())return deadline();add(total,modelContribution(a.model,a.profile,a.group,target,rep,leader));}
  // Avoid overcounting the entire attacking army simultaneously destroying a
  // single small target. This is a deterministic diminishing-return proxy.
  const saturation=1/(1+total.baseline/Math.max(1,target.wounds));const weight=importance(target,meanPoint);
  const lethal=categories.lethal?total.lethal*saturation*weight:0,sustained=categories.sustained?total.sustained*saturation*weight:0;
  const precision=leader?Math.min(leader.model.wounds,total.precision)*weight:0;
  out.scores['Hyper-aggression']+=lethal;out.scores['Swarming Instincts']+=sustained;out.scores['Hive Predators']+=precision;
  out.targets.push({unit:target.unit,weight,lethal,sustained,precision});
 }
 if(stopped())return deadline();
 out.complete=true;out.status='no-evidence';
 const ranked=[...modes].sort((a,b)=>out.scores[b]-out.scores[a]);const best=out.scores[ranked[0]],second=out.scores[ranked[1]];
 if(best<=.01||best-second<=Math.max(.01,Math.abs(best)*.03)){out.reason='No meaningful advantage over the next legal adaptation; keep incumbent.';return out;}
 out.status='recommended';out.recommendation=ranked[0];out.reason=`Public composition and printed role-weighted marginal attack opportunity favors ${ranked[0]} (${best.toFixed(3)} vs ${second.toFixed(3)}); not a proven game advantage.`;return out;
}
