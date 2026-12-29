/** Prospective disclosed-only contrast curriculum: 24 exact parents on eight scenario-disjoint new keys.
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
const out=opt('--out')??'.practice-artifacts/contrast-curriculum-v1',games=args.includes('--games'),preflight=args.includes('--preflight');
if(games===preflight)throw Error('choose exactly --preflight or --games');
const pinned=opt('--commit');if(!pinned)throw Error('explicit runtime commit required');
const commit=execFileSync('git',['rev-parse',pinned],{encoding:'utf8'}).trim();execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const shaFile=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const existingPath='.practice-artifacts/diversity-v4/preflight.json';
if(await shaFile(existingPath)!=='14e1a175e5f3807be95b75f8afcc086fc672eefd9b6e13eac26aa572266cecfb')throw Error('existing roster preflight changed');
const existing=await read(existingPath),base=await loadPracticeScenario(),catalogueManifest=await read('data/gdc-11th/manifest.json');
const forbiddenFile=opt('--forbidden-keys'),forbiddenSha=opt('--forbidden-sha');
if(!forbiddenFile||!forbiddenSha)throw Error('explicit metadata-only union of all prior training/design/closed/pilot/fresh reservation keys required');
if(await shaFile(forbiddenFile)!==forbiddenSha)throw Error('reserved hash metadata changed');
const metadata=await read(forbiddenFile);
// This file contains only opaque hashes, no evaluation scenario contents.
const forbiddenKeys=new Set<string>();
function collect(v:any){if(typeof v==='string'&&/^[0-9a-f]{64}$/.test(v))forbiddenKeys.add(v);else if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==='object')Object.values(v).forEach(collect);}
collect(metadata);
if(forbiddenKeys.size<30)throw Error('missing reserved scenario keys');
const newDefinitions=[
 {file:'necrons',faction:'Necrons',detachment:'Annihilation Legion',disposition:'Purge the Foe',units:['Overlord','Canoptek Doomstalker','Skorpekh Lord','Hexmark Destroyer','Hexmark Destroyer'],id:'movement-confirmation-v1-tyr-necron-destroyers'},
 {file:'space_marines',faction:'Adeptus Astartes',detachment:'Ironclad Champions',disposition:'Priority Assets',units:['Captain in Terminator Armour','Ballistus Dreadnought','Gladiator Lancer','Judiciar'],id:'movement-confirmation-v1-ec-sm-armour-variant'},
] as const;
await mkdir(out,{recursive:true});
const write=async(name:string,v:unknown)=>writeFile(join(out,name),canonicalJson(v)+'\n',{flag:'wx'});
const sourceFiles=['scripts/practice/contrast-curriculum-parents.ts','apps/server/practice/action-policy.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','apps/server/practice/candidates.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/runner.ts','apps/server/practice/learning.ts','apps/server/practice/intent-model.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/command-step.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/mission-options.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...newDefinitions.map(d=>'data/gdc-11th/'+catalogueManifest.commit+'/'+d.file+'.json')];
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
// Prospective keys chosen from the two other legal layouts of each
// previously disclosed exact roster/primary pairing. Their assignment to
// train or held is fixed before metadata union and preflight; collision
// means exclusion, no adaptive layout replacement.
const newLayouts=[
 ['armageddon-v1.3-p22','armageddon-v1.4-p23'],
 ['armageddon-v1.3-p13','armageddon-v1.4-p14'],
 ['armageddon-v1.4-p12','armageddon-v1.4-p14'],
 ['armageddon-v1.3-p21','armageddon-v1.4-p23'],
] as const;
const expectedKeys=[
 ['bf903ce4d0459f17bfb03694fdf2e6d065a6d4fa8ad47f1e348fc50908cf5ea5','eb9245fecd4c3ab873e031489c41c500d248aa9eb72e7982fe11638b0c9b559a'],
 ['f3e019f975ffccac83b183a85e3c9b15085c70faffa21c006a798cf14e185ba8','16dc6b0895105e3f04b30cb2ef21f080d03d3f3e850f8a52b508617e7de66de5'],
 ['4b0575af418de7aa43b7ba26833ce155db9c2230cf1d03472636bde9c5ce0d5d','8e04e5a5786e12405c24c16863b389b462e139e670f173ad328c9ac474fec9ad'],
 ['dfb9f9189db009dc98f5a95a701545e9618711e00ae7b2a4bc1b4f47a4c51ad7','c4810413e37f214642a530accb1eb4081a6fec90a90bd7d5fec1465780e4039a'],
] as const;
const scenarioRows:any[]=[],accepted:PracticeScenario[]=[];
if(scenarios.length!==4)exclusions.push({reason:'require all four exact base rosters'});
for(const splitIndex of [0,1] as const)for(const [index,scenario] of scenarios.entries()){
 const layouts=base.layouts.filter(l=>l.id===newLayouts[index][splitIndex]);
 const variant:PracticeScenario={...scenario,id:'contrast-curriculum-v1-'+(splitIndex===0?'train':'held')+'-'+index,layouts,config:{...scenario.config,layouts}};
 const coverage=candidateCoverage({1:variant.seats[1].roster,2:variant.seats[2].roster},{1:[variant.seats[1].detachment],2:[variant.seats[2].detachment]});
 if(!coverage.supported){exclusions.push({id:variant.id,reason:coverage.issues.join('; ')});continue;}
 const key=evaluationScenarioKey(describeEvaluationScenario(variant,1));
 if(key!==expectedKeys[index][splitIndex]||forbiddenKeys.has(key)){exclusions.push({id:variant.id,reason:'changed or forbidden scenario-key',scenarioKey:key});continue;}
 if(!priorPlan.scenarioRows.some((s:any)=>s.id===scenario.id&&canonicalJson(s.rosterHashes)===canonicalJson([contentHash(variant.seats[1].roster),contentHash(variant.seats[2].roster)]))){exclusions.push({id:variant.id,reason:'base roster content differs'});continue;}
 if(scenarioRows.some(s=>s.scenarioKey===key)){exclusions.push({id:variant.id,reason:'duplicate new key'});continue;}
 accepted.push(variant);scenarioRows.push({id:variant.id,baseScenarioId:scenario.id,split:splitIndex===0?'train':'validation',rosters:variant.seats,
  rosterHashes:[contentHash(variant.seats[1].roster),contentHash(variant.seats[2].roster)],layout:variant.layouts[0].id,layoutHash:contentHash(variant.layouts),missionPackHash:contentHash(variant.missionPack),rulesVersion:variant.config.rulesVersion,scenarioKey:key,coverage});
}
if(accepted.length!==8||exclusions.length){
 if(preflight)await write('excluded-preflight.json',{commit,sourceHashes:fingerprint,rosterEvidence,exclusions,scenarioRows});throw Error('all eight fixed scenarios required; no replacement: '+JSON.stringify(exclusions));
}
const styles:readonly (readonly [StrategyStyle,StrategyStyle])[]=[
 ['balanced','aggressive'],['shooting','missions'],['defensive','assault'],
 ['missions','balanced'],['aggressive','shooting'],['assault','defensive'],
 ['balanced','missions'],['shooting','assault'],['defensive','aggressive'],
 ['assault','balanced'],['missions','shooting'],['aggressive','defensive'],
];
const swapTable=[[false,true,false],[true,false,true],[false,true,false],[true,false,true]];
const actorTable=[[1,1,2],[2,1,1],[2,2,1],[1,2,2]];
const seeds=[1930003,1930031,1930061,1930093,1930121,1930151,1930183,1930211,1930241,1930273,1930301,1930331,1930363,1930391,1930421,1930453,1930481,1930511,1930543,1930571,1930601,1930633,1930661,1930691];
const assignments=Array.from({length:24},(_,i)=>{
 const held=i>=12,within=i%12,index=Math.floor(within/3),slot=within%3,scenario=(held?4:0)+index;
 const swap=held?!swapTable[index][slot]:swapTable[index][slot],a=actorTable[index][slot],actor=(held?3-a:a) as Seat;
 const pair=styles[within],style1=held?pair[1]:pair[0],style2=held?pair[0]:pair[1];
 const family=(index+slot)%2===0?'attack-staging':'mission-staging';
 return {parentGameId:'contrast-curriculum-v1-parent-'+i,scenarioId:accepted[scenario].id,scenario,swap,seed:seeds[i],split:held?'validation':'train',actor,style1,style2,style:'legacy',family} as const;
});
const split=createPracticeSplitManifest(assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split} satisfies PracticeParentAssignment)));
if(new Set(assignments.filter(a=>a.split==='train').map(a=>a.scenarioId)).size!==4||new Set(assignments.filter(a=>a.split==='validation').map(a=>a.scenarioId)).size!==4||
 assignments.some(a=>assignments.some(b=>b.scenarioId===a.scenarioId&&b.split!==a.split)))throw Error('scenario-disjoint split failure');
const plan={version:'contrast-curriculum-v1',runtimeCommit:commit,purpose:'prospective disclosed-only contrast curriculum; split disjoint by complete scenario key; no fit or independent admission',sourceHashes:fingerprint,
 existingPreflightSha:await shaFile(existingPath),priorTrainingPlanSha:contentHash(priorPlan),forbiddenMetadataSha:forbiddenSha,scenarioRows,rosterEvidence,exclusions,assignments,splitSha:split.sha256,budgetMs:600,maxCommands:700,maxGameMs:180000,plannerSeed:0x50524143,preflightSeed:1930001,
 comparison:{seeds:[1939003,1939033],maxAlternatives:2,slotsPerParent:1,familyQuotas:{train:{'attack-staging':6,'mission-staging':6},validation:{'attack-staging':6,'mission-staging':6}},maxBranches:96,
 endpoint:'second actual opponent turn-end/scoring window after original action or real terminal; same comparator type across both arms and seeds, exact replay, all incomplete excluded',
 rule:'Selector to be independently frozen before any source outcomes/labels. Fixed parent assigned actor and family, no substitutions or retries; actual legal reform vs distinct competing legal same-unit endpoint, not pass. Require contrast of target-specific intent evidence or mission-control intent, not merely movement gap. Exact source masks/parent/prefix, current and conditional target/weapon IDs, actual attack/charge and OC/control and VP/terminal as separate evidence. No outcomes for selecting or revising parents.'}};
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
