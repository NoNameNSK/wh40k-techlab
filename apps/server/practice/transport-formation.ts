/** Bounded, player-visible dedicated-transport formation alternatives. The
 * referee remains the only authority; no reveal, hidden choices or future
 * randomness enters proposal construction. */
import {
  assaultIngressTransports, boardModelProfile, hasKeyword, hasModelRule,
  reservePointsStatus, transportAcceptsRoster, transportCapacityAvailable,
  type Command, type Seat, type Snapshot,
} from '@techlab/protocol';
type Formation = Extract<Command['action'],{type:'declareFormation'}>['formation'];
type Unit = NonNullable<NonNullable<Snapshot['armies']>[Seat]>[number];
type Model = NonNullable<Snapshot['models']>[number];
type Carrier = {model:Model;index:number;profile:NonNullable<ReturnType<typeof boardModelProfile>>;points:number};
type Passenger = {index:number;unit:Unit;utility:number};
const MAX_CARRIERS=4, MAX_PASSENGER_OPTIONS=8, MAX_SUBSETS=10, BEAM=8, MAX_ALTERNATIVES=4;
const compare=(a:string,b:string)=>a<b?-1:a>b?1:0;
const ownUnits=(s:Snapshot,seat:Seat)=>s.armies?.[seat]??[];
const carrierIndex=(id:string)=>Number(id.split('-')[1]);

function carriers(s:Snapshot,seat:Seat):Carrier[]{
  const units=ownUnits(s,seat);
  return (s.models??[]).flatMap(model=>{
    if(model.owner!==seat||model.wounds<=0||!hasKeyword(model.keywords,'DEDICATED TRANSPORT'))return [];
    const index=carrierIndex(model.id),profile=boardModelProfile(s,model);
    if(!profile?.transport||!units[index])return [];
    return [{model,index,profile,points:units[index].points??0}];
  }).sort((a,b)=>b.points-a.points||compare(a.model.id,b.model.id));
}

/** Delivery value prior, not a prediction of attacks or mission VP.
 * Prefer a real combat body or short-range payload; preserve autonomous
 * infiltrators and standalone support when another compatible unit exists. */
export function transportPassengerUtility(unit:Unit){
  const models=unit.models,number=models.reduce((n,m)=>n+m.count,0);
  if(!number)return -2;
  const independentSupport=models.every(m=>hasKeyword(m.keywords,'CHARACTER'));
  const nativeForward=models.every(m=>hasKeyword(m.keywords,'INFILTRATORS','SCOUTS')||hasModelRule(m,'Infiltrators')||
    m.rules?.some(rule=>/^Scouts\b/i.test(rule)));
  const close=models.some(m=>m.weapons?.some(w=>w.range!==null&&w.range>0&&w.range<=18&&w.ap<=-2&&!hasKeyword(w.keywords,'PISTOL')));
  const body=models.some(m=>!hasKeyword(m.keywords,'CHARACTER')&&(m.weapons?.length??0)>0);
  const shortRanged=models.some(m=>m.weapons?.some(w=>w.range!==null&&w.range>0&&w.range<=24&&!hasKeyword(w.keywords,'PISTOL')));
  const slow=Math.min(...models.map(m=>m.movement??6))<=6;
  return (body?1:0)+(close?1.4:shortRanged?.35:0)+(slow?.3:0)+(number>=2?.35:0)-
    (independentSupport?2:0)-(nativeForward?1.5:0);
}

