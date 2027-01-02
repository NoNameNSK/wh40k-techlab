/** Source-only prefix feasibility. No continuations, labels or actual branches. */
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import * as P from '@techlab/protocol';
import type {Seat,Snapshot,Command} from '@techlab/protocol';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Tape} from '../../apps/server/practice/simulator.ts';
import {generateCandidates,decisionOwners,type Candidate} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {buildTurnPlan,buildSoftCombatIntents,type SoftCombatTarget} from '../../apps/server/practice/strategy.ts';
import {compareObservableEndpoints,missionObservation,type ContrastOptions} from './contrast-endpoint-selector-v1.ts';
import {applyAction} from '../../apps/server/match.ts';
import {withEvaluationSeed} from '../../apps/server/match-random.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
const src='.practice-artifacts/guided-contingency-source-v1',out=src+'/prefix-feasibility';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const write=(f:string,x:unknown)=>writeFile(join(out,f),canonicalJson(x)+'\n',{flag:'wx'});
const unit=(s:string)=>s.split('-').slice(0,2).join('-');
const planFile=join(src,'declaration.json'),poolFile=join(src,'pool.json'),decl=await read(planFile),pool=await read(poolFile);
const addendumPath=join(src,'actor-balance-preprefix-addendum.json'),addendum=await read(addendumPath);
if(addendum.sourceDeclarationSha!==contentHash(decl)||addendum.sourcePoolSha!==contentHash(pool)||addendum.prefixV2ScriptSha!==await sha('scripts/practice/guided-contingency-prefix-v2.ts')||addendum.episodes.length!==24||
 addendum.episodes.some((e:any,i:number)=>canonicalJson({...e,actor:decl.episodes[i].actor})!==canonicalJson(decl.episodes[i]))||addendum.episodes.filter((e:any)=>e.actor===e.first).length!==12)throw Error('actor-only addendum invalid');
