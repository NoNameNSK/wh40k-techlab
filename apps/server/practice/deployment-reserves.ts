/** Bounded formation planning over actual own roster abilities. No inference
 * from opposing concealed roster or an unknown battle-size points limit. */
import {assaultIngressTransports,closeDeepStrikeRules,hasDeepStrike,hasKeyword,hasModelRule,reservePointsStatus,strategicReserveUnits,
  type Command,type Seat,type Snapshot} from '@techlab/protocol';
type Formation=Extract<Command['action'],{type:'declareFormation'}>['formation'];
type Unit=NonNullable<NonNullable<Snapshot['armies']>[Seat]>[number];
export type ReservePreference={index:number;deepStrike:boolean;utility:number;reasons:string[]};
export function reservePreferences(s:Snapshot,seat:Seat,reviewV3=false):ReservePreference[]{
 const detach=s.rosterDetachments?.[seat];
 return (s.armies?.[seat]??[]).flatMap((u,index)=>{
  const ds=hasDeepStrike(u,detach),models=u.models;
  if(!models.length||models.some(m=>hasKeyword(m.keywords,'TRANSPORT','DEDICATED TRANSPORT','FORTIFICATION','AIRCRAFT')))return [];
  const rules=(rule:string)=>models.some(m=>hasModelRule(m,rule)),has=(...kw:string[])=>models.some(m=>hasKeyword(m.keywords,...kw));
  let utility=0;const reasons:string[]=[];
  const add=(v:number,r:string)=>{utility+=v;reasons.push(r);};
  if(ds){
   if(rules('Meteoric Descent'))add(4,'printed ingress attack bonus');
   if(rules('Hypersensory Array'))add(4,'printed discounted Rapid Ingress / Heroic Intervention');
   if(models.some(m=>m.rules?.some(rule=>/^Miraculous Saviour(?:\s*\(|$)/i.test(rule))))add(5,'printed reserve reactive ingress');
   if(closeDeepStrikeRules.some(r=>r!=='Standard Deep Strike'&&rules(r)))add(2,'printed special ingress option');
   if((has('MOBILE')||rules('Lone Operative'))&&(u.points??999)<=160)add(2.5,'affordable mobile mission reserve');
   if(rules('Subterranean Hunter'))add(1,'printed reserve return flexibility');
  }
  // Expensive frontline can lose first-round space; plain Deep Strike alone
  // does not override the opportunity cost of withholding a fighting unit.
  const slow=Math.min(...models.map(m=>m.movement??0))<=8;
  const board=s.models?.filter(m=>m.owner===seat&&m.id.startsWith(seat+'-'+index+'-')&&m.wounds>0)??[];
  const footprint=board.reduce((n,m)=>n+m.width*m.length/645.16,0);
  if(!ds&&has('MONSTER','VEHICLE')&&slow&&footprint>=20&&models.every(m=>!m.weapons?.some(w=>typeof w.range==='number'&&w.range>=36)))add(1,'large slow unit: optional strategic reserve');
  if(reviewV3){
   const ranged=models.some(m=>m.weapons?.some(w=>typeof w.range==='number'&&w.range>=24&&!hasKeyword(w.keywords,'PISTOL')));
   const mobile=Math.min(...models.map(m=>m.movement??0))>=8;
   if(ds&&has('INFANTRY')&&mobile&&(u.points??999)<=110&&!models.some(m=>m.weapons?.some(w=>w.range===null&&w.ap<=-2)))add(3,'mobile low-cost reserve for missions');
   if(ds&&has('MONSTER')&&footprint>=14&&!ranged&&rules('Murderlust'))add(5,'close-combat arrival and congestion relief');
   else if(ds&&has('MONSTER')&&slow&&footprint>=16&&!ranged&&!rules('Strategic Commander'))add(1.5,'large slow monster alternative');
   if(!ds&&rules('Storm of Retribution')&&(u.points??999)<=125)add(3,'human-reviewed reserve for fragile heavy support');
   if(!ds&&has('INFANTRY')&&!mobile&&!ranged&&(u.points??999)<=125&&models.some(m=>m.weapons?.some(w=>typeof w.range==='number'&&w.range>0&&w.ap<=-3&&!hasKeyword(w.keywords,'PISTOL'))))add(2.5,'short-range fragile support reserve');
   if(!ds&&has('MONSTER')&&has('CHARACTER')&&slow&&footprint>=5&&!ranged&&!rules('Seed Spore Mines'))add(.8,'optional space-relief reserve for slow support monster');
  }
  if(has('BATTLELINE')||rules('Infiltrators')||models.some(m=>m.rules?.some(r=>/^Scouts\b/i.test(r))))add(-2,'opening board control opportunity cost');
  return utility>0?[{index,deepStrike:ds,utility,reasons}]:[];
 }).sort((a,b)=>b.utility-a.utility||a.index-b.index);
}
function mandatory(s:Snapshot,seat:Seat,formation:Formation):Formation{
 return {...formation,reserves:[...new Set([...formation.reserves,...assaultIngressTransports(s,seat)])]};
}
/** Reject an unknown reserve budget: caller already has legacy fallback.
 * With known budget, preserve existing passengers and required ingress. */
export function reserveFormationAlternatives(s:Snapshot,seat:Seat,base:Formation,stopped=()=>false,limit=8,reviewV3=false):Formation[]{
 if(!base.pointLimit||limit<=0||s.firstPlayer||s.setup?.formations)return [];
 const units=s.armies?.[seat]??[],detach=s.rosterDetachments?.[seat];
 const compatible=(f:Formation)=>reservePointsStatus(mandatory(s,seat,f),units,detach)==='valid';
 if(!compatible(base))return [];
 const blocked=new Set([...strategicReserveUnits(mandatory(s,seat,base)),...base.passengers.map(p=>p.unit)]);
 const preferences=reservePreferences(s,seat,reviewV3).filter(p=>!blocked.has(p.index)).slice(0,12);
 type Option={formation:Formation;value:number;signature:string};
 const key=(f:Formation)=>f.reserves.slice().sort((a,b)=>a-b).join(',')+'|'+(f.deepStrike??[]).slice().sort((a,b)=>a-b).join(',');
 const rank=(a:Option,b:Option)=>b.value-a.value||a.signature.localeCompare(b.signature);
 let beam:Option[]=[{formation:base,value:0,signature:key(base)}];
 for(const p of preferences){
  if(stopped())break;
  const next=[...beam];
  for(const b of beam){
   if(stopped())break;
   const f={...b.formation,reserves:[...b.formation.reserves,p.index].sort((a,b)=>a-b),
     deepStrike:[...new Set([...(b.formation.deepStrike??[]),...(p.deepStrike?[p.index]:[])])].sort((a,b)=>a-b)};
   if(compatible(f))next.push({formation:f,value:b.value+p.utility,signature:key(f)});
  }
  beam=[...new Map(next.sort(rank).map(o=>[o.signature,o])).values()].slice(0,Math.max(limit*2,8));
 }
 return beam.filter(b=>b.signature!==key(base)).sort(rank).slice(0,limit).map(b=>b.formation);
}
