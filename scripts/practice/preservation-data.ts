import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {strengthGap,deploymentContext,type ValueRow,type Reply} from '../../apps/server/practice/preservation.ts';
import type {MatchReport} from './consequence-match.ts';

const [seed,page,side]=process.argv.slice(2).map(Number);
const sc=await loadPracticeScenario();
const replies:Reply[]=[],values:ValueRow[]=[];
for(const [variant,seat] of [['control',1],['explore',side]] as const){
  const name=[variant,seed,page,seat].join('-');
  const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
  assert.ok(r.finished&&r.replay&&r.round===5&&!r.illegal&&!r.failure&&r.name===name);
  const sim=new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},t.initial,seed);
  let round=1;
  for(const e of t.entries){
    if(e.action.type==='deployGrid'){
      const s=sim.observe(e.actor===1?2:1);
      replies.push({...deploymentContext(s,e.actor),seed,action:e.action});
    }
    const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
    assert.equal(contentHash(event.after),e.digest);
    if(event.after.round>round&&event.after.round<=5){
      const s=sim.observe(1);
      round=s.round;
      const points=(seat:1|2)=>(s.scores?.[seat]?.primary??0)+(s.scores?.[seat]?.secondary??0);
      values.push({seed,round,x:strengthGap(s,1),remaining:r.points[0]-r.points[1]-points(1)+points(2)});
    }
  }
  assert.ok(sim.finished&&round===5);
}
await mkdir('.practice-artifacts/preservation',{recursive:true});
await writeFile('.practice-artifacts/preservation/'+seed+'.json',JSON.stringify({replies,values}));
