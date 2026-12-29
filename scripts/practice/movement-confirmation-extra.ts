/** Execute only the predeclared four additional disclosed training parents.
 * No evaluation outcomes, no replacements. Preflight and game execution
 * are separate explicit actions on a pinned corrected runtime. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {prepareRoster,enrichRegisteredRoster} from '../../apps/server/roster.ts';
import {detachmentSelection} from '../../apps/server/army-reference.ts';
import {loadPracticeScenario,bootstrapPractice,type PracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {candidateCoverage,decisionOwners} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction,type PracticePolicyOptions} from '../../apps/server/practice/policy.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,canonicalJson,replayTape} from '../../apps/server/practice/simulator.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest} from '../../apps/server/practice/learning.ts';
import {describeEvaluationScenario} from '../../apps/server/practice/evaluation-runner.ts';
import {evaluationScenarioKey} from '../../apps/server/practice/evaluation.ts';
import type {Seat} from '@techlab/protocol';

const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const out=opt('--out'),pinned=opt('--commit'),reserved=opt('--reserved-keys'),reservedSha=opt('--reserved-sha'),preflight=args.includes('--preflight'),games=args.includes('--games');
if(!out||!pinned||!reserved||!reservedSha||preflight===games)throw Error('explicit --out --commit --reserved-keys --reserved-sha and exactly --preflight or --games required');
const commit=execFileSync('git',['rev-parse',pinned],{encoding:'utf8'}).trim();execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const declarationDir='.practice-artifacts/movement-confirmation-extra-v1-plan',originalDir='.practice-artifacts/movement-confirmation-v1-run';
const declared=await read(join(declarationDir,'declaration.json')),manifest=await read(join(declarationDir,'split.json')),original=await read(join(originalDir,'plan.json'));
if(contentHash(declared)!=='3c001b726913c6b60915825a3538b5995604eea4759e6224ce3f93a9439b4bb9'||
 contentHash(original)!==declared.originalPlanSha||createPracticeSplitManifest(manifest.parents).sha256!==declared.splitSha||manifest.sha256!==declared.splitSha||
 declared.assignments.length!==4||manifest.parents.some((p:any)=>p.split==='closed'))throw Error('unexpected extra parent declaration');
if(await sha(reserved)!==reservedSha)throw Error('reserved metadata-only hash mismatch');
const metadata=await read(reserved),forbidden=new Set<string>();
function collect(v:any){if(typeof v==='string'&&/^[0-9a-f]{64}$/.test(v))forbidden.add(v);else if(Array.isArray(v))v.forEach(collect);else if(v&&typeof v==='object')Object.values(v).forEach(collect);}collect(metadata);
if(forbidden.size<18)throw Error('reserved key list must cover prior independent scenarios');
const base=await loadPracticeScenario(),gdc=await read('data/gdc-11th/manifest.json');
const fields=['scripts/practice/movement-confirmation-extra.ts','apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/runner.ts','apps/server/practice/intent-model.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/learning.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/scenarios.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','apps/server/mission-options.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json','data/gdc-11th/'+gdc.commit+'/necrons.json','data/gdc-11th/'+gdc.commit+'/space_marines.json'];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(fields.map(async p=>[p,await sha(p)]))),fingerprint=await sourceHashes();
await mkdir(out,{recursive:true});
const write=(name:string,v:unknown)=>writeFile(join(out,name),canonicalJson(v)+'\n',{flag:'wx'});
const exclusions:any[]=[],scenarios:PracticeScenario[]=[],evidence:any[]=[];
for(const s of declared.scenarios){
 try{
   const catalogueFile=s.id.includes('necron')?'necrons':'space_marines';
   const catalogue=await read('data/gdc-11th/'+gdc.commit+'/'+catalogueFile+'.json');
   const rosterProof=original.rosterEvidence.find((e:any)=>e.id===s.id);
   if(!rosterProof)throw Error('missing exact original roster proof');
   const old=s.rosters[2],det=catalogue.detachments.find((d:any)=>d.name.en===old.detachment);
   if(!det||det.forceDisposition?.name.en!==old.disposition||det.detachmentPoints!==rosterProof.detachmentPoints)throw Error('detachment or disposition changed');
   const cards=[];
   for(const x of rosterProof.expected){
     const c=catalogue.datasheets.find((d:any)=>d.id===x.cardId&&d.name.en===x.name);
     const points=Number(c?.points.find((v:any)=>v.models==='1'&&!v.keyword&&!v.faction&&!v.detachment)?.cost);
     const defaults=c?.wargearOptions.find((w:any)=>w.instruction.en==='Default Wargear')?.options.map((o:any)=>o.name.en);
     if(!c||points!==x.points||canonicalJson(defaults)!==canonicalJson(x.defaultPhysical))throw Error('catalogue kit/points changed '+x.name);
     const profiles=[...c.rangedWeapons.flatMap((g:any)=>g.profiles),...c.meleeWeapons.flatMap((g:any)=>g.profiles)];
     const resolved=defaults.flatMap((w:string)=>profiles.filter(p=>p.name.en===w).length===1?[w]:profiles.filter(p=>p.name.en.startsWith(w+' – ')).map(p=>p.name.en));
     if(canonicalJson(resolved)!==canonicalJson(x.weapons))throw Error('catalogue profile changed '+x.name);
     const [parsed]=await prepareRoster({armyData:{card:{name:x.name,factionKeywords:[old.faction],points:x.points,models:{models:{0:{name:x.name,number:1,weapons:x.weapons.map((name:string)=>({name,number:1}))}}}}}});
     if(!parsed||parsed.points!==x.points||parsed.models.length!==1||parsed.models[0].count!==1||parsed.models[0].unresolvedWeapons?.length||x.weapons.some((w:string)=>!parsed.models[0].weapons?.some(p=>p.name===w)))throw Error('exact import mismatch '+x.name);
     cards.push(parsed);
   }
   const roster=await enrichRegisteredRoster(cards);
   if(contentHash(roster)!==s.rosterHashes[1]||contentHash(roster)!==rosterProof.rosterSha)throw Error('re-imported roster differs from declaration');
   const check=await detachmentSelection(roster,[old.detachment],old.faction);
   if(!check.ready)throw Error('detachment registration failed');
   const one=base.seats[catalogueFile==='necrons'?1:2];
   if(contentHash(one.roster)!==s.rosterHashes[0]||canonicalJson(one)!==canonicalJson(s.rosters[1]))throw Error('base roster changed');
   const layouts=base.layouts.filter(l=>l.id===s.layout);
   if(contentHash(layouts)!==s.layoutHash||contentHash(base.missionPack)!==s.missionPackHash||base.config.rulesVersion!==s.rulesVersion)throw Error('layout/mission/rules changed');
   const scenario:PracticeScenario={id:s.id,seats:{1:one,2:{...old,roster}},layouts,missionPack:base.missionPack,config:{...base.config,layouts}};
   const coverage=candidateCoverage({1:one.roster,2:roster},{1:[one.detachment],2:[old.detachment]});
   if(!coverage.supported)throw Error(coverage.issues.join(';'));
   const key=evaluationScenarioKey(describeEvaluationScenario(scenario,1));
   if(key!==s.scenarioKey||forbidden.has(key))throw Error('scenario key changed or reserved');
   scenarios.push(scenario);evidence.push({id:s.id,scenarioKey:key,rosters:scenario.seats,rosterHashes:s.rosterHashes,layout:s.layout,layoutHash:s.layoutHash,missionPackHash:s.missionPackHash,rulesVersion:s.rulesVersion,coverage,points:rosterProof.points});
 }catch(error){exclusions.push({id:s.id,reason:String(error)});}
}
if(exclusions.length||scenarios.length!==2){
 if(preflight)await write('excluded-preflight.json',{declaredSha:contentHash(declared),commit,fingerprint,evidence,exclusions});
 throw Error('extra preflight excluded; no replacement: '+JSON.stringify(exclusions));
}
const plan={version:'movement-confirmation-extra-v1-execution',declarationSha:contentHash(declared),runtimeCommit:commit,sourceHashes:fingerprint,sourceOriginalPlanSha:contentHash(original),reservedMetadataSha:reservedSha,
 scenarioRows:evidence,assignments:declared.assignments,splitSha:manifest.sha256,budgetMs:declared.budgetMs,maxCommands:declared.maxCommands,maxGameMs:declared.maxGameMs,plannerSeed:declared.plannerSeed,preflightSeed:declared.preflightSeed,comparison:declared.comparison};
const policies=(a:any):Record<Seat,PracticePolicyOptions>=>({1:{style:a.style1,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed},2:{style:a.style2,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed}});
if(preflight){
 const setup=[];
 for(const [index,scenario] of scenarios.entries())for(const swap of [false,true]){
   try{
     const sim=await bootstrapPractice(scenario,plan.preflightSeed,swap);let layout=false,roll=false,placement=false;
     for(let n=0;n<60&&!placement;n++){
       const owners=decisionOwners(sim.observe(1),{layouts:scenario.layouts,missionPack:scenario.missionPack});if(!owners.length)throw Error('no owner');
       const seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0];
       const d=await choosePracticeAction(sim.observe(seat),seat,{layouts:scenario.layouts,missionPack:scenario.missionPack,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed});
       if(!d||d.roleAllocationUsed!=='legacy')throw Error('no setup candidate');
       const e=await sim.dispatch(seat,d.action);if(e.action.type==='chooseLayout')layout=true;if(e.action.type==='rollSides')roll=true;
       if(layout&&roll&&e.after.models?.some(m=>m.position))placement=true;
     }
     if(!layout||!roll||!placement)throw Error('setup incomplete');
     const tape=sim.tape(),proof=await replayTape(scenario.config,tape);if(!proof.ok)throw Error('exact setup replay failed');
     const filename='setup-'+index+'-'+(swap?'swap':'normal')+'.json';await write(filename,tape);setup.push({id:scenario.id,swap,steps:proof.steps,exactReplay:true,tapeSha:contentHash(tape),filename});
   }catch(error){exclusions.push({id:scenario.id,swap,reason:String(error)});}
 }
 if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during preflight');
 if(exclusions.length){await write('excluded-preflight.json',{plan,setup,exclusions});throw Error('setup excluded');}
 await write('preflight.json',{plan,planSha:contentHash(plan),setup});await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
 console.log(JSON.stringify({planSha:contentHash(plan),splitSha:manifest.sha256,setup,plannedGames:4}));process.exit(0);
}
const sealed=await read(join(out,'preflight.json'));
if(canonicalJson(sealed.plan)!==canonicalJson(plan)||sealed.planSha!==contentHash(plan)||sealed.setup.length!==4)throw Error('sealed preflight mismatch');
for(const row of sealed.setup){const tape=await read(join(out,row.filename)),scenario=scenarios.find(s=>s.id===row.id);if(!scenario||contentHash(tape)!==row.tapeSha||!(await replayTape(scenario.config,tape)).ok)throw Error('exact setup replay mismatch');}
const rows=[];
for(const assignment of declared.assignments){
 const scenario=scenarios[assignment.scenario];
 const game=await runPracticeGame(scenario,{seed:assignment.seed,swap:assignment.swap,policies:policies(assignment),maxCommands:700,maxGameMs:180000});
 const replay=await replayTape(scenario.config,game.tape);
 const row={assignment,finished:game.finished,illegal:game.illegal,failure:game.failure,commands:game.tape.entries.length,exactReplay:replay.ok,
  steps:replay.ok?replay.steps:undefined,scores:game.state.scores,metrics:game.metrics,tapeSha:contentHash(game.tape),
  fallbackCount:game.decisions.filter(d=>d.fallback).length,roleMismatch:game.decisions.filter(d=>d.roleAllocationUsed!=='legacy').length};
 await write(assignment.parentGameId+'.json',{row,tape:game.tape,decisions:game.decisions,replay:replay.ok?{ok:true,steps:replay.steps}:replay});rows.push(row);console.log(JSON.stringify(row));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during extra parent collection');
await write('summary.json',{planSha:contentHash(plan),rows,finished:rows.filter(r=>r.finished&&r.exactReplay&&!r.illegal&&!r.roleMismatch).length,commands:rows.reduce((n,r)=>n+r.commands,0),noFit:true});
