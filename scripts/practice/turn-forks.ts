import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {PracticeSimulator,contentHash,type Tape,type Action} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {decisionOwners} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {formation} from '../../apps/server/practice/team-position.ts';
import {arms,armedPlanner,context,type Arm} from '../../apps/server/practice/turn-choice.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';
import type {Seat,Snapshot} from '@techlab/protocol';

const [seed,page,lineup,round,side,count=2]=process.argv.slice(2).map(Number);
assert.ok((lineup===0||lineup===1||lineup===2)&&(side===1||side===2)&&round>=1&&round<=4&&Number.isInteger(count)&&count>=2);
const seat:Seat=side;
const name='control-'+seed+'-'+page+'-1'+(lineup?'-'+lineup:'');
const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const {report:r,tape:t}=await read('.practice-artifacts/consequences/'+name+'.json') as {report:any;tape:Tape};
assert.ok(r.finished&&r.replay&&!r.illegal&&!r.failure&&r.round===5&&r.name===name&&r.lineup===lineup);
const model=await read('scripts/practice/turn-model.json'),values=await read('scripts/practice/preservation-model.json');
const sc=await loadPracticeScenario(lineup);
const config={...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)};
const sim=new PracticeSimulator(config,t.initial,seed);
for(const e of t.entries){
  const step=await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
  assert.equal(contentHash(step.after),e.digest);
  const s=step.after;
  if(!s.preBattle&&s.firstPlayer&&s.round===round&&s.active===seat&&s.phase===0)break;
}
const start=sim.observe(seat);
assert.ok(!start.preBattle&&start.firstPlayer&&start.round===round&&start.active===seat&&start.phase===0);
const cache=new Map<string,{base:Action;choices:Action[]}>();
const margin=(s:Snapshot)=>{
  const vp=(a:Seat)=>(s.scores?.[a]?.primary??0)+(s.scores?.[a]?.secondary??0);
  return vp(seat)-vp(seat===1?2:1);
};
async function run(arm:Arm,stream:number){
  const branch=sim.fork(stream),plan=armedPlanner(model,arm);
  const actions=[];
  let reply=false;
  for(let i=0;i<240;i++){
    const state=branch.observe(seat);
    if(state.active!==seat)reply=true;
    if(reply&&state.active===seat&&state.round===round+1&&state.phase===0){
      const x=formation(state,seat,state).x;
      return {arm,stream,delta:margin(state)-margin(start),resources:x[6],flags:x[13]-x[5],
        commands:i,changes:plan?.changes.length??0,actions:contentHash(actions),end:contentHash(state)};
    }
    const owners=decisionOwners(branch.observe(1),config);
    const actor=owners.includes(state.active)?state.active:owners[0];
    assert.ok(actor,'no owner');
    const view=actor===seat?state:branch.observe(actor);
    const key=actor+contentHash(view);
    let d=cache.get(key);
    if(!d){
      const choice=await choosePracticeAction(view,actor,{...labPolicy(),layouts:config.layouts,missionPack:sc.missionPack,
        collectAlternatives:actor===seat&&state.active===seat});
      if(!choice)throw Error('no candidate '+branch.version+' '+arm+' '+stream);
      d={base:refineDecision(view,actor,choice,'control').action,choices:[choice.action,...choice.alternatives??[]]};
      cache.set(key,d);
    }
    let action=d.base;
    if(plan&&state.active===seat){
      if(actor!==seat)plan.interrupted();
      else action=plan.decide(view,actor,start,branch.version,d.base,d.choices,values.weights,false);
    }
    const event=await branch.dispatch(actor,action);
    actions.push([actor,event.action,event.random]);
  }
  throw Error('turn limit');
}
const trials=[];
for(let i=0;i<count;i++){
  const stream=(Math.imul(seed,65537)+round*101+seat*13+Math.imul(i,0x9e3779b9))>>>0;
  const results=[];
  for(const arm of arms)results.push(await run(arm,stream));
  trials.push(results);
}
assert.equal(contentHash(sim.observe(seat)),contentHash(start));
await mkdir('.practice-artifacts/turn-forks',{recursive:true});
const row={seed,page,lineup,round,seat,version:sim.version,start:contentHash(start),x:context(start,seat),trials,
  model:contentHash(model),values:contentHash(values)};
await writeFile('.practice-artifacts/turn-forks/'+[seed,round,seat].join('-')+'.json',JSON.stringify(row));
console.log(seed,round,seat,trials.map(a=>a.map(b=>b.delta)));
