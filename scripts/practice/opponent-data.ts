import assert from 'node:assert/strict';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {positionFeatures,scoreFromFeatures} from '../../apps/server/practice/strategy.ts';
import {predictReply,replyClass,valueInputs} from '../../apps/server/practice/opponent.ts';
import type {MatchReport} from './consequence-match.ts';

const [seed,page]=process.argv.slice(2);
const name='control-'+seed+'-'+page+'-1';
const {report:r,tape}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
assert.ok(r.name===name&&r.variant==='control'&&r.finished&&r.round===5&&!r.illegal&&!r.failure&&r.replay);
const sc=await loadPracticeScenario();
const sim=new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},tape.initial);
const positions=[],replies=[];
for(const e of tape.entries){
  const view=sim.observe(e.actor);
  if(!view.preBattle&&view.layout&&view.firstPlayer&&view.active===e.actor){
    const fast=await predictReply(view,e.actor,16);
    const key=fast&&replyClass(view,fast.action);
    if(key&&fast){
      const deep=await predictReply(view,e.actor,48);
      const truth=contentHash(e.action);
      replies.push({key,fast:truth===contentHash(fast.action),deep:truth===contentHash(deep?.action??fast.action)});
    }
  }
  const {before,after}=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
  assert.equal(contentHash(after),e.digest);
  if(!after.finished&&!after.preBattle&&!before.preBattle&&after.firstPlayer&&before.active!==after.active){
    for(const seat of [1,2] as const){
      const s=sim.observe(seat);
      const f=positionFeatures(s,seat);
      positions.push({x:valueInputs(s,seat,f),base:scoreFromFeatures(s,f)/7-f.margin,target:r.points[seat-1]-r.points[2-seat]-f.margin});
    }
  }
}
assert.ok(sim.finished&&contentHash(sim.snapshot())===r.digest&&positions.length===18);
assert.equal(positionFeatures(sim.observe(1),1).margin,r.points[0]-r.points[1]);
await mkdir('.practice-artifacts/opponent',{recursive:true});
await writeFile('.practice-artifacts/opponent/'+seed+'.json',JSON.stringify({seed:Number(seed),positions,replies}));
console.log(seed,positions.length,replies.length);
