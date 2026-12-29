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
const baseCommit='e94b8244a364cd75f7e0a4d102ef5017877e1147',out='.practice-artifacts/movement-ranker-disclosed-screen-v1-source';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
await mkdir(out,{recursive:true});
const write=(f:string,v:unknown)=>writeFile(join(out,f),canonicalJson(v)+'\n',{flag:'wx'});
const rosterSources={
 tyrA:{file:'tyranids',faction:'Tyranids',units:['Hive Tyrant','Exocrine','Psychophage']},
 tyrB:{file:'tyranids',faction:'Tyranids',units:['Neurotyrant','Lictor','Exocrine','Psychophage']},
 ecA:{file:'emperors_children',faction:'Emperor’s Children',units:['Daemon Prince of Slaanesh with Wings','Lucius the Eternal','Lord Kakophonist']},
 necA:{file:'necrons',faction:'Necrons',units:['Imotekh the Stormlord','Canoptek Doomstalker','Lokhust Destroyers','Lokhust Destroyers','Hexmark Destroyer']},
 smA:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Gravis Armour','Dreadnought','Vindicator']},
 smB:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Phobos Armour','Redemptor Dreadnought','Predator Annihilator']},
 guardA:{file:'astramilitarum',faction:'Astra Militarum',units:['Lord Solar Leontus','Armoured Sentinels','Armoured Sentinels','Armoured Sentinels','Scout Sentinels','Scout Sentinels']},
 orkA:{file:'orks',faction:'Orks',units:['Warboss','Big Mek with Shokk Attack Gun','Big Mek with Shokk Attack Gun','Mek','Painboy']},
} as const;
type ArmyId=keyof typeof rosterSources;
type Spec=readonly [ArmyId,string,ScenarioArmy['disposition']];
const specs=[
 ['tyrA','Crusher Stampede','Purge the Foe','necA','Starshatter Arsenal','Priority Assets',34],
 ['ecA','Elegant Brutes','Take and Hold','smA','Shadowmark Talon','Disruption',15],
 ['guardA','Recon Element','Reconnaissance','tyrB','Vanguard Onslaught','Reconnaissance',47],
 ['orkA','War Horde','Purge the Foe','smB','Gladius Task Force','Priority Assets',35],
] as const;
const definitions=specs.map((x,i)=>({id:'movement-ranker-screen-v1-source-'+String(i+1).padStart(2,'0'),order:i+1,one:x.slice(0,3) as unknown as Spec,two:x.slice(3,6) as unknown as Spec,page:x[6],seed:1941001+i*103}));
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
const gate={
 terminalLegalExact:16,matchScoreMin:.5,meanVPMin:0,meanPrimaryMin:-2,meanMissionMin:-3,
 interventionMin:8,interventionGameMin:4,interventionFamilyMin:2,
 realizedCombatGameMin:3,realizedCombatFamilyMin:2,
 goalRateAbsoluteDeficitMax:.10,holderRateAbsoluteDeficitMax:.10,fallbackRateAbsoluteIncreaseMax:.02,p95Ratio:1.25,p95AllowanceMs:50,
 zeroProbeTimeOverruns:true,
 familyExecution:{
  perFamilyMissionMeanMin:-8,perFamilyGoalDeficitMax:.20,perFamilyHolderDeficitMax:.20,
  qualifiedFamilyGoalMinOwnAssigned:8,qualifiedFamilyHolderMinOwnInitiallyHeld:4,
  minQualifiedFamiliesGoal:3,minQualifiedFamiliesHolder:2,
  plannedAttackOpportunityMinCasesPerMode:8,minFamiliesRealizedMatchedAttack:2,
  perFamilyMatchedAttackRateDeficitMax:.20,minQualifiedFamiliesAttack:2,
  familyDenominatorInsufficient:'Report exact counts, mark not qualified; if minimum qualified family or overall evidence count unmet, do not nominate.'
 },
 metrics:'Engine event-based own turn-start roster/task/focus plan; actual end-of-turn assigned objective/control, root initial holder and successor via exact unit control; mission declarations separately from settled source VP; actual movement/charge displacement/attack resolution/destroyed value and target identity, declaration alone no credit. Ranker action intervention must be logged as selected different legal movement action vs same-decision legacy heuristic, not as candidate generation. For each intervention, log its assigned objective/target/actual next own-turn outcome. For matched attack rate use living assigned/focus-target source opportunities at turn start as denominator, resolved matching attack or successful charge displacement during own turn as numerator max one per source unit. No credit for geometric distance or selected but unexecuted actions. Evaluate per family, mirrored seat and overall; no post-hoc exclusions, no selective retry or seeds. Fit gate verified before executable model admission; failure or insufficient actual evidence means no nomination.'
};
const base=await loadPracticeScenario();
const manifest=await read('data/gdc-11th/manifest.json');
const catalogueDir='data/gdc-11th/'+manifest.commit;
const sourceFiles=[...new Set(['scripts/practice/movement-ranker-disclosed-screen-source.ts','apps/server/practice/scenarios.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/observation.ts','apps/server/practice/simulator.ts','apps/server/practice/intent-model.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/command-step.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...Object.values(rosterSources).map(x=>catalogueDir+'/'+x.file+'.json')])].sort();
const fingerprint=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,await sha(f)])));
const sourceHashes=await fingerprint();
const declaration={version:'movement-ranker-disclosed-screen-v1-source',baseCommit,purpose:'fresh prospective disclosed screen source only; no current branch/fit/held data read, no game or nomination',definitions,rosterSources,sourceHashes,exclusionSources,forbidden:[...forbidden].sort(),gate,
 methodology:'Exactly four fixed source-ordered composed roster pairs, no substitutions. Strict default one-model catalogue points and kit/printed modes, exact registration, authoritative mission/layout, both actual first seats × both roster swaps from opening entropy only, stop at first turn rolloff before gameplay; no score/outcome-based selection. All four must pass. Two fixed opening seeds by declared base seed, candidate seats1/2 per first seed (second first-seat seed swaps roster sides). 16 mirrored games only after bounded movement fit passes and separately sealed actual candidate artifact/model source; same actual base heuristic/budget/rules/actions, no unrelated score/policy changes.',
 runBudget:{budgetMs:3000,maxSimulations:256,maxCommands:600,maxGameMs:180000,plannerSeed:0x50524143,style:'balanced',baseline:'corrected legacy actual heuristic',candidate:'fresh bounded movement ranker only; artifact not yet admitted'},
 budget:{budgetMs:3000,maxSimulations:256,maxSetupCommands:100,plannerSeed:0x50524143}};
