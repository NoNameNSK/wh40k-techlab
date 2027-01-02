import {readFileSync} from 'node:fs';
import type {Snapshot} from '@techlab/protocol';
import {chooseProbabilityAction} from '../scripts/practice/probability-bot.ts';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolveOrderedAttackPool} from '@techlab/protocol';
import {atLeast,dice,forecast,mean,testRoll,type Pool} from '../apps/server/practice/probability.ts';
import {probabilityDecision,assessShot} from '../apps/server/practice/probability-policy.ts';
import {buildExercises} from '../apps/server/practice/exercises.ts';
import {buildTurnPlan} from '../apps/server/practice/strategy.ts';
import {PracticeSimulator,contentHash} from '../apps/server/practice/simulator.ts';

function close(a:number,b:number,epsilon=1e-10){assert.ok(Math.abs(a-b)<epsilon,a+' vs '+b);}
const example:Pool={attacks:20,hit:3,strength:4,toughness:4,save:5,ap:0,damage:2,remaining:[100],oc:[2]};

test('discrete thresholds, rerolls, modified dice and Synapse',()=>{
  close(mean(dice('2D6+3')),10);
  close(testRoll('advance',5),2/6);
  close(testRoll('charge',8),15/36);
  close(testRoll('charge',9,true),1-(26/36)**2);
  close(testRoll('battleShock',7),21/36);
  close(testRoll('battleShock',7,false,true),196/216);
  close(testRoll('charge',13),0);
  close(testRoll('charge',0),1);
  for(const invalid of ['1.5','0D3','-1D6','4D8','13D6'])assert.throws(()=>dice(invalid));
});

test('20 attacks yield 8.89 raw wounds and model boundaries prevent spill',()=>{
  const f=forecast(example);
  close(f.rawDamage,80/9);
  close(f.expectedDamage,f.rawDamage);
  close(f.wipe,0);
  const single=forecast({...example,attacks:1,damage:10,remaining:[1,1],oc:[3,1]});
  close(single.expectedKills,2/9);
  close(single.expectedDamage,2/9);
  close(single.expectedOC,4-3*2/9);
  close(single.wipe,0);
  const multi=forecast({...example,attacks:2,damage:10,remaining:[1,1],oc:[3,1]});
  close(multi.wipe,(2/9)**2);
  close(atLeast(multi.loss,1),1-(7/9)**2);
  assert.throws(()=>forecast({...example,remaining:[0]}));
  assert.throws(()=>forecast({...example,copies:100}));
});

test('ordered live combat matches exact enumeration of all hit, wound and save triples including cover',()=>{
  for(const cover of [false,true]){
    let killed=0;
    for(let i=0;i<216;i++){
      const rolls=[1+Math.floor(i/36),1+Math.floor(i/6)%6,1+i%6];
      const r=resolveOrderedAttackPool({attacks:1,weapons:1,hit:3,strength:4,ap:0,damage:2},4,
        [{remainingWounds:2,save:5}],()=>rolls.shift()!,{},{cover});
      killed+=Number(!r.remainingWounds[0]);
    }
    close(forecast({...example,attacks:1,hit:cover?4:3,remaining:[2]}).wipe,killed/216);
  }
});

test('random attack and damage counts, extra hits, lethal, twin-linked, FNP and invulnerable saves',()=>{
  const f=forecast({...example,attacks:'D6+1',copies:2,damage:'D3',hit:null,invulnerable:4,feelNoPain:5});
  close(f.expectedDamage,9*.5*.5*2*(2/3));
  const g=forecast({...example,attacks:1,lethal:true,sustained:'D3',twin:true});
  close(g.rawDamage,((3/6+2/6)*.75+1/6)*(2/3)*2);
  const h=forecast({...example,attacks:1,hit:null,devastating:true,save:2});
  close(h.rawDamage,(1/6+2/6/6)*2);
  for(const dist of [f.loss,g.loss,h.loss,f.casualties,g.casualties,h.casualties])close(atLeast(dist,0),1);
});

