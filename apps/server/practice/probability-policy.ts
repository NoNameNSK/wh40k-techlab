import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {generateCandidates,legalActions} from './candidates.ts';
import type {Action} from './simulator.ts';
import type {TurnPlan} from './strategy.ts';
import {dice,forecast,testRoll} from './probability.ts';

import {primaryScoringOption} from '../mission-options.ts';
import {chargeRouteProof} from './charge-target-ranking.ts';

// Static-board projection at a regular primary scoring window. No
// future actions, history, secondary awards or hidden choices are assumed.
export function primaryMargin(s:Snapshot,seat:Seat){
  const points=(actor:Seat)=>{
    if(s.round===5&&s.active!==actor&&actor===s.firstPlayer)return 0;
    const frame:Snapshot={...s,active:actor,round:Math.max(2,s.round),phase:s.round===5?4:0};
    const option=primaryScoringOption(frame,actor,frame);
    return option?option.value-(s.scores?.[actor]?.primary??0):0;
  };
  return points(seat)-points(seat===1?2:1);
}

type Model=NonNullable<Snapshot['models']>[number];
type Shot=Extract<Action,{type:'proposeShot'}>;
export type Mode='expected'|'probabilistic';
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const group=(s:Snapshot,id:string)=>s.models?.filter(m=>m.position&&m.wounds>0&&unit(m.id)===unit(id))??[];

// Conditional profile estimate. Do not silently average dissimilar defences,
// independent weapon packets or special allocations into one invented model.
export function profile(s:Snapshot,source:Model,targets:Model[],index:number,copies:number){
  const w=P.boardModelProfile(s,source)?.weapons?.[index];
  const t=targets[0],def=t&&P.boardModelProfile(s,t);
  if(!w||!t||!def?.toughness||!def.save||!w.strength||!w.attacks||!w.damage)return;
  const rules=P.automaticWeaponAbilities(w,t.keywords);
  if(!rules||rules.conversion||rules.devastatingWoundsLimit||rules.cleave)return;
  const fnp=P.feelNoPainThreshold(s,t,false,rules.psychic);
  if(targets.some(m=>{
    const p=P.boardModelProfile(s,m);
    return p?.toughness!==def.toughness||p?.save!==def.save||p?.invulnerable!==def.invulnerable||
      P.feelNoPainThreshold(s,m,false,rules.psychic)!==fnp;
  }))return;
  const range=w.range;
  const half=range!==null&&targets.some(m=>P.baseDistance(source,m)<=range/2);
  const bonus=P.rangedAttackBonuses(rules,targets.length,half);
  const cover=range!==null&&!rules.ignoresCover&&!rules.psychic&&(
    P.terrainCoverForAttack(s,source,targets)||P.sumpSmogUnitCover(s,source,t)||
    s.smokescreenUnits?.[unit(t.id)]===P.movementPhaseKey(s));
  const anti=rules.anti&&P.weaponTargetMatches(rules.anti.keyword,t.keywords??[])?rules.anti.threshold:undefined;
  try{
    return forecast({attacks:w.attacks,copies,bonus:bonus.attackBonus,bonusDice:bonus.attackBonusDice,
      hit:rules.torrent||w.hit===null?null:w.hit+Number(cover),strength:w.strength,toughness:def.toughness,ap:w.ap,
      save:def.save,invulnerable:def.invulnerable,
      lethal:rules.lethalHits,twin:rules.twinLinked,criticalWound:anti,devastating:rules.devastatingWounds,
      sustained:rules.sustainedHitsD3?'D3':rules.sustainedHits,damage:w.damage,damageBonus:bonus.damageBonus,
      remaining:targets.map(m=>m.wounds),oc:targets.map(m=>m.battleShocked?0:m.oc),feelNoPain:fnp});
  }catch(error){
    if(error instanceof Error&&error.message==='Pool exceeds forecast budget')return;
    throw error;
  }
}

