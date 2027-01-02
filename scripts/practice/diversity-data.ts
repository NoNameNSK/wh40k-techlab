/** Separate training-side roster diversity pass. Catalogue only; never load
 * closed/pilot pool or database. Preflight exact default kits and coverage. */
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { prepareRoster, enrichRegisteredRoster } from '../../apps/server/roster.ts';
import { detachmentSelection } from '../../apps/server/army-reference.ts';
import { loadPracticeScenario, bootstrapPractice, type PracticeScenario, type ScenarioArmy } from '../../apps/server/practice/scenarios.ts';
import { matchesMissionPair } from '@techlab/protocol';
import { choosePracticeAction } from '../../apps/server/practice/policy.ts';
import { candidateCoverage, decisionOwners } from '../../apps/server/practice/candidates.ts';
import { replayTape, canonicalJson, contentHash } from '../../apps/server/practice/simulator.ts';
import { runPracticeGame } from '../../apps/server/practice/runner.ts';
import { createPracticeSplitManifest, writePracticeSplitManifest, type PracticeParentAssignment } from '../../apps/server/practice/learning.ts';
import type { StrategyStyle } from '../../apps/server/practice/strategy.ts';

const out='.practice-artifacts/diversity-v4';
const preflightOnly=process.argv.includes('--preflight-only');
const persistedPreflight=!preflightOnly?JSON.parse(await readFile(join(out,'preflight.json'),'utf8')):undefined;
const manifest=JSON.parse(await readFile('data/gdc-11th/manifest.json','utf8'));
const base=await loadPracticeScenario();
const choices=[
  {file:'necrons',faction:'Necrons',detachment:'Starshatter Arsenal',disposition:'Priority Assets',units:['Overlord','Canoptek Doomstalker','Canoptek Doomstalker','Lokhust Heavy Destroyers','Lokhust Heavy Destroyers']},
  {file:'space_marines',faction:'Adeptus Astartes',detachment:'Ironstorm Spearhead',disposition:'Purge the Foe',units:['Captain','Dreadnought','Gladiator Lancer','Techmarine']},
] as const;
await mkdir(out,{recursive:true});
const write=(path:string,v:unknown)=>writeFile(join(out,path),canonicalJson(v)+'\n',{flag:'wx'});
const inputFiles=['scripts/practice/diversity-data.ts','apps/server/practice/scenarios.ts','apps/server/practice/runner.ts','apps/server/practice/candidates.ts','apps/server/practice/policy.ts','apps/server/practice/simulator.ts','apps/server/practice/observation.ts','apps/server/practice/strategy.ts','apps/server/practice/intent-features-v3.ts','apps/server/practice/intent-model.ts','apps/server/practice/learning.ts','apps/server/roster.ts','apps/server/army-reference.ts','apps/server/match.ts','apps/server/command-step.ts','apps/server/match-random.ts','packages/protocol/index.ts','packages/protocol/geometry.ts','data/gdc-11th/manifest.json','data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json',...choices.map(c=>'data/gdc-11th/'+manifest.commit+'/'+c.file+'.json')];
const sourceHashes=async()=>Object.fromEntries(await Promise.all(inputFiles.map(async p=>[p,contentHash(await readFile(p,'utf8'))])));
const fingerprint=await sourceHashes();
const evidence:any[]=[];
async function army(choice:typeof choices[number]):Promise<ScenarioArmy>{
  const catalogue=JSON.parse(await readFile('data/gdc-11th/'+manifest.commit+'/'+choice.file+'.json','utf8'));
  const detach=catalogue.detachments.find((d:any)=>d.name.en===choice.detachment);
  if(!detach||detach.forceDisposition?.name.en!==choice.disposition)throw Error('detachment or disposition missing');
  const cards=[];
  const expected:any[]=[];
  for(const name of choice.units){
    const card=catalogue.datasheets.find((d:any)=>d.name.en===name);
    if(!card)throw Error('no exact card '+name);
    const points=Number(card.points.find((p:any)=>p.models==='1'&&!p.keyword&&!p.faction&&!p.detachment)?.cost);
    if(!Number.isFinite(points))throw Error('no exact 1 model cost '+name);
    const defaults=card.wargearOptions.find((x:any)=>x.instruction.en==='Default Wargear')?.options.map((w:any)=>w.name.en);
    if(!defaults?.length)throw Error('no exact default kit '+name);
    const profiles=[...card.rangedWeapons.flatMap((g:any)=>g.profiles),...card.meleeWeapons.flatMap((g:any)=>g.profiles)];
    const weapons=defaults.flatMap((w:string)=>{
      const direct=profiles.filter(p=>p.name.en===w);
      if(direct.length===1)return [w];
      const modes=profiles.filter(p=>p.name.en.startsWith(w+' – ')).map(p=>p.name.en);
      if(!modes.length)throw Error('unresolved physical default '+name+' '+w);
      return modes;
    });
    const [parsed]=await prepareRoster({armyData:{card:{name,factionKeywords:[choice.faction],points,
      models:{models:{0:{name,number:1,weapons:weapons.map((name:string)=>({name,number:1}))}}}}}});
    if(!parsed||parsed.models.length!==1||parsed.models[0].count!==1)throw Error('model registration mismatch '+name);
    if(parsed.points!==points)throw Error('points mismatch '+name+' '+parsed.points+' vs '+points);
    if(parsed.models[0].unresolvedWeapons?.length||weapons.some((w:string)=>!parsed.models[0].weapons?.some(x=>x.name===w)))throw Error('unresolved exact default profile '+name+' '+JSON.stringify(parsed.models[0].unresolvedWeapons));
    cards.push(parsed);expected.push({name,points,weapons,defaultPhysical:defaults,sourceCardId:card.id});
  }
  const roster=await enrichRegisteredRoster(cards);
  for(const [i,g] of roster.entries()){
    const x=expected[i];
    if(g.points!==x.points||g.models.length!==1||g.models[0].count!==1||g.models[0].unresolvedWeapons?.length||x.weapons.some((w:string)=>!g.models[0].weapons?.some(p=>p.name===w))||
      g.models[0].weapons?.some(p=>!x.weapons.includes(p.name)))throw Error('authoritative enrichment mismatch '+g.name);
  }
  const check=await detachmentSelection(roster,[choice.detachment],choice.faction);
  if(!check.ready)throw Error('invalid detachment '+JSON.stringify(check));
  evidence.push({faction:choice.faction,detachment:choice.detachment,detachmentPoints:detach.detachmentPoints,disposition:choice.disposition,expected,points:expected.reduce((n,x)=>n+x.points,0),rosterSha:contentHash(roster),catalogueCommit:manifest.commit});
  return {roster,faction:choice.faction,detachment:choice.detachment,disposition:choice.disposition};
}
const scenarios:PracticeScenario[]=[];
const exclusions:any[]=[];
for(const [index,choice] of choices.entries()){
  try{
    const other=await army(choice);
    // Match actual asymmetric primary pair from the authoritative pack, then
    // choose first eligible catalogue layout in stable order, before games.
    const baseArmy=base.seats[index===0?1:2];
    const pairing=[base.missionPack.primary[baseArmy.disposition]?.[other.disposition],base.missionPack.primary[other.disposition]?.[baseArmy.disposition]] as [string,string];
    if(pairing.some(x=>!x))throw Error('missing primary mission pair');
    const layout=base.layouts.find(l=>matchesMissionPair(l.missionPair,pairing));
    if(!layout)throw Error('no layout supports actual primary pair '+JSON.stringify(pairing));
    const layouts=[layout];
    const scenario:PracticeScenario={id:index===0?'diversity-v2-tyr-necron-starshatter':'diversity-v2-ec-sm-ironstorm',
      config:{...base.config,layouts},seats:{1:base.seats[index===0?1:2],2:other},layouts,missionPack:base.missionPack};
    const coverage=candidateCoverage({1:scenario.seats[1].roster,2:scenario.seats[2].roster},{1:[scenario.seats[1].detachment],2:[scenario.seats[2].detachment]});
    if(!coverage.supported)throw Error(coverage.issues.join('; '));
    for(const swap of [false,true]){
      if(persistedPreflight){const recorded=persistedPreflight.evidence.find((e:any)=>e.scenario===scenario.id&&e.swap===swap);if(!recorded?.exactReplay||recorded.layout!==layout.id||canonicalJson(recorded.pairing)!==canonicalJson(pairing))throw Error('missing persisted setup exact proof');
        const tape=JSON.parse(await readFile(join(out,recorded.tapeFile),'utf8'));
        if(contentHash(tape)!==recorded.tapeSha||!(await replayTape(scenario.config,tape)).ok)throw Error('persisted setup replay failed');
        evidence.push(recorded);continue;}
      // Both orientations must actually pass disposition, layout, rolloff,
      // role/formation and at least one legal placement (deterministic
      // fixed preflight seed, not any game seed or outcome-based filter).
      const sim=await bootstrapPractice(scenario,999001,swap);
      let laid=false, rolled=false, deployed=false;
      for(let step=0;step<60&&!deployed;step++){
        const owners=decisionOwners(sim.observe(1),{layouts,missionPack:scenario.missionPack});
        if(!owners.length)throw Error('setup preflight has no actor');
        const seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0];
        const decision=await choosePracticeAction(sim.observe(seat),seat,{layouts,missionPack:scenario.missionPack,budgetMs:600});
        if(!decision)throw Error('setup preflight no legal candidate: '+JSON.stringify({step,seat,mission:sim.snapshot().missions?.dispositions,setup:sim.snapshot().setup}));
        const e=await sim.dispatch(seat,decision.action);
        if(e.action.type==='chooseLayout')laid=true;
        if(e.action.type==='rollSides')rolled=true;
        if(laid&&rolled&&e.after.models?.some(m=>m.position))deployed=true;
      }
      if(!laid||!rolled||!deployed)throw Error('setup preflight failed layout/rolloff/deployment');
      const proof=await replayTape(scenario.config,sim.tape());
      if(!proof.ok)throw Error('setup replay mismatch: '+JSON.stringify(proof));
      const tape=sim.tape(),tapeSha=contentHash(tape);
      const tapeFile=scenario.id+'-preflight-'+(swap?'swap':'normal')+'.json';
      await write(tapeFile,tape);
      evidence.push({scenario:scenario.id,swap,setupCommands:proof.steps,layout:layout.id,pairing,exactReplay:true,tapeSha,tapeFile});
    }
    scenarios.push(scenario);
  }catch(error){exclusions.push({faction:choice.faction,reason:String(error)});}
}
const proof={version:'diversity-preflight-v4',frozenRuntimeCommit:'a3a6e66',sourceHashes:fingerprint,choices,evidence,exclusions,scenarios:scenarios.map(s=>({id:s.id,rosters:s.seats,rosterHashes:[contentHash(s.seats[1].roster),contentHash(s.seats[2].roster)],layout:s.layouts[0].id,layoutHash:contentHash(s.layouts),missionPackHash:contentHash(s.missionPack),rulesVersion:s.config.rulesVersion}))};
if(preflightOnly){await write('preflight.json',proof);console.log(JSON.stringify({evidence,exclusions,scenarios:proof.scenarios.map(s=>({id:s.id,layout:s.layout,rosterHashes:s.rosterHashes}))}));process.exit(exclusions.length?1:0);}
if(exclusions.length||scenarios.length!==2){await write('excluded.json',proof);throw Error('diversity preflight failed; no games');}
const preflight=JSON.parse(await readFile(join(out,'preflight.json'),'utf8'));
if(canonicalJson(preflight)!==canonicalJson(proof))throw Error('preflight changed');
const styles:StrategyStyle[]=['balanced','aggressive','defensive','shooting','assault','missions'];
const selected=[
  {scenario:0,swap:false,seed:731341,split:'train',style:styles[0]},
  {scenario:1,swap:true,seed:731363,split:'train',style:styles[1]},
  {scenario:0,swap:true,seed:731389,split:'train',style:styles[2]},
  {scenario:1,swap:false,seed:731413,split:'validation',style:styles[3]},
  {scenario:0,swap:true,seed:731441,split:'validation',style:styles[4]},
  {scenario:1,swap:false,seed:731467,split:'validation',style:styles[5]},
] as const;
const assignments=selected.map((s,i)=>({...s,parentGameId:'diversity-v2-game-'+i,scenarioId:scenarios[s.scenario].id}));
const split=createPracticeSplitManifest(assignments.map(a=>({parentGameId:a.parentGameId,scenarioId:a.scenarioId,split:a.split} satisfies PracticeParentAssignment)));
const plan={version:'diversity-v4',frozenRuntimeCommit:'a3a6e66',purpose:'training-side roster diversity full games, not independent admission; no fit',
  preflightSha:contentHash(proof),sourceHashes:fingerprint,assignments,splitSha:split.sha256,budgetMs:600,maxCommands:700,maxGameMs:180000,plannerSeed:0x50524143};
