import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assignments,auditTournament, type Tournament } from '../scripts/ai-tournament.ts';
import { activeTacticalPolicy as base } from '../apps/server/ai-tactical-policy.ts';
import { series,candidate,rules } from './training-series.ts';

const audit=(data:Tournament)=>auditTournament(data,candidate,base,rules);
test('25 different scenarios, 100 games, mirrored armies and seeds',()=>{
  const rows=assignments(series().schedule);
  assert.equal(new Set(rows.map(e=>JSON.stringify([e.scenario,e.seed,e.candidateSeat,e.candidateArmy]))).size,100);
  for(let i=0;i<100;i+=4){
    const [a,b,c,d]=rows.slice(i,i+4);
    assert.deepEqual([a.candidateSeat,b.candidateSeat,c.candidateSeat,d.candidateSeat],[1,2,2,1]);
    assert.equal(a.candidateRoster,b.candidateRoster);
    assert.equal(a.baselineRoster,c.candidateRoster);
    assert.equal(c.candidateRoster,d.candidateRoster);
    assert.equal(a.seed,b.seed);
    assert.equal(c.seed,d.seed);
  }
});
test('exact thresholds, worst scenario, score sources, timing, Elo ordered once',()=>{
  const data=series();
  const result=audit(data);
  assert.ok(result.valid && result.passed);
  assert.deepEqual([result.wins,result.totalVP,result.meanVP,result.draws,result.losses],[60,500,5,0,40]);
  assert.equal(result.components[0].primary,3000);
  assert.equal(result.components[0].secondary-result.components[1].secondary,500);
  assert.deepEqual([result.meanMs,result.longestMs,result.worst.meanVP],[15,100,-1]);
  assert.equal(result.worst.byRoster[0].games,2);
  assert.equal(result.worst.bySide[0].games,2);
  data.matches.reverse();
  assert.deepEqual(audit(data),result);
  assert.deepEqual(audit(data),result);
});
test('59 wins above +500, 60 wins +499 and a draw',()=>{
  const data=series();
  const change=(i:number,n:number)=>{
    const m=data.matches[i];
    const seat=m.candidateSeat;
    m.score[seat-1]+=n;
    m.sources[seat].primary+=n;
  };
  change(0,-1);
  assert.equal(audit(data).passed,false);
  change(0,-8);
  change(1,10);
  const below=audit(data);
  assert.ok(below.valid && below.totalVP===501 && below.wins===59 && below.draws===1 && !below.passed);
  change(0,1);
  change(60,1);
  const tie=audit(data);
  assert.ok(tie.valid && tie.passed && tie.draws===1 && tie.winRate===.6);
});
test('invalid schedules and evidence cannot pass',()=>{
  for(const mutate of [
    (s:Tournament)=>s.matches.pop(), (s:Tournament)=>s.matches.splice(24),(s:Tournament)=>s.matches.splice(50),
    (s:Tournament)=>s.matches[0]=s.matches[1], (s:Tournament)=>s.training.push(s.matches[0].scenario),
    (s:Tournament)=>s.schedule[1]=s.schedule[0], (s:Tournament)=>s.matches[4].sources[1].primary++,
    (s:Tournament)=>s.matches[0].candidateRoster=s.matches[3].candidateRoster,
    (s:Tournament)=>s.matches[0].replayHash=s.matches[1].replayHash,
    ...[{candidateVersion:'other'},{rejected:1},{finished:false},{error:'hang'},{seed:5},{automatic:false},
      {baselineSearch:{maxSearches:0}},{rulesFingerprint:'0'.repeat(64)}]
      .map(change=>(s:Tournament)=>Object.assign(s.matches[0],change))
  ]) {
    const data=series();
    mutate(data);
    assert.ok(!audit(data).passed);
  }
});
