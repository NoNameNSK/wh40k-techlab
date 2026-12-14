import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';
const [path,markerText,witness,...recipes]=process.argv.slice(2);
const marker=Number(markerText), route=JSON.parse(readFileSync(witness));
const data=JSON.parse(zstdDecompressSync(readFileSync(path)));
const event=JSON.parse(readFileSync(recipes[0])).version;
const before=data.events.find(e=>e.version===event&&!e.voided).after,actor=before.active,rival=3-actor;
const move=(state,seat,action)=>withRecordedMatchRandom([],()=>applyAction(state,[],seat,action,[state.layout],state.missions.pack).state,true);
const results=[];
for(const file of recipes){
 const spec=JSON.parse(readFileSync(file));if(spec.actor!==actor||spec.version!==event)throw Error('Wrong recipe');
 const plan=spec.primaryReference.all;
 const post=[plan.decision.action,...(plan.follow??[])].reduce((s,a)=>move(s,actor,a),before);
 const reply={...post,phase:1,active:rival,round:post.round+Number(post.firstPlayer===rival),pending:null};
 const baseline=effectiveControl(reply)[marker];
 for(const format of ['full','no-bend','no-rotation']){
  const action=structuredClone(route.action);
  if(format==='no-bend')for(const x of action.moves)delete x.waypoints;
  if(format==='no-rotation')for(const x of action.moves)x.angle=reply.models.find(m=>m.id===x.id).angle;
  try{results.push({file:file.split('/').at(-1),format,before:baseline,after:effectiveControl(move(reply,rival,action))[marker]});}
  catch(error){if(!(error instanceof MatchError||error instanceof UnrecordedMatchRoll))throw error;
    results.push({file:file.split('/').at(-1),format,before:baseline,rejected:error.message});}
 }
}
console.log(JSON.stringify({event,marker,results},null,2));
