import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {primaryScoringOption,secondaryScoringOptions} from '../mission-options.ts';
import {analyzeArmy,buildTurnPlan} from './strategy.ts';
import {preservationValue} from './preservation.ts';
import {lossRisk} from './foresight.ts';
import {evaluatePracticeCandidate} from './policy.ts';
import {profile} from './probability-policy.ts';
import {chargeRouteProof} from './charge-target-ranking.ts';
import {testRoll} from './probability.ts';
import {predict} from './specialists.ts';
import type {Action} from './simulator.ts';

export const fields=['secondary','primary','denied','enemyMaterial','ownMaterial','future'] as const;
export type Trade=Record<typeof fields[number],number>;
export type TradeModel={weights:number[];training:number[];validation:number[];valueHash:string};
export type TradeKind='reformUnit'|'proposeShot'|'rollCharge';
const key=(id:string)=>id.split('-').slice(0,2).join('-');
const members=(s:Snapshot,id:string)=>(s.models??[]).filter(m=>m.position&&m.wounds>0&&key(m.id)===key(id))
  .sort((a,b)=>Number(b.wounds<b.maxWounds)-Number(a.wounds<a.maxWounds));
const without=(s:Snapshot,id:string):Snapshot=>({...s,models:s.models!.map(m=>key(m.id)===key(id)?{...m,position:null,wounds:0}:m)});
export const contrast=(base:Trade,alt:Trade)=>fields.map(k=>alt[k]-base[k]);
export function mixture(a:Trade,b:Trade,p:number){
  if(!(p>=0&&p<=1))throw Error('Invalid probability');
  const result={...a};
  for(const k of fields)result[k]+=p*(b[k]-a[k]);
  return result;
}

export function comparable(a:Action,b:Action){
  if(a.type==='reformUnit'&&b.type==='reformUnit')return a.id===b.id;
  if(a.type==='rollCharge'&&b.type==='rollCharge')return a.id===b.id&&a.targets?.length===1&&b.targets?.length===1;
  return a.type==='proposeShot'&&b.type==='proposeShot'&&a.attacker===b.attacker&&a.mode===b.mode;
}

