import * as P from '@techlab/protocol';
import type {Snapshot,Seat} from '@techlab/protocol';
import {effectiveControl,primaryScoringOption} from '../mission-options.ts';
import {analyzeArmy} from './strategy.ts';
import {lossRisk} from './foresight.ts';
import {unitKey,opportunities} from './mission-outcome.ts';

export const fields=['bias','round','first','secondary','primary','enemyFlags','resources','exposure',
  'covered','screen','focus','reserve','pressure','spread'] as const;
export type TeamModel={weights:number[];seeds:number[];fields:string[]};
export function utility(w:number[],x:number[]){
  if(w.length!==x.length)throw Error('team feature mismatch');
  return w.reduce((n,v,i)=>n+v*x[i],0);
}
export type Role={unit:string;role:'carrier'|'screen'|'support'|'reserve'|'assault';flags:number[];risk:number;target?:string;partner?:string};

// Joint features are evaluated once for the whole projected formation.
// A screen is a geometric proxy, never proof of a blocked enemy route.
export function formation(s:Snapshot,seat:Seat,start:Snapshot){
  const other=seat===1?2:1;
  const members=(id:string)=>(s.models??[]).filter(m=>m.wounds>0&&m.position&&unitKey(m.id)===id);
  const army=(actor:Seat)=>analyzeArmy(s,actor).filter(u=>u.board&&u.living).map(u=>({
    id:u.unit,models:members(u.unit),cost:(u.points??u.value)*u.wounds/Math.max(1,u.maxWounds)/100
  })).filter(u=>u.models.length);
  const own=army(seat),enemy=army(other);
  const flags=effectiveControl(s);
  const secondary=opportunities(s,seat,start).reduce((n,c)=>n+c.points,0);
  const award=primaryScoringOption({...s,phase:s.round===5?4:0,round:Math.max(2,s.round)},seat,start);
  const primary=award?award.value-(s.scores?.[seat]?.primary??0):0;
  const threats=own.map(u=>enemy.map(e=>lossRisk(s,u.models,false,e.id)));
  const attacks=own.map(u=>enemy.map(e=>lossRisk(s,e.models,false,u.id)));
  const roles:Role[]=own.map((u,i)=>{
    const held=flags.flatMap((f,k)=>f.controller===seat&&u.models.some(m=>m.oc>0&&!m.battleShocked&&
      P.modelInObjectiveRange(m,s.layout!.objectives[k]))?[k]:[]);
    const needed=secondary>0&&opportunities({...s,models:s.models?.filter(m=>unitKey(m.id)!==u.id)},seat,start)
      .reduce((n,c)=>n+c.points,0)<secondary;
    const risk=1-threats[i].reduce((v,t)=>v*(1-t),1);
    return {unit:u.id,flags:held,risk,role:held.length||needed?'carrier':risk<.15?'reserve':'assault'};
  });
  let covered=0,screen=0;
  for(const [i,u] of own.entries()){
    if(roles[i].role!=='carrier')continue;
    let best=0;
    for(const [j,e] of enemy.entries()){
      if(threats[i][j]<=0)continue;
      for(const [k,b] of own.entries()){
        if(i===k)continue;
        const cover=attacks[k][j]*threats[i][j];
        if(cover>best){
          best=cover;
          if(roles[k].role!=='carrier'){
            roles[k].role='support';roles[k].partner=u.id;roles[k].target=e.id;
          }
        }
        const a=u.models[0],m=b.models[0],t=e.models[0];
        const gap=P.baseDistance(a,t);
        if(P.baseDistance(a,m)<6&&P.baseDistance(m,t)<gap&&P.baseDistance(m,t)+P.baseDistance(a,m)<gap+1){
          screen=Math.max(screen,threats[i][j]);
          if(roles[k].role==='assault'||roles[k].role==='reserve'){
            roles[k].role='screen';roles[k].partner=u.id;roles[k].target=e.id;
          }
        }
      }
    }
    covered+=best;
  }
  const focus=enemy.map((e,j)=>({unit:e.id,score:attacks.reduce((n,a)=>n+a[j],0),
    joint:attacks.filter(a=>a[j]>.1).length>1,threat:threats.reduce((n,t,i)=>n+(roles[i].role==='carrier'?t[j]:0),0)}))
    .sort((a,b)=>(b.threat+b.score)-(a.threat+a.score));
  const resources=(units:typeof own)=>units.reduce((n,u)=>n+u.cost,0);
  const x=[1,s.round/5,Number(seat===s.firstPlayer),secondary,primary,flags.filter(f=>f.controller===other).length,
    resources(own)-resources(enemy),roles.reduce((n,r,i)=>n+r.risk*own[i].cost,0),covered,screen,
    focus.filter(e=>e.joint).length,s.round<5?roles.filter(r=>r.role==='reserve').length:0,
    focus.reduce((n,e)=>n+Math.min(1,e.score),0),new Set(roles.flatMap(r=>r.flags)).size];
  return {x,roles,focus:focus.find(e=>e.threat>0&&e.score>0)?.unit};
}
