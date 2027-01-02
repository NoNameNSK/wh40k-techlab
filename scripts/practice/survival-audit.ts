import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {analyzeArmy} from '../../apps/server/practice/strategy.ts';
import type {MatchReport} from './consequence-match.ts';

const sc=await loadPracticeScenario();
const [seed,page]=process.argv.slice(2).map(Number);
const rows=[];
for(const variant of ['control','mission','anticipate','steward']){
  for(const seat of variant==='control'?[1]:[1,2]){
    const name=[variant,seed,page,seat].join('-');
    const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
    assert.ok(r.name===name&&r.finished&&r.replay&&!r.illegal);
    const sim=new PracticeSimulator({...sc.config,layouts:sc.layouts.filter(l=>l.id===r.layout)},t.initial,seed);
    for(const e of t.entries){
      const event=await sim.dispatch(e.actor,e.action,{exactRandom:e.random,human:true});
      assert.equal(contentHash(event.after),e.digest);
      if(event.before.round===event.after.round||event.after.round<2)continue;
      for(const actor of [1,2] as const){
        if(variant!=='control'&&seat!==actor)continue;
        const units=analyzeArmy(sim.observe(actor),actor).filter(u=>u.board&&u.living>0);
        rows.push({name,seat:actor,round:event.after.round,units:units.map(u=>u.unit),
          remaining:units.reduce((n,u)=>n+(u.points??0)*u.wounds/Math.max(1,u.maxWounds),0)});
      }
    }
    assert.ok(sim.finished);
  }
}
assert.equal(rows.length,32);
await writeFile('.practice-artifacts/preservation/audit-'+seed+'.json',JSON.stringify(rows));
