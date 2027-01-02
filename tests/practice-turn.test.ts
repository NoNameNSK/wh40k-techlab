import {generateCandidates} from '../apps/server/practice/candidates.ts';
import type {Snapshot} from '@techlab/protocol';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {consensus,cleanseBudget,optionsFor,priority,styles,preference,FullTurn} from '../apps/server/practice/full-turn.ts';
import {fields} from '../apps/server/practice/team-position.ts';
import {training,validation} from '../scripts/practice/outcome-cases.ts';

const load=(p:string)=>JSON.parse(readFileSync(p,'utf8'));
test('one movement group per unit, baseline first, no duplicate commands',()=>{
  const move={type:'reformUnit' as const,id:'1-0-0-0',moves:[]};
  const other={...move,id:'1-1-0-0'},member={...move,id:'1-0-1-0'};
  assert.deepEqual(optionsFor(move,[other,member,move,other]),[[move,member],[other]]);
});
test('four styles distinguish direct damage, mission, denial and survival',()=>{
  const none={primary:0,secondary:0,denied:0,enemyMaterial:0,ownMaterial:0,future:0};
  const cases=[{enemyMaterial:1},{secondary:1},{denied:1},{ownMaterial:1}];
  for(const [i,t] of cases.entries()){
    const scores=styles.map(style=>priority(style,{...none,...t}));
    assert.equal(scores.indexOf(Math.max(...scores)),i);
    assert.ok(Number.isFinite(preference(styles[i],fields.map(()=>1))));
  }
});
test('a reaction invalidates only the current session queue',()=>{
  const m=load('scripts/practice/turn-model.json');
  const a=new FullTurn(m),b=new FullTurn(m);
  a.queue.push({move:{type:'reformUnit',id:'1-0-0-0',moves:[]},before:'old',gain:1});
  a.interrupted();
  assert.equal(a.queue.length,0);
  assert.equal(a.reaction,true);
  assert.equal(b.reaction,false);
});
test('each phase trained on separate games from validation across all roster pairs',()=>{
  const m=load('scripts/practice/turn-model.json'),rows=load('docs/ai/turn-samples.json');
  assert.equal(m.hash,contentHash(rows));
  assert.deepEqual(m.fields,fields);
  assert.deepEqual(m.seeds,[...training,...validation].map(a=>a[0]));
  assert.equal(new Set(m.seeds).size,m.seeds.length);
  assert.equal(m.phases.length,5);
  for(const p of m.phases){
    assert.ok(p.weights.every(Number.isFinite)&&p.weights.length===fields.length);
    for(const group of [training,validation]){
      const subset=rows.filter((r:{phase:number;seed:number})=>r.phase===p.phase&&group.some(a=>a[0]===r.seed));
      assert.equal(subset.length,group===training?p.train:p.test);
      assert.equal(new Set(subset.map((r:{lineup:number})=>r.lineup)).size,3);
    }
  }
});

test('Cleanse requires distinct eligible units on distinct objectives',()=>{
  assert.equal(cleanseBudget([[],[]]),0);
  assert.equal(cleanseBudget([[1,2]]),2);
  assert.equal(cleanseBudget([[1],[1]]),2);
  assert.equal(cleanseBudget([[1,2],[1]]),5);
});
test('adaptive weights select the lower validation MAE before evaluation',()=>{
  const m=load('scripts/practice/turn-model.json'),a=load('scripts/practice/turn-adaptive.json');
  assert.equal(a.hash,m.hash);
  for(const p of m.phases){
    const entry=a.phases[p.phase];
    assert.equal(entry.source,p.pooled<p.mae?'pooled':'phase');
    assert.ok(entry.weights.length===fields.length&&entry.weights.every(Number.isFinite));
    if(entry.source==='phase')assert.deepEqual(entry.weights,p.weights);
  }
});

for(const phase of [2,3,4] as const)test('legal attack alternatives change the decision in phase '+phase,()=>{
  const s:Snapshot=load('tests/fixtures/practice-charge-ranking-train.json').snapshot;
  s.phase=phase;
  if(phase===2){
    s.models![6].wounds=1;
    delete s.shooting;
    delete s.lastRangedAttackTurn;
    delete s.lastRangedAttackPhase;
  }
  if(phase===4){
    s.models![1].position={x:26.7,y:22.2};
    s.fightMovement={phase:'2:1:4',pileIn:{passes:[1,2],moved:['1-1','2-0','2-2']},
      consolidate:{passes:[],moved:[]},initialEngagement:['1-1','2-0','2-2']};
  }
  const before=contentHash(s);
  const choices=generateCandidates(s,1,{layouts:[s.layout!],missionPack:s.missions!.pack,maxCandidates:128,maxEngineProbes:256})
    .map(c=>c.action).filter(a=>a.type==='proposeShot'||a.type==='rollCharge');
  const original=choices.find(a=>a.type==='rollCharge'?a.id==='1-1-0-0'&&a.targets?.[0]==='2-2':
    a.target==='2-2-0-0'&&a.weapon===0);
  assert.ok(original);
  const bot=new FullTurn(load('scripts/practice/turn-model.json'));
  const selected=bot.decide(s,1,s,1,original,choices,load('scripts/practice/preservation-model.json').weights,false);
  assert.notDeepEqual(selected,original);
  assert.ok(choices.some(c=>contentHash(c)===contentHash(selected)));
  assert.equal(selected.type,original.type);
  assert.equal(contentHash(s),before);
});

test('selective movement requires both forecasts and protects mission points',()=>{
  const base=[0,0,0,0,3],better=[0,0,0,0,5];
  const phase=[0,0,0,0,1],opposite=[0,0,0,0,-1];
  assert.ok(consensus(phase,phase,base,better));
  assert.ok(!consensus(phase,opposite,base,better));
  assert.ok(!consensus(opposite,opposite,better,base));
});
