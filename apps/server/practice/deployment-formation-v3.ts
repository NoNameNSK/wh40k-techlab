/** Opt-in human-reviewed opening formation plan. All commands are still
 * validated by the real reducer; no opposing sealed information is used. */
import * as P from '@techlab/protocol';
import type {Command,Seat,Snapshot} from '@techlab/protocol';
import {reserveFormationAlternatives,reservePreferences} from './deployment-reserves.ts';
type Action=Command['action'];
type Formation=Extract<Action,{type:'declareFormation'}>['formation'];
type Unit=NonNullable<NonNullable<Snapshot['armies']>[Seat]>[number];
const has=(u:Unit,...words:string[])=>u.models.some(m=>P.hasKeyword(m.keywords,...words));
const count=(u:Unit)=>u.models.reduce((n,m)=>n+m.count,0);
const rule=(u:Unit,r:string)=>u.models.some(m=>P.hasModelRule(m,r));
const melee=(u:Unit)=>u.models.reduce((n,m)=>n+m.count*(m.weapons??[]).filter(w=>w.range===null).reduce((a,w)=>a+(typeof w.attacks==='number'?w.attacks:3)*Math.max(1,-w.ap)*Math.max(1,typeof w.damage==='number'?w.damage:1),0),0);
const ranged=(u:Unit)=>u.models.reduce((n,m)=>n+m.count*(m.weapons??[]).filter(w=>w.range!==null&&!P.hasKeyword(w.keywords,'PISTOL')).reduce((a,w)=>a+(typeof w.attacks==='number'?w.attacks:3)*Math.max(1,-w.ap),0),0);
/** Melee delivery, attached leader packages and printed scout interaction.
 * Short-range support on foot is deliberately not a default taxi passenger. */
