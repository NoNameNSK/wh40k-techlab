/** Independent runner: manifests, actual game tapes, exact replay, no training. */
import { readFile, mkdir, writeFile, link, unlink, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, posix, relative, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { randomUUID } from 'node:crypto';
import { type Seat, type Snapshot } from '@techlab/protocol';
import { prepareRoster, enrichRegisteredRoster } from '../roster.ts';
import { detachmentSelection } from '../army-reference.ts';
import { matchRandomInt, withEvaluationSeed } from '../match-random.ts';
import { candidateCoverage, decisionOwners } from './candidates.ts';
import { loadPracticeScenario, bootstrapPractice, type PracticeScenario, type ScenarioArmy } from './scenarios.ts';
import { runPracticeGame, type PracticeRunResult } from './runner.ts';
import { replayTape, contentHash, canonicalJson, PracticeSimulator, type PracticeConfig, type Action, type Tape } from './simulator.ts';
import { createPracticeSplitManifest, readPracticeSplitManifest, type PracticeParentAssignment } from './learning.ts';
import { isPracticeRolePolicy, isTargetAwareGenerationPolicy, isLegacyCorrectedIntentModel, loadAnyPracticeModel, scoreIntentResidual, type PracticeLegacyCorrectedIntentModel, type LoadedAnyPracticeModel, type PracticeRolePolicy } from './intent-model.ts';
import {targetAwareDescriptor,verifyTargetAwareDesignEvidence,checkTargetAwareArtifact,captureTargetAwareDecision,makeTargetAwareDecisionAudit,checkTargetAwareDecisionAudit,replayTargetAwareDecisionTape,
  TARGET_POLICY_COPY,TARGET_DESIGN_COPY,TARGET_SPLIT_DIR,TARGET_PLAN_COPY,TARGET_SUMMARY_COPY,type TargetAwareDecisionAudit,type TargetAwareDecisionRecord} from './target-aware-evaluation.ts';
import { choosePracticeAction, type PracticeDecision, type PracticePolicyOptions } from './policy.ts';
import {
  artifactFingerprint, buildEvaluationAssignments, canonicalEvaluationJSON, createEvaluationManifest, evaluateManifest,
  evaluationFingerprint, evaluationScenarioKey, sizeClosedSeries, verifyEvaluationManifest,
  type EvaluationAssignment, type EvaluationBudget, type EvaluationGameResult, type EvaluationLineage,
  type EvaluationManifest, type EvaluationManifestInput, type EvaluationPlayerResult, type EvaluationScenario,
  type EvaluatedModel, type LegacyCorrectedV4Descriptor, type TargetAwareGenerationDescriptor, type DecisionTiming, type PilotScenario, type AdmissionCriterion, type EvaluationReport,
} from './evaluation.ts';

const other=(seat:Seat):Seat=>seat===1?2:1;
const sha=(bytes:Uint8Array|string)=>artifactFingerprint(bytes);
const uint32=(n:number)=>n>>>0;
const plannerSeed=(label:string)=>Number.parseInt(sha('closed-planner/v1:'+label).slice(0,8),16);
const baselineId='baseline-v1';
const modelFiles=[
  'apps/server/practice/policy.ts','apps/server/practice/strategy.ts','apps/server/practice/candidates.ts','apps/server/practice/transport-formation.ts','apps/server/practice/charge-target-ranking.ts','apps/server/practice/hyper-adaptation-ranking.ts','apps/server/practice/action-policy.ts','apps/server/practice/observation.ts',
  'apps/server/practice/learning.ts','apps/server/practice/intent-model.ts','apps/server/practice/intent-features-v3.ts',
  // Seeded candidate previews depend on the fresh-vs-replayed entropy contract.
  'apps/server/match-random.ts',
];
const executionFiles=[
  ...modelFiles,'apps/server/practice/runner.ts','apps/server/practice/scenarios.ts','apps/server/practice/simulator.ts',
  'apps/server/practice/evaluation.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/target-aware-evaluation.ts',
  'apps/server/match.ts','apps/server/match-random.ts','apps/server/command-step.ts','apps/server/mission-scoring.ts','apps/server/mission-scoring-hook.ts',
  'apps/server/roster.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','data/gdc-11th/manifest.json',
  'data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json','scripts/practice/evaluate.ts',
];
async function sourceFingerprint(files:readonly string[]) {
  const content=await Promise.all([...new Set(files)].sort().map(async path=>({path,sha256:sha(await readFile(path))})));
  return evaluationFingerprint(content);
}
export async function practiceExecutionFingerprint(){
  const protocol=(await readdir('packages/protocol')).filter(x=>x.endsWith('.ts')).map(x=>'packages/protocol/'+x);
  const engine=(await readdir('apps/server')).filter(x=>x.endsWith('.ts')&&x!=='main.ts').map(x=>'apps/server/'+x);
  const manifest=await readJSON<{commit:string}>('data/gdc-11th/manifest.json');
  const dir='data/gdc-11th/'+manifest.commit;
  const catalogue=(await readdir(dir)).filter(x=>x.endsWith('.json')).map(x=>dir+'/'+x);
  return sourceFingerprint([...executionFiles,...protocol,...engine,...catalogue]);
}
export const baselineFingerprint=()=>sourceFingerprint(modelFiles);
async function writeOnceBytes(path:string,bytes:Buffer){
  await mkdir(dirname(path),{recursive:true});
  if(existsSync(path)){if(!(await readFile(path)).equals(bytes))throw Error('Immutable artifact changed: '+path);return;}
  const temp=path+'.'+randomUUID()+'.tmp';
  try {
    await writeFile(temp,bytes,{flag:'wx'});
    try{await link(temp,path);}catch(e){
      if(!existsSync(path)||!(await readFile(path)).equals(bytes))throw e;
    }
  } finally {if(existsSync(temp))await unlink(temp);}
}
const writeOnce=(path:string,value:unknown)=>writeOnceBytes(path,Buffer.from(canonicalEvaluationJSON(value)+'\n'));
const readJSON=async<T>(p:string):Promise<T>=>JSON.parse(await readFile(p,'utf8')) as T;
const pairKey=(pair:readonly string[])=>JSON.stringify([...pair].sort());

/** Opening roll-off conditioning only. Read exactly the random samples
 * required by the two rolls and never sample a later combat/mission die.
 * The actual engine remains authoritative; if a setup consumes different
 * entropy, the assignment is invalid, not retried with favourable dice. */
export function predictOpeningRolls(seed:number){
  return withEvaluationSeed(seed,()=>{
    const rolls=()=>{
      const dice:number[]=[];let one:number,two:number;
      do {one=matchRandomInt(1,7);two=matchRandomInt(1,7);dice.push(one,two);}while(one===two);
      return {winner:(one>two?1:2) as Seat,dice};
    };
    return {sides:rolls(),firstTurn:rolls()};
  });
}
export function selectOpeningSeeds(base:number){
  const seeds:Partial<Record<Seat,number>>={};
  const opening:Partial<Record<Seat,ReturnType<typeof predictOpeningRolls>>>={};
  for(let i=0;i<4096;i++){
    const seed=uint32(base+i),preview=predictOpeningRolls(seed),first=preview.firstTurn.winner;
    if(seeds[first]!==undefined)continue;
    seeds[first]=seed;opening[first]=preview;
    if(seeds[1]!==undefined&&seeds[2]!==undefined)return {seeds:seeds as Record<Seat,number>,opening:opening as Record<Seat,ReturnType<typeof predictOpeningRolls>>};
  }
  throw Error('Could not stratify opening seeds');
}
export function openingTapeIssue(tape:Tape,seed:number,first:Seat):string|undefined{
  const predicted=predictOpeningRolls(seed);
  if(predicted.firstTurn.winner!==first)return 'seed prediction mismatch';
  const sides=tape.entries.findIndex(e=>e.action.type==='rollSides');
  const ready=tape.entries.findIndex((e,i)=>i>sides&&e.action.type==='readyForFirstTurn'&&e.random.length>0);
  if(sides<0||ready<0)return 'opening roll-offs absent from tape';
  const prior=tape.entries.slice(0,ready).flatMap(e=>e.random);
  if(JSON.stringify(prior)!==JSON.stringify(predicted.sides.dice))return 'extra or different entropy before first-turn roll-off';
  if(JSON.stringify(tape.entries[sides].random)!==JSON.stringify(predicted.sides.dice))return 'side roll-off entropy mismatch';
  if(JSON.stringify(tape.entries[ready].random.slice(0,predicted.firstTurn.dice.length))!==JSON.stringify(predicted.firstTurn.dice))
    return 'first-turn entropy mismatch';
}

type UnitSelection=readonly [name:string,...weapons:string[]];
type ArmySelection={file:string;faction:ScenarioArmy['faction'];detachment:string;disposition:ScenarioArmy['disposition'];units:readonly UnitSelection[]};
const baseArmy1:ArmySelection={file:'tyranids',faction:'Tyranids',detachment:'Crusher Stampede',disposition:'Purge the Foe',units:[
  ['The Swarmlord','Synaptic pulse','Bone sabres'],['Exocrine','Bio-plasmic cannon','Powerful limbs'],
  ['Haruspex','Grasping tongue','Ravenous maw','Shovelling claws'],
]};
const baseArmy2:ArmySelection={file:'emperors_children',faction:'Emperor’s Children',detachment:'Elegant Brutes',disposition:'Take and Hold',units:[
  ['Lord Exultant','Bolt Pistol','Plasma pistol – Standard','Plasma pistol – Supercharge','Phoenix power spear','Close combat weapon'],
  ['Lucius the Eternal','Blade of the Laer','Lash of Torment'],['Maulerfiend','Maulerfiend fists','Lasher tendrils'],
  ['Lord Kakophonist','Screamer pistol','Power sword'],
]};
const armyNecrons:ArmySelection={file:'necrons',faction:'Necrons',detachment:'Awakened Dynasty',disposition:'Take and Hold',units:[
  ['Overlord','Tachyon arrow','Overlord’s blade'],['Canoptek Doomstalker','Doomsday blaster','Twin gauss flayer','Doomstalker limbs'],
  ['Canoptek Doomstalker','Doomsday blaster','Twin gauss flayer','Doomstalker limbs'],
  ['Canoptek Reanimator','Atomiser beam','Reanimator’s claws'],
  ['Royal Warden','Relic gauss blaster','Close combat weapon'],
]};
const armyMarines:ArmySelection={file:'space_marines',faction:'Adeptus Astartes',detachment:'Ironstorm Spearhead',disposition:'Purge the Foe',units:[
  ['Captain','Master-crafted Bolter','Master-crafted Power Weapon'],
  ['Techmarine','Forge Bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'],
  ['Ballistus Dreadnought','Ballistus Lascannon','Storm Bolters','Ballistus Missile Launcher – Frag','Ballistus Missile Launcher – Krak','Armoured Feet'],
  ['Brutalis Dreadnought','Twin Multi-melta','Twin Icarus Ironhail Heavy Stubber','Brutalis Talons'],
]};
// Catalogued single model default / selected legal loadouts. Counts for
// real multi-profile weapons are kept as one weapon profile per mode.
async function importExactArmy(selection:ArmySelection):Promise<ScenarioArmy>{
  const manifest=await readJSON<{commit:string}>('data/gdc-11th/manifest.json');
  const file='data/gdc-11th/'+manifest.commit+'/'+selection.file+'.json';
  const catalogue=await readJSON<any>(file);
  const det=catalogue.detachments.find((x:any)=>x.name.en===selection.detachment);
  if(!det||!(det.forceDispositions??[]).some((x:any)=>x.name.en===selection.disposition))
    throw Error('Undocumented detachment disposition: '+selection.detachment+' '+selection.disposition);
  const cards=await Promise.all(selection.units.map(async ([name,...weapons])=>{
    const card=catalogue.datasheets.find((x:any)=>x.name.en===name);
    if(!card)throw Error('No exact GDC datasheet '+name);
    const actualCount=(w:string)=>name==='Canoptek Reanimator'&&w==='Atomiser beam'?2:1;
    const price=card.points?.find((p:any)=>p.models==='1'&&!p.keyword&&!p.faction&&!p.detachment);
    if(!price||!Number.isSafeInteger(Number(price.cost)))throw Error('Single model composition/points unverified '+name);
    const profileList=[...(card.rangedWeapons??[]).flatMap((g:any)=>g.profiles.map((p:any)=>({...p,melee:false}))),...(card.meleeWeapons??[]).flatMap((g:any)=>g.profiles.map((p:any)=>({...p,melee:true})))];
    if(weapons.some(w=>!profileList.some((p:any)=>p.name.en===w)))throw Error('Unknown exact weapon '+name);
    const [parsed]=await prepareRoster({armyData:{card:{name,factionKeywords:[selection.faction],points:Number(price.cost),
      models:{models:{0:{name,number:1,weapons:weapons.map(name=>({name,number:actualCount(name)}))}}}}}});
    if(!parsed||parsed.models.length!==1)throw Error('Exact catalogue import failed: '+name);
    const physical=parsed.models[0];
    for(const missing of weapons.filter(w=>!physical.weapons?.some(x=>x.name===w))){
      const exact=profileList.find((p:any)=>p.name.en===missing);
      const characteristic=(v:string)=>v.includes('D')?v:Number.parseInt(v,10);
      (physical.weapons??=[]).push({name:missing,count:actualCount(missing),
        range:exact.melee?null:Number.parseInt(exact.range,10),attacks:characteristic(exact.attacks),
        hit:Number.parseInt(exact.skill,10)||null,strength:Number.parseInt(exact.strength,10),
        ap:Number.parseInt(exact.ap,10),damage:characteristic(exact.damage),keywords:exact.keywords});
      physical.unresolvedWeapons=physical.unresolvedWeapons?.filter(w=>w!==missing);
    }
    if(physical.unresolvedWeapons?.length||weapons.some(w=>!physical.weapons?.some(x=>x.name===w)))
      throw Error('Incomplete GDC loadout: '+name);
    return {...parsed,points:parsed.points??Number(price.cost)};
  }));
  const roster=await enrichRegisteredRoster(cards);
  if(roster.some(u=>u.models.some(m=>m.unresolvedWeapons?.length||!m.footprint)))throw Error('Unsupported unresolved weapon or footprint: '+selection.faction);
  for(const [i,[name,...weapons]] of selection.units.entries()){
    const registered=roster[i];
    if(registered?.name!==name||weapons.some(weapon=>!registered.models.some(m=>m.weapons?.some(w=>w.name===weapon&&
      w.count===(name==='Canoptek Reanimator'&&weapon==='Atomiser beam'?2:1)))))
      throw Error('Registration lost required exact weapon/count: '+name);
  }
  const registration=await detachmentSelection(roster,[selection.detachment],selection.faction);
  if(!registration.ready)throw Error('Invalid detachment registration '+selection.faction+' '+JSON.stringify(registration));
  return {roster,faction:selection.faction,detachment:selection.detachment,disposition:selection.disposition};
}
function rosterReference(army:ScenarioArmy){
  const fingerprint=evaluationFingerprint({roster:army.roster,faction:army.faction,detachment:army.detachment,disposition:army.disposition});
  return {id:army.faction+'-'+fingerprint.slice(0,12),fingerprint,faction:army.faction,detachment:army.detachment};
}
export function describeEvaluationScenario(scenario:PracticeScenario,seed:number):EvaluationScenario{
  if(scenario.layouts.length!==1)throw Error('Closed scenario must offer exactly one precommitted layout');
  const one=scenario.seats[1],two=scenario.seats[2],layout=scenario.layouts[0],pack=scenario.missionPack;
  const pair=[pack.primary[one.disposition][two.disposition],pack.primary[two.disposition][one.disposition]];
  if(!layout.missionPair||pairKey(layout.missionPair)!==pairKey(pair))throw Error('Scenario mission/layout mismatch: '+scenario.id);
  const opening=selectOpeningSeeds(seed);
  return {id:scenario.id,parentGameIds:['independent-source:'+scenario.id],
    rosters:[rosterReference(one),rosterReference(two)],
    mission:{id:[...pair].sort().join(' / '),fingerprint:evaluationFingerprint({pack,primaries:[...pair].sort(),dispositions:[one.disposition,two.disposition].sort()})},
    layout:{id:layout.id,fingerprint:evaluationFingerprint(layout)},seed,openingSeeds:opening.seeds};
}
export interface EvaluationScenarioPoolEntry {
  description:EvaluationScenario;
  runtime:PracticeScenario;
  purpose:'pilot'|'closed';
  source:{catalogue:string;layoutId:string;armySource:readonly [ArmySelection,ArmySelection]};
  preflight?:readonly SetupPreflightProof[];
}
const withDisposition=(a:ArmySelection,detachment:string,disposition:ScenarioArmy['disposition']):ArmySelection=>({...a,detachment,disposition});
// Static holdout plan independent of training games/results/seed. Pilot
// consists of two *separate* roster/mission/layout combinations. Reserve
// holdout keys are generated before any closed score is revealed.
const planDefinitions=[
  {id:'pilot-tyr-ec-a',purpose:'pilot',page:12,one:baseArmy1,two:baseArmy2},
  {id:'pilot-nec-sm-a',purpose:'pilot',page:13,one:armyNecrons,two:armyMarines},
  {id:'closed-tyr-ec-b',purpose:'closed',page:14,one:baseArmy1,two:baseArmy2},
  {id:'closed-nec-sm-a',purpose:'closed',page:12,one:armyNecrons,two:armyMarines},
  {id:'closed-tyr-ec-mission-b',purpose:'closed',page:18,one:withDisposition(baseArmy1,'Talons of the Norn Queen','Take and Hold'),two:withDisposition(baseArmy2,'Frenzied Host','Reconnaissance')},
  {id:'closed-nec-sm-mission-b',purpose:'closed',page:33,one:withDisposition(armyNecrons,'Starshatter Arsenal','Priority Assets'),two:armyMarines},
  {id:'closed-tyr-ec-mission-c',purpose:'closed',page:24,one:baseArmy1,two:withDisposition(baseArmy2,'Court of the Phoenician','Purge the Foe')},
  {id:'closed-nec-sm-mission-c',purpose:'closed',page:10,one:armyNecrons,two:withDisposition(armyMarines,'Gladius Task Force','Take and Hold')},
  {id:'closed-tyr-ec-mission-d',purpose:'closed',page:27,one:baseArmy1,two:withDisposition(baseArmy2,'Spectacle of Slaughter','Disruption')},
  {id:'closed-nec-sm-mission-d',purpose:'closed',page:20,one:armyNecrons,two:withDisposition(armyMarines,'Stormlance Task Force','Reconnaissance')},
] as const;
export type EvaluationPoolId='original-v1'|'fresh-v1'|'fresh-v2'|'fresh-v3'|'fresh-v4'|'fresh-v5';
const isFreshPool=(id:EvaluationPoolId)=>id==='fresh-v1'||id==='fresh-v2'||id==='fresh-v3'||id==='fresh-v4'||id==='fresh-v5';
const freshDefinitions=[
  {id:'fresh-tyr-sm-a',purpose:'closed',page:25,one:baseArmy1,two:armyMarines},
  {id:'fresh-ec-nec-a',purpose:'closed',page:9,one:baseArmy2,two:armyNecrons},
  {id:'fresh-tyr-sm-b',purpose:'closed',page:11,one:withDisposition(baseArmy1,'Talons of the Norn Queen','Take and Hold'),two:withDisposition(armyMarines,'Gladius Task Force','Take and Hold')},
  {id:'fresh-ec-nec-b',purpose:'closed',page:48,one:withDisposition(baseArmy2,'Frenzied Host','Reconnaissance'),two:withDisposition(armyNecrons,'Starshatter Arsenal','Priority Assets')},
  {id:'fresh-tyr-sm-c',purpose:'closed',page:30,one:baseArmy1,two:withDisposition(armyMarines,'Stormlance Task Force','Reconnaissance')},
  {id:'fresh-ec-nec-c',purpose:'closed',page:13,one:withDisposition(baseArmy2,'Court of the Phoenician','Purge the Foe'),two:armyNecrons},
  {id:'fresh-tyr-sm-d',purpose:'closed',page:14,one:withDisposition(baseArmy1,'Talons of the Norn Queen','Take and Hold'),two:armyMarines},
  {id:'fresh-ec-nec-d',purpose:'closed',page:42,one:withDisposition(baseArmy2,'Spectacle of Slaughter','Disruption'),two:withDisposition(armyNecrons,'Starshatter Arsenal','Priority Assets')},
] as const;
// Predeclared by mission/disposition/catalogue coverage, before any game.
// New official layout pages and cross-faction combinations; no closed scores
// or training labels used. Existing four armies remain exact verified cards.
const freshV3Definitions=[
  {id:'fresh-v3-tyr-ec-a',purpose:'closed',page:16,one:withDisposition(baseArmy1,'Talons of the Norn Queen','Take and Hold'),two:withDisposition(baseArmy2,'Spectacle of Slaughter','Disruption')},
  {id:'fresh-v3-sm-nec-a',purpose:'closed',page:23,one:withDisposition(armyMarines,'Gladius Task Force','Take and Hold'),two:withDisposition(armyNecrons,'Starshatter Arsenal','Priority Assets')},
  {id:'fresh-v3-tyr-nec-a',purpose:'closed',page:26,one:baseArmy1,two:withDisposition(armyNecrons,'Annihilation Legion','Purge the Foe')},
  {id:'fresh-v3-ec-sm-a',purpose:'closed',page:29,one:withDisposition(baseArmy2,'Spectacle of Slaughter','Disruption'),two:armyMarines},
  {id:'fresh-v3-tyr-sm-a',purpose:'closed',page:31,one:baseArmy1,two:withDisposition(armyMarines,'Stormlance Task Force','Reconnaissance')},
  {id:'fresh-v3-ec-nec-a',purpose:'closed',page:35,one:withDisposition(baseArmy2,'Court of the Phoenician','Purge the Foe'),two:withDisposition(armyNecrons,'Starshatter Arsenal','Priority Assets')},
  {id:'fresh-v3-ec-nec-b',purpose:'closed',page:49,one:withDisposition(baseArmy2,'Frenzied Host','Reconnaissance'),two:withDisposition(armyNecrons,'Starshatter Arsenal','Priority Assets')},
  {id:'fresh-v3-tyr-sm-b',purpose:'closed',page:53,one:withDisposition(baseArmy1,'Invasion Fleet','Priority Assets'),two:withDisposition(armyMarines,'Gladius Task Force','Priority Assets')},
] as const;
interface SetupPreflightProof {
  first?:Seat;seed?:number;stoppedBeforeGameplay?:true;
  swap:boolean;dispositions:readonly string[];layoutId:string;rolloff:true;
  deployed:true;commands:number;tapeFingerprint:string;exactReplay:true;
}
/** Real engine preflight through the first legal deployment, no game or VP
 * observation. Fixed setup-only seed independent of sealed game seeds. */
export async function preflightEvaluationSetup(runtime:PracticeScenario,swap:boolean,saveTape?:(tape:Tape)=>Promise<void>):Promise<SetupPreflightProof>{
  const sim=await bootstrapPractice(runtime,999001,swap),selected=new Set<Seat>();
  let laid=false,rolled=false,deployed=false;
  for(let i=0;i<60&&!deployed;i++){
    if(sim.snapshot().firstPlayer)throw Error('Setup preflight crossed first-turn boundary');
    const owners=decisionOwners(sim.observe(1),{layouts:runtime.layouts,missionPack:runtime.missionPack});
    if(!owners.length)throw Error('Setup preflight has no actor');
    const seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0];
    const decision=await choosePracticeAction(sim.observe(seat),seat,{layouts:runtime.layouts,missionPack:runtime.missionPack,budgetMs:3000,maxSimulations:256,plannerSeed:0x50524143});
    if(!decision)throw Error('Setup preflight has no legal candidate at step '+i);
    if(decision.action.type==='chooseDisposition'){
      const expected=runtime.seats[swap?other(seat):seat].disposition;
      if(decision.action.disposition!==expected)throw Error('Preflight disposition mismatch at seat '+seat);
      selected.add(seat);
    }
    if(decision.action.type==='chooseLayout'&&decision.action.id!==runtime.layouts[0].id)throw Error('Preflight proposed wrong layout');
    const event=await sim.dispatch(seat,decision.action);
    if(event.action.type==='chooseLayout')laid=event.after.layout?.id===runtime.layouts[0].id;
    if(event.action.type==='rollSides')rolled=true;
    if(laid&&rolled&&event.action.type==='deployGrid'&&event.after.models?.some(m=>m.position))deployed=true;
  }
  const state=sim.snapshot(),dispositions=[runtime.seats[swap?2:1].disposition,runtime.seats[swap?1:2].disposition];
  if(selected.size!==2||!laid||!rolled||!deployed||state.layout?.id!==runtime.layouts[0].id||
    state.missions?.dispositions?.[1]!==dispositions[0]||state.missions?.dispositions?.[2]!==dispositions[1])
    throw Error('Setup preflight failed dispositions/layout/rolloff/deployment');
  const tape=sim.tape(),verified=await replayTape(runtime.config,tape);
  if(!verified.ok||contentHash(verified.snapshot)!==contentHash(state))throw Error('Setup preflight exact replay mismatch');
  if(saveTape)await saveTape(tape);
  return {swap,dispositions,layoutId:runtime.layouts[0].id,rolloff:true,deployed:true,commands:tape.entries.length,tapeFingerprint:contentHash(tape),exactReplay:true};
}
export async function loadEvaluationPool(poolId:EvaluationPoolId='original-v1',sourceSetupTapeDir?:string){
  if(sourceSetupTapeDir&&poolId!=='fresh-v3'&&poolId!=='fresh-v4')throw Error('Setup tape export only supports fresh-v3/fresh-v4 source preflight');
  if(poolId!=='original-v1'&&!isFreshPool(poolId))throw Error('Unknown predeclared evaluation pool '+poolId);
  const definitions=poolId==='fresh-v5'?planDefinitions.filter(p=>p.purpose==='pilot'):isFreshPool(poolId)?[...planDefinitions.filter(p=>p.purpose==='pilot'),...(poolId==='fresh-v3'||poolId==='fresh-v4'?freshV3Definitions:freshDefinitions)]:planDefinitions;
  const base=await loadPracticeScenario();
  const manifest=await readJSON<{commit:string}>('data/gdc-11th/manifest.json');
  const armies=new Map<string,Promise<ScenarioArmy>>();
  const importArmy=(a:ArmySelection)=>{
    const key=evaluationFingerprint(a);
    let promise=armies.get(key);
    if(!promise){promise=importExactArmy(a);armies.set(key,promise);}
    return promise;
  };
  const cases:EvaluationScenarioPoolEntry[]=[];
  const exclusions:{id:string;reason:string}[]=[];
  for(const [index,p] of definitions.entries()){
    try {
      const layout=base.layouts.find(l=>l.id.endsWith('p'+p.page));
      if(!layout)throw Error('Missing official Armageddon page '+p.page);
      const [one,two]=await Promise.all([importArmy(p.one),importArmy(p.two)]);
      const runtime:PracticeScenario={id:p.id,config:{...base.config,layouts:[layout]},seats:{1:one,2:two},layouts:[layout],missionPack:base.missionPack};
      const seed=p.id.startsWith('fresh-')?Number.parseInt(sha('techlab-fresh-pool-v1:opening-only:'+p.id).slice(0,8),16):plannerSeed('opening-seed:'+index+':'+p.id);
      const description=describeEvaluationScenario(runtime,seed);
      const coverage=candidateCoverage({1:one.roster,2:two.roster},{1:[one.detachment],2:[two.detachment]});
      if(!coverage.supported)throw Error('Coverage rejected: '+coverage.issues.join('; '));
      // Actual engine registration, both seat permutations, not synthetic stats.
      let preflight:SetupPreflightProof[]|undefined;
      if(isFreshPool(poolId)){
        const save=(swap:boolean)=>sourceSetupTapeDir?(tape:Tape)=>writeOnce(join(sourceSetupTapeDir,p.id+'-swap'+(swap?1:0)+'.json'),tape):undefined;
        preflight=[await preflightEvaluationSetup(runtime,false,save(false)),await preflightEvaluationSetup(runtime,true,save(true))];
      }
      else{await bootstrapPractice(runtime,description.seed,false);await bootstrapPractice(runtime,description.seed,true);}
      cases.push({description,runtime,purpose:p.purpose,source:{catalogue:manifest.commit,layoutId:layout.id,armySource:[p.one,p.two]},...(preflight?{preflight}:{})});
    } catch(error){exclusions.push({id:p.id,reason:String(error)});}
  }
  if(poolId==='fresh-v3'||poolId==='fresh-v4')assertFreshV3Source({cases,exclusions});
  if(poolId==='fresh-v5'){
    const fresh=await loadFreshV5Source(base,manifest.commit);
    cases.push(...fresh);
    assertFreshV5Source({cases,exclusions});
  }
  const seen=new Set<string>();
  for(const c of cases){const key=evaluationScenarioKey(c.description);if(seen.has(key))throw Error('Duplicate independent pool key '+key);seen.add(key);}
  return {poolId,rulesVersion:base.config.rulesVersion,cases,exclusions,poolFingerprint:evaluationFingerprint({poolId,definitions,cases:cases.map(c=>c.description),exclusions,...(poolId==='fresh-v5'?{finalEligibilitySha256:FRESH_V5_ELIGIBILITY_SHA,sourcePoolSha256:FRESH_V5_POOL_SHA,sizingDecisionSha256:FRESH_V5_SIZING_SHA}: {})})};
}

