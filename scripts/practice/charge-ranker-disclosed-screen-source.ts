/** Source-only independent pool draft. Setup stops at verified first roll-off,
 * never an attack/game/score. No previously closed tapes/results are read. */
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import type {Seat} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../../apps/server/roster.ts';
import {detachmentSelection} from '../../apps/server/army-reference.ts';
import {loadPracticeScenario,bootstrapPractice,type PracticeScenario,type ScenarioArmy} from '../../apps/server/practice/scenarios.ts';
import {candidateCoverage,decisionOwners} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {canonicalJson,contentHash,replayTape} from '../../apps/server/practice/simulator.ts';
import {describeEvaluationScenario,openingTapeIssue} from '../../apps/server/practice/evaluation-runner.ts';
import {evaluationScenarioKey} from '../../apps/server/practice/evaluation.ts';
const baseCommit='b99de62102c602dc525cf6963c11787d0d9834ae',out='.practice-artifacts/charge-ranker-disclosed-screen-v1-source';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
await mkdir(out,{recursive:true});
const write=(f:string,v:unknown)=>writeFile(join(out,f),canonicalJson(v)+'\n',{flag:'wx'});
const rosterSources={
 tyrA:{file:'tyranids',faction:'Tyranids',units:['Hive Tyrant','Haruspex','Trygon']},
 tyrB:{file:'tyranids',faction:'Tyranids',units:['Winged Hive Tyrant','Maleceptor','Lictor']},
 ecA:{file:'emperors_children',faction:'Emperor’s Children',units:['Daemon Prince of Slaanesh','Lucius the Eternal','Lord Exultant','Lord Kakophonist']},
 necA:{file:'necrons',faction:'Necrons',units:['Skorpekh Lord','Overlord','Lokhust Destroyers','Lokhust Destroyers','Hexmark Destroyer','Canoptek Doomstalker']},
 smA:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Gravis Armour','Redemptor Dreadnought','Dreadnought','Techmarine']},
 guardA:{file:'astramilitarum',faction:'Astra Militarum',units:['Lord Solar Leontus','Armoured Sentinels','Armoured Sentinels','Scout Sentinels','Scout Sentinels','Scout Sentinels']},
 orkA:{file:'orks',faction:'Orks',units:['Warboss','Warboss on Warbike','Warboss on Warbike','Big Mek with Shokk Attack Gun','Mek']},
} as const;
type ArmyId=keyof typeof rosterSources;
type Spec=readonly [ArmyId,string,ScenarioArmy['disposition']];
const specs=[
 ['tyrA','Crusher Stampede','Purge the Foe','ecA','Frenzied Host','Reconnaissance',32],
 ['orkA','War Horde','Take and Hold','smA','Stormlance Task Force','Reconnaissance',20],
 ['necA','Annihilation Legion','Purge the Foe','tyrB','Vanguard Onslaught','Reconnaissance',31],
 ['guardA','Recon Element','Reconnaissance','orkA','Kult of Speed','Reconnaissance',46],
] as const;
const definitions=specs.map((x,i)=>({id:'charge-ranker-screen-v1-source-'+String(i+1).padStart(2,'0'),order:i+1,one:x.slice(0,3) as unknown as Spec,two:x.slice(3,6) as unknown as Spec,page:x[6],seed:1961001+i*107}));
const root='../techlab-dot/.practice-artifacts/';
const exclusionSources=[
 {path:root+'forbidden-scenario-keys-only-v4.json',sha:'8b6c4db50e2d45fc2bffbd520326d565bb6b675004473773b7f4e704156b01e0',kind:'historical-33'},
 {path:'../techlab-fresh-v5/.practice-artifacts/fresh-v5-source-draft-combined/keys-only.json',sha:'db66b0d8e91c1d550f4fcf6d86952a2c36bfe522aec3028e4eac1a0a7c6ac85c',kind:'fresh-v5-15'},
 {path:root+'contrast-curriculum-v1/plan.json',sha:'8d99a858e7a09e42f2a267458a685a25fd0431e00993a1d91d4761bfe49e5527',kind:'disclosed-curriculum-source-plan-8'},
];
const forbidden=new Set<string>();
for(const e of exclusionSources){
 if(await sha(e.path)!==e.sha)throw Error('exclusion source drift '+e.path);
 const x=await read(e.path),keys=e.kind==='disclosed-curriculum-source-plan-8'?x.scenarioRows.map((s:any)=>s.scenarioKey):x.keys;
 const n=e.kind==='historical-33'?33:e.kind==='fresh-v5-15'?15:8;
 if(keys.length!==n||new Set(keys).size!==n||keys.some((k:string)=>!/^[0-9a-f]{64}$/.test(k)))throw Error('bad exclusion metadata');
 for(const k of keys){if(forbidden.has(k))throw Error('unexpected exclusion overlap '+k);forbidden.add(k);}
}
if(forbidden.size!==56)throw Error('expected exactly 56 distinct opaque exclusions');
const additional=[{path:'../techlab-movement-screen-source/.practice-artifacts/movement-ranker-disclosed-screen-v1-source/pool.json',sha:'7b8adb7a7b7d577716accb4b444c6a36d003e5ad00194c645387c0a3de0ddd01',count:4,kind:'prior-screen-source-only'},{path:'../techlab-guided-contingency/.practice-artifacts/guided-contingency-source-v1/pool.json',sha:'d10a472407f57c876dca7e04d75942c6596d01dc53ceee6d0b9d1ff7ff3734ab',count:8,kind:'prior-guided-source-only'}];
for(const e of additional){
 if(await sha(e.path)!==e.sha)throw Error('source exclusion drift '+e.path);
 const x=await read(e.path);if(x.cases.length!==e.count)throw Error('source keys missing');
 for(const c of x.cases){if(forbidden.has(c.key)||!/^[0-9a-f]{64}$/.test(c.key))throw Error('source key overlap');forbidden.add(c.key);}
 exclusionSources.push({path:e.path,sha:e.sha,kind:e.kind});
}
if(forbidden.size!==68)throw Error('expected historical/curriculum/FreshV5/prior screen/guided 68 distinct keys');
const gate={
 terminalLegalExact:16,zeroIllegalFallbackProbeTimeOverruns:true,matchScoreMin:.5,meanVPMin:0,meanPrimaryMin:-2,meanMissionMin:-3,
 minTrueMultiTargetChargeChoices:12,minGamesTrueMultiTargetChoices:8,minFamiliesTrueMultiTargetChoices:3,minTrueChoicesPerQualifiedFamily:2,
 minActualChangedTargetDeclarations:6,minGamesChangedTargetDeclarations:4,minFamiliesChangedTargetDeclarations:3,
 minMatchedResolvedChargeDisplacement:3,minGamesMatchedResolvedChargeDisplacement:3,minFamiliesMatchedDisplacement:2,
 maxSuccessfulChargeRateDeficit:.10,maxGoalRateDeficit:.10,maxHolderRateDeficit:.10,
 familyExecution:{perFamilyMissionMeanMin:-8,perFamilyGoalDeficitMax:.20,perFamilyHolderDeficitMax:.20,
 qualifiedFamilyGoalMin:8,qualifiedFamilyHolderMin:4,minQualifiedFamiliesGoal:3,minQualifiedFamiliesHolder:2,
 insufficientEvidence:'Report exact denominators. If min true opportunity/family, realized displacement, or role/holder coverage fails, no nomination; no source/family substitution.'},
 speed:{p95Ratio:1.25,p95AllowanceMs:50},
 metrics:'On each actual charge decision, record exact public mask, source unit, distinct legal target set under shared production candidate/probe/time caps, unchanged baseline same-decision chosen action and new candidate chosen action. Count true comparison only when both legal choices are same source and charge declaration alternatives differing actual target; no charge credit on score tie alone or hypothetical selection. Actual changed-target declaration must be accepted ordinary rollCharge matching source and target. Follow exact subsequent accepted reformUnit/move in Charge phase; count successful matching displacement only if positions actually changed and living charging member reaches declared target engagement under protocol engine geometry, not dice declaration alone. Track accepted declaration vs failed roll/no displacement separately, actual melee proposeShot/attack resolution matching source and declared target, observed wounds/destroyed value, never infer damage from movement. For both modes audit turn-start roster role/assigned tasks, own goal contribution/controller at end, original holders and actual successors, settled mission VP. For changed targets log target mission relevance/plan alignment and actual denial after charge. Per family and mirrored candidate seat, all fixed assignments; no posthoc exclusions/retries, no scoring on unexecuted branches. Report prior and candidate target ordering and exact outcome, not only win/VP.'
};
const base=await loadPracticeScenario();
const manifest=await read('data/gdc-11th/manifest.json');
const catalogueDir='data/gdc-11th/'+manifest.commit;
const sourceFiles=[...new Set(['scripts/practice/charge-ranker-disclosed-screen-source.ts','apps/server/practice/scenarios.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/observation.ts','apps/server/practice/simulator.ts','apps/server/practice/intent-model.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/command-step.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...Object.values(rosterSources).map(x=>catalogueDir+'/'+x.file+'.json')])].sort();
const fingerprint=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,await sha(f)])));
const sourceHashes=await fingerprint();
const declaration={version:'charge-ranker-disclosed-screen-v1-source',baseCommit,purpose:'prospective charge-specific disclosed screen; no actual games, fit or prior independent outcomes',definitions,rosterSources,sourceHashes,exclusionSources,forbidden:[...forbidden].sort(),gate,
 methodology:'Exactly four fixed source-ordered composed new roster pairs, all with printed melee weapons; six-faction diversity, mission pairs and actual terrain layouts. Setup proofs are registration and opening only, not witnessed gameplay charge opportunities. Strict catalogue one-model point/default kit/all modes, actual footprint, legal registration; both actual first seats × both roster swaps from rolloff only, stop at first turn rolloff before gameplay. All four must pass, no substitutions. Two fixed opening seeds by declared base seed, candidate seats1/2 per first seed (second first-seat seed swaps roster sides). 16 mirrored games only after separately opt-in target-specific charge ranking candidate artifact and runtime source freeze; same actual base heuristic and fixed rules/budget/actions, no unrelated score/policy changes. Recheck exact setup tapes on final integrated source if current manual movement or oath engine/source hash drifts; mismatch blocks, never relabel or regenerate favorable setup.',
 runBudget:{budgetMs:3000,maxSimulations:256,maxCommands:600,maxGameMs:180000,plannerSeed:0x50524143,style:'balanced',baseline:'corrected actual legacy heuristic',candidate:'isolated target-specific charge ranking opt-in only; artifact not yet admitted'},
 budget:{budgetMs:3000,maxSimulations:256,maxSetupCommands:100,plannerSeed:0x50524143}};