function eligible(carrier:Carrier,unit:Unit,index:number){
  const t=carrier.profile.transport!;
  return index!==carrier.index&&!unit.models.some(m=>!!m.transport||hasKeyword(m.keywords,'TRANSPORT'))&&
    transportAcceptsRoster(t,carrier.profile.keywords,unit.name,unit.models);
}
function capacity(carrier:Carrier,passengers:readonly Passenger[]){
  return transportCapacityAvailable(carrier.profile.transport!,passengers.flatMap(p=>p.unit.models.map(m=>({
    group:String(p.index),unit:m.sourceUnit??p.unit.name,name:m.name,keywords:m.keywords,wounds:m.wounds,count:m.count,
  }))));
}
function reserveCompatible(s:Snapshot,seat:Seat,formation:Formation){
  const reserves=[...new Set([...formation.reserves,...assaultIngressTransports(s,seat)])];
  // Same mandatory reserve insertion as the referee, only for public
  // preflight. Never modify the actual reserve choice or invent a format.
  return reservePointsStatus({...formation,reserves},ownUnits(s,seat),s.rosterDetachments?.[seat])==='valid';
}
type Load={carrier:Carrier;passengers:Passenger[];utility:number};
type Plan={loads:Load[];used:Set<number>;utility:number;points:number;signature:string};
const comparePlans=(a:Plan,b:Plan)=>b.loads.length-a.loads.length||b.utility-a.utility||b.points-a.points||compare(a.signature,b.signature);
export function dedicatedTransportFormations(s:Snapshot,seat:Seat,base:Formation,stopped:()=>boolean=()=>false):Formation[]{
  if(s.firstPlayer||s.setup?.formations||base.passengers.length||!reserveCompatible(s,seat,base))return [];
  const units=ownUnits(s,seat),allCarriers=carriers(s,seat).slice(0,MAX_CARRIERS);
  if(!allCarriers.length)return [];
  const excluded=new Set([...base.reserves,...assaultIngressTransports(s,seat),...allCarriers.map(c=>c.index)]);
  let beam:Plan[]=[{loads:[],used:new Set(),utility:0,points:0,signature:''}];
  const singles:Plan[]=[];
  for(const carrier of allCarriers){
    if(stopped())break;
    const passengers=units.flatMap((unit,index)=>excluded.has(index)||!eligible(carrier,unit,index)?[]:
      [{index,unit,utility:transportPassengerUtility(unit)}]).
      sort((a,b)=>b.utility-a.utility||a.index-b.index).slice(0,MAX_PASSENGER_OPTIONS);
    const subsets:Load[]=[];
    for(let i=0;i<passengers.length;i++){
      if(stopped())break;
      const p=passengers[i];
      if(capacity(carrier,[p]))subsets.push({carrier,passengers:[p],utility:p.utility});
      for(let j=i+1;j<passengers.length;j++){
        if(stopped())break;
        const q=passengers[j];
        // Do not add a support/forward-unit opportunity cost needlessly,
        // but a legal standalone passenger remains an alternative.
        if(p.utility<=0||q.utility<=0||!capacity(carrier,[p,q]))continue;
        subsets.push({carrier,passengers:[p,q],utility:p.utility+q.utility*.5});
      }
    }
    subsets.sort((a,b)=>b.utility-a.utility||compare(a.passengers.map(p=>p.index).join(','),b.passengers.map(p=>p.index).join(',')));
    for(const load of subsets.slice(0,MAX_SUBSETS)){
      const entries=load.passengers.map(p=>({unit:p.index,transport:carrier.model.id}));
      if(reserveCompatible(s,seat,{...base,passengers:entries}))singles.push({loads:[load],used:new Set(load.passengers.map(p=>p.index)),utility:load.utility,points:carrier.points,signature:entries.map(p=>p.transport+':'+p.unit).join('|')});
    }
    const next=[...beam];
    for(const state of beam)for(const load of subsets.slice(0,MAX_SUBSETS)){
      if(stopped())break;
      if(load.passengers.some(p=>state.used.has(p.index)))continue;
      const loads=[...state.loads,load],used=new Set([...state.used,...load.passengers.map(p=>p.index)]);
      const entries=loads.flatMap(l=>l.passengers.map(p=>({unit:p.index,transport:l.carrier.model.id})));
      if(!reserveCompatible(s,seat,{...base,passengers:entries}))continue;
      next.push({loads,used,utility:state.utility+load.utility,points:state.points+carrier.points,
        signature:entries.map(p=>p.transport+':'+p.unit).join('|')});
    }
    beam=next.sort(comparePlans).slice(0,BEAM);
  }
  // Preserve a one-carrier alternative even if all best beam states fill
  // several carriers. Empty and ordinary reserve alternatives are separate.
  const plans=beam.filter(p=>p.loads.length>0),single=singles.sort(comparePlans)[0],unique=new Set<string>();
  const selected=single&&plans[0]?.loads.length>1?[...plans.slice(0,MAX_ALTERNATIVES-1),single]:plans.slice(0,MAX_ALTERNATIVES);
  return selected.flatMap(p=>{
    const passengers=p.loads.flatMap(l=>l.passengers.map(q=>({unit:q.index,transport:l.carrier.model.id})));
    const k=JSON.stringify(passengers);if(unique.has(k))return [];unique.add(k);
    return [{...base,passengers}];
  });
}

/** Explicit visible expected material retention for a paid dedicated
 * transport when formation is still sealed. The actual revealed material
 * feature already accounts for its survival, so do not double count.
 * Only real compatible, capacity-valid payloads earn a small role tie-break. */
export function dedicatedTransportFormationCredit(before:Snapshot,after:Snapshot,seat:Seat,formation:Formation){
  if(before.firstPlayer||before.setup?.formations||!formation.passengers.length||
      new Set(formation.passengers.map(p=>p.unit)).size!==formation.passengers.length||
      formation.passengers.some(p=>formation.reserves.includes(p.unit))||
      !reserveCompatible(before,seat,formation))return 0;
  const units=ownUnits(before,seat),byCarrier=new Map(carriers(before,seat).map(c=>[c.model.id,c]));
  let retention=0,role=0;
  for(const carrier of byCarrier.values()){
    const entries=formation.passengers.filter(p=>p.transport===carrier.model.id);
    if(!entries.length||carrier.points<=0)continue;
    const passengers=entries.flatMap(p=>units[p.unit]&&eligible(carrier,units[p.unit],p.unit)?
      [{index:p.unit,unit:units[p.unit],utility:transportPassengerUtility(units[p.unit])}]:[]);
    if(passengers.length!==entries.length||!capacity(carrier,passengers)||passengers.every(p=>p.utility<=0))continue;
    const surviving=after.models?.find(m=>m.id===carrier.model.id&&m.wounds>0);
    if(!surviving)continue;
    if(!after.setup?.formations)retention+=Math.min(1.5,carrier.points/100);
    role+=Math.min(.3,Math.max(0,...passengers.map(p=>p.utility))*.1);
  }
  return Math.min(3,retention)+Math.min(.6,role);
}