/** Frozen source-only fresh-v5 declaration. Historical source reports
 * were selected on exact setup eligibility only, not gameplay or VP. */
export const FRESH_V5_ELIGIBILITY_PATH='.practice-artifacts/fresh-v5-final-eligibility.json';
export const FRESH_V5_ELIGIBILITY_SHA='ffba25c7c8b6a54933d99b49068912a69bbcf2233a3eeff72b6de7e3bb8bc4c8';
const FRESH_V5_POOL_PATH='.practice-artifacts/fresh-v5-source-draft-combined/pool.json';
export const FRESH_V5_POOL_SHA='fb3ff404ded086e3b6fbe510886b061282ea573fd9d97ae74b6f9cc0f2ddbad7';
const FRESH_V5_SIZING_PATH='.practice-artifacts/fresh-v5-sample-design/fixed-source-sizing-decision.json';
export const FRESH_V5_SIZING_SHA='62b564ef04eddeff084f0fe80ca52f79ee3625dd988e1342e02edc64bd40bb03';
const FRESH_V5_KEY_RESERVATION_PATH='.practice-artifacts/fresh-v5-source-draft-combined/keys-only.json';
const FRESH_V5_KEY_RESERVATION_SHA='db66b0d8e91c1d550f4fcf6d86952a2c36bfe522aec3028e4eac1a0a7c6ac85c';
const FRESH_V5_DESCRIPTIONS_FP='36d5aca09f040443a8d2bd4fb3de0d507e5b63ed30141d3ccae1f3a2e211a670';
const FRESH_V5_SETUP_FP='970fe713bd2f7b32700246676f48c918bd145a523759bf789f1b3c7eae4cd89e';
const freshV5Keys=[
'e992870adf2d6192c67d6d1042369ada61458d73b47af8810b042a9f2a5112c7','d48e57bff650ada650417d6a4b16b30b89494fd0f63ef803ca534c31f54d9498','6ab3955118c5ceb2b30aba40a1ae104cf16e7f6b01c5aa807907d1ed606fd348','877aa85b35f71de86f0cc65228bf800047916d1f04aa93dfc6e1eeb8da7e7d88','dba85759cc473979e35f02b37872982bd9b18ca9df91d31f7c1e9f1a2df4e44b','7bdf31e3b25193145f29297413050e58bef8cefa7a9d483cea505d0b45bfba9b','e222d14ed8d636d5bc05dee4c0c999125d2e0cc30ddb729a67d3a80d17032d52','e9587a50e6b5424ddd1bbff4cd1a35f3a4c7f4063d7a3ade675cee8136be3d01','c6b68be916486adc0edb8b1a25c51d2fe343ea8bf4a353062fa4a0b3d69aaea9','0ae40cbab13c50e9f0a589e386f3d9dbf1c7493751208c3bada0384b666ac299','fe69dfc7bc86e8f023633c69339c5414c50fa84c4052ad8c1dc05f4db52b38dd','f2d5734533f53e65024d2abf037310fdf85063d27cc7e34395fa13b83aab27b5','f551313192a4ce0c663aa2500e9dff16e814aa379183937e7c6ca05756bd549a','be08249c40f3336884911306d9c58cb9c2aecee5695d401c57924dfdb4d80e57','6baa062c86426029c45fc4cfc30d95f4e08aa30decc3ed1686938127052f49a9'];
interface FreshV5SetupRow{
  swap:boolean;first:Seat;seed:number;filename:string;fileSha:string;tapeSha:string;commands:number;snapshotSha:string;layout:string;
  dispositions:Record<Seat,string>;exactReplay:boolean;stoppedBeforeGameplay:boolean;path?:string;
}
interface FreshV5SourceRow{
 id:string;order:number;key:string;description:EvaluationScenario;layout:string;layoutHash:string;rulesVersion:string;missionPackHash:string;
 coverage:{supported:boolean;issues:string[]};rosters:Record<Seat,ScenarioArmy>;setups:FreshV5SetupRow[];
 rosterEvidence:{id:string;file:string;detachment:string;disposition:string;detachmentPoints:number;points:number;rosterHash:string;
 units:{name:string;points:number;cardId:string;physical:string[];profiles:string[];registeredProfiles:{name:string;count?:number}[];footprint:unknown}[]}[];
}
interface FreshV5CombinedCase{
 id:string;key:string;order:number;draft:string;draftOrder:number;description:EvaluationScenario;layout:string;mission:string;rulesVersion:string;
 sourceCasePath:string;sourceCaseSha:string;rosterHashes:string[];setupProofs:FreshV5SetupRow[];
}
interface FreshV5CombinedPool{
 version:string;status:string;baseCommit:string;eligible:number;setupProofs:number;acceptedSetupCommands:number;gameplayMatches:number;forbiddenKeys:string[];
 learningProposedKeys:string[];historicalKeys:{path:string;sha256:string;count:number};cases:FreshV5CombinedCase[];
 declaredOrder:{dir:string;declared:number;eligible:number;exclusions:number;sourceDeclaration:string;sourceDeclarationSha:string;canonicalDeclarationSha:string;sourcePool:string;sourcePoolSha:string;canonicalPoolSha:string}[];
 exclusions:unknown[];
}
interface FreshV5Eligibility{
 schema:string;status:string;sourcePool:{path:string;sha256:string};historicalKeyMetadata:{path:string;sha256:string;count:number};
 newCurriculumSourcePlan:{path:string;sha256:string;keys:string[]};excludedKeyCount:number;orderedScenarioKeys:string[];orderedScenarioIds:string[];priorManifestShas:string[];
 minimumScenarios:number;targetEffect:number;bootstrapSamples:number;bootstrapSeed:number;decisionMs:number;maxSimulationsPerDecision:number;maxDecisionsPerGame:number;maxGameMs:number;p95DecisionMs:number;maxFallbackRate:number;games:number;
 sourceSetupProofs:number;priorDisclosedClosedKeyCount:number;
}
export async function readFreshV5Eligibility(){
 const e=await readPinnedJSON<FreshV5Eligibility>(FRESH_V5_ELIGIBILITY_PATH,FRESH_V5_ELIGIBILITY_SHA);
 const sizing=await readPinnedJSON<{schema:string;sourcePoolSha256:string;keyReservationSha256:string;sourceCases:number;minimumScenarios:number;mirroredGames:number;targetEffect:number;bootstrapSamples:number;bootstrapSeed:number;decisionMs:number;maxSimulations:number;maxDecisions:number;maxGameMs:number;p95DecisionMs:number;maxFallbackRate:number;priorClosedOutcomeReadForDesign:boolean;adaptiveRetry:boolean;earlyStop:boolean}>(FRESH_V5_SIZING_PATH,FRESH_V5_SIZING_SHA);
 const keys=await readPinnedJSON<{count:number;keys:string[];sourcePoolSha:string}>(FRESH_V5_KEY_RESERVATION_PATH,FRESH_V5_KEY_RESERVATION_SHA);
 if(sizing.schema!=='practice-fresh-v5-source-sizing-decision/v1'||sizing.sourcePoolSha256!==FRESH_V5_POOL_SHA||sizing.keyReservationSha256!==FRESH_V5_KEY_RESERVATION_SHA||
   sizing.sourceCases!==15||sizing.mirroredGames!==60||sizing.priorClosedOutcomeReadForDesign!==false||sizing.adaptiveRetry!==false||sizing.earlyStop!==false||
   keys.count!==15||keys.sourcePoolSha!==FRESH_V5_POOL_SHA||canonicalEvaluationJSON(keys.keys)!==canonicalEvaluationJSON(freshV5Keys))
   throw Error('fresh-v5 fixed sizing decision/key reservation mismatch');
 assertFreshV5Criterion({decisionMs:sizing.decisionMs,maxSimulationsPerDecision:sizing.maxSimulations,maxDecisionsPerGame:sizing.maxDecisions,maxGameMs:sizing.maxGameMs},sizing,true);
 if(e.schema!=='techlab-fresh-v5-final-eligibility/v1'||e.sourcePool.path!==FRESH_V5_POOL_PATH||e.sourcePool.sha256!==FRESH_V5_POOL_SHA||
   canonicalEvaluationJSON(e.orderedScenarioKeys)!==canonicalEvaluationJSON(freshV5Keys)||e.minimumScenarios!==15||e.games!==60||e.sourceSetupProofs!==60||
   e.excludedKeyCount!==41||e.priorDisclosedClosedKeyCount!==24||canonicalEvaluationJSON(e.priorManifestShas)!==canonicalEvaluationJSON(freshV5RequiredPriorHashes))
   throw Error('fresh-v5 final eligibility pin mismatch');
 return e;
}
async function loadFreshV5Source(base:PracticeScenario,commit:string):Promise<EvaluationScenarioPoolEntry[]>{
 const e=await readFreshV5Eligibility(),p=await readPinnedJSON<FreshV5CombinedPool>(FRESH_V5_POOL_PATH,FRESH_V5_POOL_SHA);
 const history=await readPinnedJSON<{keys:string[];count:number}>(e.historicalKeyMetadata.path,e.historicalKeyMetadata.sha256);
 const curriculum=await readPinnedJSON<{scenarioRows:{scenarioKey:string}[]}>(e.newCurriculumSourcePlan.path,e.newCurriculumSourcePlan.sha256);
 const newKeys=curriculum.scenarioRows.map(r=>r.scenarioKey).sort(),forbidden=[...new Set([...history.keys,...newKeys])].sort();
 if(p.version!=='fresh-v5-source-draft-combined-v1'||p.gameplayMatches!==0||p.eligible!==15||p.setupProofs!==60||p.acceptedSetupCommands!==1504||p.exclusions.length!==15||
   p.declaredOrder.length!==3||history.count!==33||history.keys.length!==33||newKeys.length!==8||canonicalEvaluationJSON(newKeys)!==canonicalEvaluationJSON(e.newCurriculumSourcePlan.keys)||
   forbidden.length!==41||canonicalEvaluationJSON(forbidden)!==canonicalEvaluationJSON([...p.forbiddenKeys].sort())||
   canonicalEvaluationJSON(newKeys)!==canonicalEvaluationJSON([...p.learningProposedKeys].sort())||
   p.cases.some(c=>forbidden.includes(c.key))||canonicalEvaluationJSON(p.cases.map(c=>c.key))!==canonicalEvaluationJSON(e.orderedScenarioKeys)||
   canonicalEvaluationJSON(p.cases.map(c=>c.id))!==canonicalEvaluationJSON(e.orderedScenarioIds))
   throw Error('fresh-v5 source eligibility, exclusion or order mismatch');
 const ordered:FreshV5SourceRow[]=[];
 for(const d of p.declaredOrder){
   const declaration=await readPinnedJSON<{sourceHashes:Record<string,string>;definitions:{id:string;order:number}[]}>(d.sourceDeclaration,d.sourceDeclarationSha);
   const pool=await readPinnedJSON<{cases:FreshV5SourceRow[];eligible:number;exclusions:unknown[];gameplayCommands:number;scoreRead:boolean;declarationSha:string;sourceHashes:Record<string,string>}>(d.sourcePool,d.sourcePoolSha);
   if(contentHash(declaration)!==d.canonicalDeclarationSha||contentHash(pool)!==d.canonicalPoolSha||
     declaration.definitions.length!==d.declared||pool.eligible!==d.eligible||pool.exclusions.length!==d.exclusions||
     pool.gameplayCommands!==0||pool.scoreRead!==false||pool.declarationSha!==d.canonicalDeclarationSha||
     canonicalEvaluationJSON(pool.sourceHashes)!==canonicalEvaluationJSON(declaration.sourceHashes))
     throw Error('fresh-v5 historical declaration/source pool mismatch');
   for(const path of ['apps/server/practice/scenarios.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',
     ...Object.keys(declaration.sourceHashes).filter(k=>k.startsWith('data/gdc-11th/')&&k.endsWith('.json'))]){
     if(declaration.sourceHashes[path]!==sha(await readFile(path)))throw Error('fresh-v5 source catalogue/config drift '+path);
   }
   if(pool.cases.some((r,i)=>!declaration.definitions.some(d=>d.id===r.id&&d.order===r.order)||(i>0&&pool.cases[i-1].order>=r.order)))
     throw Error('fresh-v5 eligible cases not in declared source order');
   ordered.push(...pool.cases);
 }
 if(canonicalEvaluationJSON(ordered.map(r=>r.key))!==canonicalEvaluationJSON(freshV5Keys))throw Error('fresh-v5 merged draft source order mismatch');
 const result:EvaluationScenarioPoolEntry[]=[];let accepted=0;
 for(const [i,c] of p.cases.entries()){
   const row=await readPinnedJSON<FreshV5SourceRow>(c.sourceCasePath,c.sourceCaseSha);
   const layout=base.layouts.find(l=>l.id===row.layout);
   if(c.order!==i+1||row.id!==c.id||row.key!==c.key||row.order!==c.draftOrder||canonicalEvaluationJSON(row)!==canonicalEvaluationJSON(ordered[i])||
     !layout||row.rulesVersion!==base.config.rulesVersion||row.layoutHash!==contentHash([layout])||row.missionPackHash!==contentHash(base.missionPack)||
     !row.coverage.supported||row.coverage.issues.length||row.rosterEvidence.length!==2||
     canonicalEvaluationJSON(row.description)!==canonicalEvaluationJSON(c.description)||canonicalEvaluationJSON(row.rosterEvidence.map(r=>r.rosterHash))!==canonicalEvaluationJSON(c.rosterHashes))
     throw Error('fresh-v5 exact roster/mission/layout source drift '+c.id);
   const runtime:PracticeScenario={id:row.id,seats:row.rosters,layouts:[layout],missionPack:base.missionPack,config:{...base.config,layouts:[layout]}};
   const desc=describeEvaluationScenario(runtime,row.description.seed);
   if(canonicalEvaluationJSON(desc)!==canonicalEvaluationJSON(row.description)||evaluationScenarioKey(desc)!==c.key)
     throw Error('fresh-v5 source scenario or opening seed identity mismatch '+c.id);
   const coverage=candidateCoverage({1:row.rosters[1].roster,2:row.rosters[2].roster},{1:[row.rosters[1].detachment],2:[row.rosters[2].detachment]});
   if(!coverage.supported)throw Error('fresh-v5 current candidate coverage rejected '+c.id);
   const armies:ArmySelection[]=[];
   for(const seat of [1,2] as const){
     const army=row.rosters[seat],ev=row.rosterEvidence[seat-1];
     if(contentHash(army.roster)!==ev.rosterHash||army.detachment!==ev.detachment||army.disposition!==ev.disposition||
       ev.units.length!==army.roster.length||ev.points!==ev.units.reduce((n,u)=>n+u.points,0)||!(await detachmentSelection(army.roster,[army.detachment],army.faction)).ready)
       throw Error('fresh-v5 roster registration/source mismatch '+c.id);
     const catalogue=await readJSON<any>('data/gdc-11th/'+commit+'/'+ev.file+'.json');
     const det=catalogue.detachments.find((d:any)=>d.name.en===ev.detachment);
     if(!det||det.detachmentPoints!==ev.detachmentPoints||!(det.forceDispositions??[]).some((d:any)=>d.name.en===ev.disposition))
       throw Error('fresh-v5 detachment/disposition catalogue mismatch '+c.id);
     for(const [j,u] of army.roster.entries()){
       const v=ev.units[j],m=u.models[0],card=catalogue.datasheets.find((d:any)=>d.name.en===v.name);
       const price=card?.points?.find((x:any)=>x.models==='1'&&!x.keyword&&!x.faction&&!x.detachment);
       const physical=card?.wargearOptions?.find((x:any)=>x.instruction.en==='Default Wargear')?.options?.map((x:any)=>x.name.en);
       const profiles=[...(card?.rangedWeapons??[]).flatMap((g:any)=>g.profiles),...(card?.meleeWeapons??[]).flatMap((g:any)=>g.profiles)];
       const modes=physical?.flatMap((w:string)=>profiles.filter(p=>p.name.en===w).length===1?[w]:profiles.filter(p=>p.name.en.startsWith(w+' – ')).map(p=>p.name.en));
       if(!card||card.id!==v.cardId||Number(price?.cost)!==v.points||u.name!==v.name||u.points!==v.points||u.models.length!==1||m.count!==1||m.unresolvedWeapons?.length||!m.footprint||
         canonicalEvaluationJSON(physical)!==canonicalEvaluationJSON(v.physical)||canonicalEvaluationJSON(modes)!==canonicalEvaluationJSON(v.profiles)||
         canonicalEvaluationJSON(m.footprint)!==canonicalEvaluationJSON(v.footprint)||
         canonicalEvaluationJSON(m.weapons?.map(w=>({name:w.name,count:w.count})))!==canonicalEvaluationJSON(v.registeredProfiles))
         throw Error('fresh-v5 exact catalogue card/default footprint/profile mismatch '+c.id+'/'+u.name);
     }
     armies.push({file:ev.file,faction:army.faction,detachment:army.detachment,disposition:army.disposition,units:ev.units.map(u=>[u.name,...u.profiles])});
   }
   if(row.setups.length!==4||c.setupProofs.length!==4||new Set(row.setups.map(s=>s.swap+':'+s.first)).size!==4)
     throw Error('fresh-v5 expected all four setup orientation/first-turn proofs '+c.id);
   const proofs:SetupPreflightProof[]=[];
   for(const swap of [false,true])for(const first of [1,2] as const){
     const a=row.setups.find(s=>s.swap===swap&&s.first===first),b=c.setupProofs.find(s=>s.swap===swap&&s.first===first);
     if(!a||!b||canonicalEvaluationJSON({...a,path:b.path})!==canonicalEvaluationJSON(b)||b.path!==posix.join(posix.dirname(c.sourceCasePath),a.filename)||
       !a.exactReplay||!a.stoppedBeforeGameplay||a.seed!==desc.openingSeeds?.[first]||a.layout!==row.layout)
       throw Error('fresh-v5 setup proof identity mismatch '+c.id);
     const tape=await readPinnedJSON<Tape>(b.path,a.fileSha);
     if(contentHash(tape)!==a.tapeSha||tape.rulesVersion!==row.rulesVersion||tape.entries.length!==a.commands||tape.entries.at(-1)?.action.type!=='readyForFirstTurn'||
       openingTapeIssue(tape,a.seed,first))throw Error('fresh-v5 exact opening-only tape/rolloff proof mismatch '+c.id);
     for(const seat of [1,2] as const){
       const own=row.rosters[swap?other(seat):seat],reg=tape.entries.find(x=>x.actor===seat&&x.action.type==='setRoster')?.action,disp=tape.entries.find(x=>x.actor===seat&&x.action.type==='chooseDisposition')?.action;
       if(!reg||reg.type!=='setRoster'||contentHash(reg.roster)!==contentHash(own.roster)||reg.armyFaction!==own.faction||reg.detachments?.join(',')!==own.detachment||
         !disp||disp.type!=='chooseDisposition'||disp.disposition!==own.disposition)
         throw Error('fresh-v5 exact setup roster/disposition mismatch');
     }
     // Source boundary: first-turn roll-off is the last accepted command.
     // No attack, post-roll movement or scored game is allowed in proof.
     if(!tape.entries.some(x=>x.action.type==='chooseLayout'&&x.action.id===layout.id)||!tape.entries.some(x=>x.action.type==='deployGrid')||
       tape.entries.slice(0,-1).some(x=>x.action.type==='readyForFirstTurn'&&x.random.length>0))
       throw Error('fresh-v5 setup crossed opening boundary');
     const exact=await replayTape(runtime.config,tape);
     if(!exact.ok||exact.steps!==a.commands||contentHash(exact.snapshot)!==a.snapshotSha||exact.snapshot.firstPlayer!==first||
       exact.snapshot.layout?.id!==layout.id||canonicalEvaluationJSON(exact.snapshot.missions?.dispositions)!==canonicalEvaluationJSON(a.dispositions)||
       exact.snapshot.finished||exact.snapshot.round!==1||exact.snapshot.phase!==0)
       throw Error('fresh-v5 current engine exact setup replay failed '+c.id);
     const disposition=[row.rosters[swap?2:1].disposition,row.rosters[swap?1:2].disposition];
     proofs.push({swap,first,seed:a.seed,stoppedBeforeGameplay:true,dispositions:disposition,layoutId:layout.id,rolloff:true,deployed:true,commands:a.commands,tapeFingerprint:a.tapeSha,exactReplay:true});
     accepted+=a.commands;
   }
   result.push({description:desc,runtime,purpose:'closed',source:{catalogue:commit,layoutId:layout.id,armySource:[armies[0],armies[1]]},preflight:proofs});
 }
 if(accepted!==p.acceptedSetupCommands)throw Error('fresh-v5 setup command count mismatch');
 return result;
}
function assertFreshV5Source(pool:{cases:EvaluationScenarioPoolEntry[];exclusions:{id:string;reason:string}[]}){
 const closed=pool.cases.filter(c=>c.purpose==='closed'),pilots=pool.cases.filter(c=>c.purpose==='pilot');
 if(pool.exclusions.length||evaluationFingerprint(pool.cases.map(c=>c.description))!==FRESH_V5_DESCRIPTIONS_FP||evaluationFingerprint(closed.map(c=>({description:c.description,preflight:c.preflight})))!==FRESH_V5_SETUP_FP||canonicalEvaluationJSON(closed.map(c=>evaluationScenarioKey(c.description)))!==canonicalEvaluationJSON(freshV5Keys)||
   canonicalEvaluationJSON(pilots.map(c=>evaluationScenarioKey(c.description)))!==canonicalEvaluationJSON(freshV3PilotKeys)||
   closed.some(c=>c.preflight?.length!==4||new Set(c.preflight.map(s=>s.swap+':'+s.first)).size!==4||
     c.preflight.some(s=>!s.exactReplay||!s.stoppedBeforeGameplay||!s.first||s.seed!==c.description.openingSeeds?.[s.first])))
   throw Error('fresh-v5 source identities/setup drift or arbitrary pool shrink');
}
function assertFreshV5Criterion(budget:EvaluationBudget,criterion:{targetEffect:number;minimumScenarios:number}&Partial<AdmissionCriterion>,full:boolean){
 if(budget.decisionMs!==3000||budget.maxSimulationsPerDecision!==256||budget.maxDecisionsPerGame!==600||budget.maxGameMs!==180000||
   criterion.targetEffect!==.30||criterion.minimumScenarios!==15||
   full&&(criterion.bootstrapSamples!==10000||criterion.bootstrapSeed!==72431||criterion.p95DecisionMs!==2700||criterion.maxFallbackRate!==.25))
   throw Error('fresh-v5 criterion/budget pinned to all 15 scenarios, 60 games, unchanged admission gate');
}
/** Source metadata only: never examine a game's result, labels or model
 * metrics. Diversity source preflight is setup-only and already frozen. */
