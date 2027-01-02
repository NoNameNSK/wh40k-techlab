import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import type {Snapshot} from '@techlab/protocol';

import {formation} from '../../apps/server/practice/team-position.ts';
const full=process.argv.includes('--turn');
const [seed,page,lineup]=process.argv.slice(2).map(Number);
assert.ok(lineup===0||lineup===1||lineup===2);
const name='control-'+seed+'-'+page+'-1'+(lineup?'-'+lineup:'');
const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:any;tape:Tape};
assert.ok(r.finished&&r.replay&&!r.illegal&&!r.failure&&r.round===5&&r.name===name&&r.lineup===lineup);
const sc=await loadPracticeScenario(lineup);
const sim=new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},t.initial,seed);
const starts=new Map<string,Snapshot>();
const last=new Map<string,{i:number;s:Snapshot;start:Snapshot}>();
for(const [i,e] of t.entries.entries()){
  const step=await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
  assert.equal(contentHash(step.after),e.digest);
  const {active,round,preBattle,phase}=step.after;
  if(preBattle||round<1||(full&&!step.after.firstPlayer))continue;
  const key=round+'-'+active;
  if(!starts.has(key)&&phase===0)starts.set(key,sim.observe(active));
  if(full){
    if(phase>4||step.after.pending||step.after.finished)continue;
  }else if(e.action.type!=='reformUnit'||phase!==1||active!==e.actor)continue;
  const start=starts.get(key);
  assert.ok(start);
  last.set(full?key+'-'+phase:key,{i,s:sim.observe(active),start});
}
const rows=[];
for(const {i,s,start} of last.values()){
  const next=starts.get((s.round+1)+'-'+s.active)??sim.observe(s.active);
  const diff=(v:Snapshot)=>[s.active,s.active===1?2:1].reduce((n,player,j)=>{
    const score=v.scores?.[player as 1|2];
    return n+(j?-1:1)*((score?.primary??0)+(score?.secondary??0));
  },0);
  const target={version:i+1,y:diff(next)-diff(s)};
  if(full)rows.push({...target,phase:s.phase,seat:s.active,round:s.round,x:formation(s,s.active,start).x});
  else rows.push({...target,s,start});
}
const dir=full?'.practice-artifacts/full-turn':'.practice-artifacts/teams';
await mkdir(dir,{recursive:true});
await writeFile(dir+'/'+seed+'.json',JSON.stringify({seed,page,lineup,...(full?{format:1}:{}),rows}));
console.log(seed,rows.length);
