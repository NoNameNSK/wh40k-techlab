import {boardModelProfile,hasInfiltrators,hasKeyword,hasModelRule,type Seat,type Snapshot} from '@techlab/protocol';
type Model=NonNullable<Snapshot['models']>[number];
type Point=NonNullable<Model['position']>;
export type OpeningRole='rear-support'|'scout'|'infiltrator'|'lone-mission'|'vehicle'|'runner'|'combat'|'transport'|'fire-support';
type Slot={role:OpeningRole;target:Point;objective?:number};
const key=(id:string)=>id.split('-').slice(0,2).join('-');
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const centroid=(points:Point[])=>({x:points.reduce((n,p)=>n+p.x,0)/points.length,y:points.reduce((n,p)=>n+p.y,0)/points.length});
export function openingRole(s:Snapshot,g:Model[],v3=false):OpeningRole{
 const profiles=g.flatMap(m=>boardModelProfile(s,m)??[]),points=s.armies?.[g[0].owner]?.[Number(key(g[0].id).split('-')[1])]?.points??999;
 const rule=(r:string)=>profiles.some(p=>hasModelRule(p,r));
 if(rule('Strategic Commander')||rule('Seed Spore Mines'))return 'rear-support';
 if(rule('Lone Operative'))return 'lone-mission';
 if(hasInfiltrators(s,g))return 'infiltrator';
 if(profiles.length===g.length&&profiles.every(p=>p.rules?.some(r=>/^Scouts\b/i.test(r))))return 'scout';
 if(v3&&g.some(m=>hasKeyword(m.keywords,'TRANSPORT')))return 'transport';
 if(v3&&profiles.some(p=>p.weapons?.some(w=>typeof w.range==='number'&&w.range>=36&&!hasKeyword(w.keywords,'PISTOL'))))return 'fire-support';
 if(g.some(m=>hasKeyword(m.keywords,'VEHICLE','MONSTER')))return 'vehicle';
 if(points<=100&&Math.min(...g.map(m=>m.movement))>=8)return 'runner';
 return 'combat';
}
/** Deterministic whole-roster task slots. Assignment uses public map and own
 * received formation, not opponent hidden choices or the later initiative. */
