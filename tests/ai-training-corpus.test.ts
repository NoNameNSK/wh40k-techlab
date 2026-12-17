import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acceptList, collectPage, coverage, loadExamples, prioritizeMatchups, reveal, splitCorpus, trainingPack, type Pair } from '../scripts/training/corpus.ts';
import { transferNovelty } from '../scripts/ai-transfer.ts';
import { TrainingJournal } from '../scripts/training/journal.ts';
import { practiceList } from '../apps/server/listhammer.ts';

const now = new Date('2026-12-15T00:00:00Z');

test('repeated leading factions do not monopolize the two training and two validation matches',()=>{
  const pair=(a:string,b:string,i:number):Pair=>({ids:[a+i,b+i],scenario:{
    factions:JSON.stringify([a,b].sort()),rosters:'r'+i,layout:'l'+i,missions:'m'+i}});
  const dominant=Array.from({length:12},(_,i)=>pair('necrons','armies'+i,i));
  const others=Array.from({length:60},(_,i)=>pair('left'+i,'right'+i,12+i));
  const fresh=[...dominant,...others];
  const played=dominant.map(p=>p.scenario);
  const ranked=prioritizeMatchups(fresh,played);
  assert.deepEqual(ranked,prioritizeMatchups(fresh,played));
  assert.deepEqual(new Set(ranked),new Set(fresh));
  assert.equal(fresh[0],dominant[0]);
  const split=splitCorpus(ranked,played);
  assert.ok(split.ready);
  const first=split.train.concat(split.validation);
  assert.equal(new Set(first.flatMap(p=>JSON.parse(p.scenario.factions!))).size,8);
  assert.ok(first.every(p=>!p.scenario.factions!.includes('necrons')));
  assert.ok(split.validation.every(p=>transferNovelty(p.scenario,split.train.map(p=>p.scenario)).independent));
  const next=prioritizeMatchups(fresh,played.concat(first.map(p=>p.scenario)));
  assert.ok(next.slice(0,4).every(p=>!first.includes(p)));
  assert.deepEqual(prioritizeMatchups([],[]),[]);
  assert.deepEqual(prioritizeMatchups(dominant,played).length,dominant.length);
});
const sample = (points:number) => ({
  listUid:'private-list',faction:'Necrons',eventUid:'private-event',detachment:'Awakened Dynasty',
  disposition:'Take and Hold',startDate:'2026-12-05',
  listText:'CHARACTERS\nNekrosor Ammentar ('+points+' points)\n• Warlord\n• 1x Blade tail and whip coils\n  1x Enmitic disintegrators\n  1x Nullstone field generator\n  1x Unmaker gauntlet'
});

test('import applies date and point bounds and rejects unknown catalogue entries',async () => {
  for(const points of [1899,2001]) await assert.rejects(acceptList(sample(points),now),/roster points/);
  for(const points of [1900,2000]) assert.equal((await acceptList(sample(points),now)).source.points,points);
  await assert.rejects(acceptList({...sample(1990),startDate:'2026-11-14'},now),/Дата/);
  await assert.rejects(acceptList({...sample(1990),listText:'CHARACTERS\nUndefined (1990 points)'},now));
});

test('archive remains reproducible offline, live practice still returns 503',async t => {
  const home=mkdtempSync(join(tmpdir(),'corpus-'));
  const db=new TrainingJournal(home);
  t.after(()=>{db.close();rmSync(home,{recursive:true,force:true});});
  let online=true;
  t.mock.method(globalThis,'fetch',async()=>online?Response.json({result:[sample(2000)]}):new Response(null,{status:503}));
  await collectPage(db,now);
  const items=loadExamples(db,now);
  assert.equal(items.length,1);
  assert.doesNotMatch(JSON.stringify(items),/private-|listText/);
  online=false;
  await collectPage(db,new Date(+now+60_000));
  assert.equal(db.get('nextFetch',0),+now+120_000);
  assert.deepEqual(loadExamples(db,now),items);
  await assert.rejects(practiceList([]),{status:503});
  const {layouts}=await trainingPack();
  const report=coverage(items,layouts,[]);
  assert.equal(Object.keys(report.layouts).length,45);
  assert.equal(Object.values(report.layouts).reduce((a,b)=>a+b),0);
  assert.equal(report.factions.Necrons,1);
  assert.equal(report.detachments['Awakened Dynasty'],1);
  assert.equal(report.archetypes.elite,1);
});

test('separate cohorts, reject missing dimensions, spent holdouts and repeated games',t=>{
  const pairs:Pair[]=Array.from({length:54},(_,i)=>({
    ids:['a'+i,'b'+i],scenario:{rosters:'r'+i,factions:'f'+i,layout:'l'+i,missions:'m'+i}
  }));
  const {train,validation,final,audit,ready}=splitCorpus([...pairs,...pairs],[]);
  assert.equal(ready,true);
  const dev=train.concat(validation).map(p=>p.scenario);
  for(const p of final) assert.ok(transferNovelty(p.scenario,dev).independent);
  for(const p of audit) assert.ok(transferNovelty(p.scenario,dev.concat(final.map(f=>f.scenario))).independent);
  for(const key of ['rosters','factions','layout','missions'] as const) {
    assert.ok(!transferNovelty({...final[0].scenario,[key]:dev[0][key]},dev).independent);
    assert.ok(!transferNovelty({...final[0].scenario,[key]:undefined},dev).independent);
  }
  const home=mkdtempSync(join(tmpdir(),'disclosed-'));
  const db=new TrainingJournal(home);
  t.after(()=>{db.close();rmSync(home,{recursive:true,force:true});});
  reveal(db,final);
  const next=splitCorpus(pairs,db.get('disclosed',[]));
  assert.equal(next.ready,false);
  assert.ok(!next.final.some(p=>final.includes(p)));
});
