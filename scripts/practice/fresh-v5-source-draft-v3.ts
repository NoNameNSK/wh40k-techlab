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
const baseCommit='59dbcc53c0add7af8bfa3ae351123dc55512de3e',out='.practice-artifacts/fresh-v5-source-draft-v3';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
await mkdir(out,{recursive:true});
const write=(f:string,v:unknown)=>writeFile(join(out,f),canonicalJson(v)+'\n',{flag:'wx'});
const rosterSources={
 tyrA:{file:'tyranids',faction:'Tyranids',units:['Hive Tyrant','Maleceptor','Lictor']},
 tyrB:{file:'tyranids',faction:'Tyranids',units:['Neurotyrant','Trygon','Tyrannofex']},
 ecA:{file:'emperors_children',faction:'Emperor’s Children',units:['Daemon Prince of Slaanesh','Lucius the Eternal','Sorcerer','Lord Kakophonist']},
 ecB:{file:'emperors_children',faction:'Emperor’s Children',units:['Daemon Prince of Slaanesh with Wings','Lucius the Eternal','Lord Exultant']},
 necA:{file:'necrons',faction:'Necrons',units:['Imotekh the Stormlord','Canoptek Doomstalker','Hexmark Destroyer','Lokhust Heavy Destroyers','Lokhust Heavy Destroyers']},
 necB:{file:'necrons',faction:'Necrons',units:['Skorpekh Lord','Lokhust Destroyers','Lokhust Destroyers','Lokhust Heavy Destroyers','Chronomancer','Canoptek Doomstalker']},
 smA:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Gravis Armour','Dreadnought','Predator Annihilator','Techmarine']},
 smB:{file:'space_marines',faction:'Adeptus Astartes',units:['Captain in Phobos Armour','Redemptor Dreadnought','Vindicator']},
 guardA:{file:'astramilitarum',faction:'Astra Militarum',units:['Lord Solar Leontus','Armoured Sentinels','Armoured Sentinels','Cadian Castellan','Scout Sentinels','Scout Sentinels']},
 orkA:{file:'orks',faction:'Orks',units:['Warboss','Big Mek with Shokk Attack Gun','Warboss on Warbike','Mek','Painboy']},
 custA:{file:'adeptuscustodes',faction:'Adeptus Custodes',units:['Blade Champion','Valerian','Knight‑Centura','Aleya']}
} as const;
type ArmyId=keyof typeof rosterSources;
type Spec=readonly [ArmyId,string,ScenarioArmy['disposition']];
const specs=[
 ['guardA','Combined Arms','Take and Hold','tyrA','Crusher Stampede','Purge the Foe',13],
 ['guardA','Bridgehead Strike','Priority Assets','smB','Shadowmark Talon','Disruption',42],
 ['orkA','War Horde','Purge the Foe','necA','Starshatter Arsenal','Priority Assets',34],
 ['orkA','Kult of Speed','Reconnaissance','ecB','Spectacle of Slaughter','Disruption',40],
 ['custA','Honoured Companions','Take and Hold','tyrB','Vanguard Onslaught','Reconnaissance',20],
 ['custA','Emperor’s Chosen','Priority Assets','smA','Gladius Task Force','Take and Hold',21],
 ['guardA','Recon Element','Reconnaissance','orkA','War Horde','Take and Hold',18],
 ['custA','Lions of the Emperor','Disruption','necB','Hypercrypt Legion','Reconnaissance',41],
] as const;
const definitions=specs.map((x,i)=>({id:'fresh-v5-source-v3-'+String(i+1).padStart(2,'0'),order:i+1,one:x.slice(0,3) as unknown as Spec,two:x.slice(3,6) as unknown as Spec,page:x[6],seed:1935001+i*101}));
const root='../techlab-dot/.practice-artifacts/';
const exclusionSources=[
 {path:root+'reserved-scenario-keys-only-v3.json',sha:'763321aceba6fa7884c802af43236380f9f0d0aeb72be9211f57306b7cd0d5f1',kind:'reserved-key-list'},
 {path:root+'movement-confirmation-v1-run/plan.json',sha:'b74eeff1da1d2333b151cbbd16764409fe1ca7b56a54aba38ad2147349c87cf9',kind:'disclosed-plan'},
 {path:root+'attack-staging-parents-v1/plan.json',sha:'8e065aaad6c44740fc5642c5dd931e5ee374db5de6f23f9b62b0a7bef233b298',kind:'disclosed-plan'},
 {path:root+'soft-combat-generation-screen-v1/plan.json',sha:'336218e9290a38915a16228aa3148bc00d98ba0191d3c0fe043c2ba8b249f6eb',kind:'disclosed-plan'}
];
const priorPreviewKeys=['e992870adf2d6192c67d6d1042369ada61458d73b47af8810b042a9f2a5112c7','d48e57bff650ada650417d6a4b16b30b89494fd0f63ef803ca534c31f54d9498','6ab3955118c5ceb2b30aba40a1ae104cf16e7f6b01c5aa807907d1ed606fd348','877aa85b35f71de86f0cc65228bf800047916d1f04aa93dfc6e1eeb8da7e7d88'];
const learningKeys=['bf903ce4d0459f17bfb03694fdf2e6d065a6d4fa8ad47f1e348fc50908cf5ea5','f3e019f975ffccac83b183a85e3c9b15085c70faffa21c006a798cf14e185ba8','4b0575af418de7aa43b7ba26833ce155db9c2230cf1d03472636bde9c5ce0d5d','dfb9f9189db009dc98f5a95a701545e9618711e00ae7b2a4bc1b4f47a4c51ad7','eb9245fecd4c3ab873e031489c41c500d248aa9eb72e7982fe11638b0c9b559a','16dc6b0895105e3f04b30cb2ef21f080d03d3f3e850f8a52b508617e7de66de5','8e04e5a5786e12405c24c16863b389b462e139e670f173ad328c9ac474fec9ad','c4810413e37f214642a530accb1eb4081a6fec90a90bd7d5fec1465780e4039a'];
const priorV2PreviewKeys=['dba85759cc473979e35f02b37872982bd9b18ca9df91d31f7c1e9f1a2df4e44b','7bdf31e3b25193145f29297413050e58bef8cefa7a9d483cea505d0b45bfba9b','e222d14ed8d636d5bc05dee4c0c999125d2e0cc30ddb729a67d3a80d17032d52','e9587a50e6b5424ddd1bbff4cd1a35f3a4c7f4063d7a3ade675cee8136be3d01','c6b68be916486adc0edb8b1a25c51d2fe343ea8bf4a353062fa4a0b3d69aaea9','0ae40cbab13c50e9f0a589e386f3d9dbf1c7493751208c3bada0384b666ac299'];
const forbidden=new Set<string>([...priorPreviewKeys,...priorV2PreviewKeys,...learningKeys]);
for(const e of exclusionSources){
 if(await sha(e.path)!==e.sha)throw Error('exclusion metadata source drift '+e.path);
 const x=await read(e.path);
 if(e.kind==='reserved-key-list'){if(x.count!==26||x.keys.length!==26)throw Error('expected twenty prior closed + four fresh-v4 + two pilots');x.keys.forEach((k:string)=>forbidden.add(k));}
 else for(const s of x.scenarioRows){if(!/^[0-9a-f]{64}$/.test(s.scenarioKey))throw Error('metadata key invalid');forbidden.add(s.scenarioKey);}
}
const base=await loadPracticeScenario(),originalKeys=[];
for(const layout of base.layouts){try{const s={...base,layouts:[layout],config:{...base.config,layouts:[layout]}};const key=evaluationScenarioKey(describeEvaluationScenario(s,1));originalKeys.push(key);forbidden.add(key);}catch{/* source mission/layout incompatible */}}
const manifest=await read('data/gdc-11th/manifest.json');
const catalogueDir='data/gdc-11th/'+manifest.commit;
const sourceFiles=[...new Set(['scripts/practice/fresh-v5-source-draft-v3.ts','apps/server/practice/scenarios.ts','apps/server/practice/evaluation-runner.ts','apps/server/practice/evaluation.ts','apps/server/practice/candidates.ts','apps/server/practice/action-policy.ts','apps/server/practice/strategy.ts','apps/server/practice/policy.ts','apps/server/practice/observation.ts','apps/server/practice/simulator.ts','apps/server/practice/intent-model.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/match.ts','apps/server/match-random.ts','apps/server/command-step.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','packages/protocol/missions.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...Object.values(rosterSources).map(x=>catalogueDir+'/'+x.file+'.json')])].sort();
const fingerprint=async()=>Object.fromEntries(await Promise.all(sourceFiles.map(async f=>[f,await sha(f)])));
const sourceHashes=await fingerprint();
const declaration={version:'fresh-v5-source-draft-v3',baseCommit,purpose:'setup-only eligibility, not independent admission or score',definitions,rosterSources,sourceHashes,exclusionSources,priorPreviewKeys,priorV2PreviewKeys,learningKeys,priorV2Draft:'40e300c0970ff978302dae6bb30e82c927be31865c23394511667ef20511eb2e',priorDraft:'cd8d521fea587fd91002b284e7496172c6d5637d090d3b13a4ba3692537dad4f',priorSourceOnlyBlockers:['Maulerfiend default exact kit mismatch','Annihilation Barge missing measured FRAME footprint'],originalTrainingKeys:originalKeys.sort(),forbidden:[...forbidden].sort(),
 methodology:'In predeclared order, exact catalogue default 1-model points/physical kit and all printed profile modes; strict parser/enrichment only, no fallback injection, exact roster fingerprints, detachment/disposition from same source, official mission/layout match, candidate coverage; both first seats × both roster swaps, setup only, stop at firstPlayer rolloff before any gameplay, exact replay, no retrials or replacements; keep all passing in original order. No selection from outcomes.',
 budget:{budgetMs:3000,maxSimulations:256,maxSetupCommands:100,plannerSeed:0x50524143}};
if(process.argv.includes('--declare')){await write('declaration.json',declaration);console.log(JSON.stringify({declarationSha:contentHash(declaration),scriptSha:sourceHashes['scripts/practice/fresh-v5-source-draft-v3.ts'],forbidden:forbidden.size,originalKeys:originalKeys.length,definitions}));process.exit(0);}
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
const pool={version:'fresh-v5-source-draft-v3-eligibility',declarationSha:contentHash(declaration),declarationFileSha:await sha(join(out,'declaration.json')),baseCommit,sourceHashes,excludedKeys:[...forbidden].sort(),cases,exclusions,eligible:cases.length,setupProofs:cases.reduce((n,r)=>n+r.setups.length,0),gameplayCommands:0,scoreRead:false,readyForFutureSeparateAdmission:cases.length>=8};
await write('pool.json',pool);console.log(JSON.stringify({poolSha:contentHash(pool),eligible:pool.eligible,setupProofs:pool.setupProofs,exclusions,keys:cases.map(c=>c.key)}));
