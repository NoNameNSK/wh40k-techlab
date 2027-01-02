import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {PracticeSimulator,contentHash,replayTape,type Tape} from '../../apps/server/practice/simulator.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {decisionOwners} from '../../apps/server/practice/candidates.ts';
import {positionFeatures} from '../../apps/server/practice/strategy.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';
import {proposal,type Example} from './counterfactual.ts';
import type {MatchReport} from './consequence-match.ts';

const [seedArg,page]=process.argv.slice(2),seed=Number(seedArg);
const dir='.practice-artifacts/counterfactual/';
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
// Alternate the early move between seats in blocks of six games. All
// scenario seeds are odd, so seed parity would confound side and round.
const earlySeat=[1201,1259,1301,1361,1423,1481,1877,1931,1993].includes(seed)?1:2;
const rows:Example[]=[],used=new Set<string>();
for(const e of tape.entries){
  const seat=e.actor,s=sim.observe(seat),version=sim.version;
  const move=e.action.type==='reformUnit';
  const key=seat+(move?'move':'combat');
  const wanted=move?s.round===(seat===earlySeat?2:4):s.round>=3&&['proposeShot','rollCharge'].includes(e.action.type);
  if(wanted&&!used.has(key)&&!s.preBattle&&s.active===seat){
    const d=await choosePracticeAction(s,seat,{...opts,collectAlternatives:true});
    assert.ok(d);
    const p=proposal(s,seat,d);
    if(p){
      assert.equal(contentHash(p.original),contentHash(e.action));
      const before=contentHash(sim.snapshot());
      const branch=sim.fork();
      await branch.dispatch(seat,p.alternative);
      while(!branch.finished&&branch.version<2000){
        const view=branch.observe(1);
        const owners=decisionOwners(view,config);
        const actor=owners.includes(view.active)?view.active:owners[0];
        assert.ok(actor,'no owner');
        const visible=branch.observe(actor);
        const next=await choosePracticeAction(visible,actor,opts);
        assert.ok(next,'no V5 reply at '+branch.version);
        await branch.dispatch(actor,refineDecision(visible,actor,next,'control').action);
      }
      assert.ok(branch.finished&&branch.snapshot().round===5&&sim.version===version&&contentHash(sim.snapshot())===before);
      const result=positionFeatures(branch.observe(seat),seat).margin;
      const baseline=report.points[seat-1]-report.points[2-seat];
      const row={...p,seed,seat,version,before,baseline,result,delta:result-baseline};
      const replay=branch.tape();
      assert.ok((await replayTape(config,replay)).ok);
      await writeFile(dir+seed+'-'+version+'.json',JSON.stringify({row,tape:replay}));
      rows.push(row);
      used.add(key);
      console.log(seed,seat,version,p.kind,row.delta);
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