if(!process.argv.includes('--source-prefix-feasibility')||pool.declarationSha!==contentHash(decl)||pool.declarationFileSha!==await sha(planFile)||pool.episodes.length!==24||decl.episodes.length!==24||decl.sourceHashes['scripts/practice/guided-contingency-prefix.ts']!==await sha('scripts/practice/guided-contingency-prefix.ts'))throw Error('explicit source-only feasibility and frozen declaration required');
for(const [file,hash] of Object.entries(decl.sourceHashes))if(await sha(file)!==hash)throw Error('source drift '+file);
const base=await loadPracticeScenario(),cfg=decl.prefixBudget;
await mkdir(out,{recursive:true});
const proofPlan={version:'guided-contingency-prefix-v1',sourceDeclarationSha:contentHash(decl),sourcePoolSha:contentHash(pool),sourcePoolFileSha:await sha(poolFile),actorAddendumSha:contentHash(addendum),actorAddendumFileSha:await sha(addendumPath),episodes:addendum.episodes,sourceHashes:{...decl.sourceHashes,'scripts/practice/guided-contingency-prefix-v2.ts':addendum.prefixV2ScriptSha},gate:decl.gate,policy:decl.prefixBudget,noContinuations:true};
await write('plan.json',proofPlan);
const normal=(s:Snapshot,actor:Seat,a:Command['action'])=>a.type==='reformUnit'&&!a.fightMove&&s.firstPlayer!==undefined&&!s.preBattle&&!s.pending&&s.phase===1&&s.active===actor&&!P.advanceFor(s,unit(a.id))&&!P.fallBackFor(s,unit(a.id));
const preview=(s:Snapshot,seat:Seat,a:Command['action'],opts:ContrastOptions)=>withEvaluationSeed(opts.plannerSeed,()=>applyAction(structuredClone(s),[],seat,a,opts.layouts,opts.missionPack).state);
const avoidsCombat=(a:Command['action'])=>!['proposeShot','rollCharge','rollManualShot','rollMeleeAttacks','rollManualMelee','declareOverwatch','resolveAttackRoll'].includes(a.type);
const policy=(opts:ContrastOptions)=>({layouts:opts.layouts,missionPack:opts.missionPack,style:opts.style,plannerSeed:opts.plannerSeed,roleAllocation:'legacy' as const,budgetMs:3000,maxSimulations:256,clock:()=>0});
function observedSign(r:any,family:ContrastOptions['family']){
 if(family==='attack-staging'){
  const a=r.attack?.actual,b=r.attack?.alternative;
  return a?.known&&b?.known&&a.lane!==b.lane?(b.lane?'positive':'negative'):null;
 }
 const [coverage,assignment]=r.mission.contrast;
 if(coverage>=-1e-12&&assignment>=-1e-12&&(coverage>1e-12||assignment>1e-12))return 'positive';
 if(coverage<=1e-12&&assignment<=1e-12&&(coverage< -1e-12||assignment < -1e-12))return 'negative';
 return null;
}
async function candidateAt(s:Snapshot,seat:Seat,original:Command['action'],opts:ContrastOptions,direction:string){
 if(original.type!=='reformUnit'||!normal(s,seat,original))return {reason:'not ordinary original'};
 const plan=buildTurnPlan(s,seat,undefined,opts.style,'legacy');let intents:ReturnType<typeof buildSoftCombatIntents>|undefined;
 const generated=generateCandidates(s,seat,{...opts,expanded:false,maxCandidates:24,maxEngineProbes:230,seed:opts.plannerSeed,combatIntents:(stop)=>intents??=buildSoftCombatIntents(s,seat,plan,stop)});
 if(!generated.some(c=>c.validation==='engine'&&contentHash(c.action)===contentHash(original)))return {reason:'original absent under target-aware production envelope'};
 const altControl=await choosePracticeAction(s,seat,{...policy(opts),combatGeneration:'target-aware-v1'});
 if(!altControl||contentHash(altControl.action)!==contentHash(original))return {reason:'target-aware unchanged heuristic does not select recorded original'};
 const candidates=generated.filter(c=>c.validation==='engine'&&c.action.type==='reformUnit'&&c.action.id===original.id&&contentHash(c.action)!==contentHash(original));
 const hints=intents?.find(i=>i.unit===unit(original.id))?.targets??[];
 const possible:any[]=[];const rejected:Record<string,number>={};
 for(const c of candidates){
  if(c.action.type!=='reformUnit')continue;
  for(const hint of opts.family==='attack-staging'?hints:[undefined]){
   const r=await compareObservableEndpoints(s,seat,original,c.action,opts,hint);
   const reject=!r.eligible?r.reason:observedSign(r,opts.family)!==direction?'preassigned direction mismatch':!(r.actualHeuristic>r.alternativeHeuristic+1e-9)?'prior does not strictly prefer original':null;
   if(reject){rejected[String(reject)]=(rejected[String(reject)]??0)+1;continue;}
   possible.push({...r,observedDirection:direction,targetAware:c.reason.startsWith('experimental target-aware '),generatorReason:c.reason});
  }
 }
 possible.sort((a,b)=>Number(b.targetAware)-Number(a.targetAware)||b.alternativeHeuristic-a.alternativeHeuristic||a.alternativeActionId.localeCompare(b.alternativeActionId)||contentHash(a.attack??null).localeCompare(contentHash(b.attack??null)));
 return possible.length?{selection:possible[0],considered:candidates.length,rejected}:{reason:'no preassigned direction eligible',considered:candidates.length,rejected};
}
const rows:any[]=[];
for(const e of addendum.episodes){
 const scenario=pool.cases.find(c=>c.id===e.scenarioId);
 if(!scenario){const row={episode:e,selected:false,reason:'fixed scenario setup excluded'};await write(e.id+'-unavailable.json',row);rows.push(row);continue;}
 const config={...base.config,layouts:base.layouts.filter(l=>l.id===scenario.layout)},opts:ContrastOptions={family:e.family,style:'balanced',plannerSeed:cfg.plannerSeed,layouts:config.layouts,missionPack:base.missionPack};
 if(contentHash(config.layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash)throw Error('runtime config drift');
 const setup=scenario.setups.find(t=>t.swap===e.swap&&t.first===e.first),tapePath=join(src,setup.filename),tape=await read(tapePath) as Tape;
 if(await sha(tapePath)!==setup.fileSha||contentHash(tape)!==setup.tapeSha)throw Error('setup tape drift');
 const sim=new PracticeSimulator(config,tape.initial);
 for(const t of tape.entries){const accepted=await sim.dispatch(t.actor,t.action,{human:true,exactRandom:t.random});if(contentHash(accepted.after)!==t.digest)throw Error('setup replay mismatch');}
 if(sim.snapshot().firstPlayer!==e.first)throw Error('first-player mismatch');
 let selected:any,windows=0,reason='prefix bound without preassigned contrast';const rejected:any[]=[],guided:any[]=[];
 for(let step=0;step<cfg.maxCommandsAfterSetup&&windows<cfg.maxNormalReformWindows&&!sim.finished&&sim.snapshot().round<=cfg.maxRound;step++){
   const owners=decisionOwners(sim.observe(1),opts);if(!owners.length){reason='no decision owner';break;}
   const seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0],s=sim.observe(seat);
   const d=await choosePracticeAction(s,seat,policy(opts));if(!d){reason='no baseline legal action';break;}
   let action=d.action;
   if(seat===e.actor&&normal(s,seat,action)){
     windows++;
     const probe=await candidateAt(s,seat,action,opts,e.direction);
     if(probe.selection){
       const r=probe.selection,prefix=sim.tape(),version=sim.version;
       const a=preview(sim.snapshot(),seat,r.actual,opts),b=preview(sim.snapshot(),seat,r.alternative,opts);
       if(contentHash(observePlayer(a,seat))!==r.actualPreviewMaskSha||contentHash(observePlayer(b,seat))!==r.alternatePreviewMaskSha){reason='authoritative one-step/mask parity failed';break;}
       const accepted=await sim.dispatch(seat,action);
       if(contentHash(sim.observe(seat))!==r.actualPreviewMaskSha){reason='actual original accepted preview mismatch';break;}
       selected={episode:e,sourceVersion:version,prefix,prefixSha:contentHash(prefix),maskedObservation:s,maskedObservationSha:contentHash(s),originalAcceptedVersion:accepted.version,originalAcceptedDigest:contentHash(accepted.after),evidence:r,actualPreviewSha:contentHash(a),alternatePreviewSha:contentHash(b),actualOriginalAccepted:true,alternatePreviewOnly:true,noContinuation:true};
       break;
     }
     rejected.push({version:sim.version,reason:probe.reason,considered:probe.considered,rejected:probe.rejected});
   }
   // Non-assessed player gets a disclosed source guide: among legal ordinary
   // movement proposals, prioritize current objective contribution/coverage,
   // not attack outcome or future VP. Always retain engine approval.
   if(seat!==e.actor&&s.firstPlayer&&!s.preBattle&&!s.pending&&s.phase===1&&s.active===seat){
     const candidates=generateCandidates(s,seat,{...opts,expanded:false,maxCandidates:24,maxEngineProbes:230,seed:opts.plannerSeed});
     const plan=buildTurnPlan(s,seat,undefined,'balanced','legacy');
     const moves=candidates.filter(c=>c.validation==='engine'&&normal(s,seat,c.action)).flatMap(c=>{
       if(c.action.type!=='reformUnit')return [];
       const next=preview(s,seat,c.action,opts),id=unit(c.action.id),m=missionObservation(s,seat,id,plan),n=missionObservation(next,seat,id,plan),diff=n.coverage-m.coverage+n.assignment-m.assignment;
       return diff>1e-9?[{action:c.action,diff,hash:contentHash(c.action)}]:[];
     }).sort((a,b)=>b.diff-a.diff||a.hash.localeCompare(b.hash));
     if(moves.length){action=moves[0].action;guided.push({version:sim.version,seat,type:action.type,reason:'positive actual mission contribution source guide',contrast:moves[0].diff});}
   }
   // No attack or charge declarations in source prefix. If baseline would
   // fight, complete the actual public phase through an engine-legal pass
   // or retain explicit unavailable source rather than synthesize a state.
   if(!avoidsCombat(action)){
     const c=generateCandidates(s,seat,{...opts,expanded:false,maxCandidates:24,maxEngineProbes:230,seed:opts.plannerSeed});
     const pass=c.find(x=>x.validation==='engine'&&['request','passFightMovement','finishReaction','skipCharge','passFight'].includes(x.action.type));
     if(!pass){reason='combat declaration required to proceed, source stopped';break;}
     action=pass.action;
   }
   try{await sim.dispatch(seat,action);}catch(error){reason='source dispatch rejected '+String(error);break;}
 }
 const prefix=sim.tape(),replay=await replayTape(config,prefix),exactReplay=replay.ok&&contentHash(replay.snapshot)===contentHash(sim.snapshot());
 if(!exactReplay)throw Error('source prefix replay mismatch '+e.id);
 // No actual attack/charge action accepted in source tapes; no continuation.
 if(prefix.entries.some(t=>!avoidsCombat(t.action)))throw Error('source combat prohibition violated');
 const row={episode:e,selected:!!selected,windows,commands:prefix.entries.length,exactReplay,reason:selected?undefined:reason,sourceTapeSha:contentHash(prefix),guidedMoves:guided.length};
 await write(e.id+'.json',{row,tape:prefix,selected,rejected,guided});rows.push(row);console.log(JSON.stringify(row));
 globalThis.gc?.();
}
const coverage=[];
for(const split of ['train','validation'])for(const family of ['attack-staging','mission-staging']){
 const found=rows.filter(r=>r.episode.split===split&&r.episode.family===family&&r.selected);
 coverage.push({split,family,selected:found.length,scenarios:new Set(found.map(r=>r.episode.scenarioId)).size,positive:found.filter(r=>r.episode.direction==='positive').length,negative:found.filter(r=>r.episode.direction==='negative').length});
}
const gate=coverage.every(c=>c.selected>=3&&c.scenarios>=2&&c.positive>=1&&c.negative>=1);
await write('summary.json',{planSha:contentHash(proofPlan),rows,coverage,potentialDirectionGate:gate,actualFutureInformativeGateNotEvaluated:true,continuationBranches:0,fit:false});
console.log(JSON.stringify({coverage,potentialDirectionGate:gate,selected:rows.filter(r=>r.selected).length,continuationBranches:0}));
