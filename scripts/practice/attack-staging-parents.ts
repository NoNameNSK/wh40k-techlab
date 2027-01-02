/** Prospective disclosed training-side competing movement endpoint parents.
 * --preflight only seals all parent assignments; --games must follow
 * explicit authorization and matching source fingerprint. No closed scores. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {prepareRoster,enrichRegisteredRoster} from '../../apps/server/roster.ts';
import {detachmentSelection} from '../../apps/server/army-reference.ts';
import {loadPracticeScenario,bootstrapPractice,type ScenarioArmy,type PracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {candidateCoverage,decisionOwners} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction,type PracticePolicyOptions} from '../../apps/server/practice/policy.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,canonicalJson,replayTape} from '../../apps/server/practice/simulator.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,type PracticeParentAssignment} from '../../apps/server/practice/learning.ts';
import {describeEvaluationScenario} from '../../apps/server/practice/evaluation-runner.ts';
import {evaluationScenarioKey} from '../../apps/server/practice/evaluation.ts';
import {matchesMissionPair,type Seat} from '@techlab/protocol';
import type {StrategyStyle} from '../../apps/server/practice/strategy.ts';

const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const out=opt('--out')??'.practice-artifacts/attack-staging-parents-v1',games=args.includes('--games'),preflight=args.includes('--preflight');
if(games===preflight)throw Error('choose exactly --preflight or --games');
const pinned=opt('--commit');if(!pinned)throw Error('explicit runtime commit required');
const commit=execFileSync('git',['rev-parse',pinned],{encoding:'utf8'}).trim();execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const shaFile=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const existingPath='.practice-artifacts/diversity-v4/preflight.json';
if(await shaFile(existingPath)!=='14e1a175e5f3807be95b75f8afcc086fc672eefd9b6e13eac26aa572266cecfb')throw Error('existing roster preflight changed');
const existing=await read(existingPath),base=await loadPracticeScenario(),catalogueManifest=await read('data/gdc-11th/manifest.json');
const forbiddenFile='.practice-artifacts/reserved-scenario-keys-only-v3.json';
const forbiddenSha='763321aceba6fa7884c802af43236380f9f0d0aeb72be9211f57306b7cd0d5f1';
if(await shaFile(forbiddenFile)!==forbiddenSha)throw Error('reserved hash metadata changed');
const metadata=await read(forbiddenFile);
// This file contains only opaque hashes, no evaluation scenario contents.
const forbiddenKeys=new Set<string>();
function collect(v:any){if(typeof v==='string'&&/^[0-9a-f]{64}$/.test(v))forbiddenKeys.add(v);else if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==='object')Object.values(v).forEach(collect);}
collect(metadata);
if(forbiddenKeys.size<26)throw Error('missing reserved scenario keys');
const newDefinitions=[
 {file:'necrons',faction:'Necrons',detachment:'Annihilation Legion',disposition:'Purge the Foe',units:['Overlord','Canoptek Doomstalker','Skorpekh Lord','Hexmark Destroyer','Hexmark Destroyer'],id:'movement-confirmation-v1-tyr-necron-destroyers'},
 {file:'space_marines',faction:'Adeptus Astartes',detachment:'Ironclad Champions',disposition:'Priority Assets',units:['Captain in Terminator Armour','Ballistus Dreadnought','Gladiator Lancer','Judiciar'],id:'movement-confirmation-v1-ec-sm-armour-variant'},
] as const;
await mkdir(out,{recursive:true});
const write=async(name:string,v:unknown)=>writeFile(join(out,name),canonicalJson(v)+'\n',{flag:'wx'});
const sourceFiles=['scripts/practice/attack-staging-parents.ts','apps/server/practice/action-policy.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/runner.ts','apps/server/practice/learning.ts','apps/server/practice/intent-model.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/command-step.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/mission-options.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...newDefinitions.map(d=>'data/gdc-11th/'+catalogueManifest.commit+'/'+d.file+'.json')];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async p=>[p,await shaFile(p)])));
const fingerprint=await sourceHashes();
const rosterEvidence:any[]=[],exclusions:any[]=[],scenarios:PracticeScenario[]=[];
async function importExact(d:typeof newDefinitions[number]):Promise<ScenarioArmy>{
 const data=await read('data/gdc-11th/'+catalogueManifest.commit+'/'+d.file+'.json');
 const detachment=data.detachments.find((x:any)=>x.name.en===d.detachment);
 if(!detachment||detachment.forceDisposition?.name.en!==d.disposition)throw Error('detachment/disposition mismatch');
 const cards=[],expected:any[]=[];
 for(const name of d.units){
   const c=data.datasheets.find((x:any)=>x.name.en===name);
   if(!c)throw Error('missing card '+name);
   const points=Number(c.points.find((p:any)=>p.models==='1'&&!p.keyword&&!p.faction&&!p.detachment)?.cost);
   if(!Number.isFinite(points))throw Error('missing 1-model points '+name);
   const defaults=c.wargearOptions.find((w:any)=>w.instruction.en==='Default Wargear')?.options.map((o:any)=>o.name.en);
   if(!defaults?.length)throw Error('no exact default kit '+name);
   const profiles=[...c.rangedWeapons.flatMap((g:any)=>g.profiles),...c.meleeWeapons.flatMap((g:any)=>g.profiles)];
   const weapons=defaults.flatMap((w:string)=>{
     if(profiles.filter(p=>p.name.en===w).length===1)return [w];
     const modes=profiles.filter(p=>p.name.en.startsWith(w+' – ')).map(p=>p.name.en);
     if(!modes.length)throw Error('unresolved default profile '+name+' / '+w);
     return modes;
   });
   const [parsed]=await prepareRoster({armyData:{card:{name,factionKeywords:[d.faction],points,
     models:{models:{0:{name,number:1,weapons:weapons.map((name:string)=>({name,number:1}))}}}}}});
   if(!parsed||parsed.points!==points||parsed.models.length!==1||parsed.models[0].count!==1||parsed.models[0].unresolvedWeapons?.length||
      weapons.some((w:string)=>!parsed.models[0].weapons?.some(p=>p.name===w)))throw Error('exact model/profile import mismatch '+name+' '+JSON.stringify(parsed?.models[0]?.unresolvedWeapons));
   cards.push(parsed);expected.push({name,points,defaultPhysical:defaults,weapons,cardId:c.id});
 }
 const roster=await enrichRegisteredRoster(cards);
 for(const [i,g] of roster.entries()){
   const x=expected[i];
   if(g.points!==x.points||g.models.length!==1||g.models[0].count!==1||g.models[0].unresolvedWeapons?.length||
      x.weapons.some((w:string)=>!g.models[0].weapons?.some(p=>p.name===w))||g.models[0].weapons?.some(p=>!x.weapons.includes(p.name)))throw Error('registration changed kit '+g.name);
 }
 const check=await detachmentSelection(roster,[d.detachment],d.faction);if(!check.ready)throw Error('detachment registration failed');
 rosterEvidence.push({id:d.id,faction:d.faction,detachment:d.detachment,disposition:d.disposition,detachmentPoints:detachment.detachmentPoints,rosterSha:contentHash(roster),points:expected.reduce((n,x)=>n+x.points,0),expected});
 return {roster,faction:d.faction,detachment:d.detachment,disposition:d.disposition};
}
for(const s of existing.scenarios){
 const layouts=base.layouts.filter(l=>l.id===s.layout);
 if(contentHash(layouts)!==s.layoutHash||contentHash(base.missionPack)!==s.missionPackHash||contentHash(s.rosters[1].roster)!==s.rosterHashes[0]||contentHash(s.rosters[2].roster)!==s.rosterHashes[1])throw Error('existing scenario source mismatch');
 scenarios.push({id:s.id,seats:s.rosters,layouts,missionPack:base.missionPack,config:{...base.config,layouts}});
}
for(const [i,d] of newDefinitions.entries()){
 try{
   const one=base.seats[i===0?1:2],two=await importExact(d);
   const pair=[base.missionPack.primary[one.disposition][two.disposition],base.missionPack.primary[two.disposition][one.disposition]] as [string,string];
   const eligible=base.layouts.filter(l=>!!l.missionPair&&matchesMissionPair(l.missionPair,pair));
   // Select first eligible layout other than existing disclosed layouts; no
   // reserved-key outcome-based replacement. A collision excludes variant.
   const layout=eligible.find(l=>!scenarios.some(s=>s.layouts[0].id===l.id));
   if(!layout)throw Error('no distinct legal layout for source mission pair');
   const layouts=[layout];
   scenarios.push({id:d.id,seats:{1:one,2:two},layouts,missionPack:base.missionPack,config:{...base.config,layouts}});
 }catch(error){exclusions.push({id:d.id,reason:String(error)});}
}
const priorPlan=await read('.practice-artifacts/movement-confirmation-v1-run/plan.json');
if(contentHash(priorPlan)!=='5f4eacd1016c2f09722e7fe30c5fe8baf455e2bf386f94aa3cd43818222e6ba0')throw Error('prior scenario source mismatch');
const scenarioRows:any[]=[],accepted:PracticeScenario[]=[];
for(const scenario of scenarios){
 const coverage=candidateCoverage({1:scenario.seats[1].roster,2:scenario.seats[2].roster},{1:[scenario.seats[1].detachment],2:[scenario.seats[2].detachment]});
 if(!coverage.supported){exclusions.push({id:scenario.id,reason:coverage.issues.join('; ')});continue;}
 const key=evaluationScenarioKey(describeEvaluationScenario(scenario,1));
 if(!priorPlan.scenarioRows.some((s:any)=>s.id===scenario.id&&s.scenarioKey===key)){exclusions.push({id:scenario.id,reason:'not exact prior disclosed scenario identity'});continue;}
 if(forbiddenKeys.has(key)){exclusions.push({id:scenario.id,reason:'reserved independent scenario-key collision',scenarioKey:key});continue;}
 if(scenarioRows.some(s=>s.scenarioKey===key)){exclusions.push({id:scenario.id,reason:'duplicate training scenario key'});continue;}
 accepted.push(scenario);
 scenarioRows.push({id:scenario.id,rosters:scenario.seats,rosterHashes:[contentHash(scenario.seats[1].roster),contentHash(scenario.seats[2].roster)],layout:scenario.layouts[0].id,layoutHash:contentHash(scenario.layouts),
  missionPackHash:contentHash(scenario.missionPack),rulesVersion:scenario.config.rulesVersion,scenarioKey:key,coverage});
}
if(accepted.length!==4||exclusions.length){
 if(preflight)await write('excluded-preflight.json',{commit,sourceHashes:fingerprint,rosterEvidence,exclusions,scenarioRows});
 throw Error('all four scenarios must pass; no silent replacement: '+JSON.stringify(exclusions));
}
// Four matchups, two parents per split each, mirrored faction/seat styles.
const styles:readonly (readonly [StrategyStyle,StrategyStyle])[]=[
 ['balanced','aggressive'],['shooting','missions'],['defensive','assault'],['missions','balanced'],
 ['aggressive','shooting'],['assault','defensive'],['balanced','missions'],['shooting','assault'],
];
const seeds=[1820013,1820037,1820071,1820093,1820119,1820147,1820171,1820199,1820223,1820249,1820271,1820297,1820319,1820343,1820371,1820393];
const assignments=Array.from({length:16},(_,i)=>{
 const within=i%8,scenario=Math.floor(within/2),slot=within%2,swap=i>=8;
 const style=styles[within],style1=swap?style[1]:style[0],style2=swap?style[0]:style[1],actor=(swap?(slot===0?2:1):(slot===0?1:2)) as Seat;
 const family=(scenario+slot)%2===0?'attack-staging':'mission-staging';
 return {parentGameId:'attack-staging-v1-parent-'+i,scenarioId:accepted[scenario].id,scenario,swap,seed:seeds[i],split:swap?'validation':'train',actor,style1,style2,style:'legacy',family} as const;
});
const split=createPracticeSplitManifest(assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split} satisfies PracticeParentAssignment)));
const plan={version:'attack-staging-parents-v1',runtimeCommit:commit,purpose:'prospective training-side competing legal reform endpoints; no fit or admission',sourceHashes:fingerprint,
 existingPreflightSha:await shaFile(existingPath),priorTrainingPlanSha:contentHash(priorPlan),reservedMetadataSha:forbiddenSha,scenarioRows,rosterEvidence,exclusions,assignments,splitSha:split.sha256,budgetMs:600,maxCommands:700,maxGameMs:180000,plannerSeed:0x50524143,preflightSeed:1820001,
 comparison:{seeds:[1824003,1824033],maxAlternatives:2,slotsPerParent:1,familyQuotas:{train:{'attack-staging':4,'mission-staging':4},validation:{'attack-staging':4,'mission-staging':4}},
 endpoint:'second opponent complete turn/scoring window after original movement or exact real terminal; same type for all branches, no partial labels',maxCommands:420,timeoutMs:180000,maxBranches:64,
 rule:'NO selection/branches until target-specific opt-in prototype and explicit authorization. Parent assessed actor and assigned family only; first 12 eligible actual normal reform movement decisions, compare actual incumbent reform to distinct same-unit authoritative legal reform destination from target-specific generator, never request/pass. For attack family require actual visible enemy target and feasible target-specific firing/charge staging progress; for mission family assigned nonhome objective with legal control/arrival staging; require spatially distinct >=1 inch endpoint and at least one viable target-specific difference, no geometry-only outcome. Choose earliest eligible sourceVersion, then predeclared prototype ranking/tie-break fixed before any outcomes; no other-family replacement or retry. Preserve actual source masked observation, turn plan, exact engine legality, source prefix hash, execution style, target/goal identity, parent split. If unavailable, omit assigned parent. No label-based decisions. Actual attack by selected unit against specific target, control/OC contribution and VP/terminal measured separately at two-window endpoint.'}};
const policies=(a:typeof assignments[number]):Record<Seat,PracticePolicyOptions>=>({1:{style:a.style1,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed},2:{style:a.style2,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed}});
if(preflight){
 const setup=[];
 for(const [i,scenario] of accepted.entries())for(const swap of [false,true]){
   try{
     const sim=await bootstrapPractice(scenario,plan.preflightSeed,swap);
     let layout=false,roll=false,deployed=false;
     for(let n=0;n<60&&!deployed;n++){
       const actors=decisionOwners(sim.observe(1),{layouts:scenario.layouts,missionPack:scenario.missionPack});
       if(!actors.length)throw Error('no setup owner');
       const seat=actors.includes(sim.snapshot().active)?sim.snapshot().active:actors[0];
       const d=await choosePracticeAction(sim.observe(seat),seat,{layouts:scenario.layouts,missionPack:scenario.missionPack,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed});
       if(!d||d.roleAllocationUsed!=='legacy')throw Error('no exact setup candidate');
       const ev=await sim.dispatch(seat,d.action);if(ev.action.type==='chooseLayout')layout=true;if(ev.action.type==='rollSides')roll=true;
       if(layout&&roll&&ev.after.models?.some(m=>m.position))deployed=true;
     }
     if(!layout||!roll||!deployed)throw Error('setup did not deploy');
     const tape=sim.tape(),exact=await replayTape(scenario.config,tape);if(!exact.ok)throw Error('exact setup replay mismatch');
     const filename='setup-'+i+'-'+(swap?'swap':'normal')+'.json';await write(filename,tape);
     setup.push({id:scenario.id,swap,steps:exact.steps,exactReplay:true,tapeSha:contentHash(tape),filename});
   }catch(error){exclusions.push({id:scenario.id,swap,reason:String(error)});}
 }
 if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift');
 if(exclusions.length){await write('excluded-preflight.json',{plan,setup,exclusions});throw Error('setup preflight excluded: '+JSON.stringify(exclusions));}
 await write('preflight.json',{plan,planSha:contentHash(plan),setup});await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),split);
 console.log(JSON.stringify({planSha:contentHash(plan),splitSha:split.sha256,scenarioRows:scenarioRows.map(s=>({id:s.id,key:s.scenarioKey,layout:s.layout,rosterHashes:s.rosterHashes})),setup,plannedGames:assignments.length}));process.exit(0);
}
const sealed=await read(join(out,'preflight.json'));
if(canonicalJson(sealed.plan)!==canonicalJson(plan)||sealed.planSha!==contentHash(plan)||sealed.setup.length!==8)throw Error('preflight mismatch');
for(const row of sealed.setup){const tape=await read(join(out,row.filename)),scenario=accepted.find(s=>s.id===row.id);if(!scenario||contentHash(tape)!==row.tapeSha||!(await replayTape(scenario.config,tape)).ok)throw Error('setup exact proof drift');}
const rows=[];
for(const a of assignments){
 const scenario=accepted[a.scenario];
 const result=await runPracticeGame(scenario,{seed:a.seed,swap:a.swap,policies:policies(a),maxGameMs:180000,maxCommands:700});
 const replay=await replayTape(scenario.config,result.tape);
 const row={assignment:a,finished:result.finished,illegal:result.illegal,failure:result.failure,commands:result.tape.entries.length,exactReplay:replay.ok,
  steps:replay.ok?replay.steps:undefined,scores:result.state.scores,metrics:result.metrics,tapeSha:contentHash(result.tape),
  fallbackCount:result.decisions.filter(d=>d.fallback).length,roleMismatch:result.decisions.filter(d=>d.roleAllocationUsed!=='legacy').length};
 await write(a.parentGameId+'.json',{row,tape:result.tape,decisions:result.decisions,replay:replay.ok?{ok:true,steps:replay.steps}:replay});
 rows.push(row);console.log(JSON.stringify(row));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during prospective parent collection');
await write('summary.json',{planSha:contentHash(plan),rows,finished:rows.filter(r=>r.finished&&r.exactReplay&&!r.illegal&&!r.roleMismatch).length,commands:rows.reduce((n,r)=>n+r.commands,0),noFit:true});