interface OnpolicySourceReference {sourcePreflightPath:string;sourcePreflightSha256:string;sourcePlanPath:string;sourcePlanSha256:string}
interface TrainingLineageEntry extends OnpolicySourceReference {scenarioId:string;roleOnpolicy?:OnpolicySourceReference}
interface RoleOnpolicyPlan {version:string;runtimeCommit:string;sourceLineage:{planPath:string;planSha256:string;preflightPath:string;preflightSha256:string};
  sourceHashes:Record<string,string>;assignments:PracticeParentAssignment[];splitSha:string;scenarios:DiversityScenarioProof[]}
interface RoleOnpolicyPreflight {plan:RoleOnpolicyPlan;planSha:string;results:{scenarioId:string;swap:boolean;steps:number;exactReplay:boolean;tapeSha:string;filename:string}[]}
interface DiversityScenarioProof {id:string;rosters:Record<Seat,ScenarioArmy>;rosterHashes:string[];layout:string;layoutHash:string;missionPackHash:string;rulesVersion:string}
interface DiversitySetupEvidence {scenario:string;swap:boolean;setupCommands:number;layout:string;pairing:string[];exactReplay:boolean;tapeSha:string;tapeFile:string}
interface DiversityPreflight {version:string;frozenRuntimeCommit:string;sourceHashes:Record<string,string>;evidence:DiversitySetupEvidence[];exclusions:unknown[];scenarios:DiversityScenarioProof[]}
interface DiversityPlan {version:string;frozenRuntimeCommit:string;preflightSha:string;sourceHashes:Record<string,string>;assignments:PracticeParentAssignment[];splitSha:string}
const acceptedDiversityIds=['diversity-v2-tyr-necron-starshatter','diversity-v2-ec-sm-ironstorm'];
async function readPinnedJSON<T>(path:string,digest:string):Promise<T>{
  if(typeof path!=='string'||typeof digest!=='string'||! /^[a-f0-9]{64}$/.test(digest))throw Error('Missing training source artifact path/SHA');
  const bytes=await readFile(path);if(sha(bytes)!==digest)throw Error('Training source artifact SHA256 mismatch: '+path);
  return JSON.parse(bytes.toString('utf8')) as T;
}
/** Additional on-policy parents use the SAME disclosed roster/layout keys.
 * Verify the source-only pregame plan, both seat setup tapes, and exact parent
 * split. No match outcomes, opportunity labels, or ranking scores read here. */
async function verifiedRoleOnpolicySource(entry:TrainingLineageEntry,original:DiversityPreflight,base:PracticeScenario){
  const ref=entry.roleOnpolicy;
  if(!ref)return [];
  if(Object.keys(ref).sort().join(',')!=='sourcePlanPath,sourcePlanSha256,sourcePreflightPath,sourcePreflightSha256')
    throw Error('Invalid role-onpolicy source reference');
  const plan=await readPinnedJSON<RoleOnpolicyPlan>(ref.sourcePlanPath,ref.sourcePlanSha256);
  const preflight=await readPinnedJSON<RoleOnpolicyPreflight>(ref.sourcePreflightPath,ref.sourcePreflightSha256);
  const lineage={planPath:entry.sourcePlanPath,planSha256:entry.sourcePlanSha256,preflightPath:entry.sourcePreflightPath,preflightSha256:entry.sourcePreflightSha256};
  if(plan.version!=='role-onpolicy-v1'||! /^[a-f0-9]{40}$/.test(plan.runtimeCommit)||
    canonicalEvaluationJSON(plan.sourceLineage)!==canonicalEvaluationJSON(lineage)||
    canonicalEvaluationJSON(plan.scenarios)!==canonicalEvaluationJSON(original.scenarios)||
    preflight.planSha!==contentHash(plan)||canonicalEvaluationJSON(preflight.plan)!==canonicalEvaluationJSON(plan)||
    !Array.isArray(preflight.results)||preflight.results.length!==4||
    new Set(preflight.results.map(x=>x.scenarioId+':'+x.swap)).size!==4||
    !Array.isArray(plan.assignments)||plan.assignments.length!==6)
    throw Error('Role-onpolicy preflight/plan or original scenario lineage mismatch');
  const split=createPracticeSplitManifest(plan.assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split})));
  if(split.sha256!==plan.splitSha||split.parents.length!==6||
      split.parents.some(p=>!acceptedDiversityIds.includes(p.scenarioId))||
      split.parents.filter(p=>p.split==='train').length!==3||split.parents.filter(p=>p.split==='validation').length!==3)
    throw Error('Role-onpolicy source split mismatch');
  for(const path of ['apps/server/practice/scenarios.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json'])
    if(plan.sourceHashes[path]!==sha(await readFile(path)))
      throw Error('Role-onpolicy source configuration hash mismatch '+path);
  const r=original.scenarios.find(x=>x.id===entry.scenarioId),layout=base.layouts.find(l=>l.id===r?.layout);
  if(!r||!layout)throw Error('Role-onpolicy scenario missing original layout');
  for(const swap of [false,true]){
    const rows=preflight.results.filter(x=>x.scenarioId===entry.scenarioId&&x.swap===swap);
    if(rows.length!==1||!rows[0].exactReplay||! /^[a-zA-Z0-9_-]+\.json$/.test(rows[0].filename))
      throw Error('Invalid role-onpolicy setup proof');
    const e=rows[0],tape=await readJSON<Tape>(join(dirname(ref.sourcePreflightPath),e.filename));
    if(contentHash(tape)!==e.tapeSha||tape.rulesVersion!==r.rulesVersion||tape.entries.length!==e.steps)
      throw Error('Role-onpolicy setup tape fingerprint mismatch');
    for(const seat of [1,2] as const){
      const own=r.rosters[swap?other(seat):seat],registration=tape.entries.find(x=>x.actor===seat&&x.action.type==='setRoster')?.action,
        disposition=tape.entries.find(x=>x.actor===seat&&x.action.type==='chooseDisposition')?.action;
      if(!registration||registration.type!=='setRoster'||contentHash(registration.roster)!==contentHash(own.roster)||
        registration.armyFaction!==own.faction||registration.detachments?.join(',')!==own.detachment||
        !disposition||disposition.type!=='chooseDisposition'||disposition.disposition!==own.disposition)
        throw Error('Role-onpolicy setup roster/disposition mismatch at seat '+seat);
    }
    if(!tape.entries.some(x=>x.action.type==='chooseLayout'&&x.action.id===layout.id)||
      !tape.entries.some(x=>x.action.type==='rollSides')||!tape.entries.some(x=>x.action.type==='deployGrid')||
      tape.entries.some(x=>x.action.type==='readyForFirstTurn'))
      throw Error('Role-onpolicy tape is not setup-only proof');
  }
  return split.parents;
}
async function verifiedDiversityScenario(entry:TrainingLineageEntry,base:PracticeScenario,parents:PracticeParentAssignment[]){
  if(!acceptedDiversityIds.includes(entry.scenarioId))throw Error('Unknown training scenario lineage '+entry.scenarioId);
  const proof=await readPinnedJSON<DiversityPreflight>(entry.sourcePreflightPath,entry.sourcePreflightSha256);
  const plan=await readPinnedJSON<DiversityPlan>(entry.sourcePlanPath,entry.sourcePlanSha256);
  if(proof.version!=='diversity-preflight-v4'||plan.version!=='diversity-v4'||proof.exclusions.length||
    plan.preflightSha!==contentHash(proof)||plan.frozenRuntimeCommit!==proof.frozenRuntimeCommit||
    canonicalEvaluationJSON(plan.sourceHashes)!==canonicalEvaluationJSON(proof.sourceHashes))
    throw Error('Diversity preflight/plan integrity mismatch');
  const sourceSplit=createPracticeSplitManifest(plan.assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split})));
  if(sourceSplit.sha256!==plan.splitSha)throw Error('Diversity plan split fingerprint mismatch');
  const additionalParents=await verifiedRoleOnpolicySource(entry,proof,base);
  if(new Set([...sourceSplit.parents,...additionalParents].map(p=>p.parentGameId)).size!==sourceSplit.parents.length+additionalParents.length)
    throw Error('Duplicate parent across pinned diversity and role-onpolicy source plans');
  for(const parent of parents){
    if(![...sourceSplit.parents,...additionalParents].some(p=>p.parentGameId===parent.parentGameId&&p.scenarioId===parent.scenarioId&&p.split===parent.split))
      throw Error('Training parent absent from pinned diversity source plan '+parent.parentGameId);
  }
  // Runtime policy may evolve; actual catalogue, maps, mission data and
  // source base-scenario definition are fixed by the training proof.
  const configurationPaths=['apps/server/practice/scenarios.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',
    ...Object.keys(proof.sourceHashes).filter(p=>p.startsWith('data/gdc-11th/')&&p.endsWith('.json'))];
  for(const path of new Set(configurationPaths))if(proof.sourceHashes[path]!==contentHash(await readFile(path,'utf8')))
    throw Error('Diversity source configuration hash mismatch '+path);
  const records=proof.scenarios.filter(s=>s.id===entry.scenarioId);
  if(records.length!==1)throw Error('Missing unique diversity scenario source '+entry.scenarioId);
  const r=records[0],layout=base.layouts.find(l=>l.id===r.layout);
  if(!layout||base.config.rulesVersion!==r.rulesVersion||r.layoutHash!==contentHash([layout])||
     r.missionPackHash!==contentHash(base.missionPack)||canonicalEvaluationJSON(r.rosterHashes)!==canonicalEvaluationJSON([contentHash(r.rosters[1].roster),contentHash(r.rosters[2].roster)]))
    throw Error('Diversity roster/layout/mission fingerprint mismatch');
  const scenario:PracticeScenario={id:r.id,seats:r.rosters,layouts:[layout],missionPack:base.missionPack,config:{...base.config,layouts:[layout]}};
  const description=describeEvaluationScenario(scenario,1);
  const pair=[base.missionPack.primary[r.rosters[1].disposition][r.rosters[2].disposition],base.missionPack.primary[r.rosters[2].disposition][r.rosters[1].disposition]];
  for(const swap of [false,true]){
    const evidence=proof.evidence.filter(e=>e.scenario===r.id&&e.swap===swap);
    if(evidence.length!==1)throw Error('Missing unique diversity seat orientation proof');
    const e=evidence[0];
    if(!e.exactReplay||e.layout!==layout.id||pairKey(e.pairing)!==pairKey(pair)||! /^[a-zA-Z0-9_-]+\.json$/.test(e.tapeFile))
      throw Error('Invalid diversity setup proof');
    const tape=await readJSON<Tape>(join(dirname(entry.sourcePreflightPath),e.tapeFile));
    if(contentHash(tape)!==e.tapeSha||tape.rulesVersion!==r.rulesVersion||tape.entries.length!==e.setupCommands)
      throw Error('Diversity setup tape fingerprint mismatch');
    for(const seat of [1,2] as const){
      const own=r.rosters[swap?other(seat):seat],registration=tape.entries.find(x=>x.actor===seat&&x.action.type==='setRoster')?.action,
        disposition=tape.entries.find(x=>x.actor===seat&&x.action.type==='chooseDisposition')?.action;
      if(!registration||registration.type!=='setRoster'||contentHash(registration.roster)!==contentHash(own.roster)||
        registration.armyFaction!==own.faction||registration.detachments?.join(',')!==own.detachment||
        !disposition||disposition.type!=='chooseDisposition'||disposition.disposition!==own.disposition)
        throw Error('Diversity setup roster/disposition mismatch at seat '+seat);
    }
    if(!tape.entries.some(x=>x.action.type==='chooseLayout'&&x.action.id===layout.id)||
       !tape.entries.some(x=>x.action.type==='rollSides')||!tape.entries.some(x=>x.action.type==='deployGrid')||
       tape.entries.some(x=>x.action.type==='readyForFirstTurn'))
      throw Error('Diversity tape is not setup-only layout/rolloff/deployment proof');
  }
  return evaluationScenarioKey(description);
}
/** V2 lineage admits the exact source-pinned, disclosed attack-staging
 * pregame plan, never reads parent games, outcomes or branch labels. The raw
 * hash pins are deliberate: a locally rehashed fake preflight is not lineage. */
