import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [path,routePath,rawEvent,id,rawMarker]=process.argv.slice(2);
const at=Number(rawEvent), marker=Number(rawMarker), target=id.split('-').slice(0,2).join('-');
const game=JSON.parse(zstdDecompressSync(readFileSync(path)));
const trace=game.events.filter(e=>!e.voided);
const command=trace.find(e=>e.version===at), actual=trace.find(e=>e.version===at+1);
const route=JSON.parse(readFileSync(routePath));
const move=trace.find(e=>e.version===route.event);
const start=command.after,executor=start.active,prior=start.battleShockResults?.at(-1)?.sequence??0;
const recorded=actual.after.battleShockResults.filter(r=>r.sequence>prior&&r.rule==='Shadow in the Warp');
const index=recorded.findIndex(row=>row.unit===target);
if(start.phase!==0||index<0||recorded[index].dice.length!==2||!move)throw Error('Need recorded 2D6 Shadow window and verified response route');
const modified=(state,actor,action,rolls)=>withRecordedMatchRandom(rolls,()=>applyAction(state,[],actor,action,[state.layout],state.missions.pack).state,true);
const counts={rolls:0,passed:0,ownImmediately:0,ownAfterMove:0,neutralAfterMove:0,rivalAfterMove:0};
const outcomes=[];
for(let first=1;first<=6;first++)for(let second=1;second<=6;second++){
 const rolls=recorded.flatMap((row,i)=>i===index?[first,second]:row.dice);
 const settled=modified(start,executor,{type:'unleashShadowInTheWarp'},rolls);
 const observed=settled.battleShockResults.find(row=>row.sequence>prior&&row.unit===target&&row.rule==='Shadow in the Warp');
 if(!observed||observed.dice.join(',')!==[first,second].join(','))throw Error('Recorded roll order did not match');
 const replacement=new Map(settled.models.filter(m=>m.id.startsWith(target+'-')).map(m=>[m.id,m.battleShocked]));
 const held=effectiveControl(settled)[marker];
 const frozen={...move.after,models:move.after.models.map(m=>replacement.has(m.id)?{...m,battleShocked:replacement.get(m.id)}:m)};
 const answer=modified(frozen,executor,route.action,[]);
 const outcome=effectiveControl(answer)[marker];
 counts.rolls++;counts.passed+=Number(observed.passed);counts.ownImmediately+=Number(held.controller===observed.owner);
 counts.ownAfterMove+=Number(outcome.controller===observed.owner);
 counts.neutralAfterMove+=Number(outcome.controller===null);
 counts.rivalAfterMove+=Number(outcome.controller===executor);
 outcomes.push({dice:[first,second],passed:observed.passed,afterShadow:held.controller,afterPinnedMove:outcome.controller,oc:outcome.oc});
}
console.log(JSON.stringify({at,move:route.event,target,marker,counts,outcomes,scope:'Roll only the designated unit; other rolls and later actions stay pinned. Not an independent full game.'},null,2));
