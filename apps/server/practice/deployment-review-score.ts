import {baseDistance,boardModelProfile,hasKeyword,isHidden,visibleToShooter,sightGeometry,fitsBattlefield,validateTerrain,traceTemporaryMovement,overlapsAt,crossesModels,type Command,type Seat,type Snapshot} from '@techlab/protocol';
import {reviewedFormationValue} from './deployment-formation-v3.ts';
import {reservePreferences} from './deployment-reserves.ts';
import {deploymentRoleSlots,rolePositionScore} from './deployment-roles.ts';
/** Setup-only incremental heuristic. Observed opponent positions only.
 * Does not yet prove a future route, enemy response, or a conventional
 * cover benefit; those are next-stage separate deployment estimators. */
export function deploymentReviewScore(before:Snapshot,after:Snapshot,seat:Seat,action:Command['action'],v3=false){
 if(v3&&action.type==='splitFormationUnit')return 100;
 if(action.type==='declareFormation'){
  if(v3)return reviewedFormationValue(before,seat,action.formation);
  const reserved=new Set(action.formation.reserves);
  return 3*reservePreferences(before,seat).filter(p=>reserved.has(p.index)).reduce((v,p)=>v+p.utility,0);
 }
 if(v3&&action.type==='scoutMove'){
  const k=action.id.split('-').slice(0,2).join('-'),slots=deploymentRoleSlots(before,seat,true);
  const group=(s:Snapshot)=>(s.models??[]).filter(m=>m.owner===seat&&m.position&&m.wounds>0&&m.id.startsWith(k+'-'));
  const score=(s:Snapshot)=>{
   const ms=group(s);if(!ms.length)return 0;
   const enemies=(s.models??[]).filter(m=>m.owner!==seat&&m.position&&m.wounds>0);
   const exposed=ms.filter(m=>enemies.some(e=>Math.max(0,...(boardModelProfile(s,e)?.weapons??[]).map(w=>w.range??0))>=baseDistance(e,m)&&visibleToShooter(s,e,m))).length;
   const hidden=ms.filter(m=>isHidden(s,m)).length;
   return rolePositionScore(s,seat,ms,slots,true)*(s.firstPlayer===seat?1.6:.6)-exposed/ms.length*(s.firstPlayer===seat?8:26)+hidden/ms.length*(s.firstPlayer===seat?1:6);
  };
  return score(after)-score(before);
 }
 if(action.type!=='deployGrid')return 0;
 const key=action.id.split('-').slice(0,2).join('-');
 const group=(after.models??[]).filter(m=>m.owner===seat&&m.id.startsWith(key+'-')&&m.position&&m.wounds>0);
 if(!group.length)return 0;
 const eligible=group.filter(m=>hasKeyword(m.keywords,'INFANTRY','BEAST','BEASTS','SWARM'));
 const hidden=eligible.filter(m=>isHidden(after,m)).length;
 const enemies=(after.models??[]).filter(m=>m.owner!==seat&&m.position&&m.wounds>0);
 const viable=enemies.map(m=>({m,range:Math.max(0,...(boardModelProfile(after,m)?.weapons??[]).map(w=>w.range??0))})).filter(e=>e.range>0);
 // Per-model observed printed weapon range and actual LOS; not proof of
 // shot legality or safety from undeployed units.
 const exposed=group.filter(m=>viable.some(e=>baseDistance(e.m,m)<=e.range&&visibleToShooter(after,e.m,m))).length;
 const slots=deploymentRoleSlots(before,seat,v3),slot=slots.get(key);
 // Generic sight-line proxies at public opposing-zone locations; not an actual
 // enemy model or a prediction of that model's legal deployment.
 const zone=seat===before.setup?.defender?before.layout?.zones?.attacker:before.layout?.zones?.defender;
 let proxyExposure=0;
 if(zone?.length&&after.layout){
  const center={x:zone.reduce((n,p)=>n+p.x,0)/zone.length,y:zone.reduce((n,p)=>n+p.y,0)/zone.length};
  const near=zone.slice().sort((a,b)=>Math.hypot(a.x-30,a.y-22)-Math.hypot(b.x-30,b.y-22)).slice(0,2);
  const points=[center,...near.map(p=>({x:p.x*.8+center.x*.2,y:p.y*.8+center.y*.2}))];
  const views=points.map(position=>{
   const proxy={...group[0],id:'deployment-proxy-0',owner:(seat===1?2:1) as Seat,position,wounds:1,width:32,length:32,diameter:32,shape:'round' as const,parts:undefined,angle:0,keywords:[]};
   return sightGeometry(after.layout,[],proxy,proxy.id);
  }).filter(g=>g!==undefined);
  if(views.length)proxyExposure=group.filter(m=>views.some(g=>g?.rayToModel(m))).length;
 }
 let exitCredit=0;
 // Conservative single-base direct route witnesses, no assumed traversal
 // permission, no claim of an actual future command.
 if((slot?.role==='vehicle'||v3&&(slot?.role==='transport'||slot?.role==='fire-support'))&&group.length===1&&after.layout){
  const m=group[0],p=m.position!,others=(after.models??[]).filter(o=>o.id!==m.id&&o.wounds>0&&o.position),heading=Math.atan2(slot.target.y-p.y,slot.target.x-p.x);
  for(const offset of [0,-Math.PI/6,Math.PI/6,-Math.PI/3,Math.PI/3]){
   const d=Math.max(0,Math.min(4,m.movement)),t={x:p.x+Math.cos(heading+offset)*d,y:p.y+Math.sin(heading+offset)*d};
   if(d>=2&&fitsBattlefield(m,t,m.angle??0)&&!overlapsAt(m,t,m.angle??0,others)&&
      !validateTerrain(after.layout,m,t,m.angle??0,[]).length&&!traceTemporaryMovement(after.layout,m,t,m.angle??0,[],false).issues.length&&
      !crossesModels(m,t,m.angle??0,[],others)){exitCredit=2;break;}
  }
 }
 const hideWeight=v3?5:slot?.role==='infiltrator'||slot?.role==='lone-mission'?2:8;
 if(v3){
  const cost=before.armies?.[seat]?.[Number(key.split('-')[1])]?.points??100;
  const cheapMission=(slot?.role==='infiltrator'||slot?.role==='runner'||slot?.role==='lone-mission')&&cost<=100;
  const risk=cheapMission?20:Math.min(70,38+cost/10);
  // A single visible member can expose the whole unit to allocation. A
  // second independent proxy models uncertain enemy placement; Hidden is
  // useful, but not a substitute for avoiding an observed firing line.
  return hideWeight*hidden/group.length-risk*exposed/group.length-(exposed?(cheapMission?3:18):0)-(cheapMission?8:22)*proxyExposure/group.length+
    rolePositionScore(after,seat,group,slots,true)+exitCredit*2-(group.length===1&&['vehicle','transport','fire-support'].includes(slot?.role??'')&&!exitCredit?4:0);
 }
 return (eligible.length?hideWeight*hidden/group.length:0)-8*exposed/group.length-
  (eligible.length===group.length?2:6)*proxyExposure/group.length+rolePositionScore(after,seat,group,slots)+exitCredit;
}