test('shot estimate uses public observation, predicts control and dispatches a legal command without changing the source',async()=>{
  const c=(await buildExercises()).find(x=>x.id==='S06')!;
  const sim=new PracticeSimulator(c.config,c.state,c.seed);
  const s=sim.observe(c.seat),plan=buildTurnPlan(s,c.seat),before=contentHash(s);
  const [a,b]=c.variants.map(v=>v.steps[0].action);
  assert.ok(a.type==='proposeShot'&&b.type==='proposeShot');
  const high=assessShot(s,1,a,plan,'probabilistic')!;
  const low=assessShot(s,1,b,plan,'probabilistic')!;
  assert.ok(high.deny>low.deny&&high.expectedPrimaryDelta>0);
  const input={...b,weaponCount:1};
  const decision=probabilityDecision(s,1,input,plan)!;
  assert.deepEqual(decision,probabilityDecision(s,1,input,plan));
  assert.equal(contentHash(s),before);
  assert.ok(decision.action.type==='proposeShot'&&decision.action.target===a.target);
  await sim.dispatch(1,decision.action);
  assert.equal(probabilityDecision(s,1,{type:'request'},plan),undefined);
});

test('ordinary Advance retains an already sufficient roll and CP',async()=>{
  const c=(await buildExercises()).find(e=>e.id==='S08')!;
  const s=new PracticeSimulator(c.config,c.state,c.seed).observe(c.seat);
  const plan=buildTurnPlan(s,c.seat);
  plan.assignments[0].task='capture';
  plan.assignments[0].objective=c.goal;
  const action=c.variants[0].steps[0].action;
  const choice=probabilityDecision(s,1,action,plan);
  assert.equal(choice?.kind,'advance-retry');
  assert.deepEqual(choice?.action,action);
});

test('seeded combat calibration on 10000 real resolutions with non-spilling D3 damage',()=>{
  let seed=14159;
  const roll=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return 1+Math.floor(seed*6/2**32);};
  const samples=10000;
  const f=forecast({...example,attacks:'D6+1',damage:'D3',remaining:[1,2],oc:[1,1],twin:true,lethal:true,sustained:1});
  let wipes=0,lost=0;
  for(let i=0;i<samples;i++){
    const r=resolveOrderedAttackPool({weapons:1,attacks:'D6+1',damage:'D3',hit:3,ap:0,strength:4},
      4,[{save:5,remainingWounds:1},{save:5,remainingWounds:2}],roll,
      {twinLinked:true,lethalHits:true,sustainedHits:1});
    const hp=r.remainingWounds.reduce((a,b)=>a+b,0);
    lost+=3-hp;
    wipes+=Number(hp===0);
  }
  console.log({wipe:f.wipe,actual:wipes/samples,expectedDamage:f.expectedDamage,observedDamage:lost/samples});
  close(wipes/samples,f.wipe,.02);
  close(lost/samples,f.expectedDamage,.05);
});

test('charge comparison uses verified routes and the standalone bot can play the selected action',async()=>{
  const {snapshot:s}=JSON.parse(readFileSync('tests/fixtures/practice-charge-ranking-train.json','utf8')) as {snapshot:Snapshot};
  const before=contentHash(s);
  const decision=probabilityDecision(s,1,{type:'rollCharge',id:'1-1-0-0',targets:['2-0']},buildTurnPlan(s,1));
  assert.deepEqual(decision?.action,{type:'rollCharge',id:'1-1-0-0',targets:['2-2']});
  const details=decision!.details as {options:{p:number;required:number}[]};
  close(details.options[0].p,15/36);
  close(details.options[1].p,33/36);
  const bot=await chooseProbabilityAction(s,1);
  assert.ok(bot);
  assert.equal(contentHash(s),before);
  const sim=new PracticeSimulator({rulesVersion:'training',layouts:[s.layout!],missionPack:s.missions!.pack},s,91);
  await sim.dispatch(1,bot.action);
});
