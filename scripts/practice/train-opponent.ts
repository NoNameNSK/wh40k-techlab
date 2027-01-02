import {readFile,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {dot,type LearnedModel} from '../../apps/server/practice/opponent.ts';

const fixtures=[[701,11],[797,10],[887,9],[997,11],[1103,9],[1151,10],[1201,11],[1259,9],[1301,10],[1361,11],[1423,9],[1481,10],[1531,11],[1601,9],[1663,10],[1723,11],[1789,9],[1823,10],[1877,11],[1931,9],[1993,11]];
if(process.argv.includes('--extract')){
  const queue=fixtures.slice();
  await Promise.all(Array.from({length:6},async()=>{
    while(queue.length){
      const [seed,page]=queue.shift()!;
      await promisify(execFile)(process.execPath,['scripts/practice/opponent-data.ts',String(seed),String(page)]);
    }
  }));
}
type Position={x:number[];base:number;target:number};
type Game={seed:number;positions:Position[];replies:{key:string;fast:boolean;deep:boolean}[]};
const games=await Promise.all(fixtures.map(async ([seed])=>{
  const game:Game=JSON.parse(await readFile('.practice-artifacts/opponent/'+seed+'.json','utf8'));
  assert.ok(game.seed===seed&&game.positions.length===18&&game.replies.length);
  return game;
}));
const train=games.slice(0,16),validation=games.slice(16);
const rows=train.flatMap(g=>g.positions);
// Coordinate descent on squared remaining VP error with L2 regularisation.
// Both perspectives of a turn belong to the same split.
function fit(constrained:boolean){
  const weights:number[]=rows[0].x.map(()=>0);
  for(let step=0;step<150;step++){
    for(let j=0;j<weights.length;j++){
      let numerator=0,denominator=20;
      for(const {x,target} of rows){
        numerator+=x[j]*(target-dot(x,weights)+weights[j]*x[j]);
        denominator+=x[j]**2;
      }
      // Available CP gives options. Spending one cannot in itself earn VP.
      weights[j]=constrained&&j===4?Math.max(0,numerator/denominator):numerator/denominator;
    }
  }
  return weights;
}
function accuracy(group:Game[]){
  const replies=group.flatMap(g=>g.replies);
  return [...new Set(replies.map(x=>x.key))].sort().map(key=>{
    const set=replies.filter(x=>x.key===key);
    return {key,n:set.length,fast:set.filter(x=>x.fast).length,deep:set.filter(x=>x.deep).length};
  });
}
const deep=accuracy(train).filter(x=>x.n>=5&&x.deep>x.fast).map(x=>x.key);
function evaluate(group:Game[],weights:number[]){
  const positions=group.flatMap(g=>g.positions);
  const mae=(predict:(p:Position)=>number)=>positions.reduce((n,p)=>n+Math.abs(p.target-predict(p)),0)/positions.length;
  const classes=accuracy(group);
  return {positions:positions.length,heuristicMAE:mae(p=>p.base),
    learnedMAE:mae(p=>Math.max(-30,Math.min(30,dot(p.x,weights)))),classes,
    decisions:classes.reduce((n,c)=>n+c.n,0),baseline:classes.reduce((n,c)=>n+c.fast,0),
    modeled:classes.reduce((n,c)=>n+(deep.includes(c.key)?c.deep:c.fast),0)};
}
const model:LearnedModel={format:1,weights:fit(false),deep,training:train.map(g=>g.seed),validation:validation.map(g=>g.seed)};
const calibrated={...model,weights:fit(true)};
const results={model,train:evaluate(train,model.weights),validation:evaluate(validation,model.weights),
  calibrated,calibratedTrain:evaluate(train,calibrated.weights).learnedMAE,
  calibratedValidation:evaluate(validation,calibrated.weights).learnedMAE};
console.log(results);
await writeFile('scripts/practice/v5-model.json',JSON.stringify(results,null,2)+'\n');