interface AttackStagingSourceReference {
  sourcePlanPath:string;sourcePlanSha256:string;sourcePreflightPath:string;sourcePreflightSha256:string;
  sourceSplitPath:string;sourceSplitSha256:string;reservedMetadataPath:string;reservedMetadataSha256:string;
}
interface AttackStagingScenario extends DiversityScenarioProof {scenarioKey:string;coverage:{supported:boolean;issues:string[]}}
interface AttackStagingPlan {
  version:string;runtimeCommit:string;sourceHashes:Record<string,string>;reservedMetadataSha:string;
  existingPreflightSha:string;priorTrainingPlanSha:string;splitSha:string;exclusions:unknown[];
  scenarioRows:AttackStagingScenario[];assignments:(PracticeParentAssignment&{scenario:number;swap:boolean;actor:Seat;seed:number;family:string;style:string})[];
  rosterEvidence:{id:string;faction:string;detachment:string;disposition:string;rosterSha:string;points:number;detachmentPoints:number;
    expected:{name:string;points:number;weapons:string[];defaultPhysical:string[];cardId:string}[]}[];
}
interface AttackStagingPreflight {plan:AttackStagingPlan;planSha:string;setup:{id:string;swap:boolean;steps:number;exactReplay:boolean;tapeSha:string;filename:string}[]}
const attackStagingSourcePins={
  sourcePlanSha256:'8e065aaad6c44740fc5642c5dd931e5ee374db5de6f23f9b62b0a7bef233b298',
  sourcePreflightSha256:'f8e5ebf0f41b054992c834f12f58ac88f225a6e94d69630faae5599d811be5e9',
  sourceSplitSha256:'46810e4fdb61e24db2bb4738f0d483f8f8f70221317489eae712a86b9381238b',
  reservedMetadataSha256:'763321aceba6fa7884c802af43236380f9f0d0aeb72be9211f57306b7cd0d5f1',
};
const attackStagingScenarioKeys:Record<string,string>={
  'diversity-v2-tyr-necron-starshatter':'79c679af8eff5e5b9797b534477b8ca4779604fb38c65c7870ced45d10b9b21a',
  'diversity-v2-ec-sm-ironstorm':'51628a92e218f1e4760b2272ce682d996b8fd3f51d401aaa8287c2af4ce6a9b1',
  'movement-confirmation-v1-tyr-necron-destroyers':'84ff802a275172aa24871bfc3ff2dbdaee480f742faef07cb1001320242a49df',
  'movement-confirmation-v1-ec-sm-armour-variant':'fcdeb319b4edd9ad7394dfa15bf4479e0e7477f815dda6b5cda617c55e211487',
};
async function verifiedAttackStagingSource(ref:AttackStagingSourceReference,base:PracticeScenario){
  const fields=['sourcePlanPath','sourcePlanSha256','sourcePreflightPath','sourcePreflightSha256','sourceSplitPath','sourceSplitSha256','reservedMetadataPath','reservedMetadataSha256'];
  if(!ref||canonicalEvaluationJSON(Object.keys(ref).sort())!==canonicalEvaluationJSON(fields.sort())||
    Object.entries(attackStagingSourcePins).some(([k,v])=>ref[k as keyof AttackStagingSourceReference]!==v))
    throw Error('Attack-staging source reference missing exact pinned provenance');
  const plan=await readPinnedJSON<AttackStagingPlan>(ref.sourcePlanPath,ref.sourcePlanSha256);
  const preflight=await readPinnedJSON<AttackStagingPreflight>(ref.sourcePreflightPath,ref.sourcePreflightSha256);
  await readPinnedJSON(ref.sourceSplitPath,ref.sourceSplitSha256);
  const sourceSplit=readPracticeSplitManifest(ref.sourceSplitPath);
  const reserved=await readPinnedJSON<{schema:string;count:number;keys:string[]}>(ref.reservedMetadataPath,ref.reservedMetadataSha256);
  if(plan.version!=='attack-staging-parents-v1'||plan.runtimeCommit!=='7f99096a44a07bd195d15c775efa78cb31f38552'||
    plan.reservedMetadataSha!==ref.reservedMetadataSha256||plan.exclusions.length||
    preflight.planSha!==contentHash(plan)||canonicalEvaluationJSON(preflight.plan)!==canonicalEvaluationJSON(plan)||
    reserved.schema!=='techlab-reserved-scenario-keys-only/v1'||reserved.count!==26||reserved.keys.length!==26||new Set(reserved.keys).size!==26||
    !Array.isArray(plan.scenarioRows)||canonicalEvaluationJSON(plan.scenarioRows.map(r=>r.id))!==canonicalEvaluationJSON(Object.keys(attackStagingScenarioKeys))||
    !Array.isArray(plan.assignments)||plan.assignments.length!==16||!Array.isArray(preflight.setup)||preflight.setup.length!==8||
    new Set(preflight.setup.map(x=>x.id+':'+x.swap)).size!==8)
    throw Error('Attack-staging source plan/preflight integrity mismatch');
  const assignmentSplit=createPracticeSplitManifest(plan.assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split})));
  if(assignmentSplit.sha256!==plan.splitSha||sourceSplit.sha256!==plan.splitSha||
    canonicalEvaluationJSON(sourceSplit)!==canonicalEvaluationJSON(assignmentSplit)||
    sourceSplit.parents.filter(p=>p.split==='train').length!==8||sourceSplit.parents.filter(p=>p.split==='validation').length!==8||
    new Set(plan.assignments.map(a=>a.seed)).size!==16)
    throw Error('Attack-staging source parent split fingerprint mismatch');
  // The exact historical runtime/source hash table is bound by the raw plan
  // hash above. Evolving policies are expected; the source configuration,
  // catalogue and original pregame generator must remain identical.
  const configurationPaths=['apps/server/practice/scenarios.ts','data/gdc-11th/manifest.json',
    'data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json','scripts/practice/attack-staging-parents.ts',
    ...Object.keys(plan.sourceHashes).filter(p=>p.startsWith('data/gdc-11th/')&&p.endsWith('.json'))];
  for(const path of new Set(configurationPaths))if(plan.sourceHashes[path]!==sha(await readFile(path)))
    throw Error('Attack-staging source configuration hash mismatch '+path);
  for(const [i,r] of plan.scenarioRows.entries()){
    const assigned=plan.assignments.filter(a=>a.scenarioId===r.id);
    if(assigned.length!==4||assigned.some(a=>a.scenario!==i||a.swap!==(a.split==='validation')||a.style!=='legacy')||
      ['train','validation'].some(split=>assigned.filter(a=>a.split===split).length!==2||
        new Set(assigned.filter(a=>a.split===split).map(a=>a.actor)).size!==2||new Set(assigned.filter(a=>a.split===split).map(a=>a.family)).size!==2))
      throw Error('Attack-staging parent assignment identity/orientation mismatch');
    const layout=base.layouts.find(l=>l.id===r.layout);
    if(!layout||base.config.rulesVersion!==r.rulesVersion||r.layoutHash!==contentHash([layout])||r.missionPackHash!==contentHash(base.missionPack)||
      canonicalEvaluationJSON(r.rosterHashes)!==canonicalEvaluationJSON([contentHash(r.rosters[1].roster),contentHash(r.rosters[2].roster)])||
      !r.coverage.supported||r.coverage.issues.length)
      throw Error('Attack-staging roster/layout/mission fingerprint mismatch');
    const scenario:PracticeScenario={id:r.id,seats:r.rosters,layouts:[layout],missionPack:base.missionPack,config:{...base.config,layouts:[layout]}};
    const key=evaluationScenarioKey(describeEvaluationScenario(scenario,1));
    if(key!==r.scenarioKey||key!==attackStagingScenarioKeys[r.id]||reserved.keys.includes(key))
      throw Error('Attack-staging scenario key mismatch or reserved overlap');
    if(i>=2){
      const evidence=plan.rosterEvidence.filter(e=>e.id===r.id),army=r.rosters[2];
      if(evidence.length!==1)throw Error('Missing attack-staging new roster source evidence');
      const e=evidence[0];
      if(e.faction!==army.faction||e.detachment!==army.detachment||e.disposition!==army.disposition||e.rosterSha!==r.rosterHashes[1]||
        e.expected.length!==army.roster.length||e.points!==e.expected.reduce((n,u)=>n+u.points,0))
        throw Error('Attack-staging new roster evidence mismatch');
      const catalogueManifest=await readJSON<{commit:string}>('data/gdc-11th/manifest.json');
      const catalogue=await readJSON<any>('data/gdc-11th/'+catalogueManifest.commit+'/'+(i===2?'necrons':'space_marines')+'.json');
      const det=catalogue.detachments.find((d:any)=>d.name.en===e.detachment);
      if(!det||det.forceDisposition?.name.en!==e.disposition||det.detachmentPoints!==e.detachmentPoints)
        throw Error('Attack-staging new roster detachment catalogue mismatch');
      for(const [j,u] of army.roster.entries()){
        const expected=e.expected[j];
        const card=catalogue.datasheets.find((d:any)=>d.name.en===expected.name);
        const price=card?.points?.find((x:any)=>x.models==='1'&&!x.keyword&&!x.faction&&!x.detachment);
        const defaults=card?.wargearOptions?.find((x:any)=>x.instruction.en==='Default Wargear')?.options?.map((x:any)=>x.name.en);
        const profiles=[...(card?.rangedWeapons??[]).flatMap((g:any)=>g.profiles),...(card?.meleeWeapons??[]).flatMap((g:any)=>g.profiles)];
        const weapons=defaults?.flatMap((w:string)=>profiles.filter(p=>p.name.en===w).length===1?[w]:profiles.filter(p=>p.name.en.startsWith(w+' – ')).map(p=>p.name.en));
        if(!card||card.id!==expected.cardId||Number(price?.cost)!==expected.points||
          canonicalEvaluationJSON(defaults)!==canonicalEvaluationJSON(expected.defaultPhysical)||canonicalEvaluationJSON(weapons)!==canonicalEvaluationJSON(expected.weapons))
          throw Error('Attack-staging new roster exact catalogue card mismatch');
        if(u.name!==expected.name||u.points!==expected.points||u.models.length!==1||u.models[0].count!==1||
          u.models[0].unresolvedWeapons?.length||canonicalEvaluationJSON((u.models[0].weapons??[]).map(w=>w.name).sort())!==canonicalEvaluationJSON([...expected.weapons].sort()))
          throw Error('Attack-staging new roster model/profile source mismatch');
      }
    }
    for(const swap of [false,true]){
      const rows=preflight.setup.filter(e=>e.id===r.id&&e.swap===swap);
      if(rows.length!==1||!rows[0].exactReplay||rows[0].steps!==14||! /^[a-zA-Z0-9_-]+\.json$/.test(rows[0].filename))
        throw Error('Attack-staging setup orientation proof invalid');
      const e=rows[0],tape=await readJSON<Tape>(join(dirname(ref.sourcePreflightPath),e.filename));
      if(contentHash(tape)!==e.tapeSha||tape.rulesVersion!==r.rulesVersion||tape.entries.length!==e.steps)
        throw Error('Attack-staging setup tape fingerprint mismatch');
      for(const seat of [1,2] as const){
        const own=r.rosters[swap?other(seat):seat],registration=tape.entries.find(x=>x.actor===seat&&x.action.type==='setRoster')?.action,
          disposition=tape.entries.find(x=>x.actor===seat&&x.action.type==='chooseDisposition')?.action;
        if(!registration||registration.type!=='setRoster'||contentHash(registration.roster)!==contentHash(own.roster)||
          registration.armyFaction!==own.faction||registration.detachments?.join(',')!==own.detachment||
          !disposition||disposition.type!=='chooseDisposition'||disposition.disposition!==own.disposition)
          throw Error('Attack-staging setup roster/disposition mismatch at seat '+seat);
      }
      if(!tape.entries.some(x=>x.action.type==='chooseLayout'&&x.action.id===layout.id)||
        !tape.entries.some(x=>x.action.type==='rollSides')||!tape.entries.some(x=>x.action.type==='deployGrid')||
        tape.entries.some(x=>x.action.type==='readyForFirstTurn'))
        throw Error('Attack-staging tape is not setup-only proof');
      const exact=await replayTape(scenario.config,tape);
      if(!exact.ok||exact.steps!==e.steps||exact.snapshot.firstPlayer||exact.snapshot.layout?.id!==layout.id)
        throw Error('Attack-staging current engine exact setup replay failed');
    }
  }
  return {parents:sourceSplit.parents,keys:attackStagingScenarioKeys,scenarioRows:plan.scenarioRows,priorTrainingPlanSha:plan.priorTrainingPlanSha,seeds:plan.assignments.map(a=>a.seed)};
}
interface StructuralScreenSourceReference {sourcePlanPath:string;sourcePlanSha256:string}
interface StructuralScreenPlan {
  version:string;purpose:string;baseCommit:string;patchSha:string;sourceDeclarationSha:string;reservedHash:string;
  sourceHashes:Record<string,string>;scenarioRows:AttackStagingScenario[];
  assignments:{id:string;scenario:number;scenarioId:string;seed:number;swap:boolean;candidateSeat:Seat}[];
}
/** Nomination is validation-only evidence. Match its exact precommitted
 * assignments to the already independently replayed same four setup scenarios;
 * no structural-screen result or match replay is consulted. */
async function verifiedStructuralScreenSource(ref:StructuralScreenSourceReference,attack:Awaited<ReturnType<typeof verifiedAttackStagingSource>>){
  if(!ref||Object.keys(ref).sort().join(',')!=='sourcePlanPath,sourcePlanSha256'||
    ref.sourcePlanSha256!=='336218e9290a38915a16228aa3148bc00d98ba0191d3c0fe043c2ba8b249f6eb')
    throw Error('Structural-screen source reference missing exact pinned provenance');
  const p=await readPinnedJSON<StructuralScreenPlan>(ref.sourcePlanPath,ref.sourcePlanSha256);
  if(p.version!=='soft-combat-generation-screen-v1'||p.purpose!=='disclosed development screen, NOT independent or training fit'||
    p.baseCommit!=='6edd769b08d62df351e5e7ecb7e8e5051ce705f1'||p.patchSha!=='7db6162dba2f5d2cf909e7f2e221aa3d7ab596b22ccb9896504987bf0b55839c'||
    p.sourceDeclarationSha!==attack.priorTrainingPlanSha||p.reservedHash!==attackStagingSourcePins.reservedMetadataSha256||
    canonicalEvaluationJSON(p.scenarioRows)!==canonicalEvaluationJSON(attack.scenarioRows)||
    !Array.isArray(p.assignments)||p.assignments.length!==16||new Set(p.assignments.map(a=>a.id)).size!==16||
    new Set(p.assignments.map(a=>a.seed)).size!==8||p.assignments.some(a=>attack.seeds.includes(a.seed)))
    throw Error('Structural-screen source plan/roster/seed identity mismatch');
  const paths=['apps/server/practice/scenarios.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json',
    'data/armageddon-mission-pack-2026-27.json','scripts/practice/soft-combat-generation-screen.ts',
    ...Object.keys(p.sourceHashes).filter(path=>path.startsWith('data/gdc-11th/')&&path.endsWith('.json'))];
  for(const path of new Set(paths))if(p.sourceHashes[path]!==sha(await readFile(path)))throw Error('Structural-screen source configuration hash mismatch '+path);
  for(const [scenario,r] of attack.scenarioRows.entries())for(const swap of [false,true]){
    const matches=p.assignments.filter(a=>a.scenarioId===r.id&&a.swap===swap);
    if(matches.length!==2||matches.some(a=>a.scenario!==scenario)||matches[0].seed!==matches[1].seed||
      new Set(matches.map(a=>a.candidateSeat)).size!==2||
      matches.some(a=>a.id!=='soft-combat-v1-'+scenario+'-'+Number(swap)+'-'+a.candidateSeat))
      throw Error('Structural-screen mirrored candidate/seat assignment mismatch');
  }
  return createPracticeSplitManifest(p.assignments.map(a=>({parentGameId:a.id,scenarioId:a.scenarioId,split:'validation'}))).parents;
}
export async function trainingLineageFromSplit(splitPath:string):Promise<{training:EvaluationLineage;validation:EvaluationLineage;splitManifestSha256:string}>{
  const split=readPracticeSplitManifest(splitPath),base=await loadPracticeScenario();
  const ids=split.parents.filter(p=>p.split!=='closed'),keysByScenario=new Map<string,string[]>();
  const provenancePath=join(dirname(splitPath),'source-provenance.json');
  if(existsSync(provenancePath)){
    const provenance=await readJSON<{fingerprints:Record<string,string>}>(provenancePath);
    const expected=provenance.fingerprints?.['apps/server/practice/scenarios.ts'];
    if(!expected||expected!==sha(await readFile('apps/server/practice/scenarios.ts')))
      throw Error('Training scenario definition changed; holdout lineage must be recomputed from original source');
  }
  // The original training scenario offered every eligible layout.
  if(ids.some(p=>p.scenarioId===base.id)){
    const keys:string[]=[];
    for(const layout of base.layouts){
      try{keys.push(evaluationScenarioKey(describeEvaluationScenario({...base,layouts:[layout],config:{...base.config,layouts:[layout]}},1)));}
      catch{/* layout incompatible with training mission */}
    }
    if(!keys.length)throw Error('Could not identify original training layout lineage');
    keysByScenario.set(base.id,keys);
  }
  const otherIds=[...new Set(ids.filter(p=>p.scenarioId!==base.id).map(p=>p.scenarioId))];
  const isNewParent=(id:string)=>id.startsWith('attack-staging-v1-parent-')||id.startsWith('soft-combat-v1-');
  const hasAttackParents=ids.some(p=>isNewParent(p.parentGameId));
  if(otherIds.length||hasAttackParents){
    const sidecarPath=join(dirname(splitPath),'training-lineage.json');
    if(!existsSync(sidecarPath))throw Error('Unknown training scenario lineage; pinned training-lineage.json required');
    const sidecar=await readJSON<{schema:string;splitManifestSha256:string;scenarios:TrainingLineageEntry[];attackStaging?:AttackStagingSourceReference;structuralScreen?:StructuralScreenSourceReference}>(sidecarPath);
    if((sidecar.schema!=='practice-training-lineage-v1'&&sidecar.schema!=='practice-training-lineage-v2')||sidecar.splitManifestSha256!==split.sha256||!Array.isArray(sidecar.scenarios)||
       new Set(sidecar.scenarios.map(x=>x.scenarioId)).size!==sidecar.scenarios.length)
      throw Error('Training lineage sidecar incompatible with split manifest');
    const attack=sidecar.schema==='practice-training-lineage-v2'?await verifiedAttackStagingSource(sidecar.attackStaging!,base):undefined;
    if(sidecar.schema==='practice-training-lineage-v1'&&(sidecar.attackStaging||sidecar.structuralScreen||hasAttackParents))throw Error('Attack-staging lineage requires v2 sidecar');
    const screen=attack&&sidecar.structuralScreen?await verifiedStructuralScreenSource(sidecar.structuralScreen,attack):[];
    const acceptedNew=attack?[...attack.parents,...screen]:[];
    if(screen.length&&screen.some(a=>!ids.some(p=>a.parentGameId===p.parentGameId&&a.scenarioId===p.scenarioId&&a.split===p.split)))
      throw Error('Structural-screen nomination requires all sixteen validation-only assignments');
    if(attack&&split.parents.some(p=>p.split==='closed'))throw Error('Attack-staging lineage may not contain closed parents');
    if(attack&&ids.some(p=>isNewParent(p.parentGameId)&&!acceptedNew.some(a=>a.parentGameId===p.parentGameId&&a.scenarioId===p.scenarioId&&a.split===p.split)))
      throw Error('Training parent absent from exact pinned attack-staging source assignment');
    for(const id of otherIds){
      const entry=sidecar.scenarios.find(p=>p.scenarioId===id);
      const subjects=ids.filter(p=>p.scenarioId===id);
      const matched=attack?subjects.filter(p=>acceptedNew.some(a=>a.parentGameId===p.parentGameId&&a.scenarioId===p.scenarioId&&a.split===p.split)):[];
      const remaining=subjects.filter(p=>!matched.includes(p));
      const keys:string[]=[];
      if(matched.length&&attack)keys.push(attack.keys[id]);
      if(remaining.length){
        // An attack parent cannot be relabelled/reassigned to old lineage.
        if(attack&&remaining.some(p=>acceptedNew.some(a=>a.parentGameId===p.parentGameId)||isNewParent(p.parentGameId)))
          throw Error('Training parent absent from exact pinned attack-staging source assignment');
        if(!entry)throw Error('Unknown training scenario lineage '+id);
        keys.push(await verifiedDiversityScenario(entry,base,remaining));
      }
      if(!keys.length||new Set(keys).size!==1)throw Error('Training scenario lineage identity mismatch '+id);
      keysByScenario.set(id,[keys[0]]);
    }
  }
  const lineage=(kind:'train'|'validation')=>{
    const parents=ids.filter(a=>a.split===kind);
    return {parentGameIds:parents.map(a=>a.parentGameId),scenarioKeys:[...new Set(parents.flatMap(a=>keysByScenario.get(a.scenarioId)??[]))]};
  };
  return {training:lineage('train'),validation:lineage('validation'),splitManifestSha256:split.sha256};
}

