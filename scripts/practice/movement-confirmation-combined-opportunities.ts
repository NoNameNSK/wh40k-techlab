/** Prospective eight-parent confirmation: only precommitted disclosed
 * training games. One movement-versus-phase-request slot per parent.
 * --select does exact source replay and seals selections; --run requires
 * that sealed selection file and executes two-window counterfactuals. */
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,canonicalJson,replayTape,type Action,type Tape,type TapeEntry,type PracticeConfig} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction,evaluatePracticeCandidate} from '../../apps/server/practice/policy.ts';
import {generateCandidates,decisionOwners,isPracticeAction} from '../../apps/server/practice/candidates.ts';
import {buildTurnPlan,analyzeArmy,type TurnPlan,type StrategyStyle} from '../../apps/server/practice/strategy.ts';
import {practiceActionId} from '../../apps/server/practice/league.ts';
import {createPracticeSplitManifest,writePracticeSplitManifest,writePracticeComparisons,PRACTICE_FEATURE_VERSION,type PracticeComparison,type PracticeOutcome} from '../../apps/server/practice/learning.ts';
import {objectiveControlForState,modelInObjectiveRange,type Snapshot,type Seat} from '@techlab/protocol';

const args=process.argv.slice(2),opt=(n:string)=>{const i=args.indexOf(n);return i<0?undefined:args[i+1];};
const oldDir=opt('--original-parents'),extraDir=opt('--extra-parents'),out=opt('--out'),commitArg=opt('--commit'),select=args.includes('--select'),run=args.includes('--run');
if(!oldDir||!extraDir||!out||!commitArg||select===run)throw Error('explicit --original-parents --extra-parents --out --commit and exactly --select or --run required');
const commit=execFileSync('git',['rev-parse',commitArg],{encoding:'utf8'}).trim();execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD']);
const sha=async(p:string)=>createHash('sha256').update(await readFile(p)).digest('hex');
const read=async(p:string)=>JSON.parse(await readFile(p,'utf8'));
const versions=await Promise.all([oldDir,extraDir].map(async dir=>({dir,plan:await read(join(dir,'plan.json')),manifest:await read(join(dir,'split.json')),summary:await read(join(dir,'summary.json'))})));
const [old,extra]=versions;
if(old.plan.version!=='movement-confirmation-v1'||contentHash(old.plan)!=='5f4eacd1016c2f09722e7fe30c5fe8baf455e2bf386f94aa3cd43818222e6ba0'||await sha(join(old.dir,'summary.json'))!=='6fd2e59b125c5ab445cc1eeee325b7f317ae1129a27097ee7c8766354f442363'||
 extra.plan.version!=='movement-confirmation-extra-v1-execution'||extra.plan.declarationSha!=='3c001b726913c6b60915825a3538b5995604eea4759e6224ce3f93a9439b4bb9'||extra.plan.runtimeCommit!==commit)throw Error('wrong original/extra source');
for(const v of versions){
 if(contentHash(v.plan)!==v.summary.planSha||createPracticeSplitManifest(v.manifest.parents).sha256!==v.manifest.sha256||v.plan.splitSha!==v.manifest.sha256||v.manifest.parents.some((p:any)=>p.split==='closed'))throw Error('source split/plan mismatch');
}
for(const [p,h] of Object.entries(extra.plan.sourceHashes))if(await sha(p)!==h)throw Error('current extra runtime mismatch '+p);
const allAssignments=versions.flatMap(v=>v.manifest.parents);
if(allAssignments.length!==12||new Set(allAssignments.map(p=>p.parentGameId)).size!==12)throw Error('missing or duplicate parent IDs');
const manifest=createPracticeSplitManifest(allAssignments);
const terminal=versions.flatMap(v=>v.summary.rows).filter(r=>r.finished&&r.exactReplay&&!r.illegal&&!r.roleMismatch);
if(terminal.length<8||terminal.filter(r=>r.assignment.split==='train').length<4||terminal.filter(r=>r.assignment.split==='validation').length<4)
 throw Error('prospective confirmation threshold not met: need at least 8 terminal and 4/4 independent parents; collect no labels');
