/** Supplement actual charge displacement diagnostics from already recorded
 * exact branch tapes. The engine marks success on movement, not on the
 * finishCharge-without-move command. No labels changed, no game reruns. */
import {readFile,writeFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,type Tape} from '../../apps/server/practice/simulator.ts';
const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const dir=opt('--branches')??'.practice-artifacts/attack-staging-branches-v1',parents=opt('--parents')??'.practice-artifacts/attack-staging-parents-v1';
const expected=opt('--summary-sha');if(!expected)throw Error('explicit final sealed summary hash required');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8')),sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
if(await sha(join(dir,'summary.json'))!==expected)throw Error('summary hash mismatch');
const summary=await read(join(dir,'summary.json')),plan=await read(join(dir,'plan.json')),parentPlan=await read(join(parents,'plan.json'));
if(contentHash(plan)!==summary.planSha||plan.version!=='attack-staging-branches-v1')throw Error('wrong branch lineage');
for(const [p,h] of Object.entries(plan.sourceHashes))if(await sha(p)!==h)throw Error('runtime drift '+p);
const base=await loadPracticeScenario(),unit=(id:string)=>id.split('-').slice(0,2).join('-');
const targets=(c:{target?:string;targets?:string[]}|undefined)=>[...(c?.targets??[]),...(c?.target?[c.target]:[])].map(unit);
const positions=(s:any,u:string,seat:number):Record<string,{x:number,y:number}>=>Object.fromEntries((s.models??[]).filter((m:any)=>m.owner===seat&&unit(m.id)===u&&m.position&&m.wounds>0).map((m:any)=>[m.id,m.position]));
const results=[];
for(const filename of (await readdir(dir)).filter(f=>f.endsWith('.audit.json')).sort()){
 const data=await read(join(dir,filename)),sel=data.selection,u=sel.goal.unit,target=sel.combatTarget.targetUnit,seat=sel.actor;
 const source=await read(join(parents,sel.assignment.parentGameId+'.json')),tape=source.tape as Tape;
 const scenario=parentPlan.scenarioRows.find((s:any)=>s.id===sel.assignment.scenarioId),layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash)throw Error('scenario drift');
 const config={...base.config,layouts};
 for(const b of data.branches){
   // A selected unit can charge only after an actual roll/choice command.
   // Keep explicit no-charge rows without replaying unrelated branches.
   const possible=b.steps.some((e:any)=>e.actor===seat&&['rollCharge','rollCountercharge','chooseChargeTargets','rerollCharge'].includes(e.action.type)&&e.action.id&&unit(e.action.id)===u);
   if(!possible){results.push({parentGameId:sel.assignment.parentGameId,actionId:b.actionId,seed:b.seed,admitted:data.row.admitted,chargeCandidate:false,events:[]});continue;}
   const sim=new PracticeSimulator(config,tape.initial);
   let exact=true,chargeStart:Record<string,{x:number,y:number}>|undefined,chargePhase:string|undefined;
   const events:any[]=[];
   const entries=[...tape.entries.slice(0,sel.index),...b.steps];
   for(const [i,e] of entries.entries()){
     try{
       const before=sim.snapshot(),event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true}),after=event.after;
       if(contentHash(after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('state/VP replay mismatch');
       if(i<sel.index)continue;
       const a=e.action,c=after.charges?.[u],prior=before.charges?.[u];
       const relevant=!!c&&targets(c).includes(target);
       if(e.actor===seat&&'id'in a&&typeof a.id==='string'&&unit(a.id)===u&&['rollCharge','rollCountercharge','chooseChargeTargets','rerollCharge'].includes(a.type)){
         if(a.type==='rollCharge'||a.type==='rollCountercharge'||chargePhase!==c?.phase){chargeStart=positions(before,u,seat);chargePhase=c?.phase;}
         events.push({type:'charge-state',version:event.version,action:a,matchedTarget:relevant,charge:c,positions:positions(after,u,seat)});
       }
       if(relevant&&c.successful&&!prior?.successful){
         const start=chargeStart??positions(before,u,seat),end=positions(after,u,seat);
         const displacement=Object.entries(end).filter(([id])=>!!start[id]).map(([id,to])=>({id,from:start[id],to,distance:Math.hypot(to.x-start[id].x,to.y-start[id].y)}));
         events.push({type:'actual-successful-matched-charge-movement',version:event.version,action:a,charge:c,chargeStartRecorded:!!chargeStart,displacement});
       }
       if(relevant&&c.failed&&!prior?.failed)events.push({type:'actual-failed-matched-charge',version:event.version,action:a,charge:c});
     }catch(error){exact=false;events.push({type:'replay-mismatch',step:i+1,reason:String(error)});break;}
   }
   results.push({parentGameId:sel.assignment.parentGameId,actionId:b.actionId,seed:b.seed,admitted:data.row.admitted,chargeCandidate:true,exactReplay:exact,events});
 }
}
const report={version:'attack-staging-charge-audit-v1',sourceSummaryFileSha:expected,sourcePlanSha:summary.planSha,
 rows:results,replayed:results.filter(r=>r.chargeCandidate).length,exactReplayed:results.filter(r=>r.exactReplay).length,
 successfulMatched:results.reduce((n,r)=>n+r.events.filter(e=>e.type==='actual-successful-matched-charge-movement').length,0),
 failedMatched:results.reduce((n,r)=>n+r.events.filter(e=>e.type==='actual-failed-matched-charge').length,0),
 note:'Only exact engine state transition counts as successful charge movement. No labels changed.'};
await writeFile(join(dir,'charge-displacement-audit.json'),canonicalJson(report)+'\n',{flag:'wx'});
console.log(JSON.stringify({replayed:report.replayed,exactReplayed:report.exactReplayed,successfulMatched:report.successfulMatched,failedMatched:report.failedMatched}));
