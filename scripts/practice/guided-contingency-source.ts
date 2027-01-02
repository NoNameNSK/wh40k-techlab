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
const baseCommit='6887301530946f600d7e1ef1130f7be14fd853be',out='.practice-artifacts/guided-contingency-source-v1';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
await mkdir(out,{recursive:true});
const write=(f:string,v:unknown)=>writeFile(join(out,f),canonicalJson(v)+'\n',{flag:'wx'});
const rosterSources={
 tyrA:{file:'tyranids',faction:'Tyranids',units:['Hive Tyrant','Haruspex','Lictor']},
 tyrB:{file:'tyranids',faction:'Tyranids',units:['Neurotyrant','Maleceptor','Trygon']},
 ecA:{file:'emperors_children',faction:'Emperor’s Children',units:['Daemon Prince of Slaanesh','Lucius the Eternal','Lord Exultant']},
 ecB:{file:'emperors_children',faction:'Emperor’s Children',units:['Daemon Prince of Slaanesh with Wings','Lord Exultant','Lord Kakophonist','Lord Kakophonist']},
 necA:{file:'necrons',faction:'Necrons',units:['Imotekh the Stormlord','Canoptek Doomstalker','Canoptek Doomstalker','Hexmark Destroyer']},
 necB:{file:'necrons',faction:'Necrons',units:['Skorpekh Lord','Chronomancer','Lokhust Heavy Destroyers','Lokhust Heavy Destroyers','Lokhust Destroyers','Canoptek Doomstalker']},
 smA:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Gravis Armour','Redemptor Dreadnought','Dreadnought']},
 smB:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Phobos Armour','Predator Annihilator','Vindicator']},
 guardA:{file:'astramilitarum',faction:'Astra Militarum',units:['Lord Solar Leontus','Armoured Sentinels','Armoured Sentinels','Scout Sentinels','Cadian Castellan','Cadian Castellan']},
 orkA:{file:'orks',faction:'Orks',units:['Warboss','Big Mek with Shokk Attack Gun','Mek','Mek','Painboy']},
} as const;
type ArmyId=keyof typeof rosterSources;
type Spec=readonly [ArmyId,string,ScenarioArmy['disposition']];
const specs=[
 ['tyrA','Crusher Stampede','Purge the Foe','ecA','Elegant Brutes','Take and Hold',13],
 ['necA','Starshatter Arsenal','Priority Assets','smA','Gladius Task Force','Take and Hold',23],
 ['guardA','Recon Element','Reconnaissance','tyrB','Vanguard Onslaught','Reconnaissance',45],
 ['orkA','Kult of Speed','Reconnaissance','ecB','Spectacle of Slaughter','Disruption',41],
 ['tyrB','Synaptic Nexus','Disruption','necB','Hypercrypt Legion','Reconnaissance',39],
 ['ecB','Carnival of Excess','Priority Assets','smB','Gladius Task Force','Priority Assets',52],
 ['guardA','Combined Arms','Take and Hold','necA','Annihilation Legion','Purge the Foe',12],
 ['orkA','War Horde','Purge the Foe','smB','Gladius Task Force','Take and Hold',14],
] as const;
const definitions=specs.map((x,i)=>({id:'guided-contingency-v1-source-'+String(i+1).padStart(2,'0'),order:i+1,split:i<4?'train':'validation',one:x.slice(0,3) as unknown as Spec,two:x.slice(3,6) as unknown as Spec,page:x[6],seed:1951001+i*103}));
type Family='attack-staging'|'mission-staging';type Direction='positive'|'negative';
const pattern:readonly (readonly [Family,Direction][])[]=[
 [['attack-staging','positive'],['attack-staging','negative'],['mission-staging','positive']],
 [['attack-staging','positive'],['mission-staging','positive'],['mission-staging','negative']],
 [['attack-staging','negative'],['mission-staging','positive'],['mission-staging','negative']],
 [['attack-staging','positive'],['attack-staging','negative'],['mission-staging','negative']],
];
const episodes=definitions.flatMap((d,i)=>pattern[i%4].map(([family,direction],j)=>({id:d.id+'-slot'+j,scenarioId:d.id,split:d.split,family,direction,swap:(i+j)%2===1,first:((i+j)%2+1) as Seat,actor:((i+j+(direction==='positive'?1:0))%2+1) as Seat})));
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
const screenSource='../techlab-movement-screen-source/.practice-artifacts/movement-ranker-disclosed-screen-v1-source/pool.json';
if(await sha(screenSource)!=='7b8adb7a7b7d577716accb4b444c6a36d003e5ad00194c645387c0a3de0ddd01')throw Error('screen source drift');
const screen=await read(screenSource);if(screen.cases.length!==4)throw Error('screen keys missing');for(const c of screen.cases){if(forbidden.has(c.key))throw Error('screen overlap');forbidden.add(c.key);}if(forbidden.size!==60)throw Error('expected 60 keys');
exclusionSources.push({path:screenSource,sha:'7b8adb7a7b7d577716accb4b444c6a36d003e5ad00194c645387c0a3de0ddd01',kind:'prospective-screen-source-only-4'});
const gate={fixedParents:24,assignedPerFamilySplit:6,assignedPositivePerFamilySplit:3,assignedNegativePerFamilySplit:3,
 minDistinctInformativeParentsPerFamilySplit:3,minDistinctRelevantContrastParentsPerFamilySplit:2,minDistinctScenariosPerFamilySplit:2,
 requireObservedDirectionsPerFamilySplit:['positive','negative'],requireActualCommonEndpointAllFourBranches:true,
 noRelaxation:'All 24 fixed episode slots, no reallocation/replacement/threshold change. Source-only observed direction gate requires both signs and original prior controls. Later independent actual label informative gate preserved exactly. No branches/fitting authorized by this source declaration.'};
