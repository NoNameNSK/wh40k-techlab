import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {positionFeatures} from '../../apps/server/practice/strategy.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';
import {challenger} from './consequence-bot.ts';
import type {MatchReport} from './consequence-match.ts';

const [seedArg,page]=process.argv.slice(2),seed=Number(seedArg);
const dir='.practice-artifacts/tactical/';
await mkdir(dir,{recursive:true});
const name='control-'+seed+'-'+page+'-1';
const {report,tape}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
assert.ok(report.name===name&&report.finished&&report.replay&&report.round===5&&!report.failure&&!report.illegal);
const sc=await loadPracticeScenario();
const layouts=sc.layouts.filter(l=>l.id===report.layout);
assert.equal(layouts.length,1);
const config={...sc.config,layouts};
const opts={...labPolicy(),layouts,missionPack:sc.missionPack,plannerSeed:0x50524143};
const sim=new PracticeSimulator(config,tape.initial,seed);
const rows=[];
for(const e of tape.entries){
  const seat=e.actor,s=sim.observe(seat),version=sim.version;
  const a=e.action;
  if(!s.preBattle&&s.active===seat&&s.layout&&(
    (a.type==='reformUnit'&&s.phase===1)||(a.type==='proposeShot'&&a.mode!=='melee')||a.type==='rollCharge')){
    const d=await choosePracticeAction(s,seat,{...opts,collectAlternatives:true});
    assert.ok(d);
    const original=refineDecision(s,seat,d,'control').action;
    assert.equal(contentHash(original),contentHash(a));
    const alternative=challenger(original,[d.action,...d.alternatives??[]]);
    if(alternative){
      await sim.fork().dispatch(seat,alternative);
      rows.push({seed,version,seat,s,original,alternative,plan:d.plan});
    }
  }
  // Advance the generator naturally. exactRandom would not restore the RNG cursor.
  const event=await sim.dispatch(seat,e.action,{human:true});
  assert.equal(contentHash(event.after),e.digest);
  assert.deepEqual(event.random,e.random);
}
assert.ok(sim.finished&&contentHash(sim.snapshot())===report.digest&&rows.length);
assert.equal(positionFeatures(sim.observe(1),1).margin,report.points[0]-report.points[1]);
await writeFile(dir+seed+'.json',JSON.stringify(rows));