await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),split);
const results=[];
for(const assignment of assignments){
  const scenario=scenarios[assignment.scenario];
  try{
    const game=await runPracticeGame(scenario,{seed:assignment.seed,swap:assignment.swap,maxCommands:700,maxGameMs:180000,
      policies:{1:{style:'balanced',budgetMs:600},2:{style:assignment.style,budgetMs:600}}});
    const exact=await replayTape(scenario.config,game.tape);
    const row={assignment,finished:game.finished,illegal:game.illegal,failure:game.failure,commands:game.tape.entries.length,
      exactReplay:exact.ok,steps:exact.ok?exact.steps:undefined,scores:game.state.scores,metrics:game.metrics,tapeSha:contentHash(game.tape),fallbacks:game.decisions.filter(d=>d.fallback).length};
    await write(assignment.parentGameId+'.json',{row,tape:game.tape,decisions:game.decisions,replay:exact.ok?{ok:true,steps:exact.steps}:exact});
    results.push(row);console.log(JSON.stringify(row));
  }catch(error){const row={assignment,finished:false,illegal:0,error:String(error),commands:0,exactReplay:false};results.push(row);await write(assignment.parentGameId+'.error.json',row);console.log(JSON.stringify(row));}
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during diversity game pass');
await write('summary.json',{planSha:contentHash(plan),results,finished:results.filter(r=>r.finished&&r.exactReplay&&!r.illegal).length,commands:results.reduce((n,r)=>n+r.commands,0)});