/** The selected candidate was fitted on its original artifact split, but
 * a later disclosed nomination comparison may have used additional parents.
 * Pin and disclose both; never relabel the model's fitted dataset lineage. */
type V4SelectionLineage={training:EvaluationLineage;validation:EvaluationLineage;splitManifestSha256:string};
function verifyV4ParentSubset(original:ReturnType<typeof readPracticeSplitManifest>,selection:ReturnType<typeof readPracticeSplitManifest>){
  if(original.parents.some(p=>p.split==='closed')||selection.parents.some(p=>p.split==='closed')||
    original.parents.some(p=>!selection.parents.some(q=>q.parentGameId===p.parentGameId&&q.scenarioId===p.scenarioId&&q.split===p.split)))
    throw Error('Legacy corrected V4 selection split reassigns or omits an original parent');
}
export async function verifiedV4SelectionLineage(artifactPath:string,selectionPath:string,model:PracticeLegacyCorrectedIntentModel):Promise<V4SelectionLineage>{
  const original=readPracticeSplitManifest(artifactPath),selection=readPracticeSplitManifest(selectionPath);
  if(original.sha256!==model.splitManifestSha256)throw Error('Legacy corrected V4 artifact split differs from fitted model');
  verifyV4ParentSubset(original,selection);
  const before=await trainingLineageFromSplit(artifactPath),after=await trainingLineageFromSplit(selectionPath);
  if(before.splitManifestSha256!==original.sha256||after.splitManifestSha256!==selection.sha256)throw Error('Legacy corrected V4 verified split hash mismatch');
  for(const k of ['training','validation'] as const)
    if(before[k].parentGameIds.some(id=>!after[k].parentGameIds.includes(id))||
      before[k].scenarioKeys.some(key=>!after[k].scenarioKeys.includes(key)))
      throw Error('Legacy corrected V4 selection split omits original verified scenario/parent lineage');
  return after;
}
interface PilotPlan {
  schema:'techlab-pilot-plan/v1';id:string;rulesVersion:string;candidate:EvaluatedModel;incumbent:EvaluatedModel;
  budget:EvaluationBudget;scenarios:EvaluationScenario[];assignments:EvaluationAssignment[];
  sizingCriterion:{targetEffect:number;minimumScenarios:number};fingerprint:string;
}
interface ExecutionEnvelope {
  schema:'techlab-evaluation-execution/v1';kind:'pilot'|'closed';manifestFingerprint:string;executionFingerprint:string;
  candidatePolicy:'baseline-aggressive'|'model'|'model-search'|'role-aware-heuristic'|'target-aware-heuristic';incumbentPolicy:'baseline';legacyCorrectedV4?:LegacyCorrectedV4Descriptor;v4ModelArtifactSha256?:string;rolePolicyArtifactSha256?:string;roleDesignEvidenceSha256?:string;targetAwareGeneration?:TargetAwareGenerationDescriptor;targetAwareArtifactSha256?:string;targetAwareDesignEvidenceSha256?:string;closedScopeFingerprint?:string;poolId?:EvaluationPoolId;poolFingerprint?:string;fingerprint:string;
}
interface ReplayEnvelope {
  schema:'techlab-evaluation-replay/v1';manifestFingerprint:string;assignment:EvaluationAssignment;
  tape:Tape;terminalDigest:string;actualFirstSeat:Seat|null;finished:boolean;error:string|null;roleDecisionAudit?:RoleDecisionAudit;legacyV4DecisionAudit?:LegacyV4DecisionAudit;targetAwareDecisionAudit?:TargetAwareDecisionAudit;
}
export interface SealedRunOptions {
  outDir:string; budget:EvaluationBudget; candidateModel?:LoadedAnyPracticeModel; search?:boolean; previousClosed?:ClosedExclusion|readonly ClosedExclusion[];candidateArtifactBytes?:Buffer;roleDesignEvidenceBytes?:Buffer;v4ArtifactSplitBytes?:Buffer;v4SelectionSplitBytes?:Buffer;targetAwareDesignEvidenceBytes?:Buffer;targetAwareSplitBytes?:Buffer;targetAwareLineageBytes?:Buffer;targetAwarePlanBytes?:Buffer;targetAwareSummaryBytes?:Buffer;
}
export async function createPilotPlan(
  pool:Awaited<ReturnType<typeof loadEvaluationPool>>,budget:EvaluationBudget,id='pilot-v1',
  sizingCriterion={targetEffect:.30,minimumScenarios:4},
):Promise<PilotPlan>{
  if(!Number.isFinite(sizingCriterion.targetEffect)||sizingCriterion.targetEffect<=0||sizingCriterion.targetEffect>.5||
      !Number.isSafeInteger(sizingCriterion.minimumScenarios)||sizingCriterion.minimumScenarios<2)throw Error('Invalid predeclared pilot sizing criterion');
  if(pool.poolId==='fresh-v5'){assertFreshV5Source(pool);assertFreshV5Criterion(budget,sizingCriterion,false);}
  const scenarios=pool.cases.filter(c=>c.purpose==='pilot').map(c=>c.description);
  if(scenarios.length!==2)throw Error('Two precommitted pilot cases required; unsupported cases: '+JSON.stringify(pool.exclusions));
  const code=await baselineFingerprint();
  const incumbent={id:baselineId,rulesVersion:pool.rulesVersion,fingerprint:code};
  const candidate={id:'pilot-baseline-aggressive-v1',rulesVersion:pool.rulesVersion,fingerprint:sha(code+':aggressive')};
  const input={schema:'techlab-pilot-plan/v1' as const,id,rulesVersion:pool.rulesVersion,candidate,incumbent,budget,scenarios,sizingCriterion};
  const body={...input,assignments:buildEvaluationAssignments(input)};
  return {...body,fingerprint:evaluationFingerprint(body)};
}
async function makeExecutionEnvelope(plan:PilotPlan|EvaluationManifest,opts:SealedRunOptions,pool:EvaluationPool,closedScopeFingerprint?:string):Promise<ExecutionEnvelope>{
  const kind:ExecutionEnvelope['kind']=plan.schema==='techlab-pilot-plan/v1'?'pilot':'closed';
  const role=isPracticeRolePolicy(opts.candidateModel)?opts.candidateModel:undefined;
  const target=isTargetAwareGenerationPolicy(opts.candidateModel)?opts.candidateModel:undefined;
  if(target&&(kind!=='closed'||pool.poolId!=='fresh-v4'||opts.search||canonicalEvaluationJSON(targetAwareDescriptor(target))!==canonicalEvaluationJSON(plan.candidate.targetAwareGeneration??null))||
     !target&&plan.candidate.targetAwareGeneration!==undefined)throw Error('Target-aware artifact/manifest descriptor mismatch or search prohibited');
  const v4=isLegacyCorrectedIntentModel(opts.candidateModel)?opts.candidateModel:undefined;
  if(v4&&(kind!=='closed'||canonicalEvaluationJSON(legacyV4Descriptor(v4,plan.candidate.legacyCorrectedV4?.selectionSplitManifestSha256))!==canonicalEvaluationJSON(plan.candidate.legacyCorrectedV4??null))||
    !v4&&plan.candidate.legacyCorrectedV4!==undefined)throw Error('Legacy corrected V4 artifact/manifest descriptor mismatch');
  if(role&&(kind!=='closed'||opts.search))throw Error('Deterministic role policy requires closed heuristic mode without search');
  const candidatePolicy:ExecutionEnvelope['candidatePolicy']=kind==='pilot'?'baseline-aggressive':role?'role-aware-heuristic':target?'target-aware-heuristic':opts.search?'model-search':'model';
  const value={schema:'techlab-evaluation-execution/v1' as const,kind,manifestFingerprint:plan.fingerprint,
    executionFingerprint:await practiceExecutionFingerprint(),candidatePolicy,incumbentPolicy:'baseline' as const,...(role?{rolePolicyArtifactSha256:role.sha256,roleDesignEvidenceSha256:role.designEvidenceSha256}:{}),...(target?{targetAwareGeneration:targetAwareDescriptor(target),targetAwareArtifactSha256:target.sha256,targetAwareDesignEvidenceSha256:target.designEvidenceSha256}:{}),...(v4?{legacyCorrectedV4:legacyV4Descriptor(v4,plan.candidate.legacyCorrectedV4?.selectionSplitManifestSha256),v4ModelArtifactSha256:v4.sha256}:{}),...(closedScopeFingerprint?{closedScopeFingerprint}:{}),...(isFreshPool(pool.poolId)?{poolId:pool.poolId,poolFingerprint:pool.poolFingerprint}:{})};
  return {...value,fingerprint:evaluationFingerprint(value)};
}
/** The design descriptor is not a fitted ranker. Its admitted scope and
 * source version must correspond to the same actual design evidence. */
export function verifyRoleDesignEvidence(bytes:Buffer,role:PracticeRolePolicy,lineage:{training:EvaluationLineage;validation:EvaluationLineage}){
  if(sha(bytes)!==role.designEvidenceSha256)throw Error('Role design evidence SHA256 mismatch');
  const evidence=JSON.parse(bytes.toString('utf8')) as {schema:string;kind:string;allocation:string;rulesVersion:string;splitManifestSha256:string;strategySha256:string;
    lineage:{training:EvaluationLineage;validation:EvaluationLineage;splitManifestSha256:string};closedInputsRead:boolean;matchOutcomesRead:boolean;modelFittingPerformed:boolean};
  if(evidence.schema!=='techlab-role-design-evidence/v1'||evidence.kind!=='deterministic-role-policy-design-not-trained-model'||
    evidence.allocation!==role.allocation||evidence.rulesVersion!==role.rulesVersion||evidence.splitManifestSha256!==role.splitManifestSha256||
    evidence.strategySha256!==role.strategySha256||evidence.closedInputsRead!==false||evidence.matchOutcomesRead!==false||evidence.modelFittingPerformed!==false||
    canonicalEvaluationJSON(evidence.lineage)!==canonicalEvaluationJSON({...lineage,splitManifestSha256:role.splitManifestSha256}))
    throw Error('Role design evidence incompatible with deterministic policy/lineage');
}
type RoleDecisionRecord={seat:Seat;version:number;type:string;mode?:'legacy'|'role-aware-candidate';residual:boolean};
export interface RoleDecisionAudit {
  schema:'techlab-role-decisions/v1';candidateSeat:Seat;policySha256:string;records:RoleDecisionRecord[];
  candidateRoleDecisions:number;incumbentLegacyDecisions:number;mismatches:number;residualDecisions:number;fingerprint:string;
}
function buildRoleAuditBody(records:RoleDecisionRecord[],candidateSeat:Seat,policySha256:string){
  const body={schema:'techlab-role-decisions/v1' as const,candidateSeat,policySha256,records,
    candidateRoleDecisions:records.filter(d=>d.seat===candidateSeat&&d.mode==='role-aware-candidate').length,
    incumbentLegacyDecisions:records.filter(d=>d.seat!==candidateSeat&&d.mode==='legacy').length,
    mismatches:records.filter(d=>d.mode!==(d.seat===candidateSeat?'role-aware-candidate':'legacy')).length,
    residualDecisions:records.filter(d=>d.residual).length};
  return {...body,fingerprint:evaluationFingerprint(body)};
}
export function makeRoleDecisionAudit(run:Pick<PracticeRunResult,'decisions'>,candidateSeat:Seat,policySha256:string):RoleDecisionAudit{
  return buildRoleAuditBody(run.decisions.map(d=>({seat:d.seat,version:d.version,type:d.type,mode:d.roleAllocationUsed,
    residual:d.intentScored===true||d.intentFallback===true||typeof d.intentResidual==='number'})),candidateSeat,policySha256);
}
/** Audit structural integrity, assignment, exact sequence of real accepted
 * commands, and both mode counts. One rejected final command may be
 * present only in an already-invalid result. Return semantic mismatch
 * separately: it blocks completion, but keeps diagnostic proof. */
export function checkRoleDecisionAudit(audit:RoleDecisionAudit|undefined,assignment:EvaluationAssignment,tape:Tape,
    expected:{candidate:number;incumbent:number;illegal:number}):string|undefined{
  if(!audit||audit.candidateSeat!==assignment.candidateSeat||audit.policySha256!==assignment.candidate.fingerprint||!Array.isArray(audit.records))
    throw Error('Missing role decision audit or assignment mismatch');
  if(canonicalEvaluationJSON(audit)!==canonicalEvaluationJSON(buildRoleAuditBody(audit.records,audit.candidateSeat,audit.policySha256)))
    throw Error('Role decision audit fingerprint/count mismatch');
  const records=audit.records,accepted=tape.entries.length-2;
  if(accepted<0||tape.entries.slice(0,2).some(e=>e.action.type!=='setRoster')||
    records.length!==expected.candidate+expected.incumbent||records.filter(d=>d.seat===assignment.candidateSeat).length!==expected.candidate||
    records.filter(d=>d.seat===other(assignment.candidateSeat)).length!==expected.incumbent||
    records.length!==accepted+expected.illegal||expected.illegal>1)
    throw Error('Role decision audit count differs from actual decision/tape count');
  for(const [i,d] of records.entries()){
    if(d.version!==i+3||(d.seat!==1&&d.seat!==2)||typeof d.residual!=='boolean'||
      (i<accepted&&(d.type!==tape.entries[i+2].action.type||d.seat!==tape.entries[i+2].actor)))
      throw Error('Role decision audit command sequence mismatch');
  }
  if(audit.mismatches||audit.residualDecisions)return 'Role decision mode/residual mismatch';
}
export const LEGACY_V4_MODEL_COPY='legacy-corrected-v4-model.json';
export const LEGACY_V4_ARTIFACT_SPLIT_COPY='legacy-corrected-v4-artifact-split.json';
export const LEGACY_V4_SELECTION_SPLIT_COPY='legacy-corrected-v4-selection-split.json';
export function legacyV4Descriptor(model:PracticeLegacyCorrectedIntentModel,selectionSplitManifestSha256?:string):LegacyCorrectedV4Descriptor{
  return {version:model.version,featureVersion:model.featureVersion,roleAllocation:model.roleAllocation,cap:model.cap,
    artifactSplitManifestSha256:model.splitManifestSha256,...(selectionSplitManifestSha256===undefined?{}:{selectionSplitManifestSha256})};
}
/** Re-open the exact copied model using the strict loader, not merely a
 * version label. The manifest pin prevents a missing execution/audit from
 * being interpreted as the historical generic V3 model path. */
export function checkLegacyV4Artifact(dir:string,manifest:Pick<EvaluationManifest,'candidate'|'rulesVersion'>&Partial<Pick<EvaluationManifest,'trainingLineage'|'validationLineage'>>,
 execution:Pick<ExecutionEnvelope,'kind'|'candidatePolicy'|'legacyCorrectedV4'|'v4ModelArtifactSha256'>):PracticeLegacyCorrectedIntentModel|undefined{
  const path=join(dir,LEGACY_V4_MODEL_COPY),pin=manifest.candidate.legacyCorrectedV4,
    artifactSplitPath=join(dir,LEGACY_V4_ARTIFACT_SPLIT_COPY),selectionSplitPath=join(dir,LEGACY_V4_SELECTION_SPLIT_COPY);
  if(pin===undefined){
    if(execution.legacyCorrectedV4!==undefined||execution.v4ModelArtifactSha256!==undefined||existsSync(path)||existsSync(artifactSplitPath)||existsSync(selectionSplitPath))
      throw Error('Unbound legacy corrected V4 model artifact/descriptor');
    return;
  }
  if(execution.kind!=='closed'||!['model','model-search'].includes(execution.candidatePolicy)||
      execution.v4ModelArtifactSha256!==manifest.candidate.fingerprint||
      canonicalEvaluationJSON(execution.legacyCorrectedV4??null)!==canonicalEvaluationJSON(pin))
    throw Error('Missing or incompatible legacy corrected V4 execution descriptor');
  const model=loadAnyPracticeModel(path,{rulesVersion:manifest.rulesVersion,sha256:manifest.candidate.fingerprint});
  if(!isLegacyCorrectedIntentModel(model)||canonicalEvaluationJSON(legacyV4Descriptor(model,pin.selectionSplitManifestSha256))!==canonicalEvaluationJSON(pin))
    throw Error('Legacy corrected V4 artifact copy/mode mismatch');
  if(pin.selectionSplitManifestSha256!==undefined){
    const original=readPracticeSplitManifest(artifactSplitPath),selection=readPracticeSplitManifest(selectionSplitPath);
    if(original.sha256!==pin.artifactSplitManifestSha256||selection.sha256!==pin.selectionSplitManifestSha256)
      throw Error('Legacy corrected V4 copied artifact/selection split SHA mismatch');
    verifyV4ParentSubset(original,selection);
    for(const [k,split] of [['trainingLineage','train'],['validationLineage','validation']] as const){
      const lineage=manifest[k];
      if(!lineage||canonicalEvaluationJSON([...lineage.parentGameIds].sort())!==
        canonicalEvaluationJSON(selection.parents.filter(p=>p.split===split).map(p=>p.parentGameId).sort()))
        throw Error('Legacy corrected V4 copied selection split differs from sealed lineage');
    }
  }else if(existsSync(artifactSplitPath)||existsSync(selectionSplitPath))throw Error('Unbound legacy corrected V4 split copies');
  return model;
}
export interface LegacyV4DecisionRecord{
  seat:Seat;version:number;action:Action;observationSha256:string;mode?:'legacy'|'role-aware-candidate';
  fallback:boolean;explanation:string[];intentScored?:boolean;intentFallback?:boolean;intentResidual?:number;intentFeatures?:number[];heuristic:number;
}
export interface LegacyV4DecisionAudit{
  schema:'techlab-legacy-corrected-v4-decisions/v1';candidateSeat:Seat;modelSha256:string;model:LegacyCorrectedV4Descriptor;
  records:LegacyV4DecisionRecord[];candidateScoredDecisions:number;candidatePublicOnlyDecisions:number;
  candidateBudgetFallbackDecisions:number;incumbentLegacyDecisions:number;fingerprint:string;
}
export function captureLegacyV4Decision(sim:PracticeSimulator,seat:Seat,decision:PracticeDecision):LegacyV4DecisionRecord{
  return {seat,version:sim.version,action:structuredClone(decision.action),observationSha256:contentHash(sim.observe(seat)),
    mode:decision.roleAllocationUsed,fallback:decision.fallback,explanation:[...decision.explanation],heuristic:decision.heuristic,
    ...(decision.intentScored!==undefined?{intentScored:decision.intentScored,intentFallback:decision.intentFallback}:{}),
    ...(decision.intentResidual!==undefined?{intentResidual:decision.intentResidual}:{}),
    ...(decision.intentFeatures!==undefined?{intentFeatures:[...decision.intentFeatures]}:{})};
}
export function makeLegacyV4DecisionAudit(records:LegacyV4DecisionRecord[],candidateSeat:Seat,model:PracticeLegacyCorrectedIntentModel):LegacyV4DecisionAudit{
  const body={schema:'techlab-legacy-corrected-v4-decisions/v1' as const,candidateSeat,modelSha256:model.sha256,model:legacyV4Descriptor(model),records,
    candidateScoredDecisions:records.filter(d=>d.seat===candidateSeat&&d.intentScored===true).length,
    candidatePublicOnlyDecisions:records.filter(d=>d.seat===candidateSeat&&d.intentScored===false&&!d.fallback).length,
    candidateBudgetFallbackDecisions:records.filter(d=>d.seat===candidateSeat&&d.intentScored===false&&d.fallback).length,
    incumbentLegacyDecisions:records.filter(d=>d.seat!==candidateSeat&&d.mode==='legacy').length};
  return {...body,fingerprint:evaluationFingerprint(body)};
}
const v4PublicOnly=new Set<Action['type']>(['resolveAttackRoll','resolveStratagemTax']);
const v4UnscoredExplanation='legacy corrected V4 unavailable for public-only decision or budget fallback';
/** Check actual recorded action, allocator and model arithmetic, including
 * explicit public-only / budget fallbacks. Candidate must have scored at
 * least one ordinary legal decision; the incumbent may not use residuals. */
