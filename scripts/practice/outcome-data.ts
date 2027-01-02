import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {signals,unitKey,type Signal} from '../../apps/server/practice/mission-outcome.ts';
import {effectiveControl} from '../../apps/server/mission-options.ts';
import type {Snapshot} from '@techlab/protocol';

const [seed,page,lineup]=process.argv.slice(2).map(Number);
assert.ok(lineup===0||lineup===1||lineup===2);
const name='control-'+seed+'-'+page+'-1'+(lineup?'-'+lineup:'');
const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:any;tape:Tape};
assert.ok(r.finished&&r.replay&&!r.illegal&&!r.failure&&r.round===5&&r.name===name&&r.lineup===lineup);
const sc=await loadPracticeScenario(lineup);
const sim=new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},t.initial,seed);
const samples:{i:number;unit:string;seat:number;round:number;signals:Signal[]}[]=[];
const starts=new Map<string,{i:number;s:Snapshot}>();
for(const [i,e] of t.entries.entries()){
  const step=await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
  assert.equal(contentHash(step.after),e.digest);
  const {active,round,preBattle,phase}=step.after;
  if(preBattle||round<1)continue;
  const key=round+'-'+active;
  if(!starts.has(key)&&phase===0)starts.set(key,{i,s:sim.observe(active)});
  if(e.action.type!=='reformUnit'||phase!==1||active!==e.actor)continue;
  const start=starts.get(key);
  assert.ok(start);
  const unit=unitKey(e.action.id);
  samples.push({i,unit,seat:active,round,signals:signals(sim.observe(active),active,unit,start.s)});
}
const rows=[];
for(const {i,unit,seat,round,signals} of samples){
  for(const f of signals){
    const end=starts.get((round+f.horizon)+'-'+seat);
    if(!end)continue;
    let y:number;
    if(f.head==='card'){
      const stop=Math.min(t.entries.length,...[...starts.values()].map(v=>v.i).filter(j=>j>i));
      const earned=t.entries.slice(i+1,stop+1).flatMap(e=>e.vp??[]).filter(v=>
        v.player===seat&&v.category==='secondary'&&v.source===f.card&&v.round===round).reduce((n,v)=>n+v.delta,0);
      y=Number(earned>0&&earned>=f.points!);
    }else if(f.head==='survive'){
      y=Number(end.s.models?.some(m=>unitKey(m.id)===unit&&m.wounds>0)??false);
    }else{
      const owner=effectiveControl(end.s)[f.objective!]?.controller;
      y=Number(f.head==='hold'?owner===seat:owner===3-seat);
    }
    rows.push({...f,y,version:i+1,unit,round});
  }
}
await mkdir('.practice-artifacts/outcomes',{recursive:true});
await writeFile('.practice-artifacts/outcomes/'+seed+'.json',JSON.stringify({seed,page,lineup,rows}));
console.log(seed,samples.length,rows.length);
