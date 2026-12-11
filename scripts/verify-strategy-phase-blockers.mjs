import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {candidates,decisionHistory,playerView} from '../apps/server/ai-policy.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import assert from 'node:assert/strict';
const [baselineDir, ...specs]=process.argv.slice(2);
const base=await import(pathToFileURL(resolve(baselineDir,'apps/server/ai-policy.ts')).href);
const output=[];
for(const spec of specs){
 const [path,raw]=spec.split('@');
 const n=Number(raw);
 const {events}=JSON.parse(gunzipSync(readFileSync(path)));
 const history=events.slice(0,n-1), s=history.at(-1).after;
 const check=actor=>{
  const view=playerView(s,actor);
  const frame={state:view,actor,turnStart:view,profile:'territory',autoFinish:true,layouts:[s.layout],missions:s.missions?.pack,...decisionHistory(history,view,actor)};
  const classify=choices=>choices.map(opt=>{
   try {withEvaluationSeed(0,()=>applyAction(s,history,actor,opt.action,[s.layout],s.missions?.pack));return {action:opt.action};}
   catch(e){if(!(e instanceof MatchError))throw e;return {action:opt.action,error:e.message};}
  });
  const before=classify(base.candidates(frame)), after=classify(candidates(frame));
  assert.deepEqual(after.filter(x=>!x.error),before.filter(x=>!x.error));
  return {actor,before:before.length,after:after.length,legal:before.filter(x=>!x.error).map(x=>x.action),oldErrors:before.filter(x=>x.error).map(x=>[x.action.type,x.error]),newErrors:after.filter(x=>x.error).map(x=>[x.action.type,x.error])};
 };
 output.push({path,event:n,actors:[1,2].map(check)});
}
console.log(JSON.stringify(output,null,2));