export function reviewedPassengerValue(u:Unit,carrier:Unit){
 const n=count(u),m=melee(u),r=ranged(u);
 if(!n||has(u,'TRANSPORT','VEHICLE','MONSTER')||u.models.every(m=>P.hasKeyword(m.keywords,'CHARACTER')))return -20;
 let v=Math.min(5,m/Math.max(1,n)/2)+(m>r*1.4?4:0)+Math.min(2,n/5);
 if(u.models.some(m=>m.sourceUnit))v+=1.5;
 if(u.models.every(m=>m.rules?.some(x=>/^Scouts\b/i.test(x))))v+=carrier.models.some(m=>m.transport?.splitUnits)?5:0;
 if(rule(u,'Infiltrators')||rule(u,'Lone Operative'))v-=5;
 if(has(u,'JUMP PACK'))v-=4;
 if(carrier.models.some(m=>P.hasModelRule(m,'Assault Ramp'))&&m>r)v+=3;
 return v;
}
export function reviewedSplitActions(s:Snapshot,seat:Seat):Extract<Action,{type:'splitFormationUnit'}>[] {
 const out:Extract<Action,{type:'splitFormationUnit'}>[]=[];
 for(const option of P.formationSplitOptions(s,seat)){
  if(option.rule!=='Transport'||!option.unit.models.some(m=>m.rules?.some(r=>/^Scouts\b/i.test(r))))continue;
  for(const {model,profile} of option.carriers){
   // Prefer keeping valuable specialists and leader together. Select the
   // second half from bodyguards with the least close-range anti-armour.
   const size=Math.floor(option.members.length/2);
   if(size<1||size>=option.bodyguard.length||option.members.length<=profile.capacity)continue;
   const value=(m:typeof option.members[number])=>(P.boardModelProfile(s,m)?.weapons??[]).reduce((n,w)=>n+(w.range===null?0:Math.max(0,-w.ap-1)*2+(typeof w.damage==='number'?Math.max(0,w.damage-1):1)),0);
   const selected=option.bodyguard.slice().sort((a,b)=>value(a)-value(b)||a.id.localeCompare(b.id)).slice(0,size);
   if(selected.length!==size)continue;
   out.push({type:'splitFormationUnit',unit:option.index,models:selected.map(m=>m.id),transport:model.id,...(profile.splitCherub&&option.cherub?{cherub:'first' as const}:{})});
  }
 }
 return out.slice(0,4);
}
export function reviewedFormationValue(s:Snapshot,seat:Seat,f:Formation){
 const units=s.armies?.[seat]??[],reserved=new Set(f.reserves);
 let value=reservePreferences(s,seat,true).filter(p=>reserved.has(p.index)).reduce((n,p)=>n+p.utility,0)*3;
 for(const p of f.passengers){
  const u=units[p.unit],carrier=units[Number(p.transport.split('-')[1])];if(!u||!carrier)continue;
  value+=reviewedPassengerValue(u,carrier)*2.5;
  if(s.transportFormationSplits?.[p.transport]?.includes(p.unit))value+=8;
 }
 // Preserve occupied dedicated transports; extra passenger fragments must
 // add meaningful delivery value, not simply fill empty seats.
 for(const id of new Set(f.passengers.map(p=>p.transport)))value+=3;
 return value;
}
export function reviewedFormationAlternatives(s:Snapshot,seat:Seat,base:Formation,stopped=()=>false):Formation[]{
 if(!base.pointLimit)return [];
 const units=s.armies?.[seat]??[],mandatory=P.assaultIngressTransports(s,seat);
 const carriers=(s.models??[]).flatMap(m=>{
  if(m.owner!==seat||m.wounds<=0)return [];
  const p=P.boardModelProfile(s,m),i=Number(m.id.split('-')[1]);if(!p?.transport||!units[i])return [];
  return [{m,p,i,u:units[i],split:s.transportFormationSplits?.[m.id]}];
 }).sort((a,b)=>Number(!!b.split)-Number(!!a.split)||Number(P.hasModelRule(b.p,'Assault Ramp'))-Number(P.hasModelRule(a.p,'Assault Ramp'))||a.i-b.i).slice(0,6);
 const excluded=new Set([...base.reserves,...mandatory,...carriers.map(c=>c.i)]);
 const compatible=(f:Formation)=>P.reservePointsStatus({...f,reserves:[...new Set([...f.reserves,...mandatory])]},units,s.rosterDetachments?.[seat])==='valid'&&!P.invalidTransportFormationSplits(s,seat,f.passengers).length;
 type Plan={f:Formation;used:Set<number>;score:number};
 let beam:Plan[]=[{f:base,used:new Set(),score:0}];
 for(const c of carriers){
  if(stopped())break;
  const t=c.p.transport!;
  const passengers=units.flatMap((u,i)=>excluded.has(i)||c.split&&!c.split.includes(i)||!P.transportAcceptsRoster(t,c.p.keywords,u.name,u.models)?[]:[{u,i,v:reviewedPassengerValue(u,c.u)}]).filter(x=>x.v>=0||!!c.split)
  .sort((a,b)=>b.v-a.v||a.i-b.i).slice(0,8);
  const plans=c.split?[]:beam.slice();
  for(const p of passengers){
   if(stopped())break;
   if(!P.transportCapacityAvailable(t,p.u.models.map(m=>({group:String(p.i),unit:p.u.name,name:m.name,count:m.count,wounds:m.wounds,keywords:m.keywords}))))continue;
   for(const old of beam){
    if(old.used.has(p.i))continue;
    const f={...old.f,passengers:[...old.f.passengers,{unit:p.i,transport:c.m.id}]};
    plans.push({f,used:new Set([...old.used,p.i]),score:old.score+p.v+(c.split?6:0)});
   }
  }
  beam=plans.sort((a,b)=>b.score-a.score||JSON.stringify(a.f.passengers).localeCompare(JSON.stringify(b.f.passengers))).slice(0,12);
 }
 const eligible=beam.filter(x=>compatible(x.f)),out:Formation[]=[];
 for(const p of eligible.slice(0,5)){
  out.push(p.f);
  out.push(...reserveFormationAlternatives(s,seat,p.f,stopped,3,true));
 }
 return [...new Map(out.filter(compatible).map(f=>[JSON.stringify(f),f])).values()].sort((a,b)=>reviewedFormationValue(s,seat,b)-reviewedFormationValue(s,seat,a)).slice(0,10);
}