const base=await loadPracticeScenario(),fields=['scripts/practice/movement-confirmation-combined-opportunities.ts','apps/server/practice/league.ts',...Object.keys(extra.plan.sourceHashes)];
const sourceHashes=async()=>Object.fromEntries(await Promise.all([...new Set(fields)].map(async p=>[p,await sha(p)])));
const fingerprint=await sourceHashes();
const parents=await Promise.all(versions.flatMap(v=>v.plan.assignments.map(async (assignment:any)=>{
 const scenario=v.plan.scenarioRows.find((s:any)=>s.id===assignment.scenarioId),layouts=base.layouts.filter(l=>l.id===scenario.layout);
 if(contentHash(layouts)!==scenario.layoutHash||contentHash(base.missionPack)!==scenario.missionPackHash||scenario.rulesVersion!==base.config.rulesVersion)throw Error('scenario drift');
 const parentFile=join(v.dir,assignment.parentGameId+'.json'),game=await read(parentFile),row=v.summary.rows.find((r:any)=>r.assignment.parentGameId===assignment.parentGameId);
 if(canonicalJson(game.row)!==canonicalJson(row)||contentHash(game.tape)!==row.tapeSha||canonicalJson(row.assignment)!==canonicalJson(assignment))throw Error('parent identity drift');
 return {assignment,game,parentFile,parentFileSha:await sha(parentFile),source:v===old?'original':'extra',seeds:v.plan.comparison.seeds,config:{...base.config,layouts} as PracticeConfig};
})));
if(parents.some(p=>p.seeds.length!==2||new Set(p.seeds).size!==2||p.seeds.some((s:number)=>parents.some(q=>q.assignment.seed===s))))throw Error('continuation seeds invalid');
const plannerSeed=extra.plan.plannerSeed;
if(old.plan.plannerSeed!==plannerSeed)throw Error('planner seed drift');
await mkdir(out,{recursive:true});
const write=(name:string,v:unknown)=>writeFile(join(out,name),canonicalJson(v)+'\n',{flag:'wx'});
const plan={version:'movement-confirmation-combined-opportunities-v1',runtimeCommit:commit,sourcePlans:await Promise.all(versions.map(async v=>({planSha:contentHash(v.plan),summaryFileSha:await sha(join(v.dir,'summary.json')),splitSha:v.manifest.sha256}))),sourceSplitSha:manifest.sha256,
 sourceHashes:fingerprint,parents:parents.map(({assignment,game,parentFileSha,source,seeds})=>({assignment,tapeSha:game.row.tapeSha,parentFileSha,source,seeds})),
 rules:[old.plan.comparison,extra.plan.comparison],eligibility:'At least 8 exact terminal original parents before extraction, at least 4 each split. Original incomplete parent2/6 always excluded, any extra incomplete excluded. Previously exact terminal source tapes may be replayed through fixed first12 eligible windows on corrected runtime; exact full current replay or exact first12-window prefix suffices only if all prescribed selection windows were fully examined before a later mismatch. If fewer than 12 and mismatch, exclude. Never replace source actions or invent missing states. Commit candidate from prefix only and reverify exact digest/mask; no endpoint label if any branch incomplete.',
 selectorDetails:'Observe first 12 owned actual movement reform/request decisions. Compare actual reform only to engine-legal request, actual request only to engine-legal reform. Goal from actual recorded legacy turn plan. Positive progress >=.25 inch toward assigned nonhome objective or visible assigned enemy target for engage/fire-support. Current objective bucket requires first-action actual engine preview member in objective range, otherwise staging bucket (including attack target). Even parent prefer current, odd prefer staging; tie earliest sourceVersion then alternative action SHA. No selection by later progress, VP, deaths, win or known original outcomes. Verify exact replay through all selection windows before admitting selection.',
 featureVersion:PRACTICE_FEATURE_VERSION,rulesVersion:base.config.rulesVersion};
