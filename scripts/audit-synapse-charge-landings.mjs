import { readFileSync,writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { chargeFor, chargeTargetUnits, inMeleeRange, unitInSynapseRange } from '@techlab/protocol';
import { candidates, decisionHistory, effectiveControl, playerView } from '../apps/server/ai-policy.ts';
import { activeTacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { applyAction, MatchError } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';
const [file, source, output] = process.argv.slice(2);
const replay=JSON.parse(zstdDecompressSync(readFileSync(file)));
const es=replay.events.filter(e=>!e.voided);
const unit=id=>id?.split('-').slice(0,2).join('-');
const recorded=es.find((e,i)=>i>0 && e.version>(replay.forkedAt??0) && e.after.phase===3 && e.label.startsWith('Чардж · ') &&
  !chargeFor(es[i-1].after,source) && chargeFor(e.after,source)?.moved===false);
if(!recorded)throw Error('No recorded open declaration');
const i=es.indexOf(recorded), history=es.slice(0,i), start=history.at(-1).after;
const actor=start.active,at=history.at(-1).version, data=chargeFor(recorded.after,source), id=unit(source);
const targets=chargeTargetUnits(data), roster=start.models.filter(m=>m.owner===actor&&unit(m.id)===id&&m.position&&m.wounds>0);
const profile={...activeTacticalPolicy,exactPrimaryMovement:false,objectiveHoldReply:false};
const declared={type:'rollCharge',id:roster[0].id,targets};
const tryAction=(s,l,act,fixed=[])=>{
 try{return withRecordedMatchRandom([...fixed],()=>applyAction(s,l,actor,act,[start.layout],start.missions.pack),true).state;}
 catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;return null;}
};
const full=tryAction(start,history,declared,data.dice);
if(!full||chargeFor(full,source)?.moved!==false||full.pending||start.pending)throw Error('Recorded charge cannot be reconstructed');
const opening=history.find(e=>e.after.round===start.round&&e.after.active===actor&&e.after.phase===0)?.after??start;
const trailFor=after=>[...history,{...recorded,after}];
function options(after){
 const view=playerView(after,actor),trail=trailFor(after);
 return candidates({state:view,actor,turnStart:playerView(opening,actor),...decisionHistory(trail,view,actor),
  layouts:[start.layout],missions:start.missions.pack,tacticalPolicy:profile,automaticMissionScoring:true,
  autoFinish:true,movementSearch:'rollout',profile:'territory'});
}
function inspect(decision,profileRaw){
 if(decision?.action.type!=='reformUnit'||unit(decision.action.id)!==id)return;
 const after=tryAction(full,trailFor(full),decision.action);
 if(!after||!chargeFor(after,source)?.successful||after.pending)return;
 const own=after.models.filter(m=>unit(m.id)===id&&m.position&&m.wounds>0);
 const rival=after.models.filter(m=>targets.includes(unit(m.id))&&m.position&&m.wounds>0);
 return {decision,profileRaw,controllers:effectiveControl(after).map(g=>g.controller),
   fighters:own.filter(m=>inMeleeRange(m,rival)).map(m=>m.id).sort(), synapse:unitInSynapseRange(after,actor,id)};
}
const max=data.dice[0]+data.dice[1],all=options(full), baseline=inspect(all[0],max);
if(!baseline)throw Error('Recorded high roll has no ordinary deterministic baseline landing');
const checked=new Map();
const add=(decisions,sum)=>{
 for(const decision of decisions.slice(0,7)){
  const k=JSON.stringify(decision.action);if(checked.has(k))continue;
  const d=inspect(decision,sum);if(d)checked.set(k,d);
 }
};
add(all,max);
for(const n of [...new Set([max-1,max-2,max-3,4])].filter(n=>n>=2&&n<max)){
 const r=tryAction(start,history,declared,[Math.floor(n/2),Math.ceil(n/2)]);
 if(chargeFor(r??start,source)?.moved===false&&!r.pending)add(options(r),n);
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const alternatives=[...checked.values()];
const chosen=!baseline.synapse&&alternatives.find(d=>d.synapse&&same(d.controllers,baseline.controllers)&&same(d.fighters,baseline.fighters));
console.log(JSON.stringify({path:file.split('/').slice(-2).join('/'),at,recorded:recorded.version,actor,id,
 targets,roll:data.dice,beforeSynapse:unitInSynapseRange(start,actor,id),baseline,alternatives,
 chosen:chosen??null,scope:'Recorded legal raw Charge reproduced; alternate drafts tested against the actual roll. Direct fighters and immediate controllers must match, no projected melee result.'},null,2));
if (chosen && output) {
 const opening={action:declared,reason:'То же объявление чарджа и те же исходные кубы'};
 const spec={version:at,actor,best:{eight:{decision:opening,openingDice:data.dice}},
  primaryReference:{all:{decision:opening,openingDice:data.dice,followCharge:chosen.decision.action}}};
 writeFileSync(output,JSON.stringify(spec,null,2)+'\n');
}
