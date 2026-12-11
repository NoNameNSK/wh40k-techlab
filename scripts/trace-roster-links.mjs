// Diagnostic only: inspect selected executed movement, then test each linked
// unit against the same targets on the resulting real board. No policy changes.
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {automaticWeaponAbilities, boardModelProfile, declareChargeIssue, eligibleChargeTargets, visibleToShooter} from '@techlab/protocol';
import {buildRosterTurnPlan, prioritizeRosterPlan, rosterPlanMissionKey, rosterPlanStage, strategicRosterKey} from '../apps/server/ai-roster-plan.ts';
import {assessOpponent} from '../apps/server/ai-opponent-understanding.ts';
import {decisionHistory,playerView,candidates,verifiedChargeRoute} from '../apps/server/ai-policy.ts';
import {understandRoster} from '../apps/server/ai-roster-understanding.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';

const unitOf=id=>id.split('-').slice(0,2).join('-');
const modelsOf=(state,key)=>(state.models??[]).filter(m=>m.wounds>0&&m.position&&unitOf(m.id)===key);
const [path,...nums]=process.argv.slice(2);
if(!path||!nums.length) throw Error('trace-roster-links.mjs <replay.json.gz> <movement event>...');
const {events}=JSON.parse(gunzipSync(readFileSync(path)));
const rows=[];
for(const n of nums.map(Number)){
 const event=events.find(x=>x.version===n);
 const before=events[n-2].after;
 const actor=event.actor;
 const ownAt=playerView(before,actor);
 const [roster,enemy]=await Promise.all([understandRoster(ownAt,actor),understandRoster(ownAt,3-actor)]);
 let previous, baselinePlan, stage, lastKey, baselineStage, baselineKey;
 for(const {after} of events.slice(0,n-1)) {
  const view=playerView(after,actor);
  const nextStage=rosterPlanStage(view,actor,!!before.missions);
  if(!nextStage) continue;
  const baseKey=rosterPlanMissionKey(view,actor);
  if(nextStage!==baselineStage||baseKey!==baselineKey) {
   baselineStage=nextStage;baselineKey=baseKey;
   baselinePlan=buildRosterTurnPlan(view,roster,baselinePlan,assessOpponent(view,actor,enemy));
  }
  const k=strategicRosterKey(view,actor);
  if(nextStage===stage&&k===lastKey) continue;
  stage=nextStage;lastKey=k;
  previous=buildRosterTurnPlan(view,roster,previous,assessOpponent(view,actor,enemy),true);
 }
 const changed=(event.after.models??[]).find(m=>m.owner===actor&&m.position&&
   JSON.stringify(m.position)!==JSON.stringify(before.models?.find(b=>b.id===m.id)?.position));
 const own=previous?.units.find(u=>changed&&u.unit===unitOf(changed.id));
 const ally=previous?.units.find(u=>u.unit===own?.partner);
 const phase=(p)=>events.slice(n-1).find(e=>e.after.active===actor&&e.after.round===before.round&&e.after.phase===p&&!e.after.pending);
 const shots=phase(2), charges=phase(3);
 const preview=(state,action)=>{
   try{return withEvaluationSeed(0,()=>applyAction(state,[],actor,action,[state.layout],state.missions?.pack)).state;}
   catch(error){if(!(error instanceof MatchError))throw error;}
 };
 const shootingTargets=(e,key)=>{
  if(!e||!key)return [];
  const {after:s}=e;
  return [...new Set((s.models??[]).filter(m=>m.owner!==actor&&m.wounds>0&&m.position).flatMap(target=>
    modelsOf(s,key).some(attacker=>(boardModelProfile(s,attacker)?.weapons??[]).some((w,weapon)=>w.range!==null&&
      (visibleToShooter(s,attacker,target)||automaticWeaponAbilities(w)?.indirectFire)&&
      preview(s,{type:'proposeShot',attacker:attacker.id,target:target.id,weapon})))?[unitOf(target.id)]:[]))];
 };
 const chargeTargets=(e,key)=>{
   if(!e||!key)return[];
   const {after:s}=e;
   const ms=modelsOf(s,key);
   if(!ms.length||declareChargeIssue(s,actor,ms))return[];
   const enemyKeys=new Set((s.models??[]).filter(m=>m.owner!==actor&&m.wounds>0&&m.position).map(m=>unitOf(m.id)));
   const rival=new Map([...enemyKeys].map(k=>[k,modelsOf(s,k)]));
   return [...eligibleChargeTargets(s,actor,ms).keys()].filter(k=>
     rival.has(k)&&verifiedChargeRoute(s,ms,[k],rival));
 };
 const turn=events.slice(n-1).filter(e=>e.after.active===actor&&e.after.round===before.round);
 const om=shootingTargets(shots,own?.unit),am=shootingTargets(shots,ally?.unit);
 const oc=chargeTargets(charges,own?.unit),ac=chargeTargets(charges,ally?.unit);
 const common=(a,b)=>a.filter(k=>b.includes(k));
 const opening=events.find(e=>e.after.round===before.round&&e.after.active===actor&&e.after.phase===0&&!e.after.preBattle)?.after??before;
 const history=events.slice(0,n-1);
 const frame={state:ownAt,turnStart:playerView(opening,actor),actor,profile:'territory',autoFinish:true,layouts:[before.layout],missions:before.missions?.pack,...decisionHistory(history,ownAt,actor)};
 const options=candidates(frame);
 const baseline=(baselinePlan?prioritizeRosterPlan(ownAt,baselinePlan,options,a=>preview(before,a)):options)
   .find(o=>preview(before,o.action));
 rows.push({event:n,actual:event.label,baselineOnSameSnapshot:baseline?.reason,unit:own,partner:ally,
   shotEvent:shots?.version,shootingTargets:[om,am],bothCanShoot:common(om,am),
   chargeEvent:charges?.version,chargeTargets:[oc,ac],bothCouldDeclareAndReachIndividually:common(oc,ac),
   cpAtShooting:shots?.after.scores?.[actor]?.cp,cpAtCharge:charges?.after.scores?.[actor]?.cp,
   actualEffects:turn.filter(e=>/Bio-stimulus|Symbiotic Targeting|Crushing Impact/.test(e.label)&&e.actor===actor&&e.after.phase!==1).map(e=>[e.version,e.label]),
   endVP:turn.at(-1)?.after.scores?.[actor],startVP:before.scores?.[actor]});
}
console.log(JSON.stringify(rows,null,2));
