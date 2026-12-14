import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {applyAction} from '../apps/server/match.ts';
import {awardMissionsAtTransition} from '../apps/server/mission-scoring.ts';
import {withMissionScoring} from '../apps/server/mission-scoring-hook.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [path,at,modelId]=process.argv.slice(2);
const events=JSON.parse(zstdDecompressSync(readFileSync(path))).events.filter(row=>!row.voided);
const idx=events.findIndex(row=>row.version===Number(at));
const before=events[idx]?.after, observed=events[idx+1]?.after;
const actor=before?.active;
const revive=observed?.models?.find(model=>model.id===modelId);
if(before?.phase!==0||!before.reanimation?.commandEnd||!revive?.position)throw Error('Need the known final Command reanimation choice');
const history=events.slice(0,idx+1);
const opening=history.find(row=>row.after.active===actor&&row.after.round===before.round&&row.after.phase===0)?.after;
const receipt=[];
const action={type:'resolveReanimation',unit:before.reanimation.queue[0].unit,target:modelId,position:revive.position};
const out=withRecordedMatchRandom([],()=>withMissionScoring((state,timing)=>{
  const rows=awardMissionsAtTransition(state,timing,history,opening);
  receipt.push(...rows.map(row=>({timing,...row})));
  return rows.map(row=>'Авто VP · '+row.source+' · +'+row.delta);
},()=>applyAction(before,history,actor,action,[before.layout],before.missions.pack)),true);
console.log(JSON.stringify({event:Number(at),actor,action,before:before.scores[actor].primary,recorded:observed.scores[actor].primary,
  now:out.state.scores[actor].primary,phase:out.state.phase,reanimationRemaining:Boolean(out.state.reanimation),receipt,label:out.label},null,2));
