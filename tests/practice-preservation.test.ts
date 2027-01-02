import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {analyzeArmy} from '../apps/server/practice/strategy.ts';
import {predictDeployment} from '../apps/server/practice/foresight.ts';
import {deploymentContext,responseVotes,preservationValue,type Reply} from '../apps/server/practice/preservation.ts';

const {observation:s,seat,knownLegal,knownRejected}=JSON.parse(readFileSync('tests/fixtures/practice-deployment-zone-real.json','utf8')).rows[0];
const context=deploymentContext(s,seat);
const example=(seed:number,action:Reply['action']):Reply=>({...context,seed,action});
test('match only equivalent deployment windows and count paired games once',()=>{
  const votes=responseVotes(context,[example(1,knownLegal),example(1,knownRejected),example(2,knownLegal),
    {...example(3,knownRejected),key:'other layout'}]);
  assert.equal(votes.length,1);
  assert.equal(votes[0].weight,2);
  assert.deepEqual(votes[0].action,knownLegal);
});
test('forecast cannot play an illegal historical reply, mutate observation or play out of turn',()=>{
  const hash=contentHash(s);
  const model={training:[1,2],validation:[],weights:[],replies:[example(1,knownRejected),example(2,knownLegal)]};
  const replies=predictDeployment(s,seat===1?2:1,model);
  assert.equal(replies.length,1);
  assert.deepEqual(replies[0].action,knownLegal);
  assert.equal(replies[0].weight,1);
  assert.deepEqual(predictDeployment(s,seat,model),[]);
  assert.equal(contentHash(s),hash);
});
test('value expires after the game and the last scorer is more valuable than a duplicate',()=>{
  const u={...analyzeArmy(s,seat)[0],unit:'a',oc:2,movement:10,board:true,living:1};
  const w=[0,0,1,0,0,0,0],value=(round:number)=>preservationValue([u],'a',round,w);
  assert.ok(value(2)>preservationValue([u,{...u,unit:'b'}],'a',2,w));
  assert.ok(value(2)>value(5)&&value(5)>0);
  assert.equal(value(6),0);
  assert.equal(preservationValue([u],'other',2,w),0);
});

test('the future VP model uses no validation games as response neighbours',()=>{
  const model=JSON.parse(readFileSync('scripts/practice/preservation-model.json','utf8'));
  const data=JSON.parse(readFileSync('docs/ai/preservation-samples.json','utf8'));
  assert.equal(model.hash,contentHash(data));
  assert.ok(model.replies.every((r:Reply)=>model.training.includes(r.seed)&&!model.validation.includes(r.seed)));
  assert.ok(model.weights.every((x:number)=>Number.isFinite(x)&&x>=0));
  assert.equal(model.metrics.count,72);
});

test('a costly retreat is not free even if it eliminates incoming fire',async()=>{
  const {returnCost}=await import('../apps/server/practice/foresight.ts');
  const at=(x:number)=>({...s.models[0],movement:6,position:{x,y:22}});
  assert.equal(returnCost([at(0)],[at(6)],2,2),0);
  assert.equal(returnCost([at(0)],[at(11)],2,5),1.3);
  assert.equal(returnCost([at(0)],[],2,2),Infinity);
});
