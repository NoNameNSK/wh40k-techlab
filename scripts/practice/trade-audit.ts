import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import type {MatchReport} from './consequence-match.ts';

const series=JSON.parse(await readFile('docs/ai/trade-results.json','utf8'));
const scenario=await loadPracticeScenario();
const queue:string[]=series.rows.filter((row:{variant:string})=>row.variant==='bargain').map((r:{name:string})=>r.name);
const results=[];
for(const name of queue){
  const read=async(n:string)=>JSON.parse(await readFile('.practice-artifacts/consequences/'+n+'.json','utf8')) as {report:MatchReport;tape:Tape};
  const {report:r,tape}=await read(name);
  const trade=r.trades?.find(t=>t.changed);
  if(!trade||trade.best.ownMaterial>=trade.base.ownMaterial-1e-6)continue;
  const base=await read(name.replace('bargain','steward'));
  const a=trade.selected;
  assert.ok(a.type==='reformUnit'||a.type==='proposeShot'||a.type==='rollCharge');
  const unit=(a.type==='proposeShot'?a.attacker:a.id).split('-').slice(0,2).join('-');
  const config={...scenario.config,layouts:scenario.layouts.filter(l=>l.id===r.layout)};
  const sim=new PracticeSimulator(config,tape.initial,r.seed);
  const index=trade.version-1;
  assert.deepEqual(tape.entries.slice(0,index),base.tape.entries.slice(0,index));
  for(const e of tape.entries.slice(0,index))await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
  const wounds=(game:PracticeSimulator)=>game.observe(1).models!.filter(m=>m.id.startsWith(unit+'-')).reduce((v,m)=>v+m.wounds,0);
  async function outcome(t:Tape){
    const game=sim.fork();
    for(const e of t.entries.slice(index)){
      const step=await game.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
      assert.equal(contentHash(step.after),e.digest);
      if(step.after.active===r.seat&&step.after.round>trade!.round)break;
    }
    return {wounds:wounds(game),finished:game.finished};
  }
  results.push({name,unit,round:trade.round,before:wounds(sim),baseline:await outcome(base.tape),alternative:await outcome(tape)});
}
console.log(results);
await writeFile('docs/ai/trade-audit.json',JSON.stringify(results,null,2)+'\n');
