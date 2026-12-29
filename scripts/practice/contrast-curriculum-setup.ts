/** Complete source-only setup proof for the sealed contrast curriculum.
 * Reuse exact earlier placement prefix with the same seeded RNG, then
 * finish deployment/ready/first-player rolloff. Stop before battle actions. */
import {readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Tape} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {decisionOwners} from '../../apps/server/practice/candidates.ts';

const dir='.practice-artifacts/contrast-curriculum-v1';
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const pf=await read(join(dir,'preflight.json')),plan=await read(join(dir,'plan.json'));
if(contentHash(plan)!=='95a72dd187613f5393a8cf90019372bd7820f307979c44098ceb5a138608d25e'||pf.planSha!==contentHash(plan)||pf.setup.length!==16)throw Error('unexpected sealed preflight');
for(const [p,h] of Object.entries(plan.sourceHashes))if(await sha(p)!==h)throw Error('runtime/source drift '+p);
const base=await loadPracticeScenario(),rows=[];
for(const row of pf.setup){
 const tape=await read(join(dir,row.filename)) as Tape,sc=plan.scenarioRows.find((s:any)=>s.id===row.id),layouts=base.layouts.filter(l=>l.id===sc.layout);
 if(contentHash(tape)!==row.tapeSha||contentHash(layouts)!==sc.layoutHash||contentHash(base.missionPack)!==sc.missionPackHash)throw Error('source setup drift');
 const config={...base.config,layouts};
 const sim=new PracticeSimulator(config,tape.initial,plan.preflightSeed);
 let failure:string|undefined;
 try{
   // Normal seeded dispatch, not exactRandom mode, so the random stream
   // remains advanced exactly as it was in the original setup prefix.
   for(const e of tape.entries){
     const actual=await sim.dispatch(e.actor,e.action,{human:true});
     if(contentHash(actual.after)!==e.digest||canonicalJson(actual.random)!==canonicalJson(e.random)||canonicalJson(actual.vp)!==canonicalJson(e.vp))throw Error('seeded prefix mismatch');
   }
   for(let i=0;i<100&&!sim.snapshot().firstPlayer;i++){
     const owners=decisionOwners(sim.observe(1),{layouts,missionPack:config.missionPack});if(!owners.length)throw Error('no setup owner');
     const seat=owners.includes(sim.snapshot().active)?sim.snapshot().active:owners[0],d=await choosePracticeAction(sim.observe(seat),seat,{layouts,missionPack:config.missionPack,roleAllocation:'legacy',budgetMs:600,plannerSeed:plan.plannerSeed});
     if(!d||d.roleAllocationUsed!=='legacy')throw Error('no setup action');await sim.dispatch(seat,d.action);
   }
   if(!sim.snapshot().firstPlayer)throw Error('first player not reached');
 }catch(error){failure=String(error);}
 const full=sim.tape(),exact=await replayTape(config,full),s=sim.snapshot();
 const filename='first-turn-'+row.filename;
 await writeFile(join(dir,filename),canonicalJson(full)+'\n',{flag:'wx'});
 rows.push({id:row.id,swap:row.swap,seed:plan.preflightSeed,firstPlayer:s.firstPlayer,preBattle:s.preBattle,phase:s.phase,round:s.round,steps:full.entries.length,exactReplay:exact.ok,complete:!failure&&!!s.firstPlayer&&exact.ok,
  failure,tapeSha:contentHash(full),filename});
 console.log(JSON.stringify(rows.at(-1)));
}
for(const [p,h] of Object.entries(plan.sourceHashes))if(await sha(p)!==h)throw Error('runtime/source drift after setup');
await writeFile(join(dir,'first-turn-preflight.json'),canonicalJson({planSha:contentHash(plan),sourcePreflightFileSha:await sha(join(dir,'preflight.json')),sourceScriptSha:await sha('scripts/practice/contrast-curriculum-setup.ts'),rows,
 completed:rows.filter(r=>r.complete).length,steps:rows.reduce((n,r)=>n+r.steps,0),noBattleActions:true})+'\n',{flag:'wx'});
