import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile,access} from 'node:fs/promises';
import {PracticeSimulator,contentHash,type Tape,type Action} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {decisionOwners} from '../../apps/server/practice/candidates.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {formation} from '../../apps/server/practice/team-position.ts';
import {arms,armedPlanner,context,type Arm} from '../../apps/server/practice/turn-choice.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';
import type {Seat,Snapshot} from '@techlab/protocol';
import {games} from './mass-cases.ts';
import {more,type Outcome} from './mass-budget.ts';

const read=async(path:string)=>JSON.parse(await readFile(path,'utf8'));
const model=await read('scripts/practice/turn-model.json'),prices=await read('scripts/practice/preservation-model.json');
const dir='.practice-artifacts/mass/';
await mkdir(dir,{recursive:true});
const vp=(s:Snapshot,i:Seat)=>(s.scores?.[i]?.primary??0)+(s.scores?.[i]?.secondary??0);
async function sample(sim:PracticeSimulator,seat:Seat,seed:number,page:number,lineup:number){
  const start=sim.observe(seat),round=start.round,enemy=seat===1?2:1;
  const margin=(s:Snapshot)=>vp(s,seat)-vp(s,enemy);
  const cache=new Map<string,{base:Action;choices:Action[]}>();
  const config=sim.config;
  type Policy={arm:Arm;plan:ReturnType<typeof armedPlanner>};
  // Execute shared prefixes once. Split the simulator only on different legal actions.
  async function walk(b:PracticeSimulator,policies:Policy[],history:unknown[],out:Map<Arm,Outcome>,beforeReply?:number){
    while(history.length<240){
      const s=b.observe(seat);
      if(s.active!==seat)beforeReply??=vp(s,enemy);
      if(beforeReply!==undefined&&s.active===seat&&s.round===round+1&&s.phase===0){
        const x=formation(s,seat,s).x,actions=contentHash(history);
        for(const {arm,plan} of policies)out.set(arm,{arm,actions,delta:margin(s)-margin(start),reply:vp(s,enemy)-beforeReply,
          resources:x[6],flags:x[13]-x[5],commands:history.length,changes:plan?.changes.length??0});
        return;
      }
      const owners=decisionOwners(seat===1?s:b.observe(1),config);
      const actor=owners.includes(s.active)?s.active:owners[0];
      assert.ok(actor);
      const view=actor===seat?s:b.observe(actor),key=actor+JSON.stringify(view);
      let d=cache.get(key);
      if(!d){
        const choice=await choosePracticeAction(view,actor,{...labPolicy(),layouts:config.layouts,missionPack:config.missionPack,
          collectAlternatives:actor===seat&&s.active===seat});
        if(!choice)throw Error('no candidate '+b.version);
        d={base:refineDecision(view,actor,choice,'control').action,choices:[choice.action,...choice.alternatives??[]]};
        cache.set(key,d);
      }
      const groups=new Map<string,{action:Action;members:Policy[]}>();
      for(const p of policies){
        let action=d.base;
        if(p.plan&&s.active===seat){
          if(actor!==seat)p.plan.interrupted();
          else action=p.plan.decide(view,actor,start,b.version,d.base,d.choices,prices.weights,false);
        }
        const id=JSON.stringify(action),g=groups.get(id)??{action,members:[] as Policy[]};
        g.members.push(p);groups.set(id,g);
      }
      const [first,...rest]=groups.values();
      for(const g of rest){
        const branch=b.fork(),e=await branch.dispatch(actor,g.action);
        await walk(branch,g.members,[...history,[actor,e.action,e.random]],out,beforeReply);
      }
      const e=await b.dispatch(actor,first.action);
      policies=first.members;
      history.push([actor,e.action,e.random]);
    }
    throw Error('turn limit');
  }
  const trials:Outcome[][]=[],streams:number[]=[];
  while(more(trials)){
    const stream=(Math.imul(seed,65537)+round*101+seat*13+Math.imul(trials.length,0x9e3779b9))>>>0;
    const out=new Map<Arm,Outcome>();
    await walk(sim.fork(stream),arms.map(arm=>({arm,plan:armedPlanner(model,arm)})),[],out);
    assert.equal(out.size,arms.length);
    streams.push(stream);trials.push(arms.map(a=>out.get(a)!));
  }
  assert.deepEqual(sim.observe(seat),start);
  return {seed,page,lineup,round,seat,version:sim.version,start:contentHash(start),x:context(start,seat),streams,trials,
    model:contentHash(model),values:contentHash(prices)};
}
async function game(index:number){
  const [seed,page,lineup]=games[index];
  const name='control-'+seed+'-'+page+'-1'+(lineup?'-'+lineup:'');
  const {report:r,tape:t}=await read('.practice-artifacts/consequences/'+name+'.json') as {report:any;tape:Tape};
  assert.ok(r.finished&&r.replay&&!r.illegal&&!r.failure&&r.round===5&&r.name===name&&(r.lineup??0)===lineup);
  assert.ok(lineup===0||lineup===1||lineup===2);
  const sc=await loadPracticeScenario(lineup);
  const config={...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)};
  const sim=new PracticeSimulator(config,t.initial,seed),seen=new Set<string>();
  for(const e of t.entries){
    const step=await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
    assert.equal(contentHash(step.after),e.digest);
    const s=step.after;
    if(s.preBattle||!s.firstPlayer||s.round<2||s.phase!==0)continue;
    if(s.round>4)break;
    const path=dir+[seed,s.round,s.active].join('-')+'.json';
    if(seen.has(path))continue;
    seen.add(path);
    if(await access(path).then(()=>true,()=>false))continue;
    if(process.argv.includes('--verify'))continue;
    try{
      const row=await sample(sim,s.active,seed,page,lineup);
      await writeFile(path,JSON.stringify(row));
      console.log(new Date().toISOString(),path,row.trials.length);
    }catch(e){console.error('FAILED',path,e);process.exitCode=1;}
  }
  assert.equal(seen.size,6);
}
for(const arg of process.argv.slice(2).filter(a=>!a.startsWith('--'))){
  try{await game(Number(arg));}catch(e){console.error('SOURCE',arg,e);process.exitCode=1;}
}
