import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {probePolygonContest} from '../apps/server/ai-polygon-contest.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [path,rawMarker,...recipes]=process.argv.slice(2),marker=Number(rawMarker);
const events=JSON.parse(zstdDecompressSync(readFileSync(path))).events;
for(const recipe of recipes){
 const {version,actor,primaryReference}=JSON.parse(readFileSync(recipe));
 const s=events.find(e=>e.version===version&&!e.voided).after,rival=3-actor;
 const p=primaryReference.all;
 const board=withRecordedMatchRandom([],()=>[p.decision.action,...(p.follow??[])].reduce((last,action)=>
   applyAction(last,[],actor,action,[s.layout],s.missions.pack).state,s),true);
 const reply={...board,phase:1,active:rival,round:board.round+Number(board.firstPlayer===rival),pending:null};
 const before=effectiveControl(reply)[marker],started=performance.now();
 const answers=probePolygonContest(reply,marker,Math.max(1,before.oc[actor]-before.oc[rival]),after=>
   effectiveControl(after)[marker].controller!==actor,12);
 console.log(JSON.stringify({file:recipe.split('/').at(-1),version,marker,before,ms:performance.now()-started,
   routes:answers.routes,placements:answers.placements,witness:answers.winner?{action:answers.winner.action,
   controller:effectiveControl(answers.winner.state)[marker]}:null,hasOtherLegalLanding:Boolean(answers.viable)}));
}