if(process.argv.includes('--declare')){await write('declaration.json',declaration);console.log(JSON.stringify({declarationSha:contentHash(declaration),scriptSha:sourceHashes['scripts/practice/movement-ranker-disclosed-screen-source.ts'],forbidden:forbidden.size,originalKeys:originalKeys.length,definitions}));process.exit(0);}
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
const pool={version:'movement-ranker-disclosed-screen-v1-source-eligibility',declarationSha:contentHash(declaration),declarationFileSha:await sha(join(out,'declaration.json')),baseCommit,sourceHashes,excludedKeys:[...forbidden].sort(),cases,exclusions,eligible:cases.length,setupProofs:cases.reduce((n,r)=>n+r.setups.length,0),gameplayCommands:0,scoreRead:false,readyForFutureSeparateAdmission:cases.length===4,assignments:cases.flatMap(c=>([1,2] as const).flatMap((first,i)=>([1,2] as const).map(candidateSeat=>({id:c.id+'-first'+first+'-candidate'+candidateSeat,scenarioId:c.id,scenarioKey:c.key,seed:c.description.openingSeeds[first],first,swap:i===1,candidateSeat})))),strictGate:gate,runBudget:declaration.runBudget};
await write('pool.json',pool);console.log(JSON.stringify({poolSha:contentHash(pool),eligible:pool.eligible,setupProofs:pool.setupProofs,exclusions,keys:cases.map(c=>c.key)}));