export function checkLegacyV4DecisionAudit(audit:LegacyV4DecisionAudit|undefined,assignment:EvaluationAssignment,tape:Tape,
 model:PracticeLegacyCorrectedIntentModel,expected:{candidate:readonly DecisionTiming[];incumbent:readonly DecisionTiming[];illegal:number}):string|undefined{
  if(!audit||audit.candidateSeat!==assignment.candidateSeat||audit.modelSha256!==assignment.candidate.fingerprint||
      model.sha256!==assignment.candidate.fingerprint||canonicalEvaluationJSON(assignment.candidate.legacyCorrectedV4??null)!==canonicalEvaluationJSON(legacyV4Descriptor(model,assignment.candidate.legacyCorrectedV4?.selectionSplitManifestSha256))||
      !Array.isArray(audit.records))throw Error('Missing legacy corrected V4 decision audit or assignment/model mismatch');
  if(canonicalEvaluationJSON(audit)!==canonicalEvaluationJSON(makeLegacyV4DecisionAudit(audit.records,assignment.candidateSeat,model)))
    throw Error('Legacy corrected V4 decision audit fingerprint/count mismatch');
  const records=audit.records,accepted=tape.entries.length-2;
  if(accepted<0||tape.entries.slice(0,2).some(e=>e.action.type!=='setRoster')||
      records.length!==expected.candidate.length+expected.incumbent.length||records.length!==accepted+expected.illegal||
      !Number.isSafeInteger(expected.illegal)||expected.illegal<0||expected.illegal>1||
      records.filter(d=>d.seat===assignment.candidateSeat).length!==expected.candidate.length||
      records.filter(d=>d.seat===other(assignment.candidateSeat)).length!==expected.incumbent.length)
    throw Error('Legacy corrected V4 decision audit count differs from raw decision/tape count');
  let ci=0,ii=0;const allowed=new Set(['seat','version','action','observationSha256','mode','fallback','explanation','heuristic','intentScored','intentFallback','intentResidual','intentFeatures']);
  for(const [i,d] of records.entries()){
    if(!d||typeof d!=='object'||Object.keys(d).some(k=>!allowed.has(k))||d.version!==i+3||(d.seat!==1&&d.seat!==2)||
      typeof d.fallback!=='boolean'||!Array.isArray(d.explanation)||!d.explanation.length||d.explanation.some(x=>typeof x!=='string')||!Number.isFinite(d.heuristic)||!/^([a-f0-9]{64})$/.test(d.observationSha256)||
      !d.action||typeof d.action.type!=='string'||
      (i<accepted&&(canonicalEvaluationJSON(d.action)!==canonicalEvaluationJSON(tape.entries[i+2].action)||d.seat!==tape.entries[i+2].actor)))
      throw Error('Legacy corrected V4 decision audit command sequence mismatch');
    const candidate=d.seat===assignment.candidateSeat,raw=candidate?expected.candidate[ci++]:expected.incumbent[ii++];
    if(!raw||raw.fallback!==d.fallback)throw Error('Legacy corrected V4 decision fallback differs from raw result');
    if(d.mode!=='legacy')return 'Legacy corrected V4 decision allocation mismatch';
    if(!candidate){
      if(d.intentScored!==undefined||d.intentFallback!==undefined||d.intentResidual!==undefined||d.intentFeatures!==undefined)
        return 'Legacy corrected V4 incumbent residual mismatch';
      continue;
    }
    if(typeof d.intentScored!=='boolean'||d.intentFallback!==false)return 'Legacy corrected V4 missing score telemetry or intent fallback';
    if(d.intentScored){
      if(d.fallback||typeof d.intentResidual!=='number'||!Number.isFinite(d.intentResidual)||Math.abs(d.intentResidual)>model.cap+1e-8||
        !Array.isArray(d.intentFeatures))return 'Legacy corrected V4 invalid scored residual';
      try{
        const actual=scoreIntentResidual(model,d.heuristic,d.intentFeatures)-d.heuristic;
        if(Math.abs(actual-d.intentResidual)>1e-8*Math.max(1,Math.abs(actual)))return 'Legacy corrected V4 residual parity mismatch';
      }catch{return 'Legacy corrected V4 invalid intent feature vector';}
    }else{
      if(d.intentResidual!==undefined||d.intentFeatures!==undefined||(!d.fallback&&!v4PublicOnly.has(d.action.type)))
        return 'Legacy corrected V4 silent unscored ordinary decision';
      if(!d.explanation.includes(v4UnscoredExplanation))return 'Legacy corrected V4 unscored decision missing explicit reason';
    }
  }
  if(!audit.candidateScoredDecisions||!audit.incumbentLegacyDecisions)return 'Legacy corrected V4 missing actual learned/legacy decisions';
}
/** Same exact engine replay as replayTape, plus an observation hash at each
 * actual pre-command state. No policy re-run, future random lookup or
 * hidden fields enter the model audit. */
export async function replayLegacyV4DecisionTape(config:PracticeConfig,tape:Tape,audit:LegacyV4DecisionAudit){
  if(config.rulesVersion!==tape.rulesVersion)throw Error('Incompatible rules version');
  const sim=new PracticeSimulator(config,tape.initial);
  for(const [i,e] of tape.entries.entries()){
    try{
      if(i>=2&&audit.records[i-2]?.observationSha256!==contentHash(sim.observe(e.actor)))
        return {ok:false as const,step:i+1,reason:'legacy corrected V4 pre-decision observation mismatch'};
      const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
      if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))
        return {ok:false as const,step:i+1,reason:'snapshot or source VP differs'};
    }catch(error){return {ok:false as const,step:i+1,reason:String(error)};}
  }
  const last=audit.records[tape.entries.length-2];
  if(last&&last.observationSha256!==contentHash(sim.observe(last.seat)))
    return {ok:false as const,step:tape.entries.length+1,reason:'legacy corrected V4 rejected-command observation mismatch'};
  return {ok:true as const,steps:tape.entries.length,snapshot:sim.snapshot(),metrics:sim.metrics()};
}
const readPlayer=(run:PracticeRunResult|undefined,assignment:EvaluationAssignment,actor:'candidate'|'incumbent'):EvaluationPlayerResult=>{
  const seat=actor==='candidate'?assignment.candidateSeat:other(assignment.candidateSeat);
  const score=run?.state.scores?.[seat], primaryVp=score?.primary??0, secondaryVp=score?.secondary??0, otherVp=score?.battleReady??0;
  const decisions=run?.decisions.filter(d=>d.seat===seat).map(d=>({durationMs:d.elapsedMs,simulations:d.simulations,fallback:d.fallback}))??[];
  const sentIllegalCommands=run?.illegal&&run.decisions.at(-1)?.seat===seat?run.illegal:0;
  return {model:assignment[actor],seat,budget:assignment.budget,primaryVp,secondaryVp,otherVp,totalVp:primaryVp+secondaryVp+otherVp,
    preventedScoringOpportunities:null,decisions,sentIllegalCommands,commandErrors:sentIllegalCommands};
};
function statusOf(run:PracticeRunResult|undefined,issue?:string):EvaluationGameResult['status']{
  if(!run||issue?.includes('Execution source changed'))return 'error';
  if(run.finished)return issue?'error':'completed';
  if(/budget|limit/i.test(run.failure??''))return 'timeout';
  return run.illegal?'error':'stalled';
}
function actualScenarioIssue(runtime:PracticeScenario,assignment:EvaluationAssignment,run:{state:Snapshot;tape:Tape;finished:boolean}){
  if(run.state.firstPlayer!==assignment.firstSeat)return 'actual first-seat mismatch: '+run.state.firstPlayer+' expected '+assignment.firstSeat;
  if(run.state.layout?.id!==runtime.layouts[0].id)return 'actual layout mismatch';
  const swap=assignment.seatRosters[0].fingerprint!==rosterReference(runtime.seats[1]).fingerprint;
  for(const seat of [1,2] as const){
    const own=runtime.seats[swap?other(seat):seat],enemy=runtime.seats[swap?seat:other(seat)];
    const mission=runtime.missionPack.primary[own.disposition][enemy.disposition];
    if(run.state.missions?.players?.[seat]?.primary!==mission)return 'actual mission mismatch at seat '+seat;
    const registration=run.tape.entries.find(e=>e.actor===seat&&e.action.type==='setRoster')?.action;
    if(!registration||registration.type!=='setRoster'||!registration.roster||
        evaluationFingerprint(registration.roster)!==evaluationFingerprint(own.roster)||
        registration.armyFaction!==own.faction||registration.detachments?.join(',')!==own.detachment)
      return 'actual roster registration mismatch at seat '+seat;
  }
  if(run.finished&&run.state.round!==5)return 'terminal game round is not five';
  return openingTapeIssue(run.tape,assignment.seed,assignment.firstSeat);
}
async function verifyRunReplay(runtime:PracticeScenario,run:PracticeRunResult,assignment:EvaluationAssignment,v4Audit?:LegacyV4DecisionAudit,targetAudit?:TargetAwareDecisionAudit){
  const replay=targetAudit?await replayTargetAwareDecisionTape(runtime.config,run.tape,targetAudit):v4Audit?await replayLegacyV4DecisionTape(runtime.config,run.tape,v4Audit):await replayTape(runtime.config,run.tape);
  if(!replay.ok)return {ok:false,reason:'Exact replay first mismatch: '+JSON.stringify(replay)};
  if(contentHash(replay.snapshot)!==run.digest)return {ok:false,reason:'Terminal replay digest mismatch'};
  const issue=actualScenarioIssue(runtime,assignment,run);
  return issue?{ok:false,reason:issue}:{ok:true};
}
function assignmentFile(out:string,id:string,suffix:string){return join(out,'games',sha(id).slice(0,24)+suffix);}
export async function playSealedAssignment(
  plan:PilotPlan|EvaluationManifest,assignment:EvaluationAssignment,entry:EvaluationScenarioPoolEntry,
  execution:ExecutionEnvelope,opts:SealedRunOptions,
):Promise<EvaluationGameResult>{
  if(!plan.assignments.some(x=>canonicalEvaluationJSON(x)===canonicalEvaluationJSON(assignment)))throw Error('Assignment not sealed');
  if(entry.description.id!==assignment.scenarioId||evaluationScenarioKey(entry.description)!==assignment.scenarioKey)
    throw Error('Independent scenario runtime mismatch');
  if(execution.executionFingerprint!==await practiceExecutionFingerprint())throw Error('Execution source changed; new series required');
  const verifiedTarget=checkTargetAwareArtifact(opts.outDir,plan,execution);
  if(verifiedTarget&&(!isTargetAwareGenerationPolicy(opts.candidateModel)||canonicalEvaluationJSON(verifiedTarget)!==canonicalEvaluationJSON(opts.candidateModel)))throw Error('Target-aware actual candidate differs from sealed copy');
  const verifiedV4=checkLegacyV4Artifact(opts.outDir,plan,execution);
  if(verifiedV4&&(!isLegacyCorrectedIntentModel(opts.candidateModel)||
    canonicalEvaluationJSON(verifiedV4)!==canonicalEvaluationJSON(opts.candidateModel)))throw Error('Legacy corrected V4 actual candidate differs from sealed copy');
  const resultPath=assignmentFile(opts.outDir,assignment.id,'.result.json');
  const replayPath=assignmentFile(opts.outDir,assignment.id,'.replay.json');
  const attemptPath=assignmentFile(opts.outDir,assignment.id,'.attempt.json');
  if(existsSync(resultPath)){
    const result=await readJSON<EvaluationGameResult>(resultPath);
    if(result.assignmentId!==assignment.id||result.manifestFingerprint!==plan.fingerprint||
      result.replayFile!==relative(process.cwd(),resolve(replayPath))||
      (!existsSync(replayPath)&&result.status==='completed')||
      (existsSync(replayPath)&&sha(await readFile(replayPath))!==result.replayFingerprint))
      throw Error('Saved result/replay integrity failed: '+assignment.id);
    if(verifiedTarget&&existsSync(replayPath)){
      const saved=await readJSON<ReplayEnvelope>(replayPath);
      const problem=checkTargetAwareDecisionAudit(saved.targetAwareDecisionAudit,assignment,saved.tape,verifiedTarget,
        {candidate:result.candidate.decisions,incumbent:result.incumbent.decisions,illegal:result.candidate.sentIllegalCommands+result.incumbent.sentIllegalCommands});
      if(problem&&(result.status==='completed'||!result.error?.includes(problem)))throw Error('Saved target-aware audit issue: '+problem);
    }
    if(verifiedV4&&existsSync(replayPath)){
      const saved=await readJSON<ReplayEnvelope>(replayPath);
      const problem=checkLegacyV4DecisionAudit(saved.legacyV4DecisionAudit,assignment,saved.tape,verifiedV4,
        {candidate:result.candidate.decisions,incumbent:result.incumbent.decisions,illegal:result.candidate.sentIllegalCommands+result.incumbent.sentIllegalCommands});
      if(problem&&(result.status==='completed'||!result.error?.includes(problem)))throw Error('Saved legacy corrected V4 audit issue: '+problem);
    }
    return result;
  }
  if(existsSync(attemptPath)){
    // Interrupted assignment is a recorded noncompletion; never replay it
    // selectively after seeing partial outcome. Its index stays in the plan.
    const error='Interrupted after assignment start; not re-run in same series';
    const result:EvaluationGameResult={assignmentId:assignment.id,manifestFingerprint:plan.fingerprint,scenarioKey:assignment.scenarioKey,
      rulesVersion:plan.rulesVersion,seed:assignment.seed,firstSeat:assignment.firstSeat,candidateArmy:assignment.candidateArmy,
      status:'error',engineFinished:false,elapsedMs:0,candidate:readPlayer(undefined,assignment,'candidate'),incumbent:readPlayer(undefined,assignment,'incumbent'),
      error,terminalStateFingerprint:sha(error),replayFile:relative(process.cwd(),resolve(replayPath)),replayFingerprint:sha(error),replayVerified:false};
    await writeOnce(resultPath,result);return result;
  }
  await writeOnce(attemptPath,{assignment,manifestFingerprint:plan.fingerprint,executionFingerprint:execution.executionFingerprint});
  const swap=assignment.seatRosters[0].fingerprint!==rosterReference(entry.runtime.seats[1]).fingerprint;
  const p=(seat:Seat,candidateSide:boolean):PracticePolicyOptions=>({style:candidateSide&&execution.candidatePolicy==='baseline-aggressive'?'aggressive':'balanced',
    model:candidateSide?opts.candidateModel:undefined,search:candidateSide&&execution.candidatePolicy==='model-search',
    budgetMs:assignment.budget.decisionMs,maxSimulations:assignment.budget.maxSimulationsPerDecision,
    // Never derive a policy's PRNG from the engine seed.
    plannerSeed:plannerSeed(plan.id+':'+assignment.id+':seat'+seat)});
  const policies={1:p(1,assignment.candidateSeat===1),2:p(2,assignment.candidateSeat===2)};
  const started=performance.now();
  let run:PracticeRunResult|undefined,issue:string|undefined;
  const legacyV4Records:LegacyV4DecisionRecord[]=[];
  const targetAwareRecords:TargetAwareDecisionRecord[]=[];
  try {run=await runPracticeGame(entry.runtime,{seed:assignment.seed,swap,policies,maxCommands:assignment.budget.maxDecisionsPerGame*2,maxGameMs:assignment.budget.maxGameMs,
    ...(verifiedTarget?{onDecision:(sim:PracticeSimulator,seat:Seat,decision:PracticeDecision)=>{targetAwareRecords.push(captureTargetAwareDecision(sim,seat,decision));}}:verifiedV4?{onDecision:(sim:PracticeSimulator,seat:Seat,decision:PracticeDecision)=>{legacyV4Records.push(captureLegacyV4Decision(sim,seat,decision));}}:{})});}
  catch(error){issue=String(error);}
  // Elapsed gameplay measured before the asynchronous exact replay; replay
  // audit is separate from both budgets and no time is credited to policies.
  const elapsedMs=performance.now()-started;
  if(await practiceExecutionFingerprint()!==execution.executionFingerprint)issue='Execution source changed during assignment';
  let replayFingerprint=sha(issue??'missing replay'),replayVerified=false;
  if(run){
    let roleDecisionAudit:RoleDecisionAudit|undefined;
    if(execution.candidatePolicy==='role-aware-heuristic'){
      roleDecisionAudit=makeRoleDecisionAudit(run,assignment.candidateSeat,assignment.candidate.fingerprint);
      try{issue=issue??checkRoleDecisionAudit(roleDecisionAudit,assignment,run.tape,{candidate:run.decisions.filter(d=>d.seat===assignment.candidateSeat).length,incumbent:run.decisions.filter(d=>d.seat!==assignment.candidateSeat).length,illegal:run.illegal});}
      catch(error){issue=issue??String(error);}
    }
    let legacyV4DecisionAudit:LegacyV4DecisionAudit|undefined;
    if(verifiedV4){
      legacyV4DecisionAudit=makeLegacyV4DecisionAudit(legacyV4Records,assignment.candidateSeat,verifiedV4);
      try{issue=issue??checkLegacyV4DecisionAudit(legacyV4DecisionAudit,assignment,run.tape,verifiedV4,
        {candidate:readPlayer(run,assignment,'candidate').decisions,incumbent:readPlayer(run,assignment,'incumbent').decisions,illegal:run.illegal});}
      catch(error){issue=issue??String(error);}
    }
    let targetAwareDecisionAudit:TargetAwareDecisionAudit|undefined;
    if(verifiedTarget){
      targetAwareDecisionAudit=makeTargetAwareDecisionAudit(targetAwareRecords,assignment.candidateSeat,verifiedTarget);
      try{issue=issue??checkTargetAwareDecisionAudit(targetAwareDecisionAudit,assignment,run.tape,verifiedTarget,
        {candidate:readPlayer(run,assignment,'candidate').decisions,incumbent:readPlayer(run,assignment,'incumbent').decisions,illegal:run.illegal});}
      catch(error){issue=issue??String(error);}
    }
    const checked=await verifyRunReplay(entry.runtime,run,assignment,legacyV4DecisionAudit,targetAwareDecisionAudit);
    if(!checked.ok)issue=issue??checked.reason??'Exact replay failed';
    replayVerified=checked.ok&&!issue;
    const envelope:ReplayEnvelope={schema:'techlab-evaluation-replay/v1',manifestFingerprint:plan.fingerprint,assignment,tape:run.tape,
      terminalDigest:run.digest,actualFirstSeat:run.state.firstPlayer??null,finished:run.finished,error:[run.failure,issue].filter(Boolean).join(' | ')||null,...(roleDecisionAudit?{roleDecisionAudit}:{}),...(legacyV4DecisionAudit?{legacyV4DecisionAudit}:{}),...(targetAwareDecisionAudit?{targetAwareDecisionAudit}:{})};
    await writeOnce(replayPath,envelope);
    replayFingerprint=sha(await readFile(replayPath));
  }
  const result:EvaluationGameResult={assignmentId:assignment.id,manifestFingerprint:plan.fingerprint,scenarioKey:assignment.scenarioKey,
    rulesVersion:plan.rulesVersion,seed:assignment.seed,firstSeat:assignment.firstSeat,candidateArmy:assignment.candidateArmy,
    status:statusOf(run,issue),engineFinished:!!run?.finished,elapsedMs,
    candidate:readPlayer(run,assignment,'candidate'),incumbent:readPlayer(run,assignment,'incumbent'),
    ...(issue||run?.failure?{error:[run?.failure,issue].filter(Boolean).join(' | ')}:{}),
    terminalStateFingerprint:run?.digest??sha(issue??'no state'),replayFile:relative(process.cwd(),resolve(replayPath)),
    replayFingerprint,replayVerified};
  await writeOnce(resultPath,result);
  return result;
}
export function collectPilotScores(plan:PilotPlan,results:readonly EvaluationGameResult[]):PilotScenario[]{
  if(results.length!==plan.assignments.length||new Set(results.map(x=>x.assignmentId)).size!==results.length)throw Error('Pilot missing or duplicated assignments');
  for(const a of plan.assignments){
    const g=results.find(x=>x.assignmentId===a.id);
    if(!g||g.status!=='completed'||!g.engineFinished||!g.replayVerified||g.manifestFingerprint!==plan.fingerprint||g.rulesVersion!==plan.rulesVersion||
      g.scenarioKey!==a.scenarioKey||g.firstSeat!==a.firstSeat||g.seed!==a.seed||g.candidateArmy!==a.candidateArmy||
      g.elapsedMs>plan.budget.maxGameMs||
      (['candidate','incumbent'] as const).some(k=>{
        const p=g[k];
        return p.sentIllegalCommands!==0||p.commandErrors!==0||!p.decisions.length||p.decisions.length>plan.budget.maxDecisionsPerGame||
          p.totalVp!==p.primaryVp+p.secondaryVp+p.otherVp||canonicalEvaluationJSON(p.model)!==canonicalEvaluationJSON(a[k])||
          canonicalEvaluationJSON(p.budget)!==canonicalEvaluationJSON(plan.budget)||
          p.seat!==(k==='candidate'?a.candidateSeat:other(a.candidateSeat))||
          p.decisions.some(d=>d.durationMs>plan.budget.decisionMs||d.simulations>plan.budget.maxSimulationsPerDecision);
      }))throw Error('Pilot invalid/incomplete game '+a.id+': '+(g?.error??g?.status??'missing'));
  }
  return plan.scenarios.map(s=>{
    const games=plan.assignments.filter(a=>a.scenarioId===s.id).map(a=>results.find(x=>x.assignmentId===a.id)!);
    const gameScores=games.map(g=>g.candidate.totalVp===g.incumbent.totalVp ? .5 :g.candidate.totalVp>g.incumbent.totalVp?1:0);
    return {scenarioKey:evaluationScenarioKey(s),parentGameIds:s.parentGameIds,gameScores:gameScores as [number,number,number,number],resultsFingerprint:evaluationFingerprint(games)};
  });
}
export async function runSealedSeries(
  plan:PilotPlan|EvaluationManifest,pool:Awaited<ReturnType<typeof loadEvaluationPool>>,
  opts:SealedRunOptions,onResult?:(result:EvaluationGameResult,index:number,total:number)=>void,
){
  if(plan.schema==='techlab-closed-evaluation/v1'&&!verifyEvaluationManifest(plan))throw Error('Closed manifest integrity failed');
  if(plan.schema==='techlab-pilot-plan/v1'){
    const {fingerprint,...body}=plan;
    if(evaluationFingerprint(body)!==fingerprint||canonicalEvaluationJSON(buildEvaluationAssignments(plan))!==canonicalEvaluationJSON(plan.assignments))throw Error('Pilot plan integrity failed');
  }
  if(plan.rulesVersion!==pool.rulesVersion)throw Error('Manifest rules mismatch');
  if(opts.previousClosed&&plan.schema!=='techlab-closed-evaluation/v1')throw Error('Closed exclusion is not a pilot option');
  const previous=asPreviousList(opts.previousClosed);
  if(plan.schema==='techlab-closed-evaluation/v1')validatePriorScope(pool,previous);
  const scope=previous.length&&plan.schema==='techlab-closed-evaluation/v1'?
    (isFreshPool(pool.poolId)||Array.isArray(opts.previousClosed)?buildMultiClosedScope(plan,pool,previous):buildClosedScope(plan,pool,previous[0])):undefined;
  const execution=await makeExecutionEnvelope(plan,opts,pool,scope?.fingerprint);
  if(execution.kind==='closed'&&(!opts.candidateModel||opts.candidateModel.sha256!==plan.candidate.fingerprint||
      opts.candidateModel.rulesVersion!==plan.rulesVersion))throw Error('Candidate artifact mismatch');
  if(execution.kind==='pilot'&&opts.candidateModel)throw Error('Pilot may not use a learned candidate');
  if(plan.incumbent.fingerprint!==await baselineFingerprint())throw Error('Baseline source mismatch');
  if(!execution.legacyCorrectedV4?.selectionSplitManifestSha256&&(opts.v4ArtifactSplitBytes||opts.v4SelectionSplitBytes))
    throw Error('Unexpected unbound legacy corrected V4 split bytes');
  if(pool.poolId==='fresh-v5'){
    assertFreshV5Source(pool);
    assertFreshV5Criterion(plan.budget,plan.schema==='techlab-pilot-plan/v1'?plan.sizingCriterion:plan.criterion,plan.schema==='techlab-closed-evaluation/v1');
    await writeOnceBytes(join(opts.outDir,'fresh-v5-final-eligibility.json'),await readFile(FRESH_V5_ELIGIBILITY_PATH));
    await writeOnceBytes(join(opts.outDir,'fresh-v5-source-pool.json'),await readFile(FRESH_V5_POOL_PATH));
    await writeOnceBytes(join(opts.outDir,'fresh-v5-sizing-decision.json'),await readFile(FRESH_V5_SIZING_PATH));
  }
  await writeOnce(join(opts.outDir,'manifest.json'),plan);
  const rolePath=join(opts.outDir,'role-policy.json'),designPath=join(opts.outDir,'role-design-evidence.json');
  if(execution.candidatePolicy!=='target-aware-heuristic'&&(opts.targetAwareDesignEvidenceBytes||opts.targetAwareSplitBytes||opts.targetAwareLineageBytes||opts.targetAwarePlanBytes||opts.targetAwareSummaryBytes))
    throw Error('Unexpected target-aware evidence outside deterministic mode');
  if(execution.candidatePolicy==='target-aware-heuristic'){
    const m=opts.candidateModel;
    if(plan.schema!=='techlab-closed-evaluation/v1'||!isTargetAwareGenerationPolicy(m)||!opts.candidateArtifactBytes||
      !opts.targetAwareDesignEvidenceBytes||!opts.targetAwareSplitBytes||!opts.targetAwareLineageBytes||!opts.targetAwarePlanBytes||!opts.targetAwareSummaryBytes||
      opts.roleDesignEvidenceBytes||existsSync(rolePath)||existsSync(designPath)||sha(opts.candidateArtifactBytes)!==m.sha256)
      throw Error('Missing exact target-aware descriptor/design/source split/nomination evidence bytes');
    const l={training:plan.trainingLineage,validation:plan.validationLineage,splitManifestSha256:m.splitManifestSha256};
    verifyTargetAwareDesignEvidence(opts.targetAwareDesignEvidenceBytes,m,l,opts.targetAwarePlanBytes,opts.targetAwareSummaryBytes,opts.targetAwareSplitBytes,opts.targetAwareLineageBytes);
    const d=join(opts.outDir,TARGET_SPLIT_DIR);
    for(const [path,bytes] of [[join(opts.outDir,TARGET_POLICY_COPY),opts.candidateArtifactBytes],[join(opts.outDir,TARGET_DESIGN_COPY),opts.targetAwareDesignEvidenceBytes],
      [join(d,'split.json'),opts.targetAwareSplitBytes],[join(d,'training-lineage.json'),opts.targetAwareLineageBytes],[join(opts.outDir,TARGET_PLAN_COPY),opts.targetAwarePlanBytes],[join(opts.outDir,TARGET_SUMMARY_COPY),opts.targetAwareSummaryBytes]] as const)
      await writeOnceBytes(path,bytes);
    if(canonicalEvaluationJSON(await trainingLineageFromSplit(join(d,'split.json')))!==canonicalEvaluationJSON(l))throw Error('Target-aware copied exact source lineage mismatch');
    if(canonicalEvaluationJSON(checkTargetAwareArtifact(opts.outDir,plan,execution))!==canonicalEvaluationJSON(m))throw Error('Target-aware copied descriptor mismatch');
  }else if(execution.candidatePolicy==='role-aware-heuristic'){
    if(plan.schema!=='techlab-closed-evaluation/v1'||!isPracticeRolePolicy(opts.candidateModel)||
       !opts.candidateArtifactBytes||!opts.roleDesignEvidenceBytes||sha(opts.candidateArtifactBytes)!==opts.candidateModel.sha256)
      throw Error('Missing exact deterministic role artifact/design evidence bytes');
    verifyRoleDesignEvidence(opts.roleDesignEvidenceBytes,opts.candidateModel,{training:plan.trainingLineage,validation:plan.validationLineage});
    await writeOnceBytes(rolePath,opts.candidateArtifactBytes);
    const loaded=loadAnyPracticeModel(rolePath,{rulesVersion:plan.rulesVersion,sha256:plan.candidate.fingerprint});
    if(canonicalEvaluationJSON(loaded)!==canonicalEvaluationJSON(opts.candidateModel))throw Error('Role artifact copy differs from loaded candidate');
    await writeOnceBytes(designPath,opts.roleDesignEvidenceBytes);
  }else if(execution.legacyCorrectedV4){
    if(!isLegacyCorrectedIntentModel(opts.candidateModel)||!opts.candidateArtifactBytes||opts.roleDesignEvidenceBytes||
      existsSync(rolePath)||existsSync(designPath)||sha(opts.candidateArtifactBytes)!==opts.candidateModel.sha256)
      throw Error('Missing exact legacy corrected V4 candidate artifact bytes or unexpected role evidence');
    await writeOnceBytes(join(opts.outDir,LEGACY_V4_MODEL_COPY),opts.candidateArtifactBytes);
    if(execution.legacyCorrectedV4.selectionSplitManifestSha256!==undefined){
      if(!opts.v4ArtifactSplitBytes||!opts.v4SelectionSplitBytes)throw Error('Missing exact legacy corrected V4 artifact/selection split bytes');
      await writeOnceBytes(join(opts.outDir,LEGACY_V4_ARTIFACT_SPLIT_COPY),opts.v4ArtifactSplitBytes);
      await writeOnceBytes(join(opts.outDir,LEGACY_V4_SELECTION_SPLIT_COPY),opts.v4SelectionSplitBytes);
    }
    const loaded=checkLegacyV4Artifact(opts.outDir,plan,execution);
    if(!loaded||canonicalEvaluationJSON(loaded)!==canonicalEvaluationJSON(opts.candidateModel))
      throw Error('Legacy corrected V4 artifact copy differs from loaded candidate');
  }else if(opts.candidateArtifactBytes||opts.roleDesignEvidenceBytes||existsSync(rolePath)||existsSync(designPath))
    throw Error('Unexpected deterministic role evidence outside role heuristic mode');
  if(execution.candidatePolicy!=='target-aware-heuristic')checkTargetAwareArtifact(opts.outDir,plan,execution);
  if(!execution.legacyCorrectedV4&&existsSync(join(opts.outDir,LEGACY_V4_MODEL_COPY)))throw Error('Unexpected unbound legacy corrected V4 model copy');
  if(scope){
    if(scope.schema==='techlab-closed-scope/v2'){
      if(existsSync(join(opts.outDir,'previous-closed-manifest.json')))throw Error('Unexpected single prior manifest');
      for(const prior of previous)await writeOnceBytes(join(opts.outDir,'prior-closed-manifests',prior.sha256+'.json'),prior.bytes);
    }else{
      if(existsSync(join(opts.outDir,'prior-closed-manifests')))throw Error('Unexpected multi-prior directory');
      await writeOnceBytes(join(opts.outDir,'previous-closed-manifest.json'),previous[0].bytes);
    }
    await writeOnce(join(opts.outDir,'closed-scope.json'),scope);
  }else if(existsSync(join(opts.outDir,'closed-scope.json'))||existsSync(join(opts.outDir,'previous-closed-manifest.json'))||existsSync(join(opts.outDir,'prior-closed-manifests')))throw Error('Unexpected previous closed scope artifacts');
  await writeOnce(join(opts.outDir,'execution.json'),execution);
  const results:EvaluationGameResult[]=[];
  for(const [index,assignment] of plan.assignments.entries()){
    const entry=pool.cases.find(c=>c.description.id===assignment.scenarioId);
    if(!entry)throw Error('Precommitted scenario missing from runtime pool '+assignment.scenarioId);
    const result=await playSealedAssignment(plan,assignment,entry,execution,opts);
    results.push(result);onResult?.(result,index+1,plan.assignments.length);
  }
  await writeOnce(join(opts.outDir,'raw-results.json'),results);
  return {results,execution};
}
/** Prior closed outcomes are permanently disclosed. Only the original
 * precommitted manifest is read: no game results, scores, or ranker labels.
 * Hash the exact bytes, validate the schema/fingerprint, and retain a copy
 * alongside the new series for independent recheck. */