export function deploymentRoleSlots(s:Snapshot,seat:Seat,v3=false):ReadonlyMap<string,Slot>{
 const groups=new Map<string,Model[]>();
 const f=s.setup?.formations?.[seat],reserve=new Set(f?.reserves??[]),passengers=new Set(f?.passengers.map(p=>p.unit)??[]);
 for(const m of s.models??[]){
  const k=key(m.id),i=Number(k.split('-')[1]);
  if(m.owner!==seat||m.wounds<=0||reserve.has(i)||passengers.has(i))continue;
  const arr=groups.get(k)??[];arr.push(m);groups.set(k,arr);
 }
 const ownZone=seat===s.setup?.defender?s.layout?.zones?.defender:s.layout?.zones?.attacker;
 const home=ownZone?.length?centroid(ownZone):{x:30,y:22},middle={x:30,y:22};
 const len=Math.max(.1,distance(home,middle)),forward={x:(middle.x-home.x)/len,y:(middle.y-home.y)/len},side={x:-forward.y,y:forward.x};
 const projection=(p:Point)=>((p.x-home.x)*side.x+(p.y-home.y)*side.y);
 const objectives=(s.layout?.objectives??[]).flatMap((o,i)=>o.marker?[{point:o.marker,index:i,name:o.name}]:[]);
 const homeGoal=objectives.filter(o=>o.name.startsWith('Домашняя цель '+(seat===s.setup?.defender?'защитника':'атакующего')))[0]??objectives.slice().sort((a,b)=>distance(a.point,home)-distance(b.point,home))[0];
 const neutral=objectives.filter(o=>!o.name.startsWith('Домашняя цель')),center=neutral.slice().sort((a,b)=>distance(a.point,middle)-distance(b.point,middle)),
   flank=neutral.slice().sort((a,b)=>projection(a.point)-projection(b.point));
 const slots=new Map<string,Slot>(),counts=new Map<OpeningRole,number>();
 const allocated=new Map<number,number>();
 const homePoints=neutral.slice().sort((a,b)=>distance(a.point,home)-distance(b.point,home));
 const ownFlank=homePoints.slice(0,Math.min(3,homePoints.length)).sort((a,b)=>projection(a.point)-projection(b.point));
 const allSlots=[...groups.entries()];
 if(v3){
  const priority:Record<OpeningRole,number>={'rear-support':0,scout:1,infiltrator:2,'lone-mission':3,transport:4,combat:5,vehicle:6,'fire-support':7,runner:8};
  allSlots.sort((a,b)=>priority[openingRole(s,a[1],true)]-priority[openingRole(s,b[1],true)]);
 }
 for(const [id,g] of allSlots){
  const role=openingRole(s,g,v3),n=counts.get(role)??0;counts.set(role,n+1);
  const sideGoal=n%2===0?flank[0]:flank.at(-1);
  let goal=role==='rear-support'?homeGoal:role==='lone-mission'||role==='infiltrator'||role==='runner'?sideGoal:
    role==='scout'?center[n%Math.max(1,Math.min(2,center.length))]:role==='vehicle'?sideGoal:center[n%Math.max(1,Math.min(2,center.length))];
  if(v3&&role!=='rear-support'){
   const targets=role==='scout'||role==='transport'||role==='vehicle'||role==='fire-support'?ownFlank:neutral;
   const desired=n%2===0?-1:1;
   const rank=(o:typeof neutral[number])=> (allocated.get(o.index)??0)*5+
    distance(o.point,home)*.12+(role==='combat'?distance(o.point,middle)*.18:0)-
    desired*projection(o.point)*.22;
   goal=targets.slice().sort((a,b)=>rank(a)-rank(b)||a.index-b.index)[0]??goal;
   if(goal)allocated.set(goal.index,(allocated.get(goal.index)??0)+1);
  }
  let point=goal?.point??middle;
  if(role==='rear-support'){
   // Two support units do not both occupy the same backfield location.
   const sign=n%2===0?-1:1;
   point={x:home.x-forward.x*5+side.x*sign*(n===0?3:7),y:home.y-forward.y*5+side.y*sign*(n===0?3:7)};
   if(ownZone?.length)point={x:Math.min(Math.max(point.x,Math.min(...ownZone.map(p=>p.x))+.5),Math.max(...ownZone.map(p=>p.x))-.5),y:Math.min(Math.max(point.y,Math.min(...ownZone.map(p=>p.y))+.5),Math.max(...ownZone.map(p=>p.y))-.5)};
  }else if(v3&&role==='fire-support'){
   // Stage further from the contested marker while retaining flank access.
   point={x:point.x*.5+home.x*.5+side.x*(n%2===0?-2:2),y:point.y*.5+home.y*.5+side.y*(n%2===0?-2:2)};
  }else if(role==='lone-mission')point={x:(point.x+middle.x)/2,y:(point.y+middle.y)/2};
  slots.set(id,{role,target:point,objective:goal?.index});
 }
 return slots;
}
export function rolePositionScore(s:Snapshot,seat:Seat,group:Model[],slots:ReadonlyMap<string,Slot>,v3=false){
 if(!group.length||!group.every(m=>m.position))return 0;
 const id=key(group[0].id),slot=slots.get(id);if(!slot)return 0;
 const c=centroid(group.map(m=>m.position!)),d=distance(c,slot.target);
 // Scale only relative to role. Does not override actual clearance and Hidden.
 let score=-Math.min(24,d)*(v3?(slot.role==='rear-support'?.65:slot.role==='scout'||slot.role==='transport'?.7:.55):(slot.role==='rear-support'?.45:slot.role==='scout'?.35:.22));
 if(['lone-mission','infiltrator','runner'].includes(slot.role))for(const [k,other] of slots){
  if(k===id||other.role!==slot.role)continue;
  const ms=(s.models??[]).filter(m=>m.owner===seat&&key(m.id)===k&&m.wounds>0&&m.position);
  if(ms.length)score-=Math.max(0,7-distance(c,centroid(ms.map(m=>m.position!))))*.5;
 }
 if(v3){
  for(const [k,other] of slots){
   if(k===id)continue;const ms=(s.models??[]).filter(m=>m.owner===seat&&key(m.id)===k&&m.wounds>0&&m.position);
   if(ms.length&&other.objective!==slot.objective)score-=Math.max(0,5-distance(c,centroid(ms.map(m=>m.position!))))*.5;
  }
 }
 return score;
}
