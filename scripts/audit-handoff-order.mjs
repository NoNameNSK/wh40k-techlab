import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {effectiveControl, movementPrimaryForecast, decisionHistory} from '../apps/server/ai-policy.ts';
import {applyAction, MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';
const [fixture, orders]=process.argv.slice(2);
const {events}=JSON.parse(zstdDecompressSync(readFileSync(fixture)));
const setup=JSON.parse(readFileSync(orders,'utf8'));
const initial=events.find(e=>e.version===setup.version&&!e.voided).after;
const west=setup.primaryReference.all.decision.action;
const edge=setup.primaryReference.all.follow[0];
if(initial.phase!==1||initial.pending||initial.active!==setup.actor)throw Error('Invalid fixture');
const stateAt=v=>events.find(e=>e.version===v&&!e.voided).after;
const start=events.find(e=>e.after.round===initial.round&&e.after.active===initial.active&&e.after.phase===0&&!e.after.preBattle)?.after??initial;
const apply=(s,action)=>withRecordedMatchRandom([],()=>applyAction(s,[],s.active,action,[s.layout],s.missions.pack).state,true);
const describe=s=>({controlled:effectiveControl(s).map(x=>x.controller),pending:s.pending?.type??null,
 forecast:movementPrimaryForecast({state:initial,actor:initial.active,turnStart:start,layouts:[s.layout],
  ...decisionHistory(events.filter(e=>e.version<=setup.version),initial,initial.active)},s)});
function test(s,action) {
 try {const after=apply(s,action);return {after,accepted:true,...describe(after)};}
 catch(error){if(!(error instanceof MatchError||error instanceof UnrecordedMatchRoll))throw error;return {accepted:false,reason:error.message};}
}
const safe=result=>Object.fromEntries(Object.entries(result).filter(([k])=>k!=='after'));
function sequence(a,b){
 const first=test(initial,a);
 if(!first.accepted||first.pending)return {first:safe(first)};
 return {first:safe(first),second:safe(test(first.after,b))};
}
const prep=test(initial,west);
const holder=initial.models.find(m=>m.id===edge.id);
const exact=edge.position;
const scalar=f=>({...edge,position:{...exact,x:holder.position.x+(exact.x-holder.position.x)*f,y:holder.position.y+(exact.y-holder.position.y)*f}});
const quantize=n=>({...edge,position:{...exact,x:+exact.x.toFixed(n),y:+exact.y.toFixed(n)}});
const variants=prep.after?Object.fromEntries(Object.entries({outside:scalar(.35),inside:scalar(1.6),exact:edge,roundTrip:JSON.parse(JSON.stringify(edge)),q2:quantize(2),q1:quantize(1)}).map(([name,action])=>[name,{action,...safe(test(prep.after,action))}])):{};
const spent=stateAt(107), now=spent.models.find(m=>m.id===edge.id).position;
console.log(JSON.stringify({version:setup.version,westThenEdge:sequence(west,edge),edgeThenWest:sequence(edge,west),variants,
 spentControl:safe(test(spent,{...edge,position:{...now,x:now.x-.1}}))},null,2));
