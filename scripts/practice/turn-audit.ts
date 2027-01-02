import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {PracticeSimulator,contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {FullTurn,cleanseOpportunity} from '../../apps/server/practice/full-turn.ts';
import {choosePracticeAction} from '../../apps/server/practice/policy.ts';
import {labPolicy} from './probability-bot.ts';

import type {Snapshot} from '@techlab/protocol';

const load=async(v:string):Promise<Tape>=>JSON.parse(await readFile('.practice-artifacts/consequences/'+v+'-9103-9-2.json','utf8')).tape;
const squad=await load('squad'),turn=await load('turn');
assert.deepEqual(squad.entries.slice(0,141),turn.entries.slice(0,141));
const sc=await loadPracticeScenario();
const layouts=sc.layouts.filter(l=>l.id.endsWith('-p9'));
const sim=new PracticeSimulator({...sc.config,layouts},turn.initial,9103);
const adaptive=new FullTurn(JSON.parse(await readFile('scripts/practice/turn-adaptive.json','utf8')),true);
const value=JSON.parse(await readFile('scripts/practice/preservation-model.json','utf8'));
let start:Snapshot|undefined;
for(const e of turn.entries.slice(0,141)){
  const event=await sim.dispatch(e.actor,e.action,{human:true,exactRandom:e.random});
  assert.equal(contentHash(event.after),e.digest);
  if(!start&&event.after.round===3&&event.after.active===2&&event.after.phase===0)start=sim.observe(2);
}
assert.ok(start);
const results=[];
for(const variant of ['squad','turn','adaptiveTurn']){
  const game=sim.fork();
  const decisions=[];
  for(let index=141;index<144;index++){
    const state=game.observe(2);
    const old=variant==='turn'?turn.entries[index]:squad.entries[index];
    let action=old.action;
    if(variant==='adaptiveTurn'){
      const d=await choosePracticeAction(state,2,{...labPolicy(),layouts,missionPack:sc.missionPack,collectAlternatives:true});
      assert.ok(d);
      action=adaptive.decide(state,2,start,game.version,old.action,[d.action,...d.alternatives??[]],value.weights,false);
    }
    const e=await game.dispatch(2,action);
    if(variant!=='adaptiveTurn')assert.equal(contentHash(e.after),old.digest);
    decisions.push({version:index+1,sameAsSquad:contentHash(action)===contentHash(squad.entries[index].action)});
  }
  results.push({variant,decisions,available:cleanseOpportunity(game.observe(2),2)});
}
assert.deepEqual(results.map(r=>r.available),[5,2,5]);
console.log(results);
await writeFile('docs/ai/turn-audit.json',JSON.stringify(results,null,2)+'\n');