const sty=(a:any,seat:Seat):StrategyStyle=>seat===1?a.style1:a.style2;
const other=(s:Seat):Seat=>s===1?2:1;
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const dist=(a:{x:number,y:number},b:{x:number,y:number})=>Math.hypot(a.x-b.x,a.y-b.y);
type Goal={unit:string;task:string;role:string;objective?:number;targetUnit?:string;target:{x:number,y:number};kind:'objective'|'attack'};
function goalFor(obs:Snapshot,seat:Seat,move:Action,turn:TurnPlan):{goal:Goal;progress:number}|undefined{
 if(move.type!=='reformUnit')return;
 const u=unit(move.id),a=turn.assignments.find(x=>x.unit===u);
 const m=obs.models?.find(m=>m.id===move.id),to=move.moves.find(x=>x.id===move.id)?.position;
 if(!a||!m?.position||!to)return;
 let goal:Goal|undefined;
 if(a.objective!==undefined&&a.target&&['capture','deny','mission'].includes(a.task)){
   const home='Домашняя цель '+(obs.setup?.defender===seat?'защитника':'атакующего');
   if(obs.layout?.objectives[a.objective]?.name.startsWith(home))return;
   goal={unit:u,task:a.task,role:a.role,objective:a.objective,target:a.target,kind:'objective'};
 }else if(['engage','fire-support'].includes(a.task)&&a.targetUnit){
   const target=obs.models?.find(m=>unit(m.id)===a.targetUnit&&m.owner!==seat&&m.position&&m.wounds>0);
   if(!target?.position)return;
   goal={unit:u,task:a.task,role:a.role,targetUnit:a.targetUnit,target:target.position,kind:'attack'};
 }
 if(!goal)return;
 const progress=dist(m.position,goal.target)-dist(to,goal.target);
 if(progress<.25)return;return {goal,progress};
}
if(select){
 await write('plan.json',plan);writePracticeSplitManifest(join(out,'split.json'),manifest);
 const selected:any[]=[],parentRows:any[]=[];
 for(const {assignment,game,config,source,seeds} of parents){
   const tape=game.tape as Tape,seat=assignment.actor as Seat,sim=new PracticeSimulator(config,tape.initial),options:any[]=[];
   let inspected=0,verified=0,verifiedWindows=0,failure:string|undefined;
   if(!game.row.finished||game.row.illegal||!game.row.exactReplay||game.row.roleMismatch)failure='original parent incomplete/illegal/replay mismatch';
   if(!failure)for(const [index,e] of tape.entries.entries()){
     try{
       const obs=sim.observe(seat),a=e.action;let inspectedThis=false;
       if(inspected<12&&e.actor===seat&&obs.firstPlayer&&!obs.preBattle&&obs.active===seat&&obs.phase===1&&!obs.pending&&['request','reformUnit'].includes(a.type)&&decisionOwners(obs,{layouts:config.layouts,missionPack:config.missionPack}).includes(seat)){
         inspected++;inspectedThis=true;
         const turn=buildTurnPlan(obs,seat,undefined,sty(assignment,seat),'legacy');
         const generated=generateCandidates(obs,seat,{layouts:config.layouts,missionPack:config.missionPack,expanded:true,maxCandidates:64,maxEngineProbes:192,seed:plannerSeed});
         const candidates=generated.filter(c=>isPracticeAction(c.action)&&practiceActionId(c.action)!==practiceActionId(a)&&
           ((a.type==='request'&&c.action.type==='reformUnit')||(a.type==='reformUnit'&&c.action.type==='request')));
         for(const c of candidates){
           const move=a.type==='reformUnit'?a:c.action,g=goalFor(obs,seat,move,turn);
           if(!g)continue;
           try{
             for(const action of [a,c.action])await sim.fork(plannerSeed).dispatch(seat,action);
             const preview=sim.fork(plannerSeed);await preview.dispatch(seat,move);
             const next=preview.snapshot(),objective=g.goal.objective!==undefined?next.layout?.objectives[g.goal.objective]:undefined;
             const arrival=!!objective&&(next.models??[]).some(m=>unit(m.id)===g.goal.unit&&m.owner===seat&&m.position&&m.wounds>0&&modelInObjectiveRange(m,objective));
             options.push({assignment,source,seeds,index,actor:seat,actual:a,alternative:c.action,moveActionId:practiceActionId(move),goal:g.goal,progress:g.progress,bucket:arrival?'current':'staging',
               sourceVersion:sim.version,sourcePrefixSha:contentHash(sim.tape()),maskedObservation:obs,maskedObservationSha:contentHash(obs),turnPlan:turn,
               execution:{roleAllocation:'legacy',style:sty(assignment,seat),opponentStyle:sty(assignment,other(seat)),plannerSeed:plannerSeed}});
           }catch(error){console.log(JSON.stringify({stage:'candidate-rejected',parent:assignment.parentGameId,index,reason:String(error)}));}
         }
       }
       const event=await sim.dispatch(e.actor,a,{exactRandom:e.random,human:true});
       if(contentHash(event.after)!==e.digest||canonicalJson(event.vp)!==canonicalJson(e.vp))throw Error('parent digest/VP mismatch');
       verified++;if(inspectedThis)verifiedWindows++;
     }catch(error){failure='step '+(index+1)+': '+String(error);break;}
   }
   const fullExact=!failure&&sim.finished&&verified===tape.entries.length;
   const admitted=fullExact||(source==='original'&&!!failure&&verifiedWindows===12&&verified>0);
   if(admitted){
     const even=Number(assignment.parentGameId.split('-').at(-1))%2===0;
     const bucket=even?'current':'staging';
     options.sort((a,b)=>Number(b.bucket===bucket)-Number(a.bucket===bucket)||a.index-b.index||practiceActionId(a.alternative).localeCompare(practiceActionId(b.alternative)));
     if(options[0])selected.push(options[0]);
   }
   const row={assignment,source,verified,expected:tape.entries.length,fullExact,admitted,failure,inspected,verifiedWindows,opportunities:options.length,selected:admitted?selected.filter(s=>s.assignment.parentGameId===assignment.parentGameId).map(s=>({index:s.index,kind:s.goal.kind,bucket:s.bucket,actual:s.actual.type,alternative:s.alternative.type})):[]};
   parentRows.push(row);console.log(JSON.stringify(row));
 }
 if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during selection');
 const enough=selected.length>=8&&selected.filter(s=>s.assignment.split==='train').length>=4&&selected.filter(s=>s.assignment.split==='validation').length>=4;
 await write('selections.json',{planSha:contentHash(plan),selected,parentRows,enough});console.log(JSON.stringify({planSha:contentHash(plan),selected:selected.length,enough}));process.exit(0);
}
const sealed=await read(join(out,'selections.json'));
if(sealed.planSha!==contentHash(plan)||canonicalJson(await read(join(out,'plan.json')))!==canonicalJson(plan)||sealed.selected.length>12)throw Error('selection plan mismatch');
if(!sealed.enough||sealed.selected.length<8||sealed.selected.filter((s:any)=>s.assignment.split==='train').length<4||sealed.selected.filter((s:any)=>s.assignment.split==='validation').length<4)throw Error('not enough exact selected parents to run confirmation; no branch extraction');
const score=(s:Snapshot,seat:Seat)=>{const v=s.scores?.[seat];return(v?.primary??0)+(v?.secondary??0)+(v?.battleReady??0);};
const margin=(s:Snapshot,seat:Seat)=>score(s,seat)-score(s,other(seat));
function metrics(s:Snapshot,sel:any,attackCount:number){
 const g=sel.goal as Goal,goal=g.objective===undefined?undefined:s.layout?.objectives[g.objective];
 const members=(s.models??[]).filter(m=>unit(m.id)===g.unit&&m.owner===sel.actor&&m.position&&m.wounds>0);
 const control=g.objective===undefined?undefined:objectiveControlForState(s)[g.objective];
 const inRange=!!goal&&members.some(m=>modelInObjectiveRange(m,goal)),contributing=control?.contributing?.some(id=>unit(id)===g.unit)??false;
 return {round:s.round,active:s.active,phase:s.phase,unitAliveOnBoard:members.length>0,inRange,contributing,controller:control?.controller??null,assignedObjectiveMet:!!goal&&inRange&&contributing&&control?.controller===sel.actor,
   actualTargetAttackCount:attackCount,attackStagingConverted:g.kind==='attack'&&attackCount>0,vpDiff:margin(s,sel.actor),score:{ours:score(s,sel.actor),theirs:score(s,other(sel.actor))}};
}
function label(origin:Snapshot,end:Snapshot,seat:Seat):PracticeOutcome{
 const material=(s:Snapshot)=>analyzeArmy(s,seat).reduce((n,u)=>n+u.value,0)-analyzeArmy(s,other(seat)).reduce((n,u)=>n+u.value,0);
 return {vpDiff:margin(end,seat),lossDiff:material(end)-material(origin),terminal:!!end.finished,...(end.finished?{win:margin(end,seat)>0?1:margin(end,seat)<0?0:.5}:{})};
}
type Branch={actionId:string;seed:number;status:'complete'|'incomplete';endpoint?:'two-opponent-turn-ends'|'terminal';reason?:string;commands:number;steps:TapeEntry[];windows:any[];opponentWindows:number;ownWindows:number;outcome?:PracticeOutcome;exact?:boolean};
async function branch(source:PracticeSimulator,sel:any,action:Action,seed:number):Promise<Branch>{
 const sim=source.fork(seed),start=performance.now(),origin=source.snapshot(),startCount=sim.tape().entries.length;
 let opponentWindows=0,ownWindows=0,attacks=0;const windows:any[]=[{type:'source',metrics:metrics(origin,sel,attacks)}];
 const finish=(status:Branch['status'],endpoint?:Branch['endpoint'],reason?:string):Branch=>{
   const steps=sim.tape().entries.slice(startCount),end=sim.snapshot();
   return {actionId:practiceActionId(action),seed,status,endpoint,reason,commands:steps.length,steps,opponentWindows,ownWindows,
    windows:[...windows,{type:'endpoint',metrics:metrics(end,sel,attacks)}],...(status==='complete'?{outcome:label(origin,end,sel.actor)}:{})};
 };
 try{
   await sim.dispatch(sel.actor,action);windows.push({type:'after-original-action',metrics:metrics(sim.snapshot(),sel,attacks)});
   for(let n=1;n<420;n++){
     const before=sim.snapshot();if(before.finished)return finish('complete','terminal');
     if(performance.now()-start>180000)return finish('incomplete',undefined,'branch time cap');
     let chosen:{seat:Seat;action:Action}|undefined;
     for(const seat of [before.active,other(before.active)]){
       const obs=sim.observe(seat);
       if(!decisionOwners(obs,{layouts:sim.config.layouts,missionPack:sim.config.missionPack}).includes(seat))continue;
       const d=await choosePracticeAction(obs,seat,{layouts:sim.config.layouts,missionPack:sim.config.missionPack,style:sty(sel.assignment,seat),roleAllocation:'legacy',budgetMs:600,plannerSeed:plannerSeed});
       if(d&&d.roleAllocationUsed!=='legacy')throw Error('legacy policy dispatch mismatch');
       if(d){chosen={seat,action:d.action};break;}
     }
     if(!chosen||!isPracticeAction(chosen.action))return finish('incomplete',undefined,'no legal policy action');
     const event=await sim.dispatch(chosen.seat,chosen.action),a=chosen.action,after=event.after,g=sel.goal as Goal;
     if(g.kind==='attack'&&chosen.seat===sel.actor&&a.type==='proposeShot'&&unit(a.attacker)===g.unit&&unit(a.target)===g.targetUnit)attacks++;
     if(before.phase===4&&(after.active!==before.active||after.round!==before.round||after.finished)){
       if(before.active===sel.actor){ownWindows++;windows.push({type:'own-turn-end',number:ownWindows,metrics:metrics(after,sel,attacks)});}
       else{opponentWindows++;windows.push({type:'opponent-turn-end',number:opponentWindows,metrics:metrics(after,sel,attacks)});}
     }
     if(after.finished)return finish('complete','terminal');if(opponentWindows>=2)return finish('complete','two-opponent-turn-ends');
   }
   return finish('incomplete',undefined,'branch command cap');
 }catch(error){return finish('incomplete',undefined,String(error));}
}
const results:any[]=[],groups:PracticeComparison[]=[];
for(const sel of sealed.selected){
 const parent=parents.find(p=>p.assignment.parentGameId===sel.assignment.parentGameId)!;
 const tape=parent.game.tape as Tape,prefix=tape.entries.slice(0,sel.index),sim=new PracticeSimulator(parent.config,tape.initial);
 let failure:string|undefined,verified=0;
 for(const e of prefix)try{const ev=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});if(contentHash(ev.after)!==e.digest||canonicalJson(ev.vp)!==canonicalJson(e.vp))throw Error('prefix mismatch');verified++;}catch(error){failure=String(error);break;}
 if(!failure&&(contentHash(sim.tape())!==sel.sourcePrefixSha||contentHash(sim.observe(sel.actor))!==sel.maskedObservationSha))failure='source prefix/mask mismatch';
 const branches:Branch[]=[];
 if(!failure)for(const seed of sel.seeds)for(const a of [sel.actual,sel.alternative]){
   const b=await branch(sim,sel,a,seed);if(b.status==='complete')b.exact=(await replayTape(parent.config,{...tape,entries:[...prefix,...b.steps]})).ok;branches.push(b);
 }
 const admitted=!failure&&branches.length===4&&branches.every(b=>b.status==='complete'&&b.exact)&&new Set(branches.map(b=>b.endpoint)).size===1;
 if(admitted){
   const values=[sel.actual,sel.alternative].map((a:Action)=>{const f=evaluatePracticeCandidate(sim.observe(sel.actor),sel.actor,a,{layouts:parent.config.layouts,missionPack:parent.config.missionPack,style:sel.execution.style,roleAllocation:'legacy',plannerSeed:plannerSeed});return {actionId:practiceActionId(a),features:f.features,heuristic:f.heuristic};});
   for(const seed of sel.seeds)groups.push({id:contentHash([sel.assignment.parentGameId,sel.sourceVersion,seed,plan.version]),parentGameId:sel.assignment.parentGameId,scenarioId:sel.assignment.scenarioId,split:sel.assignment.split,
     rulesVersion:parent.config.rulesVersion,generatorVersion:plan.version,opponentVersion:'legacy-'+sel.execution.opponentStyle+'-movement-confirmation-v1',decisionId:'movement-confirmation-combined-v1-'+sel.sourceVersion,seed,
     alternatives:values.map(v=>({...v,outcome:branches.find(b=>b.seed===seed&&b.actionId===v.actionId)!.outcome}))});
 }
 const row={parentGameId:sel.assignment.parentGameId,split:sel.assignment.split,admitted,failure,verified,branches:branches.length,exact:branches.filter(b=>b.exact).length,commands:branches.reduce((n,b)=>n+b.commands,0),endpoints:[...new Set(branches.map(b=>b.endpoint))]};
 await write(sel.assignment.parentGameId+'.audit.json',{selection:sel,branches,row});results.push(row);console.log(JSON.stringify(row));
}
if(canonicalJson(await sourceHashes())!==canonicalJson(fingerprint))throw Error('runtime drift during branches');
const saved=groups.length?writePracticeComparisons(join(out,'comparisons.json'),groups,manifest):undefined;
await write('summary.json',{planSha:contentHash(plan),parentRows:sealed.parentRows,results,admitted:results.filter(r=>r.admitted).length,groups:saved?.exportedGroups??0,datasetSha:saved?.sha256,branches:results.reduce((n,r)=>n+r.branches,0),exact:results.reduce((n,r)=>n+r.exact,0),commands:results.reduce((n,r)=>n+r.commands,0),noFit:true});