export function assessShot(s:Snapshot,seat:Seat,a:Shot,plan:TurnPlan,mode:Mode){
  if(a.additionalWeapons?.length||a.indirect||a.overwatch)return;
  const source=s.models?.find(m=>m.id===a.attacker&&m.owner===seat);
  const targets=group(s,a.target).sort((l,r)=>Number(r.wounds<r.maxWounds)-Number(l.wounds<l.maxWounds));
  const t=targets[0];
  if(!source?.position||!t||t.owner===seat)return;
  const f=profile(s,source,targets,a.weapon,a.weaponCount??1);
  if(!f)return;
  const before=P.objectiveControlForState(s);
  const initialVP=primaryMargin(s,seat);let deny=0,capture=0,expectedPrimaryDelta=0,turnaround=0;
  for(const [count,p] of f.casualties.entries()){
    if(!count||!p)continue;
    const removed=new Set(targets.slice(0,count).map(m=>m.id));
    const branch={...s,models:s.models!.map(m=>removed.has(m.id)?{...m,wounds:0,position:null}:m)};
    const after=P.objectiveControlForState(branch);
    const delta=primaryMargin(branch,seat)-initialVP;
    expectedPrimaryDelta+=p*delta;
    if(plan.score.margin+initialVP<=0&&plan.score.margin+initialVP+delta>0)turnaround+=p;
    if(before.some((r,i)=>r.controller===t.owner&&after[i].controller!==t.owner))deny+=p;
    if(before.some((r,i)=>r.controller!==seat&&after[i].controller===seat))capture+=p;
  }
  // Threat proxy: the strongest in-range weapon of the first surviving
  // defender, conditional on a clear response window. Not an actual reply.
  let preventedRisk=0;
  if(targets.length===1&&group(s,source.id).length===1){
    const weapons=P.boardModelProfile(s,t)?.weapons??[];
    weapons.forEach((w,i)=>{
      if(P.baseDistance(t,source)>(w.range??2))return;
      const reply=profile(s,t,[source],i,w.range===null?1:w.count);
      if(reply)preventedRisk=Math.max(preventedRisk,reply.wipe*f.wipe);
    });
  }
  const hp=targets.reduce((n,m)=>n+m.wounds,0);
  const focus=plan.focusTargets[0]===unit(t.id);
  const assassination=plan.secondaries.includes('assassination')&&P.hasKeyword(t.keywords,'CHARACTER');
  const expected=f.expectedDamage/hp*3+f.expectedDamage*.2+f.expectedKills*.5+Number(focus)*.3;
  const risk=plan.posture==='protect-lead'?2:1;
  const objectiveWeight=s.round===5&&plan.score.margin<0?6:3;
  const score=expected+expectedPrimaryDelta+(mode==='expected'?0:objectiveWeight*(deny+capture)+
    (1+Number(assassination)*2)*f.wipe+risk*preventedRisk+(s.round===5?6*turnaround:0));
  return {target:a.target,damage:f.expectedDamage,kills:f.expectedKills,wipe:f.wipe,
    remainingOC:f.expectedOC,expectedPrimaryDelta,turnaround,deny,capture,preventedRisk,score};
}

