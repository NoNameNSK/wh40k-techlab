import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {positionFeatures,type TurnPlan} from '../../apps/server/practice/strategy.ts';
import {learnedValue,type LearnedModel} from '../../apps/server/practice/opponent.ts';
import {chargeRouteProof} from '../../apps/server/practice/charge-target-ranking.ts';
import {profile,primaryMargin} from '../../apps/server/practice/probability-policy.ts';
import {testRoll} from '../../apps/server/practice/probability.ts';
import type {Action} from '../../apps/server/practice/simulator.ts';
import type {Tactic} from '../../apps/server/practice/specialists.ts';

type Model=NonNullable<Snapshot['models']>[number];
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const group=(s:Snapshot,id:string)=>s.models!.filter(m=>m.position&&m.wounds>0&&unit(m.id)===unit(id))
  .sort((a,b)=>Number(b.wounds<b.maxWounds)-Number(a.wounds<a.maxWounds));

function damage(s:Snapshot,targets:Model[],loss:number){
  const changed=new Map<string,number>();
  for(const t of targets){
    if(loss<=0)break;
    changed.set(t.id,Math.max(0,t.wounds-loss));
    loss-=t.wounds;
  }
  return {...s,models:s.models!.map(m=>{
    const wounds=changed.get(m.id);
    return wounds===undefined?m:{...m,wounds,position:wounds?m.position:null};
  })};
}

// Conditional exposure to one visible weapon, without anticipating enemy movement.
function exposure(s:Snapshot,targets:Model[]){
  let best:ReturnType<typeof profile>,contact=0;
  for(const m of s.models!){
    if(!m.position||!m.wounds||m.owner===targets[0].owner)continue;
    const distance=Math.min(...targets.map(t=>P.baseDistance(m,t)));
    if(distance<=12)contact=Math.max(contact,testRoll('charge',Math.ceil(distance-1)));
    const weapons=P.boardModelProfile(s,m)?.weapons??[];
    if(!weapons.some(w=>w.range!==null&&w.range>=distance)||!targets.some(t=>P.visibleToShooter(s,m,t)))continue;
    weapons.forEach((w,i)=>{
      if(w.range===null||w.range<distance)return;
      const f=profile(s,m,targets,i,w.count);
      if(f&&f.expectedDamage>(best?.expectedDamage??0))best=f;
    });
  }
  return {best,contact};
}

export function tacticalPair(s:Snapshot,seat:Seat,plan:TurnPlan,original:Action,alternative:Action,teacher?:LearnedModel){
  if(!s.layout||!s.models||s.preBattle||s.active!==seat||original.type!==alternative.type)return;
  const value=(state:Snapshot)=>learnedValue(teacher!,state,seat,positionFeatures(state,seat))+primaryMargin(state,seat);
  function pool(state:Snapshot,targets:Model[],loss:number[],bonus:(u:number)=>number){
    const cache=new Map<number,number>();
    return (u:number)=>{
      let h=0,p=loss[0]??0;
      while(u>=p&&h<loss.length-1)p+=loss[++h]??0;
      if(!cache.has(h))cache.set(h,value(h?damage(state,targets,h):state));
      return cache.get(h)!+bonus(u);
    };
  }
  function describe(a:Action){
    if(a.type==='reformUnit'&&s.phase===1){
      const next=evaluatePracticeCandidate(s,seat,a,{plan}).next;
      const targets=group(next,a.id);
      if(!targets.length)return;
      const {best,contact}=exposure(next,targets);
      const f=positionFeatures(next,seat);
      return {features:[primaryMargin(next,seat),f.objectives,f.staging,f.threat,f.mission,
        best?.expectedDamage??0,best?.wipe??0,contact],
        sample:pool(next,targets,best?.loss??[1],u=>!best&&u<contact?-1:0)};
    }
    if(a.type==='proposeShot'&&a.mode!=='melee'&&!a.additionalWeapons?.length&&!a.indirect&&!a.overwatch){
      const source=s.models!.find(m=>m.id===a.attacker),targets=group(s,a.target);
      if(!source||!targets.length)return;
      const f=profile(s,source,targets,a.weapon,a.weaponCount??1);
      if(!f)return;
      const hp=targets.reduce((n,t)=>n+t.wounds,0);
      const swing=primaryMargin(damage(s,targets,hp),seat)-primaryMargin(s,seat);
      return {features:[f.expectedDamage,f.expectedKills,f.wipe,f.expectedDamage/hp,
        swing*f.wipe,Number(plan.focusTargets[0]===unit(a.target))*f.wipe],
        sample:pool(s,targets,f.loss,()=>0)};
    }
    if(a.type==='rollCharge'&&a.targets?.length===1){
      let n=0;
      const route=chargeRouteProof(s,seat,a,{seed:0x50524143,layouts:[s.layout!],missionPack:s.missions?.pack,
        budget:{remaining:()=>12-n,stopped:()=>n>=12,onProbe:()=>n++,deadline:3000,clock:()=>0}});
      if(!route)return;
      const p=route.probability;
      const f=positionFeatures(route.after,seat),before=positionFeatures(s,seat);
      const focus=Number(plan.focusTargets[0]===route.target);
      const success=teacher?value(route.after)+2+focus:0,miss=teacher?value(s):0;
      return {features:[p,p*(primaryMargin(route.after,seat)-primaryMargin(s,seat)),
        p*(f.objectives-before.objectives),p*(f.threat-before.threat),p*focus,p*(f.staging-before.staging)],
        sample:(u:number)=>u<p?success:miss};
    }
  }
  const a=describe(original),b=describe(alternative);
  if(!a||!b)return;
  const x=b.features.map((v,i)=>v-a.features[i]);
  return {kind:original.type as Tactic,x,...(teacher?{samples:[a.sample,b.sample]}:{})};
}
