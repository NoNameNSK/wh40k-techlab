import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {contentHash,type Tape} from '../../apps/server/practice/simulator.ts';
import {tradeGain,comparable,type TradeModel} from '../../apps/server/practice/strategic-trade.ts';
import type {MatchReport} from './consequence-match.ts';

const pilot=[[6503,9],[6553,10],[6619,11]];
const final=[[6689,9],[6733,10],[6803,11],[6863,9],[6917,10],[6971,11],[7039,11]];
const cases=[...pilot,...final];
const variants=['steward','exchange','bargain'];
const model:TradeModel=JSON.parse(await readFile('scripts/practice/trade-model.json','utf8'));
const openingHash=contentHash(JSON.parse(await readFile('scripts/practice/mission-model.json','utf8')));
if(process.argv.includes('--run')){
  const jobs=cases.flatMap(([seed,page])=>['control',...variants].flatMap(v=>
    (v==='control'?[1]:[1,2]).map(seat=>[v,seed,page,seat].join('-'))));
  await Promise.all(Array.from({length:6},async()=>{
    while(jobs.length){
      const job=jobs.shift()!;
      await promisify(execFile)(process.execPath,['scripts/practice/consequence-match.ts',...job.split('-')]);
    }
  }));
}
async function load(name:string){
  const {report:r,tape:t}=JSON.parse(await readFile('.practice-artifacts/consequences/'+name+'.json','utf8')) as {report:MatchReport;tape:Tape};
  assert.ok(r.finished&&r.replay&&r.round===5&&!r.failure&&!r.illegal&&r.commands===t.entries.length&&
    r.name===name&&[r.variant,r.seed,r.page,r.seat].join('-')===name&&r.digest===t.entries.at(-1)?.digest,name);
  return {r,t};
}
function points(t:Tape,seat:number){
  const awards=t.entries.flatMap(e=>e.vp??[]).filter(v=>v.player===seat);
  return {primary:awards.filter(v=>v.category==='primary').reduce((n,v)=>n+v.delta,0),
    secondary:awards.filter(v=>v.category==='secondary').reduce((n,v)=>n+v.delta,0)};
}
type Row={variant:string;name:string;phase:string;seat:number;first:boolean;score:number[];control:number[];steward:number[];
  margin:number;delta:number;vsSteward:number;primary:number;secondary:number;fallback:number;commands:number;
  corrections:number[];decisions:number;changes:NonNullable<MatchReport['trades']>};
const rows:Row[]=[];
for(const [seed,page] of cases){
  assert.ok(![...model.training,...model.validation].includes(seed));
  const base=await load('control-'+seed+'-'+page+'-1');
  for(const seat of [1,2]){
    const suffix='-'+seed+'-'+page+'-'+seat;
    const steward=await load('steward'+suffix);
    for(const variant of variants){
      const {r,t}=variant==='steward'?steward:await load(variant+suffix);
      assert.ok(r.modelHash===openingHash&&r.responseHash===model.valueHash&&r.first===base.r.first&&r.layout===base.r.layout);
      if(variant!=='steward')assert.ok(r.tradeHash===contentHash(model)&&r.trades);
      const changes=(r.trades??[]).filter(p=>p.changed);
      assert.equal(new Set(changes.map(p=>p.kind)).size,changes.length);
      for(const p of r.trades??[]){
        const event=t.entries[p.version-1];
        assert.equal(event.actor,seat);
        assert.deepEqual(event.action,p.selected);
        assert.equal(p.gain,Math.max(0,tradeGain(p.base,p.best,model.weights,variant==='bargain')));
        assert.equal(p.changed,p.gain>1);
        if(p.changed)assert.ok(comparable(p.original,p.selected)&&contentHash(p.original)!==contentHash(p.selected));
      }
      const corrections=r.correctedMoves??[];
      if(variant==='bargain')assert.ok(r.correctedMoves);
      if(r.name==='bargain-6971-11-2')assert.ok(corrections.includes(208),'Maulerfiend phase-end regression');
      for(const version of corrections){
        assert.equal(t.entries[version-1].actor,seat);
        assert.equal(t.entries[version-1].action.type,'reformUnit');
      }
      const i=Math.min(changes[0]?.version??Infinity,...corrections,t.entries.length+1)-1;
      assert.equal(contentHash(t.entries.slice(0,i)),contentHash(steward.t.entries.slice(0,i)),r.name);
      if(changes[0]?.version===i+1)assert.deepEqual(changes[0].original,steward.t.entries[i].action);
      if(!changes.length&&!corrections.length)assert.equal(r.digest,steward.r.digest);
      const margin=(p:number[])=>p[seat-1]-p[2-seat];
      const actual=points(t,seat),control=points(base.t,seat);
      rows.push({name:r.name,variant,phase:pilot.some(([id])=>id===seed)?'pilot':'final',seat,first:r.first===seat,
        score:r.points,control:base.r.points,steward:steward.r.points,margin:margin(r.points),
        delta:margin(r.points)-margin(base.r.points),vsSteward:margin(r.points)-margin(steward.r.points),
        primary:actual.primary-control.primary,secondary:actual.secondary-control.secondary,
        corrections,fallback:r.fallback,commands:r.commands,decisions:r.trades?.length??0,changes});
    }
  }
}
const summary=['pilot','final'].flatMap(phase=>variants.map(variant=>{
  const group=rows.filter(r=>r.phase===phase&&r.variant===variant);
  const sum=(k:'delta'|'vsSteward'|'primary'|'secondary'|'decisions')=>group.reduce((n,r)=>n+r[k],0);
  const changes=group.flatMap(r=>r.changes);
  return {phase,variant,games:group.length,wins:group.filter(r=>r.margin>0).length,draws:group.filter(r=>!r.margin).length,
    losses:group.filter(r=>r.margin<0).length,decisions:sum('decisions'),changes:changes.length,
    higherRisk:changes.filter(c=>c.best.ownMaterial<c.base.ownMaterial-1e-6).length,
    delta:sum('delta'),vsSteward:sum('vsSteward'),primary:sum('primary'),secondary:sum('secondary')};
}));
if(process.argv.includes('--json'))console.log(JSON.stringify({summary,rows},null,2));
else console.table(summary);