if(process.argv.includes('--declare')){await write('declaration.json',declaration);console.log(JSON.stringify({declarationSha:contentHash(declaration),scriptSha:sourceHashes['scripts/practice/charge-ranker-disclosed-screen-source.ts'],forbidden:forbidden.size,definitions}));process.exit(0);}
if(!process.argv.includes('--setup')||contentHash(await read(join(out,'declaration.json')))!==contentHash(declaration))throw Error('missing immutable declaration');
const cache=new Map<ArmyId,Promise<{roster:ScenarioArmy['roster'];evidence:any[]}>>();
const importRoster=(id:ArmyId)=>{
 let p=cache.get(id);if(p)return p;
 p=(async()=>{
  const src=rosterSources[id],catalogue=await read(catalogueDir+'/'+src.file+'.json'),parsed=[],evidence=[];
  for(const name of src.units){
   const card=catalogue.datasheets.find((x:any)=>x.name.en===name),price=card?.points?.find((x:any)=>x.models==='1'&&!x.keyword&&!x.faction&&!x.detachment);
   if(!card||!price||!Number.isSafeInteger(Number(price.cost)))throw Error('default one-model cost absent '+name);
   const defaults=card.wargearOptions.find((w:any)=>w.instruction.en==='Default Wargear')?.options.map((o:any)=>o.name.en) as string[]|undefined;
   if(!defaults?.length)throw Error('no catalogue default '+name);
   const profiles=[...card.rangedWeapons.flatMap((g:any)=>g.profiles),...card.meleeWeapons.flatMap((g:any)=>g.profiles)];
   const names=defaults.flatMap(d=>{const exact=profiles.filter((p:any)=>p.name.en===d);const modes=profiles.filter((p:any)=>p.name.en.startsWith(d+' – '));if(exact.length===1)return[d];if(exact.length===0&&modes.length)return modes.map((p:any)=>p.name.en);throw Error('ambiguous default '+name+' / '+d);});
   const [unit]=await prepareRoster({armyData:{card:{name,factionKeywords:[src.faction],points:Number(price.cost),models:{models:{0:{name,number:1,weapons:names.map(name=>({name,number:1}))}}}}}});
   if(!unit||unit.name!==name||unit.points!==Number(price.cost)||unit.models.length!==1||unit.models[0].count!==1)throw Error('registered points/model mismatch '+name);
   parsed.push(unit);evidence.push({name,cardId:card.id,points:Number(price.cost),physical:defaults,profiles:names});
  }
  const roster=await enrichRegisteredRoster(parsed);
  for(const [i,u] of roster.entries()){
   const proof=evidence[i],m=u.models[0];
   if(u.name!==proof.name||u.points!==proof.points||u.models.length!==1||m.count!==1||m.unresolvedWeapons?.length||!m.footprint||proof.profiles.some((w:string)=>!m.weapons?.some(x=>x.name===w&&x.count===1)))throw Error('incomplete exact default model '+u.name);
   if(m.weapons?.some(w=>!proof.profiles.includes(w.name)))throw Error('unexpected extra physical kit/profile '+u.name+' '+JSON.stringify(m.weapons?.map(w=>w.name)));
   proof.registeredProfiles=m.weapons?.map(w=>({name:w.name,count:w.count}));proof.footprint=m.footprint;
  }
  return {roster,evidence};
 })();
 cache.set(id,p);return p;
};
async function army(spec:Spec){
 const [id,detachment,disposition]=spec,src=rosterSources[id],catalogue=await read(catalogueDir+'/'+src.file+'.json');
 const det=catalogue.detachments.find((x:any)=>x.name.en===detachment);
 if(!det?.forceDispositions?.some((x:any)=>x.name.en===disposition))throw Error('detachment disposition not verified '+detachment+' / '+disposition);
 const {roster,evidence}=await importRoster(id),check=await detachmentSelection(roster,[detachment],src.faction);
 if(!check.ready)throw Error('detachment registration rejected '+id+' '+JSON.stringify(check));
 return {army:{roster,faction:src.faction,detachment,disposition} as ScenarioArmy,evidence:{id,file:src.file,detachment,disposition,detachmentPoints:det.detachmentPoints,rosterHash:contentHash(roster),points:evidence.reduce((n,e)=>n+e.points,0),units:evidence}};
}
const cases:any[]=[],exclusions:any[]=[],seen=new Set<string>();
for(const d of definitions){
 console.log(JSON.stringify({start:d.id,order:d.order}));
 try {
  const [one,two]=await Promise.all([army(d.one),army(d.two)]),layout=base.layouts.find(l=>l.id.endsWith('p'+d.page));
  if(!layout)throw Error('layout absent '+d.page);
  const scenario:PracticeScenario={id:d.id,config:{...base.config,layouts:[layout]},layouts:[layout],missionPack:base.missionPack,seats:{1:one.army,2:two.army}};
  const desc=describeEvaluationScenario(scenario,d.seed),key=evaluationScenarioKey(desc);
  if(seen.has(key)||forbidden.has(key))throw Error('scenario key overlap '+key);
  const coverage=candidateCoverage({1:one.army.roster,2:two.army.roster},{1:[one.army.detachment],2:[two.army.detachment]});
  if(!coverage.supported)throw Error('unsupported coverage: '+coverage.issues.join(';'));
  const setups=[];
  for(const swap of [false,true])for(const first of [1,2] as const){
   const seed=desc.openingSeeds![first],sim=await bootstrapPractice(scenario,seed,swap);
   for(let step=0;step<declaration.budget.maxSetupCommands&&!sim.snapshot().firstPlayer;step++){
    const owners=decisionOwners(sim.observe(1),{layouts:scenario.layouts,missionPack:scenario.missionPack});
    if(!owners.length)throw Error('setup no owner');
    const seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0];
    const decision=await choosePracticeAction(sim.observe(seat),seat,{layouts:scenario.layouts,missionPack:scenario.missionPack,budgetMs:declaration.budget.budgetMs,maxSimulations:declaration.budget.maxSimulations,plannerSeed:declaration.budget.plannerSeed,roleAllocation:'legacy'});
    if(!decision)throw Error('setup no legal candidate '+step);
    const event=await sim.dispatch(seat,decision.action);
    if(event.before.firstPlayer)throw Error('crossed setup boundary');
   }
   const state=sim.snapshot(),tape=sim.tape();
   if(state.firstPlayer!==first||state.layout?.id!==layout.id||state.missions?.dispositions?.[1]!==scenario.seats[swap?2:1].disposition||state.missions?.dispositions?.[2]!==scenario.seats[swap?1:2].disposition||!state.models?.some(m=>m.owner===1&&m.position)||!state.models?.some(m=>m.owner===2&&m.position)||openingTapeIssue(tape,seed,first))throw Error('setup/opening mismatch '+swap+' '+first+' '+openingTapeIssue(tape,seed,first));
   if((state.scores?.[1]?.primary??0)!==0||(state.scores?.[2]?.primary??0)!==0||(state.scores?.[1]?.secondary??0)!==0||(state.scores?.[2]?.secondary??0)!==0)throw Error('unexpected VP during setup');
   const verified=await replayTape(scenario.config,tape);
   if(!verified.ok||contentHash(verified.snapshot)!==contentHash(state))throw Error('setup replay mismatch '+swap+' '+first);
   const filename=d.id+'-swap'+Number(swap)+'-first'+first+'.json';await write(filename,tape);
   setups.push({swap,first,seed,filename,fileSha:await sha(join(out,filename)),tapeSha:contentHash(tape),commands:tape.entries.length,snapshotSha:contentHash(state),layout:layout.id,dispositions:state.missions!.dispositions,exactReplay:true,stoppedBeforeGameplay:true});
  }
  seen.add(key);
  const row={id:d.id,order:d.order,key,description:desc,layout:layout.id,layoutHash:contentHash([layout]),rulesVersion:scenario.config.rulesVersion,missionPackHash:contentHash(scenario.missionPack),coverage,rosters:scenario.seats,rosterEvidence:[one.evidence,two.evidence],setups};
  await write(d.id+'-source.json',row);cases.push(row);
  console.log(JSON.stringify({accepted:d.id,key,layout:layout.id,mission:desc.mission.id,rosterPoints:[one.evidence.points,two.evidence.points],setups:setups.map(s=>[s.swap,s.first,s.commands])}));
 }catch(error){const row={id:d.id,order:d.order,reason:String(error)};exclusions.push(row);await write(d.id+'-excluded.json',row);console.log(JSON.stringify(row));}
}
if(canonicalJson(await fingerprint())!==canonicalJson(sourceHashes))throw Error('source drift');
const pool={version:'charge-ranker-disclosed-screen-v1-source-eligibility',declarationSha:contentHash(declaration),declarationFileSha:await sha(join(out,'declaration.json')),baseCommit,sourceHashes,excludedKeys:[...forbidden].sort(),cases,exclusions,eligible:cases.length,setupProofs:cases.reduce((n,r)=>n+r.setups.length,0),gameplayCommands:0,scoreRead:false,readyForFutureSeparateAdmission:cases.length===4,assignments:cases.flatMap(c=>([1,2] as const).flatMap((first,i)=>([1,2] as const).map(candidateSeat=>({id:c.id+'-first'+first+'-candidate'+candidateSeat,scenarioId:c.id,scenarioKey:c.key,seed:c.description.openingSeeds[first],first,swap:i===1,candidateSeat})))),strictGate:gate,runBudget:declaration.runBudget};
await write('pool.json',pool);console.log(JSON.stringify({poolSha:contentHash(pool),eligible:pool.eligible,setupProofs:pool.setupProofs,exclusions,keys:cases.map(c=>c.key)}));
