import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape,type Action} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {decisionOwners} from '../../apps/server/practice/candidates.ts';
import {positionFeatures} from '../../apps/server/practice/strategy.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';
import type {Example} from './counterfactual.ts';
import type {MatchReport} from './consequence-match.ts';

const [seedArg,page,countArg='3']=process.argv.slice(2),seed=Number(seedArg),count=Number(countArg);
assert.ok(Number.isInteger(count)&&count>=2&&count<=100);
const dir='.practice-artifacts/streams/';
await mkdir(dir,{recursive:true});
const name='control-'+seed+'-'+page+'-1';
const {report,tape}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
assert.ok(report.name===name&&report.finished&&report.replay&&report.round===5&&!report.failure&&!report.illegal);
const rows:Example[]=JSON.parse(await readFile('.practice-artifacts/counterfactual/'+seed+'.json','utf8'));
const sc=await loadPracticeScenario();
const layouts=sc.layouts.filter(l=>l.id===report.layout);
assert.equal(layouts.length,1);
const config={...sc.config,layouts};
const opts={...labPolicy(),layouts,missionPack:sc.missionPack,plannerSeed:0x50524143};
const sim=new PracticeSimulator(config,tape.initial,seed);
const cache=new Map<string,Action>();
type Step={actor:1|2;action:Action;random:number[];digest:string};
async function finish(row:Example,stream:number,action:Action){
  const branch=sim.fork(stream);
  const steps:Step[]=[];
  let actor=row.seat;
  while(!branch.finished&&branch.version<2000){
    const event=await branch.dispatch(actor,action);
    steps.push({actor,action:event.action,random:event.random,digest:contentHash(event.after)});
    if(branch.finished)break;
    const view=branch.observe(1),owners=decisionOwners(view,config);
    actor=owners.includes(view.active)?view.active:owners[0];
    if(!actor)throw Error('no owner at '+branch.version);
    const visible=actor===1?view:branch.observe(actor);
    const key=actor+contentHash(visible);
    const cached=cache.get(key);
    if(cached){action=cached;continue;}
    const next=await choosePracticeAction(visible,actor,opts);
    if(!next)throw new MissingReply('no V5 reply at '+branch.version);
    action=refineDecision(visible,actor,next,'control').action;
    cache.set(key,action);
  }
  assert.ok(branch.finished&&branch.snapshot().round===5);
  return {steps,margin:positionFeatures(branch.observe(row.seat),row.seat).margin};
}
type Arm=Awaited<ReturnType<typeof finish>>;
async function check(row:Example,stream:number,arm:Arm,first:Action){
  const replay=sim.fork(stream);
  assert.equal(arm.steps[0].actor,row.seat);
  assert.equal(contentHash(arm.steps[0].action),contentHash(first));
  for(const step of arm.steps){
    const event=await replay.dispatch(step.actor,step.action);
    assert.deepEqual(event.random,step.random);
    assert.equal(contentHash(event.after),step.digest);
  }
  assert.ok(replay.finished&&replay.snapshot().round===5);
  assert.equal(positionFeatures(replay.observe(row.seat),row.seat).margin,arm.margin);
}
class MissingReply extends Error {}
let done=0;
for(const event of tape.entries){
  const row=rows.find(r=>r.version===sim.version);
  if(row){
    assert.equal(row.seed,seed);
    assert.equal(row.before,contentHash(sim.snapshot()));
    assert.deepEqual(row.original,event.action);
    assert.notDeepEqual(row.original,row.alternative);
    const used=new Set([sim.seed]);
    for(let i=1;i<count;i++){
      // New independent generator cursor at the decision, shared by both arms.
      const cursor=(retry:number)=>Number.parseInt(contentHash([seed,row.version,i,'paired-v1',...(retry?[retry]:[])]).slice(0,8),16)>>>0;
      const path=dir+seed+'-'+row.version+'-'+i+'.json';
      let arms:{base:Arm;alt:Arm;stream:number;before:string;rejected?:string[]}|undefined;
      try{arms=JSON.parse(await readFile(path,'utf8'));}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
      const rejected:string[]=[];
      // Drop a whole pair on a V5 dead end, never just the weaker arm.
      while(!arms&&rejected.length<5){
        const stream=cursor(rejected.length);
        let side='base';
        try{
          const base=await finish(row,stream,row.original);
          side='alternative';
          const alt=await finish(row,stream,row.alternative);
          arms={base,alt,stream,before:row.before,rejected};
        }catch(error){
          if(!(error instanceof MissingReply))throw error;
          rejected.push(stream+' '+side+' '+error.message);
        }
      }
      assert.ok(arms,'no complete pair after five attempts');
      const stream:number=cursor(arms.rejected?.length??0);
      assert.ok(arms.stream===stream&&arms.before===row.before&&!used.has(stream));
      used.add(stream);
      await check(row,stream,arms.base,row.original);
      await check(row,stream,arms.alt,row.alternative);
      assert.equal(contentHash(sim.snapshot()),row.before);
      await writeFile(path,JSON.stringify(arms));
      console.log(seed,row.version,i,arms.alt.margin-arms.base.margin);
      done++;
    }
  }
  const e=await sim.dispatch(event.actor,event.action,{human:true});
  assert.equal(contentHash(e.after),event.digest);
  assert.deepEqual(e.random,event.random);
}
assert.equal(done,rows.length*(count-1));
assert.ok(done&&sim.finished&&contentHash(sim.snapshot())===report.digest);