export type Prediction={kind:string;action:Action;details:unknown};
export function probabilityDecision(s:Snapshot,seat:Seat,a:Action,plan:TurnPlan,mode:Mode='probabilistic'):Prediction|undefined{
  const cp=s.scores?.[seat]?.cp??0;
  const reserve=plan.resources.reserveCP;
  const approved=(action:Action)=>legalActions(s,seat,[action]).length===1;
  const chargeID=s.chargeRerollWindow;
  if(chargeID&&P.canRerollCharge(s,seat,chargeID)){
    const charge=P.chargeFor(s,chargeID);
    if(charge?.failed&&!charge.countercharge&&P.chargeTargetUnits(charge).length){
      const members=group(s,chargeID);
      const targets=P.chargeTargetUnits(charge);
      const reach=dice('2D6').reduce((n,p,sum)=>{
        if(!p)return n;
        const first=Math.min(6,sum-1);
        const limit=P.chargeLimit({...charge,dice:[first,sum-first]});
        const eligible=P.eligibleChargeTargets(s,seat,members,limit);
        return n+(targets.every(id=>eligible.has(id))?p:0);
      },0);
      const free=!!P.freeChargeRerollRule(s,seat,chargeID);
      const threshold=free?0:plan.posture==='recover-deficit'?.25:cp>reserve?.5:.75;
      const reroll:Action={type:'rerollCharge',id:members[0].id};
      return {kind:'charge-retry',action:reach>0&&reach>=threshold&&approved(reroll)?reroll:a,
        details:{reach,threshold,free,cp}};
    }
  }
  const advanceID=s.advanceRerollWindow;
  if(advanceID&&P.canRerollAdvance(s,seat,advanceID)){
    const order=plan.assignments.find(x=>x.unit===advanceID);
    const goal=order?.objective===undefined?undefined:s.layout?.objectives[order.objective];
    const roll=s.advances?.[advanceID];
    const members=group(s,advanceID);
    if(goal&&roll&&members.length&&order?.task==='capture'){
      const needed=Math.min(...members.map(m=>P.distanceToObjective(m,goal)-3-P.movementCharacteristic(s,m,true)));
      const reach=dice('D6').reduce((n,p,i)=>!p?n:n+p*Number((P.advanceFor({...s,advances:{...s.advances,
        [advanceID]:{...roll,roll:i}}},advanceID)??0)>=needed),0);
      const retry:Action={type:'rerollAdvance',id:members[0].id};
      const short=(P.advanceFor(s,advanceID)??0)<needed;
      return {kind:'advance-retry',action:short&&reach>=.5&&cp>reserve&&approved(retry)?retry:a,
        details:{reach,needed,short,cp}};
    }
  }
  if(a.type==='rollBattleShock'||a.type==='resolveCommanderBattleShock'){
    const window=s.commanderBattleShock;
    const id=a.type==='rollBattleShock'?a.id:window?.id;
    const test=id&&P.commandBattleShockTest(s,seat,id);
    if(!test)return;
    const shadow=P.shadowBattleShock(s,test.members);
    const effects=P.activePostShotEffects(s,test.unit);
    const penalty=P.lightOfTheEmperorApplies(s,test.members[0])?0:
      test.auras.reduce((n,r)=>n+r.penalty,0)+Number(shadow.terror)+
      new Set(effects.filter(e=>e.rule==='Terrifying Crescendo').map(e=>e.source)).size+
      Number(effects.some(e=>e.rule!=='Terrifying Crescendo'&&P.postShotImpactRules.get(e.rule)?.effect==='leadership'))+
      Number(s.rosterStratagemEffects?.['Your Time Is Nigh:'+(3-seat)]==='battle');
    const threshold=test.leadership+penalty-Number(shadow.manifestation)-
      Number(P.commanderModeApplies(s,test.members[0],'Mantra of Discipline'));
    const success=testRoll('battleShock',threshold,false,test.dice===3);
    const retry:Action={type:'resolveCommanderBattleShock',reroll:true};
    const failed=window&&window.dice.reduce((n,d)=>n+d,0)<threshold;
    return {kind:'morale',action:a.type==='resolveCommanderBattleShock'&&failed&&success>0&&approved(retry)?retry:a,
      details:{threshold,success,dice:test.dice}};
  }
  if(a.type==='rollCharge'&&a.targets?.length===1){
    const estimate=(choice:typeof a)=>{
      let probes=0;
      const proof=chargeRouteProof(s,seat,choice,{seed:0x50524143,layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,
        budget:{remaining:()=>12-probes,stopped:()=>probes>=12,onProbe:()=>probes++,deadline:3000,clock:()=>0}});
      if(!proof)return;
      const p=testRoll('charge',proof.requiredRoll);
      const gain=primaryMargin(proof.after,seat)-primaryMargin(s,seat);
      const focus=plan.focusTargets[0]===proof.target;
      return {target:proof.target,p,required:proof.requiredRoll,gain,utility:p*(2+gain+Number(focus))};
    };
    const first=estimate(a);
    if(!first)return;
    const options=[first];
    let best=first,action=a;
    for(const {action:b} of generateCandidates(s,seat,{maxEngineProbes:24,maxCandidates:12,seed:0x50524143})){
      if(b.type!=='rollCharge'||b.id!==a.id||b.targets?.length!==1||b.targets[0]===first.target)continue;
      const alt=estimate(b);
      if(!alt)continue;
      options.push(alt);
      if(alt.utility>best.utility&&alt.utility>first.utility+.3&&approved(b)){action=b;best=alt;}
    }
    return {kind:'charge',action,details:{options,selected:best.target}};
  }
  if(a.type!=='proposeShot')return;
  const first=assessShot(s,seat,a,plan,mode);
  if(!first)return;
  const options=[first];
  let best=first,action=a;
  for(const {action:b} of generateCandidates(s,seat,{layouts:s.layout?[s.layout]:[],missionPack:s.missions?.pack,
      seed:0x50524143,maxEngineProbes:48,maxCandidates:24})){
    if(b.type!=='proposeShot'||b.attacker!==a.attacker||b.weapon!==a.weapon||b.mode!==a.mode||
       b.weaponCount!==a.weaponCount||options.some(o=>o.target===b.target))continue;
    const candidate=assessShot(s,seat,b,plan,mode);
    if(!candidate)continue;
    options.push(candidate);
    if(candidate.score>best.score&&candidate.score>first.score+.15&&approved(b)){best=candidate;action=b;}
  }
  return {kind:a.mode==='melee'?'melee':'shooting',action,details:{options,selected:best.target}};
}
