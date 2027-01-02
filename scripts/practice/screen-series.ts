import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {readFile} from 'node:fs/promises';
import {parseArgs,promisify} from 'node:util';
import type {ScreenMatchReport} from './screen-match.ts';
import type {Tape} from '../../apps/server/practice/simulator.ts';

const {values}=parseArgs({options:{run:{type:'boolean'},json:{type:'boolean'}}});
const directory='.practice-artifacts/screens/';
const groups=[
  {label:'opening',cases:[[19],[47]],variants:['v1','v2','v3','v4','v5']},
  {label:'repeat',cases:[[71],[103]],variants:['v1','v3','v4','v5']},
  {label:'boards',cases:[[131,9],[167,10],[223,11],[271,9]],variants:['v3','v4','v5']},
  {label:'fresh',cases:[[307,9],[353,10],[401,11]],variants:['v3','v4','v5']},
  {label:'final',cases:[[449,9],[503,10],[563,11]],variants:['v5']}
];
async function load(variant:string,seat:number,seed:number,page?:number){
  const name=[variant,seed,seat,...(page?['p'+page]:[])].join('-');
  if(values.run){
    console.error('Playing '+name);
    await promisify(execFile)(process.execPath,['scripts/practice/screen-match.ts',variant,String(seed),String(seat),...(page?[String(page)]:[])]);
  }
  const {report:r,tape}=JSON.parse(await readFile(directory+name+'.json','utf8')) as {report:ScreenMatchReport;tape:Tape};
  assert.ok(r.name===name&&r.variant===variant&&r.seed===seed&&r.seat===seat&&r.finished&&r.replay&&
    r.round===5&&!r.illegal&&!r.failure&&r.commands===tape.entries.length&&r.digest===tape.entries.at(-1)?.digest,name);
  if(page)assert.ok(r.layout?.endsWith('-p'+page),name);
  const points=([1,2] as const).map(i=>{
    const p=r.scores![i];
    return (p.primary??0)+(p.secondary??0)+(p.battleReady??0);
  });
  assert.equal(r.margin,points[seat-1]-points[2-seat]);
  return {r,tape,points};
}
type Row={label:string;variant:string;seed:number;seat:number;points:number[];margin:number;delta:number;
  changes:number[];commands:number;fallback:number};
const rows:Row[]=[];
const controls=[];
for(const {label,cases,variants} of groups)for(const [seed,page] of cases){
  const base=await load('base',1,seed,page);
  controls.push({seed,layout:base.r.layout,points:base.points,commands:base.r.commands,fallback:base.r.fallback});
  for(const variant of variants)for(const seat of [1,2]){
    const {r,tape,points}=await load(variant,seat,seed,page);
    assert.equal(r.layout,base.r.layout);
    assert.equal(r.first,base.r.first);
    const changes=r.moves.filter(m=>m.changed);
    if(!changes.length)assert.equal(r.digest,base.r.digest,r.name);
    else {
      const i=changes[0].version-1;
      assert.equal(tape.entries[i-1].digest,base.tape.entries[i-1].digest,r.name);
      assert.equal(tape.entries[i].actor,seat);
      assert.deepEqual(tape.entries[i].action,changes[0].proposal);
      assert.deepEqual(base.tape.entries[i].action,changes[0].original);
    }
    rows.push({label,variant,seed,seat,points,margin:r.margin,delta:r.margin-(seat===1?1:-1)*base.r.margin,
      changes:changes.map(m=>m.version),commands:r.commands,fallback:r.fallback});
  }
}
const summary=['v1','v2','v3','v4','v5','v5-final'].map(variant=>{
  const games=rows.filter(r=>variant==='v5-final'?r.label==='final':r.variant===variant);
  return {variant,games:games.length,wins:games.filter(r=>r.margin>0).length,draws:games.filter(r=>!r.margin).length,
    losses:games.filter(r=>r.margin<0).length,changed:games.filter(r=>r.changes.length).length,
    better:games.filter(r=>r.delta>0).length,worse:games.filter(r=>r.delta<0).length,
    totalDelta:games.reduce((sum,r)=>sum+r.delta,0)};
});
if(values.json)console.log(JSON.stringify({summary,controls,rows},null,2));
else {
  console.table(summary);
  console.table(rows.filter(r=>r.changes.length));
  console.log('Verified '+rows.length+' games and '+controls.length+' controls');
}
