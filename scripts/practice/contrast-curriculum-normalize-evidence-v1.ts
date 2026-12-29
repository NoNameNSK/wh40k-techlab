/** Independent exact replay proof and normalized actual evidence.
 * Never creates a branch, model or future command. */
import * as P from '@techlab/protocol';
import type {Seat,Snapshot} from '@techlab/protocol';
import {PracticeSimulator,contentHash,canonicalJson,type TapeEntry,type Action} from '../../apps/server/practice/simulator.ts';
import {analyzeArmy} from '../../apps/server/practice/strategy.ts';
const key=(id:string)=>id.split('-').slice(0,2).join('-'),other=(s:Seat):Seat=>s===1?2:1;
const score=(s:Snapshot,seat:Seat)=>{const p=s.scores?.[seat];return(p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0);};
const margin=(s:Snapshot,seat:Seat)=>score(s,seat)-score(s,other(seat));
const dist=(a:{x:number,y:number},b:{x:number,y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
const actualModels=(s:Snapshot,seat:Seat)=>{const ms=(s.models??[]).filter(m=>m.owner===seat);return {wounds:ms.reduce((n,m)=>n+Math.max(0,m.wounds),0),living:ms.filter(m=>m.wounds>0).length,destroyed:ms.filter(m=>m.wounds<=0).length};};
type Combat={declarations:number;resolved:number;attributedHits:number;attributedWounds:number;attributedLosses:number;charges:number;successfulCharges:number};
const zeroCombat=():Combat=>({declarations:0,resolved:0,attributedHits:0,attributedWounds:0,attributedLosses:0,charges:0,successfulCharges:0});
const holders=(s:Snapshot,seat:Seat,objective:number|undefined)=>objective===undefined?[]:
 [...new Set((P.objectiveControlForState(s)[objective]?.contributing??[]).filter(id=>s.models?.some(m=>m.id===id&&m.owner===seat)).map(key))].sort();
function actualMetrics(s:Snapshot,sel:any,sourceHolders:string[],combat:Combat){
 const seat=sel.actor as Seat,u=sel.goal.unit,index=sel.goal.assignedObjective;
 const ms=(s.models??[]).filter(m=>m.owner===seat&&key(m.id)===u&&m.position&&m.wounds>0);
 const objective=index===undefined?undefined:s.layout?.objectives[index],ctrl=index===undefined?undefined:P.objectiveControlForState(s)[index];
 const contributors=(ctrl?.contributing??[]).filter(id=>s.models?.some(m=>m.id===id&&m.owner===seat)),holderUnits=[...new Set(contributors.map(key))].sort();
 const inRange=!!objective&&ms.some(m=>P.modelInObjectiveRange(m,objective)),contributing=holderUnits.includes(u);
 const successorUnits=ctrl?.controller===seat&&!contributing?holderUnits.filter(k=>k!==u&&!sourceHolders.includes(k)):[];
 const objectiveContexts=(sel.evidence.mission.actual.weighted??[]).filter((o:any)=>o.essential||o.index===index).map((o:any)=>{
  const c=P.objectiveControlForState(s)[o.index],ids=(c?.contributing??[]).filter(id=>s.models?.some(m=>m.id===id&&m.owner===seat));
  return {index:o.index,essential:o.essential,controller:c?.controller??null,oc:c?.oc??null,contributing:ids.some(id=>key(id)===u),holderUnits:[...new Set(ids.map(key))].sort()};
 });
 const targetMembers=(s.models??[]).filter(m=>m.owner===other(seat)&&key(m.id)===sel.combatTarget?.targetUnit);
 return {objectiveContexts,targetMaterial:sel.combatTarget?{unit:sel.combatTarget.targetUnit,living:targetMembers.filter(m=>m.wounds>0).length,wounds:targetMembers.reduce((n,m)=>n+Math.max(0,m.wounds),0),destroyed:targetMembers.filter(m=>m.wounds<=0).length}:null,
  round:s.round,phase:s.phase,active:s.active,unitAliveOnBoard:ms.length>0,unitWounds:ms.reduce((n,m)=>n+m.wounds,0),
  objective:index,objectiveInRange:inRange,contributing,controller:ctrl?.controller??null,objectiveContributors:contributors,holderUnits,sourceHolders,successorUnits,
  assignedObjectiveMet:!!objective&&inRange&&contributing&&ctrl?.controller===seat,combat:{...combat},cp:{ours:s.scores?.[seat]?.cp??0,theirs:s.scores?.[other(seat)]?.cp??0},
  actualMaterial:{ours:actualModels(s,seat),theirs:actualModels(s,other(seat))},vpDiff:margin(s,seat),score:{ours:score(s,seat),theirs:score(s,other(seat))}};
}
const outcome=(origin:Snapshot,end:Snapshot,seat:Seat)=>{
 const mat=(s:Snapshot)=>analyzeArmy(s,seat).reduce((n,u)=>n+u.value,0)-analyzeArmy(s,other(seat)).reduce((n,u)=>n+u.value,0);
 return {vpDiff:margin(end,seat),lossDiff:mat(end)-mat(origin),terminal:!!end.finished,...(end.finished?{win:margin(end,seat)>0?1:margin(end,seat)<0?0:.5}:{})};
};
type ShotLike={attacker:string;target:string;weapon:number;additionalWeapons?:{attacker:string;target:string;weapon:number}[]};
const pairs=(p:ShotLike)=>[{attacker:p.attacker,target:p.target,weapon:p.weapon},...(p.additionalWeapons??[])];
const chargeTargets=(a:{target?:string;targets?:string[]})=>[...(a.targets??[]),...(a.target?[a.target]:[])].map(key);
export async function exactStep(sim:PracticeSimulator,e:TapeEntry){
 const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
 if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('exact tape digest/VP mismatch at version '+ev.version);
 return ev;
}
/** Convert only already independently reverified real event types.
 * No synthetic attack target/declaration: a roll without explicit action
 * target is kept raw only. Success uses actual false→true state transition
 * and exact displacement, not a roll or proposed location. */
export function normalizeActualCombatEvents(raw:any[],seat:Seat,sourceUnit:string,target:string|null){
 if(!Array.isArray(raw))throw Error('actual combat array required');
 if(target===null){if(raw.length)throw Error('targetless mission carried target-specific combat');return [];}
 const normalized:any[]=[];
 for(const e of raw){
  if(!Number.isInteger(e.version)||e.version<=0)throw Error('invalid actual combat version');
  if(e.type==='matched-attack-declaration'){
   if(!pairs(e.action).some(p=>key(p.attacker)===sourceUnit&&key(p.target)===target))throw Error('source/target declaration mismatch');
   normalized.push(e);
  }else if(e.type==='matched-attack-resolved'){
   if(e.pending?.player!==seat||!pairs(e.pending).some(p=>key(p.attacker)===sourceUnit&&key(p.target)===target))throw Error('source/target resolved mismatch');
   if(e.poolAttribution==='exact-all-matched'){
    if(!pairs(e.pending).every(p=>key(p.attacker)===sourceUnit&&key(p.target)===target)||![e.hits,e.wounds,e.losses].every(x=>Number.isFinite(x)&&x>=0))
     throw Error('invalid exact pool attribution');
   }else if(e.poolAttribution!=='mixed/unresolved'||[e.hits,e.wounds,e.losses].some(x=>x!==null))throw Error('mixed evidence attributed');
   normalized.push(e);
  }else if(e.type==='matched-charge-state'){
   if(!e.charge||!chargeTargets(e.charge).includes(target)||key(e.action.id)!==sourceUnit)throw Error('raw charge source/target mismatch');
   // Actual declaration normalization requires explicit original charge
   // roll action target; state-carried choice/reroll is not a new declaration.
   if(['rollCharge','rollCountercharge'].includes(e.action.type)&&chargeTargets(e.action).includes(target))
    normalized.push({...e,type:'matched-charge-declaration',rawType:e.type});
  }else if(e.type==='actual-successful-matched-charge-movement'){
   if(!e.charge?.successful||!chargeTargets(e.charge).includes(target)||!Array.isArray(e.displacement)||
    e.displacement.some((d:any)=>key(d.id)!==sourceUnit||!Number.isFinite(d.distance)||d.distance<0||Math.abs(d.distance-dist(d.from,d.to))>1e-9))
     throw Error('invalid verified actual charge displacement');
   normalized.push({...e,type:'matched-charge-finished',rawType:e.type});
  }else if(e.type==='actual-failed-matched-charge'){
   if(!e.charge?.failed||!chargeTargets(e.charge).includes(target))throw Error('raw failed charge mismatch');
  }else throw Error('unknown raw combat event '+e.type);
 }
 return normalized;
}
/** Replay recorded continuation exactly from same authoritative prefix and
 * independently rebuild all actual outcome/metric/event evidence. */
export async function verifyActualBranch(prefix:PracticeSimulator,sel:any,b:any,expectedAction:Action){
 if(b.status!=='complete'||b.exact!==true||!Array.isArray(b.steps)||b.commands!==b.steps.length||!b.steps.length||
  contentHash(expectedAction)!==b.actionId||canonicalJson(b.steps[0].action)!==canonicalJson(expectedAction)||b.steps[0].actor!==sel.actor)
  throw Error('unproved admitted branch');
 const sim=prefix.fork(b.seed),origin=sim.snapshot(),seat=sel.actor as Seat,u=sel.goal.unit,target=sel.combatTarget?.targetUnit,
 sourceHolders=holders(origin,seat,sel.goal.assignedObjective),combat=zeroCombat(),
 windows:any[]=[{type:'source',metrics:actualMetrics(origin,sel,sourceHolders,combat)}],combatEvents:any[]=[];
 let opponentWindows=0,ownWindows=0,chargeStart:Record<string,{x:number,y:number}>|undefined,chargePhase:string|undefined;
 const positions=(s:Snapshot):Record<string,{x:number,y:number}>=>Object.fromEntries((s.models??[]).filter(m=>m.owner===seat&&key(m.id)===u&&m.position&&m.wounds>0).map(m=>[m.id,m.position!]));
 const matched=(p:ShotLike)=>pairs(p).some(x=>key(x.attacker)===u&&key(x.target)===target);
 const exactPrinted=(p:ShotLike)=>pairs(p).filter(x=>x.attacker===sel.combatTarget?.sourceModel&&x.target===sel.combatTarget?.targetModel&&x.weapon===sel.combatTarget?.weapon);
 for(const [i,e] of (b.steps as TapeEntry[]).entries()){
  if(sim.finished||opponentWindows>=2)throw Error('commands after actual endpoint');
  const before=sim.snapshot(),ev=await exactStep(sim,e),a=ev.action,after=ev.after;
  if(i===0){windows.push({type:'after-original-action',metrics:actualMetrics(after,sel,sourceHolders,combat)});continue;}
  if(e.actor===seat&&a.type==='proposeShot'&&matched(a)){
   combat.declarations++;
   combatEvents.push({type:'matched-attack-declaration',version:ev.version,round:before.round,phase:before.phase,action:a,matched:pairs(a).filter(p=>key(p.attacker)===u&&key(p.target)===target),exactPrintedPair:exactPrinted(a)});
  }
  if(after.lastShot&&(after.lastShot.sequence??0)!==(before.lastShot?.sequence??0)&&before.pending?.type==='shot'&&before.pending.player===seat&&matched(before.pending)){
   combat.resolved++;
   const allMatched=pairs(before.pending).every(p=>key(p.attacker)===u&&key(p.target)===target),
    targetIdsExact=(after.lastShot.declarations??[]).every(d=>key(d.targetId)===target),exact=allMatched&&targetIdsExact&&!!after.lastShot.dicePools?.length,
    pools=after.lastShot.dicePools??[],hits=exact?pools.reduce((n,p)=>n+p.hits,0):null,wounds=exact?pools.reduce((n,p)=>n+p.wounds,0):null,
    losses=exact?pools.flatMap(p=>p.damage).filter(d=>key(d.id)===target).reduce((n,d)=>n+d.lost,0):null;
   if(hits!==null)combat.attributedHits+=hits;if(wounds!==null)combat.attributedWounds+=wounds;if(losses!==null)combat.attributedLosses+=losses;
   combatEvents.push({type:'matched-attack-resolved',version:ev.version,round:before.round,phase:before.phase,pending:before.pending,poolAttribution:exact?'exact-all-matched':'mixed/unresolved',
    hits,wounds,losses,exactPrintedPair:exactPrinted(before.pending),rawLastShot:after.lastShot});
  }
  const c=after.charges?.[u],prior=before.charges?.[u],relevant=!!target&&!!c&&chargeTargets(c).includes(target);
  if(e.actor===seat&&'id' in a&&typeof a.id==='string'&&key(a.id)===u&&['rollCharge','rollCountercharge','chooseChargeTargets','rerollCharge'].includes(a.type)){
   if(a.type==='rollCharge'||a.type==='rollCountercharge'||chargePhase!==c?.phase){chargeStart=positions(before);chargePhase=c?.phase;}
   if(relevant){if(a.type==='rollCharge'||a.type==='rollCountercharge')combat.charges++;combatEvents.push({type:'matched-charge-state',version:ev.version,round:before.round,action:a,charge:c,positions:positions(after)});}
  }
  if(relevant&&c.successful&&!prior?.successful){
   const start=chargeStart??positions(before),end=positions(after),displacement=Object.entries(end).filter(([id])=>!!start[id]).map(([id,to])=>({id,from:start[id],to,distance:dist(start[id],to)}));
   combat.successfulCharges++;combatEvents.push({type:'actual-successful-matched-charge-movement',version:ev.version,round:before.round,action:a,charge:c,chargeStartRecorded:!!chargeStart,displacement});
  }
  if(relevant&&c.failed&&!prior?.failed)combatEvents.push({type:'actual-failed-matched-charge',version:ev.version,round:before.round,action:a,charge:c});
  if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
   if(before.active===seat){ownWindows++;windows.push({type:'own-turn-end',number:ownWindows,metrics:actualMetrics(after,sel,sourceHolders,combat)});}
   else{opponentWindows++;windows.push({type:'opponent-turn-end',number:opponentWindows,metrics:actualMetrics(after,sel,sourceHolders,combat)});}
  }
 }
 const end=sim.snapshot(),endpoint=end.finished?'terminal':opponentWindows===2?'two-opponent-turn-ends':null;
 windows.push({type:'endpoint',metrics:actualMetrics(end,sel,sourceHolders,combat)});
 const resultOutcome=outcome(origin,end,seat);
 if(!endpoint||endpoint!==b.endpoint||opponentWindows!==b.opponentWindows||ownWindows!==b.ownWindows||
 canonicalJson(windows)!==canonicalJson(b.windows)||canonicalJson(combatEvents)!==canonicalJson(b.combatEvents)||
 canonicalJson(resultOutcome)!==canonicalJson(b.outcome))throw Error('actual endpoint/metric/combat evidence mismatch');
 const tape=sim.tape(),tapeEntries=tape.entries.slice(-b.steps.length);
 if(canonicalJson(tapeEntries)!==canonicalJson(b.steps))throw Error('exact branch tape differs');
 return {seed:b.seed,actionId:b.actionId,status:'complete' as const,exact:true,endpoint,opponentWindows,ownWindows,outcome:resultOutcome,tapeSha256:contentHash(tape),
  windows,combatEvents:normalizeActualCombatEvents(combatEvents,seat,u,target??null),rawCombatEvents:combatEvents,replayedCommands:b.commands};
}