const base=await loadPracticeScenario();
const manifest=await read('data/gdc-11th/manifest.json');
const catalogueDir='data/gdc-11th/'+manifest.commit;
const sourceFiles=[...new Set(['scripts/practice/guided-contingency-source.ts','apps/server/practice/scenarios.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','scripts/practice/guided-contingency-prefix.ts','scripts/practice/contrast-endpoint-selector-v1.ts','scripts/practice/target-aware-endpoint-features-v1.ts','apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/observation.ts','apps/server/practice/simulator.ts','apps/server/practice/intent-model.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/command-step.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...Object.values(rosterSources).map(x=>catalogueDir+'/'+x.file+'.json')])].sort();
const fingerprint=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,await sha(f)])));
const sourceHashes=await fingerprint();
const declaration={version:'guided-contingency-source-v1',baseCommit,purpose:'source-only guided positive/negative observable alternatives before labels; activate later only if root explicitly approves after current fit',definitions,episodes,rosterSources,sourceHashes,exclusionSources,forbidden:[...forbidden].sort(),gate,
 methodology:'8 distinct fixed source scenarios, 4 train/4 validation, 3 source episodes each; per family/split 3 positive/3 negative assigned before source prefixes. Strict source exact default 1-model kit and all modes, no artificial footprints; real engine setup both swaps/first. Source episode starts from exact fixed setup tape, recorded accepted prefix not synthetic position. During non-assessed player movement prefer positive actual occupied objective/control/OC contribution among legal endpoints; during assessed Movement ordinary baseline chooses source action, use deterministic production candidate count/probe envelope, unchanged prior must prefer actual original over alternate; search only first12 actual normal reforms through R2 or max 160 commands after setup, no combat rolls/attack declarations in source prefix. Use same current selector strict target/mission proof, only preassigned sign and both positive/negative observable direction fixed; one-step authoritative legal previews, no continuation branches or damage/outcomes. No replacement if unavailable. Source-only feasibility; do not execute branches or fit before explicit authorization.',
 budget:{budgetMs:3000,maxSimulations:256,maxSetupCommands:100,plannerSeed:0x50524143},
 prefixBudget:{maxCommandsAfterSetup:160,maxRound:2,maxNormalReformWindows:12,maxCandidates:24,maxEngineProbes:230,style:'balanced',plannerSeed:0x50524143,offlineDeterministicProbeBudget:true},
 futureBranch:{commonSeeds:[1959001,1959031],actualEndpoint:'same required exact two-opponent turn endpoint or actual terminal, all 4 branches; follow unchanged prior actual legality/positive informative gate, no present branch authorization'}};
if(process.argv.includes('--declare')){await write('declaration.json',declaration);console.log(JSON.stringify({declarationSha:contentHash(declaration),scriptSha:sourceHashes['scripts/practice/guided-contingency-source.ts'],forbidden:forbidden.size,definitions}));process.exit(0);}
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
const pool={version:'guided-contingency-source-v1-eligibility',declarationSha:contentHash(declaration),declarationFileSha:await sha(join(out,'declaration.json')),baseCommit,sourceHashes,excludedKeys:[...forbidden].sort(),cases,exclusions,eligible:cases.length,setupProofs:cases.reduce((n,r)=>n+r.setups.length,0),gameplayCommands:0,scoreRead:false,readyForFuturePrefixFeasibility:cases.length===8,episodes,strictGate:gate,prefixBudget:declaration.prefixBudget};
await write('pool.json',pool);console.log(JSON.stringify({poolSha:contentHash(pool),eligible:pool.eligible,setupProofs:pool.setupProofs,exclusions,keys:cases.map(c=>c.key)}));
