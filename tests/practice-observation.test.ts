import assert from 'node:assert/strict';
import {test} from 'node:test';
import {loadPracticeScenario,bootstrapPractice} from '../apps/server/practice/scenarios.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';

test('candidate list and selected action are invariant under hidden opponent disposition',async()=>{
 const scenario=await loadPracticeScenario(),sim=await bootstrapPractice(scenario,19);
 const P=await import('@techlab/protocol');
 for(const seat of [1,2] as const){const m=P.factionWarlordOptions(sim.observe(seat),seat)[0];if(m)await sim.dispatch(seat,{type:'selectFactionWarlord',id:m.id});}
 await sim.dispatch(1,{type:'chooseDisposition',disposition:scenario.seats[1].disposition});
 const a=sim.snapshot(),b=structuredClone(a);b.missions!.privateDispositions![1]='Reconnaissance';
 const {generateCandidates}=await import('../apps/server/practice/candidates.ts');
 const {choosePracticeAction}=await import('../apps/server/practice/policy.ts');
 const options={layouts:scenario.layouts,missionPack:scenario.missionPack,budgetMs:10000,plannerSeed:13};
 assert.deepEqual(generateCandidates(observePlayer(a,2),2,options),generateCandidates(observePlayer(b,2),2,options));
 const p=await choosePracticeAction(a,2,options),q=await choosePracticeAction(b,2,options);
 assert.ok(p&&q);assert.deepEqual(p.action,q.action);assert.deepEqual(p.features,q.features);assert.deepEqual(p.explanation,q.explanation);
});
