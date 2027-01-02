import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {effectiveControl} from '../../apps/server/mission-options.ts';
import {unitKey} from '../../apps/server/practice/mission-outcome.ts';
import type {MatchReport} from './consequence-match.ts';

// Follow two contrasting decisions through the opponent's reply.
const results=[];
for(const suffix of ['8189-11-2-1','8211-9-2-2']){
  const load=async(v:string)=>JSON.parse(await readFile('.practice-artifacts/consequences/'+v+'-'+suffix+'.json','utf8')) as {report:MatchReport;tape:Tape};
  const chosen=await load('verified'),original=await load('exchange');
  const r=chosen.report;
  const f=r.forecasts?.find(t=>t.changed);
  assert.ok(f&&r.finished&&r.replay&&original.report.finished&&original.report.replay);
  const index=f.version-1;
  assert.deepEqual(chosen.tape.entries.slice(0,index),original.tape.entries.slice(0,index));
  assert.ok(r.lineup===0||r.lineup===1||r.lineup===2);
  const sc=await loadPracticeScenario(r.lineup);
  const sim=new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},chosen.tape.initial,r.seed);
  for(const e of chosen.tape.entries.slice(0,index))await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
  for(const {report,tape} of [original,chosen]){
    const game=sim.fork();
    const windows=[];
    const awards=[];
    for(const e of tape.entries.slice(index)){
      const {after:s}=await game.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
      assert.equal(contentHash(s),e.digest);
      for(const v of e.vp??[])if(v.player===r.seat&&v.round===f.round)awards.push(v);
      if(s.active===r.seat&&s.round===f.round+windows.length+1){
        windows.push({round:s.round,wounds:s.models?.filter(m=>unitKey(m.id)===f.unit).reduce((n,m)=>n+m.wounds,0),
          held:effectiveControl(s).flatMap((c,i)=>c.controller===r.seat?[i]:[])});
        if(windows.length===2)break;
      }
    }
    assert.equal(windows.length,2);
    results.push({name:report.name,unit:f.unit,version:f.version,awards,windows});
  }
}
await writeFile('docs/ai/outcome-audit.json',JSON.stringify(results,null,2)+'\n');
console.log(JSON.stringify(results));