// All branches share a masked observation and the same valuation horizon.
// No sampled attack preview, hidden deck or match RNG enters this calculation.
export function tradeEvaluator(s:Snapshot,seat:Seat,valueWeights:number[]){
  const other=seat===1?2:1;
  const ours=analyzeArmy(s,seat),theirs=analyzeArmy(s,other);
  const future=(id:string,own:boolean)=>preservationValue(own?ours:theirs,key(id),s.round+1,valueWeights);
  const material=(id:string,own:boolean)=>{
    const u=(own?ours:theirs).find(u=>u.unit===key(id));
    return u?(u.points??u.value)*u.wounds/Math.max(1,u.maxWounds)/100:0;
  };
  function primary(state:Snapshot,actor:Seat){
    if(s.round===5&&actor===s.firstPlayer&&actor!==s.active)return 0;
    const frame={...state,active:actor,round:Math.max(2,s.round),phase:s.round===5?4:0};
    const option=primaryScoringOption(frame,actor,frame);
    return option?option.value-(s.scores?.[actor]?.primary??0):0;
  }
  const enemyStart=primary(s,other);
  const plan=buildTurnPlan(s,seat);
  function board(state:Snapshot,id:string,target?:string,damage=0,kill=0):Trade{
    const retaliation=s.round===5&&seat!==s.firstPlayer?0:lossRisk(state,members(state,id),false);
    const secondary=secondaryScoringOptions({...state,phase:4},seat,s).reduce((v,o)=>v+o.points,0);
    // Score the current turn first. Potential losses can affect the next
    // command-phase objective window, never an already banked award.
    const after=retaliation?without(state,id):state;
    const own=primary(state,seat);
    const held=s.round===5?own:own+retaliation*(primary(after,seat)-own);
    const enemy=primary(state,other);
    const denied=enemyStart-enemy-retaliation*(primary(after,other)-enemy);
    return {secondary,primary:held,denied,
      enemyMaterial:target?material(target,false)*damage:0,
      ownMaterial:-material(id,true)*retaliation,
      future:(target?future(target,false)*kill:0)-future(id,true)*retaliation};
  }
  function exchange(state:Snapshot,id:string,target:string,damage:number,wipe:number){
    const survive=board(state,id,target,damage,wipe);
    if(!wipe)return survive;
    return mixture(survive,board(without(state,target),id,target,damage,wipe),wipe);
  }
  function evaluate(a:Action):Trade|undefined{
    if(s.preBattle||s.active!==seat||!s.layout||s.finished)return;
    if(a.type==='proposeShot'&&!a.additionalWeapons?.length&&!a.indirect&&!a.overwatch){
      const source=s.models?.find(m=>m.id===a.attacker&&m.owner===seat),targets=members(s,a.target);
      if(!source?.position||!targets.length||targets[0].owner===seat)return;
      const shot=profile(s,source,targets,a.weapon,a.weaponCount??1);
      if(!shot)return;
      return exchange(s,a.attacker,a.target,shot.expectedDamage/targets.reduce((n,m)=>n+m.wounds,0),shot.wipe);
    }
    if(a.type!=='reformUnit'&&a.type!=='rollCharge')return;
    let state=s,success=1;
    if(a.type==='reformUnit'){
      if(s.phase!==1)return;
      state=evaluatePracticeCandidate(s,seat,a,{plan}).next;
    }else{
      if(a.targets?.length!==1)return;
      let n=0;
      const proof=chargeRouteProof(s,seat,a,{seed:0x50524143,layouts:[s.layout],missionPack:s.missions?.pack,
        budget:{remaining:()=>12-n,stopped:()=>n>=12,onProbe:()=>n++,deadline:3000,clock:()=>0}});
      if(!proof)return;
      state=proof.after;
      success=proof.probability;
    }
    // Conditional attack opportunity: one best visible supported weapon
    // against one target. A movement projection is not an attack order.
    const attackers=members(state,a.id);
    const advance=P.advanceFor(state,key(a.id)),retreat=!!P.fallBackFor(state,key(a.id));
    const chargeTargets=a.type==='reformUnit'&&!retreat&&!P.transportDisembarkBlocksCharge(state,key(a.id))&&
      (!advance||P.canChargeAfterAdvance(state,seat,attackers,true))?P.eligibleChargeTargets(state,seat,attackers,12):undefined;
    let best:Trade|undefined,impact=0;
    for(const enemy of theirs){
      if(!enemy.board||a.type==='rollCharge'&&a.targets?.[0]!==enemy.unit)continue;
      const targets=members(state,enemy.unit);
      for(const m of attackers){
        const gap=Math.min(...targets.map(t=>P.baseDistance(m,t)));
        for(const [i,w] of (P.boardModelProfile(state,m)?.weapons??[]).entries()){
          const melee=w.range===null;
          if(a.type==='rollCharge'&&!melee)continue;
          if(a.type==='reformUnit'&&melee&&!chargeTargets?.has(enemy.unit))continue;
          if(!melee&&(P.timedShootingBan(state,key(a.id))||state.lastRangedAttackTurn?.[key(a.id)]===P.cpTurn(state)||
            (retreat||advance&&!P.hasKeyword(w.keywords,'ASSAULT'))&&!P.canShootAfterRetreat(state,m)))continue;
          if(melee?gap>12:gap>w.range!||!targets.some(t=>P.visibleToShooter(state,m,t)))continue;
          const chance=a.type==='rollCharge'?1:melee?testRoll('charge',Math.ceil(gap-1)):1;
          const f=profile(state,m,targets,i,melee?1:w.count);
          if(!f)continue;
          const damage=chance*f.expectedDamage/Math.max(1,enemy.wounds),wipe=chance*f.wipe;
          const score=damage*material(enemy.unit,false)+wipe*future(enemy.unit,false);
          if(score>impact){
            impact=score;
            best=exchange(state,a.id,enemy.unit,damage,wipe);
          }
        }
      }
    }
    const result=best??board(state,a.id);
    return success===1?result:mixture(board(s,a.id),result,success);
  }
  return evaluate;
}

// Steward already evaluates survival. A second override must buy an
// objective, denial or an attack. Blend in direct VP units because few
// training forks change primary scoring, especially on the final turn.
export function tradeGain(base:Trade,alt:Trade,weights:number[],revised:boolean){
  const x=contrast(base,alt);
  const learned=predict(weights,x);
  if(!revised)return learned;
  const [secondary,primary,denied,enemy,own,future]=x;
  const objectives=secondary+primary+denied;
  if(objectives<=.1&&enemy<=.05)return 0;
  const budget=objectives+2*(enemy+own)+.5*future;
  if(budget<=0)return 0;
  return (learned+budget)/2;
}

export function selectTrade(s:Snapshot,seat:Seat,original:Action,choices:Action[],model:TradeModel,valueWeights:number[],revised=false){
  if(original.type!=='reformUnit'&&original.type!=='rollCharge'&&original.type!=='proposeShot')return;
  const options=choices.filter(a=>comparable(original,a)).slice(0,6);
  if(!options.length)return;
  const evaluate=tradeEvaluator(s,seat,valueWeights);
  const base=evaluate(original);
  if(!base)return;
  let best=base,action:Action=original,gain=0;
  for(const candidate of options){
    const alt=evaluate(candidate);
    if(!alt)continue;
    const delta=tradeGain(base,alt,model.weights,revised);
    if(delta>gain){best=alt;action=candidate;gain=delta;}
  }
  const changed=gain>1;
  return {action:changed?action:original,trace:{round:s.round,kind:original.type,base,best,gain,changed}};
}
