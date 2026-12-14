import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {baseDistance,declareChargeIssue,eligibleChargeTargets} from '@techlab/protocol';
import {candidates,decisionHistory,playerView,verifiedChargeRoute} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy,scoreMovement} from '../apps/server/ai-tactical-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {rawDeclarationThreshold} from './charge-declaration-audit.mjs';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,...atList]=process.argv.slice(2);
const all=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided);
const unit=id=>id.split('-').slice(0,2).join('-');
function chance(total){return Array.from({length:36},(_,i)=>2+Math.floor(i/6)+i%6).filter(n=>n>=total).length/36;}
for(const at of atList.map(Number)){
 const es=all.filter(e=>e.version<=at),s=es.at(-1).after,actor=s.active;
 if(es.at(-1).version!==at||s.pending||s.preBattle||s.phase!==1){console.log(JSON.stringify({at,unavailable:true}));continue;}
 const opening=es.find(e=>e.after.active===actor&&e.after.round===s.round&&e.after.phase===0)?.after??s;
 const view=playerView(s,actor),context={state:view,actor,turnStart:playerView(opening,actor),layouts:[s.layout],missions:s.missions.pack,
  ...decisionHistory(es,view,actor),automaticMissionScoring:true,autoFinish:true,profile:'territory',tacticalPolicy:activeTacticalPolicy};
 const options=candidates(context);
 const refine=options.slice(0,6).filter(d=>d.movement&&(d.action.type==='reformUnit'||d.action.type==='moveUnit'));
 if(refine[0]!==options[0]){console.log(JSON.stringify({at,unavailable:true,reason:'a non-movement action has priority'}));continue;}
 const details=[];
 for(const d of refine.filter(x=>x.reason?.startsWith('Подготовить чардж · ')&&x.movement.targetUnit).slice(0,2)){
  const wall=performance.now(),targetKey=d.movement.targetUnit,sourceKey=unit(d.action.id);
  const matchName=d.reason.split(' → ')[1]?.split(' · ')[0];
  let after;
  try{after=withRecordedMatchRandom([],()=>applyAction(s,es,actor,d.action,[s.layout],s.missions.pack).state,true);}
  catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;details.push({action:d.action,rejected:e.message});continue;}
  if(after.pending){details.push({action:d.action,pending:after.pending.type});continue;}
  const charge={...after,phase:3,pending:null};
  const own=charge.models.filter(m=>m.wounds>0&&m.position&&unit(m.id)===sourceKey);
  const rival=new Map();
  for(const m of charge.models.filter(m=>m.wounds>0&&m.position&&m.owner!==actor)){
   const key=unit(m.id);const group=rival.get(key)??[];group.push(m);rival.set(key,group);
  }
  const enemy=rival.get(targetKey);
  if(!own.length||!enemy?.length||enemy[0].unit!==matchName)continue;
  const nominal=Math.max(2,Math.ceil(Math.min(...own.flatMap(a=>enemy.map(b=>baseDistance(a,b))))-1-1e-7));
  const issue=declareChargeIssue(charge,actor,own);
  const started=performance.now();
  const eligible=!issue&&eligibleChargeTargets(charge,actor,own).has(targetKey);
  const declaration=eligible?rawDeclarationThreshold(charge,actor,own,targetKey):null;
  const declarationMs=performance.now()-started;
  const w=!eligible?undefined:verifiedChargeRoute(charge,own,[targetKey],rival);
  // An absent bounded proof is unknown, not a confirmed zero-probability route.
  const discount=w?Math.min(2,6*Math.max(0,chance(nominal)-w.chance)):0;
  const revised=scoreMovement(d.movement.fixed,{...d.movement.features,role:d.movement.features.role-discount},activeTacticalPolicy.movementWeights);
  details.push({action:d.action,reason:d.reason,nominal,declaration,declarationMs,witness:w?.firstLegal??null,nominalChance:chance(nominal),realChance:w?.chance??null,
    elapsedMs:performance.now()-wall,original:d.movement.score,discount,revised});
 }
 const score=d=>details.find(x=>JSON.stringify(x.action)===JSON.stringify(d.action))?.revised??d.movement.score;
 const revised=[...refine].sort((a,b)=>score(b)-score(a))[0];
 console.log(JSON.stringify({at,actor,first:options[0].action,revised:revised?.action,
   changed:JSON.stringify(revised?.action)!==JSON.stringify(options[0].action),details,
   scope:'Offline comparison of two witnessed targets; discount modifies role credit only, no default-policy rerank.'}));
}