export interface ClosedExclusion { readonly bytes:Buffer; readonly sha256:string }
function parseClosedExclusion(previous:ClosedExclusion):EvaluationManifest{
  if(!/^[a-f0-9]{64}$/.test(previous.sha256)||sha(previous.bytes)!==previous.sha256)
    throw Error('Previous closed manifest SHA256 mismatch');
  const manifest=JSON.parse(previous.bytes.toString('utf8')) as EvaluationManifest;
  if(manifest?.schema!=='techlab-closed-evaluation/v1'||!verifyEvaluationManifest(manifest))
    throw Error('Previous closed manifest schema/fingerprint invalid');
  return manifest;
}
export async function readClosedExclusion(path:string,expectedSha256:string):Promise<ClosedExclusion>{
  const previous={bytes:await readFile(path),sha256:expectedSha256};
  parseClosedExclusion(previous);
  return previous;
}
type EvaluationPool=Awaited<ReturnType<typeof loadEvaluationPool>>;
const freshRequiredPriorHashes=[
  '830192d25362f6f78828a833ec5d02ad8f420a7e30e82b664913fa87a9eca999',
  '87eb8c7a5a0a9609ddfd20166eaa1146db5f8cf6052cd895e99186febb3b9850',
].sort();
const freshV2RequiredPriorHashes=[...freshRequiredPriorHashes,'3b18f7db8638ec2e819c49976c5e2f6eb7f69f692ecde055d72968799912cb1c'].sort();
// Remaining immutable suffix from the already predeclared fresh-v1 pool.
// Fail closed if source identity drifts and a disclosed case would acquire
// a different key, rather than silently treating that case as a holdout.
const freshV2UnusedKeys=[
  '92e7a40f510f6a4b2dea9dedc629c2324efe81fdbbd32d57d68a801879c5b52e',
  '673843a8f3cf8ab5f204ea1209075756437ebb0424b6164443369dcf3561045a',
  'a0fa1b1d711166b4fc3d99fcc5c0354f572c83297333ebd933b635b7bc051a23',
  '27e93188b061163ef95768d7026725426b9471fc86ba69d5238208b921c58c3c',
];
const freshV3RequiredPriorHashes=[...freshV2RequiredPriorHashes,'e982d34fae2e4597bb6914c18d0897673dfa28e92f8c208a3ac616ea49505f76'].sort();
const freshV3UnusedKeys=[
  '005c52ba5307d725b81ac5e3c82cffa458834623fdde07d79a025467f87d25ae',
  '66aaa8d56117b644b4ed1636d0f17e99031c077ebc7b88e2c6c03be4754b4752',
  'a9416230272adb4be393b9ba7cd1694495219e1e82406aa9c83d908c32bfdc90',
  'a1f73b52e830e82529e242aaf352c4ad6ce4d6bd007aa040e268c4413f7b69eb',
  'f7033208a2868af71ed9e638a9a16c1039abb9d091fae2934c79a76d0e2637b6',
  '3d85d1b9c2a9ab1ade8283560618dab3cdd7e30b3f716058ba4b0c2ddacfa758',
  'a5f76109fada07652f0fb863077c6a70fc41c0c7b0b3bc913a9cb8fff2c3fa53',
  '629adcbcef6e593b1bcc67946c25215666e9493d51de1ec5bde849fce918c6b4',
];
// The first four fresh-v3 identities are now disclosed by the frozen
// final V4 series. No case is selected by result: retain the exact suffix.
const freshV4RequiredPriorHashes=[...freshV3RequiredPriorHashes,'76df9de23f15a28295f456ef39043ea726d54c492323803698817d8f8ac6844a'].sort();
const freshV4UnusedKeys=freshV3UnusedKeys.slice(4);
const freshV5RequiredPriorHashes=[...freshV4RequiredPriorHashes,'7fdcb4821e3d86d8ebb7e663af98571713751935b18572954a5228a7d7bc3da5'].sort();
const freshV3PilotKeys=[
  'cf517e30d2bb04d43fc057d49f2dc02e217d01e475dcce089275a33306a7d03a',
  '1f8326f8528323a48f7d02739295f59c1e08eda6b24b1a06bb7983ad5f24179c',
];
// Source-only union of original fitted/selection keys and prospective
// training scenario metadata (including the two known diversity keys).
const freshV3ReservedTrainingKeys=[
  '79c679af8eff5e5b9797b534477b8ca4779604fb38c65c7870ced45d10b9b21a',
  '51628a92e218f1e4760b2272ce682d996b8fd3f51d401aaa8287c2af4ce6a9b1',
  '9fdf96cdca88abe531233f98a29391a3fe3c2b32648a5fb46901b5a45f07aba6',
  'f0e7eca3eea8431094baf122cdaa0a4f3661411c6e7c3ea6500866ed02b0da55',
  'aff4d0dd602fa5188ae7d24baaf35c3d82a4e82221c7ec6dd8ffc53bfe22625d',
  '84ff802a275172aa24871bfc3ff2dbdaee480f742faef07cb1001320242a49df',
  'fcdeb319b4edd9ad7394dfa15bf4479e0e7477f815dda6b5cda617c55e211487',
];
function assertFreshV3Source(pool:Pick<EvaluationPool,'cases'|'exclusions'>){
  const pilots=pool.cases.filter(c=>c.purpose==='pilot').map(c=>evaluationScenarioKey(c.description));
  const closed=pool.cases.filter(c=>c.purpose==='closed').map(c=>evaluationScenarioKey(c.description));
  if(pool.exclusions.length||canonicalEvaluationJSON(pilots)!==canonicalEvaluationJSON(freshV3PilotKeys)||
     canonicalEvaluationJSON(closed)!==canonicalEvaluationJSON(freshV3UnusedKeys)||
     pool.cases.some(c=>c.preflight?.length!==2||new Set(c.preflight.map(p=>p.swap)).size!==2||c.preflight.some(p=>!p.exactReplay||!p.deployed||!p.rolloff)))
    throw Error('fresh-v3 source identities/setup drift from eight precommitted untouched keys and two pilot keys');
  if(closed.some(k=>freshV3ReservedTrainingKeys.includes(k)||pilots.includes(k)))
    throw Error('fresh-v3 source overlaps reserved training/pilot keys');
}
const asPreviousList=(previous?:ClosedExclusion|readonly ClosedExclusion[]):readonly ClosedExclusion[]=>!previous?[]:Array.isArray(previous)?previous:[previous as ClosedExclusion];
function validatePriorScope(pool:EvaluationPool,previous:readonly ClosedExclusion[]){
  const hashes=previous.map(p=>p.sha256).sort();
  if(new Set(hashes).size!==hashes.length)throw Error('Duplicate previous closed manifest digest');
  if(pool.poolId==='fresh-v1'&&canonicalEvaluationJSON(hashes)!==canonicalEvaluationJSON(freshRequiredPriorHashes))
    throw Error('fresh-v1 requires both disclosed closed-v1 and closed-v3 manifests by exact pinned SHA256');
  if(pool.poolId==='fresh-v2'&&canonicalEvaluationJSON(hashes)!==canonicalEvaluationJSON(freshV2RequiredPriorHashes))
    throw Error('fresh-v2 requires all three disclosed closed-v1, closed-v3 and closed-role-v1 manifests by exact pinned SHA256');
  if(pool.poolId==='fresh-v3'&&canonicalEvaluationJSON(hashes)!==canonicalEvaluationJSON(freshV3RequiredPriorHashes))
    throw Error('fresh-v3 requires all four disclosed closed-v1, closed-v3, closed-role-v1 and closed-legacy-v4-v1 manifests by exact pinned SHA256');
  if(pool.poolId==='fresh-v4'&&canonicalEvaluationJSON(hashes)!==canonicalEvaluationJSON(freshV4RequiredPriorHashes))
    throw Error('fresh-v4 requires all five disclosed closed manifests by exact pinned SHA256');
  if(pool.poolId==='fresh-v5'&&canonicalEvaluationJSON(hashes)!==canonicalEvaluationJSON(freshV5RequiredPriorHashes))throw Error('fresh-v5 requires all six disclosed closed manifests by exact pinned SHA256');
  return previous.map(p=>({sha256:p.sha256,manifest:parseClosedExclusion(p)}));
}
function eligibleClosedCases(pool:EvaluationPool,previous?:ClosedExclusion|readonly ClosedExclusion[]){
  const old=validatePriorScope(pool,asPreviousList(previous));
  const excluded=new Set(old.flatMap(x=>x.manifest.scenarios.map(evaluationScenarioKey)));
  const eligible=pool.cases.filter(c=>c.purpose==='closed'&&!excluded.has(evaluationScenarioKey(c.description)));
  if(pool.poolId==='fresh-v2'){
    if(excluded.size!==12)throw Error('fresh-v2 disclosed union must contain exactly twelve keys');
    const keys=eligible.map(c=>evaluationScenarioKey(c.description));
    const expected=freshV2UnusedKeys.filter(k=>keys.includes(k));
    if(canonicalEvaluationJSON(keys)!==canonicalEvaluationJSON(expected))throw Error('fresh-v2 eligible identities drift from the four precommitted unused keys');
  }
  if(pool.poolId==='fresh-v3'){
    assertFreshV3Source(pool);
    if(excluded.size!==16)throw Error('fresh-v3 disclosed union must contain exactly sixteen keys');
    if(canonicalEvaluationJSON(eligible.map(c=>evaluationScenarioKey(c.description)))!==canonicalEvaluationJSON(freshV3UnusedKeys))
      throw Error('fresh-v3 previous closed overlap or eligible identity drift');
  }
  if(pool.poolId==='fresh-v4'){
    assertFreshV3Source(pool);
    if(excluded.size!==20)throw Error('fresh-v4 disclosed union must contain exactly twenty keys');
    if(canonicalEvaluationJSON(eligible.map(c=>evaluationScenarioKey(c.description)))!==canonicalEvaluationJSON(freshV4UnusedKeys))
      throw Error('fresh-v4 previous closed overlap or eligible identity drift from four untouched keys');
  }
  if(pool.poolId==='fresh-v5'){
    assertFreshV5Source(pool);
    if(excluded.size!==24||canonicalEvaluationJSON(eligible.map(c=>evaluationScenarioKey(c.description)))!==canonicalEvaluationJSON(freshV5Keys))
      throw Error('fresh-v5 requires exact 24 prior exclusion keys and all 15 untouched scenario identities');
  }
  return eligible;
}
export function buildClosedScope(plan:EvaluationManifest,pool:EvaluationPool,previous:ClosedExclusion){
  if(!verifyEvaluationManifest(plan))throw Error('New closed manifest schema/fingerprint invalid');
  const old=parseClosedExclusion(previous),excludedKeys=old.scenarios.map(evaluationScenarioKey).sort();
  const eligibleKeys=eligibleClosedCases(pool,previous).map(c=>evaluationScenarioKey(c.description));
  const selectedKeys=plan.scenarios.map(evaluationScenarioKey);
  if(eligibleKeys.length<plan.sizing.requiredScenarios)
    throw Error('Insufficient precommitted eligible closed scenarios after exclusion');
  if(canonicalEvaluationJSON(selectedKeys)!==canonicalEvaluationJSON(eligibleKeys.slice(0,plan.sizing.requiredScenarios)))
    throw Error('New closed manifest is not the first eligible precommitted scenarios after exclusion');
  const body={schema:'techlab-closed-scope/v1' as const,newManifestFingerprint:plan.fingerprint,
    previousManifestSha256:previous.sha256,previousManifestFingerprint:old.fingerprint,excludedKeys,eligibleKeys,selectedKeys};
  return {...body,fingerprint:evaluationFingerprint(body)};
}
export function buildMultiClosedScope(plan:EvaluationManifest,pool:EvaluationPool,previous:readonly ClosedExclusion[]){
  if(!verifyEvaluationManifest(plan))throw Error('New closed manifest schema/fingerprint invalid');
  if(!previous.length)throw Error('Multi-prior scope needs verified previous manifests');
  const old=validatePriorScope(pool,previous);
  const previousManifests=old.map(p=>({sha256:p.sha256,fingerprint:p.manifest.fingerprint,
    scenarioKeys:p.manifest.scenarios.map(evaluationScenarioKey).sort()})).sort((a,b)=>a.sha256.localeCompare(b.sha256));
  const excludedKeys=[...new Set(previousManifests.flatMap(p=>p.scenarioKeys))].sort();
  const orderedPoolKeys=pool.cases.filter(c=>c.purpose==='closed').map(c=>evaluationScenarioKey(c.description));
  const eligibleKeys=eligibleClosedCases(pool,previous).map(c=>evaluationScenarioKey(c.description));
  const selectedKeys=plan.scenarios.map(evaluationScenarioKey);
  if((pool.poolId==='fresh-v3'||pool.poolId==='fresh-v4'||pool.poolId==='fresh-v5')&&eligibleKeys.some(k=>[...plan.trainingLineage.scenarioKeys,...plan.validationLineage.scenarioKeys].includes(k)))
    throw Error(pool.poolId+' pool overlaps actual training/validation lineage');
  if(pool.poolId==='fresh-v5'){assertFreshV5Criterion(plan.budget,plan.criterion,true);if(plan.sizing.requiredScenarios!==15||selectedKeys.length!==15)throw Error('fresh-v5 all fifteen fixed source blocks required');}
  if(eligibleKeys.length<plan.sizing.requiredScenarios)throw Error('Insufficient precommitted eligible closed scenarios after exclusions');
  if(canonicalEvaluationJSON(selectedKeys)!==canonicalEvaluationJSON(eligibleKeys.slice(0,plan.sizing.requiredScenarios)))
    throw Error('New closed manifest is not the first eligible precommitted scenarios after exclusions');
  const body={schema:'techlab-closed-scope/v2' as const,newManifestFingerprint:plan.fingerprint,poolId:pool.poolId,poolFingerprint:pool.poolFingerprint,
    previousManifests,excludedKeys,orderedPoolKeys,eligibleKeys,selectedKeys,...(pool.poolId==='fresh-v5'?{freshV5Source:{eligibilitySha256:FRESH_V5_ELIGIBILITY_SHA,sourcePoolSha256:FRESH_V5_POOL_SHA,sizingDecisionSha256:FRESH_V5_SIZING_SHA,setupProofs:60}}:{})};
  return {...body,fingerprint:evaluationFingerprint(body)};
}
export async function createClosedPlan(
  pool:Awaited<ReturnType<typeof loadEvaluationPool>>,pilot:readonly PilotScenario[],lineage:{training:EvaluationLineage;validation:EvaluationLineage},
  artifact:{candidate:LoadedAnyPracticeModel;id:string;search:boolean;selectionSplitManifestSha256?:string},budget:EvaluationBudget,criterion:AdmissionCriterion,
  correctnessEvidenceFingerprint:string,id:string,previousClosed?:ClosedExclusion|readonly ClosedExclusion[],
){
  if((isPracticeRolePolicy(artifact.candidate)||isTargetAwareGenerationPolicy(artifact.candidate))&&artifact.search)throw Error('Deterministic policy does not accept search');
  if(isTargetAwareGenerationPolicy(artifact.candidate)&&pool.poolId!=='fresh-v4')throw Error('Target-aware generation requires the untouched fresh-v4 holdout pool');
  if(artifact.selectionSplitManifestSha256!==undefined&&!isLegacyCorrectedIntentModel(artifact.candidate))throw Error('Selection split is only valid for legacy corrected V4');
  if(pool.poolId==='fresh-v5')assertFreshV5Criterion(budget,criterion,true);
  const sizing=sizeClosedSeries(pilot,criterion.targetEffect,criterion.minimumScenarios);
  const eligible=eligibleClosedCases(pool,previousClosed);
  if((pool.poolId==='fresh-v3'||pool.poolId==='fresh-v4'||pool.poolId==='fresh-v5')&&eligible.some(c=>[...lineage.training.scenarioKeys,...lineage.validation.scenarioKeys].includes(evaluationScenarioKey(c.description))))
    throw Error(pool.poolId+' pool overlaps actual training/validation lineage');
  if(eligible.length<sizing.requiredScenarios)throw Error('Insufficient precommitted eligible closed scenarios: '+eligible.length+' < '+sizing.requiredScenarios);
  const incumbent={id:baselineId,rulesVersion:pool.rulesVersion,fingerprint:await baselineFingerprint()};
  const candidate={id:artifact.id+(artifact.search?'-search':''),rulesVersion:pool.rulesVersion,fingerprint:artifact.candidate.sha256,
    ...(isTargetAwareGenerationPolicy(artifact.candidate)?{targetAwareGeneration:targetAwareDescriptor(artifact.candidate)}:{}),...(isLegacyCorrectedIntentModel(artifact.candidate)?{legacyCorrectedV4:legacyV4Descriptor(artifact.candidate,artifact.selectionSplitManifestSha256)}:{})};
  const input:EvaluationManifestInput={id,rulesVersion:pool.rulesVersion,incumbent,candidate,budget,scenarios:eligible.slice(0,sizing.requiredScenarios).map(c=>c.description),
    trainingLineage:lineage.training,validationLineage:lineage.validation,pilot,criterion,correctnessEvidenceFingerprint};
  return createEvaluationManifest(input);
}
export async function readCandidate(path:string,digest:string,rulesVersion:string){
  return loadAnyPracticeModel(path,{rulesVersion,sha256:digest});
}
export async function savePilotReport(plan:PilotPlan,results:EvaluationGameResult[],outDir:string){
  const pilot=collectPilotScores(plan,results);
  const sizing=sizeClosedSeries(pilot,plan.sizingCriterion.targetEffect,plan.sizingCriterion.minimumScenarios);
  const report={pilot,sizing};await writeOnce(join(outDir,'pilot.json'),report);return report;
}
export async function saveClosedReport(manifest:EvaluationManifest,results:EvaluationGameResult[],outDir:string){
  const report=evaluateManifest(manifest,results);
  await writeOnce(join(outDir,'report.json'),report);
  return report;
}
/** Independent *engine* replay pass, not just a report copied from trainer. */
async function recheckSealedRun(dir:string,pool:Awaited<ReturnType<typeof loadEvaluationPool>>,manifest:PilotPlan|EvaluationManifest){
  if(manifest.schema==='techlab-closed-evaluation/v1'){
    if(!verifyEvaluationManifest(manifest))throw Error('Original closed manifest invalid');
  }else{
    const {fingerprint,...body}=manifest;
    if(evaluationFingerprint(body)!==fingerprint||canonicalEvaluationJSON(buildEvaluationAssignments(manifest))!==canonicalEvaluationJSON(manifest.assignments))
      throw Error('Original pilot manifest invalid');
  }
  const execution=await readJSON<ExecutionEnvelope>(join(dir,'execution.json'));
  const {fingerprint,...body}=execution;
  if(evaluationFingerprint(body)!==fingerprint||execution.manifestFingerprint!==manifest.fingerprint||
      execution.executionFingerprint!==await practiceExecutionFingerprint()||execution.kind!==(manifest.schema==='techlab-pilot-plan/v1'?'pilot':'closed'))throw Error('Execution fingerprint differs');
  if(isFreshPool(pool.poolId)?(execution.poolId!==pool.poolId||execution.poolFingerprint!==pool.poolFingerprint):!!execution.poolId)
    throw Error('Execution pool identity differs');
  if(pool.poolId==='fresh-v5'){
    await readPinnedJSON(join(dir,'fresh-v5-final-eligibility.json'),FRESH_V5_ELIGIBILITY_SHA);
    await readPinnedJSON(join(dir,'fresh-v5-source-pool.json'),FRESH_V5_POOL_SHA);
    await readPinnedJSON(join(dir,'fresh-v5-sizing-decision.json'),FRESH_V5_SIZING_SHA);
    assertFreshV5Criterion(manifest.budget,manifest.schema==='techlab-pilot-plan/v1'?manifest.sizingCriterion:manifest.criterion,manifest.schema==='techlab-closed-evaluation/v1');
  }else if(existsSync(join(dir,'fresh-v5-final-eligibility.json'))||existsSync(join(dir,'fresh-v5-source-pool.json'))||existsSync(join(dir,'fresh-v5-sizing-decision.json')))throw Error('Unbound fresh-v5 source artifacts');
  const rolePath=join(dir,'role-policy.json'),designPath=join(dir,'role-design-evidence.json');
  if(execution.kind==='pilot'&&execution.candidatePolicy!=='baseline-aggressive'||execution.kind==='closed'&&
    !['model','model-search','role-aware-heuristic','target-aware-heuristic'].includes(execution.candidatePolicy))throw Error('Execution candidate mode incompatible with series kind');
  if(execution.candidatePolicy==='role-aware-heuristic'){
    if(manifest.schema!=='techlab-closed-evaluation/v1'||execution.rolePolicyArtifactSha256!==manifest.candidate.fingerprint)
      throw Error('Role policy fingerprint differs from execution');
    const loaded=loadAnyPracticeModel(rolePath,{rulesVersion:manifest.rulesVersion,sha256:manifest.candidate.fingerprint});
    if(!isPracticeRolePolicy(loaded)||loaded.designEvidenceSha256!==execution.roleDesignEvidenceSha256)throw Error('Role policy descriptor/mode mismatch');
    verifyRoleDesignEvidence(await readFile(designPath),loaded,{training:manifest.trainingLineage,validation:manifest.validationLineage});
  }else if(execution.rolePolicyArtifactSha256||execution.roleDesignEvidenceSha256||existsSync(rolePath)||existsSync(designPath))
    throw Error('Unbound role policy evidence');
  const checkedTarget=checkTargetAwareArtifact(dir,manifest,execution);
  if(checkedTarget){
    if(pool.poolId!=='fresh-v4')throw Error('Target-aware generation requires the untouched fresh-v4 holdout pool');
    if(manifest.schema!=='techlab-closed-evaluation/v1'||canonicalEvaluationJSON(await trainingLineageFromSplit(join(dir,TARGET_SPLIT_DIR,'split.json')))!==canonicalEvaluationJSON({training:manifest.trainingLineage,validation:manifest.validationLineage,splitManifestSha256:checkedTarget.splitManifestSha256}))
      throw Error('Target-aware copied exact source lineage mismatch');
  }
  checkLegacyV4Artifact(dir,manifest,execution);
  const scopePath=join(dir,'closed-scope.json'),previousPath=join(dir,'previous-closed-manifest.json'),multiPath=join(dir,'prior-closed-manifests');
  if(execution.closedScopeFingerprint){
    if(manifest.schema!=='techlab-closed-evaluation/v1')throw Error('Unexpected exclusion in pilot');
    const stored=await readJSON<ReturnType<typeof buildClosedScope>|ReturnType<typeof buildMultiClosedScope>>(scopePath);
    let checked:typeof stored;
    if(stored.schema==='techlab-closed-scope/v2'){
      if(existsSync(previousPath))throw Error('Unexpected single prior manifest');
      const expectedFiles=stored.previousManifests.map(p=>p.sha256+'.json').sort();
      if(canonicalEvaluationJSON((await readdir(multiPath)).sort())!==canonicalEvaluationJSON(expectedFiles))throw Error('Prior manifest copies mismatch');
      const previous=await Promise.all(stored.previousManifests.map(p=>readClosedExclusion(join(multiPath,p.sha256+'.json'),p.sha256)));
      checked=buildMultiClosedScope(manifest,pool,previous);
    }else if(stored.schema==='techlab-closed-scope/v1'){
      if(isFreshPool(pool.poolId)||existsSync(multiPath))throw Error('Unexpected single prior scope');
      const previous=await readClosedExclusion(previousPath,stored.previousManifestSha256);
      checked=buildClosedScope(manifest,pool,previous);
    }else throw Error('Unsupported closed scope schema');
    if(checked.fingerprint!==execution.closedScopeFingerprint||canonicalEvaluationJSON(checked)!==canonicalEvaluationJSON(stored))
      throw Error('Closed scope provenance mismatch');
  }else if((manifest.schema==='techlab-closed-evaluation/v1'&&isFreshPool(pool.poolId))||existsSync(scopePath)||existsSync(previousPath)||existsSync(multiPath))throw Error('Missing or unbound closed scope artifacts');
  const results=await readJSON<EvaluationGameResult[]>(join(dir,'raw-results.json'));
  for(const g of results){
    if(!existsSync(g.replayFile)){if(g.status==='completed')throw Error('Missing claimed completed replay '+g.assignmentId);continue;}
    const bytes=await readFile(g.replayFile);if(sha(bytes)!==g.replayFingerprint)throw Error('Replay checksum changed '+g.assignmentId);
    const r=JSON.parse(bytes.toString('utf8')) as ReplayEnvelope;
    const a=manifest.assignments.find(x=>x.id===g.assignmentId);
    if(!a||r.manifestFingerprint!==manifest.fingerprint||canonicalEvaluationJSON(a)!==canonicalEvaluationJSON(r.assignment)||
       r.terminalDigest!==g.terminalStateFingerprint)throw Error('Replay assignment/terminal fingerprint mismatch');
    if(execution.candidatePolicy==='role-aware-heuristic'){
      const problem=checkRoleDecisionAudit(r.roleDecisionAudit,a,r.tape,{candidate:g.candidate.decisions.length,incumbent:g.incumbent.decisions.length,
        illegal:g.candidate.sentIllegalCommands+g.incumbent.sentIllegalCommands});
      if(problem&&(g.status==='completed'||!g.error?.includes(problem)))throw Error('Role decision mode issue not reflected in result '+a.id);
    }else if(r.roleDecisionAudit)throw Error('Unbound role decision audit');
    if(checkedTarget){
      const problem=checkTargetAwareDecisionAudit(r.targetAwareDecisionAudit,a,r.tape,checkedTarget,{candidate:g.candidate.decisions,incumbent:g.incumbent.decisions,illegal:g.candidate.sentIllegalCommands+g.incumbent.sentIllegalCommands});
      if(problem&&(g.status==='completed'||!g.error?.includes(problem)))throw Error('Target-aware actual policy issue not reflected in result '+a.id);
    }else if(r.targetAwareDecisionAudit)throw Error('Unbound target-aware decision audit');
    const verifiedV4=checkLegacyV4Artifact(dir,manifest,execution);
    if(verifiedV4){
      const problem=checkLegacyV4DecisionAudit(r.legacyV4DecisionAudit,a,r.tape,verifiedV4,
        {candidate:g.candidate.decisions,incumbent:g.incumbent.decisions,illegal:g.candidate.sentIllegalCommands+g.incumbent.sentIllegalCommands});
      if(problem&&(g.status==='completed'||!g.error?.includes(problem)))throw Error('Legacy corrected V4 model usage issue not reflected in result '+a.id);
    }else if(r.legacyV4DecisionAudit)throw Error('Unbound legacy corrected V4 decision audit');
    const entry=pool.cases.find(c=>c.description.id===a.scenarioId);
    if(!entry)throw Error('Runtime scenario absent from independent pool');
    const replay=checkedTarget?await replayTargetAwareDecisionTape(entry.runtime.config,r.tape,r.targetAwareDecisionAudit!):verifiedV4?await replayLegacyV4DecisionTape(entry.runtime.config,r.tape,r.legacyV4DecisionAudit!):await replayTape(entry.runtime.config,r.tape);
    if(!replay.ok||contentHash(replay.snapshot)!==g.terminalStateFingerprint)throw Error('Exact replay mismatch '+g.assignmentId);
    if(g.status==='completed'&&(!replay.snapshot.finished||
      actualScenarioIssue(entry.runtime,a,{state:replay.snapshot,tape:r.tape,finished:true})))
      throw Error('Independent terminal scenario mismatch '+g.assignmentId);
    for(const k of ['candidate','incumbent'] as const){
      const s=replay.snapshot.scores?.[g[k].seat];if((s?.primary??0)!==g[k].primaryVp||(s?.secondary??0)!==g[k].secondaryVp||
        (s?.battleReady??0)!==g[k].otherVp)throw Error('Independent VP mismatch '+g.assignmentId);
    }
  }
  return results;
}
export async function recheckPilotRun(dir:string,pool:Awaited<ReturnType<typeof loadEvaluationPool>>){
  const manifest=await readJSON<PilotPlan>(join(dir,'manifest.json'));
  if(manifest.schema!=='techlab-pilot-plan/v1')throw Error('Not a pilot run');
  const results=await recheckSealedRun(dir,pool,manifest);
  const pilot=collectPilotScores(manifest,results);
  const sizing=sizeClosedSeries(pilot,manifest.sizingCriterion.targetEffect,manifest.sizingCriterion.minimumScenarios);
  const saved=await readJSON<{pilot:PilotScenario[];sizing:ReturnType<typeof sizeClosedSeries>}>(join(dir,'pilot.json'));
  if(canonicalEvaluationJSON(saved)!==canonicalEvaluationJSON({pilot,sizing}))throw Error('Pilot scores/sizing do not match exact replay results');
  return {pilot,sizing,budget:manifest.budget};
}
export async function recheckClosedRun(dir:string,pool:Awaited<ReturnType<typeof loadEvaluationPool>>){
  const manifest=await readJSON<EvaluationManifest>(join(dir,'manifest.json'));
  if(manifest.schema!=='techlab-closed-evaluation/v1')throw Error('Not a closed run');
  const results=await recheckSealedRun(dir,pool,manifest);
  const calculated=evaluateManifest(manifest,results);
  const report=await readJSON<EvaluationReport>(join(dir,'report.json'));
  if(canonicalEvaluationJSON(report)!==canonicalEvaluationJSON(calculated))throw Error('Independent report mismatch');
  return calculated;
}
