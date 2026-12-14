import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync,zstdDecompressSync} from 'node:zlib';
import {candidates,decisionHistory,playerView} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {objectiveControlForState,objectiveMissionActions} from '@techlab/protocol';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {withRecordedMatchRandom,UnrecordedMatchRoll} from '../apps/server/match-random.ts';

const [file]=process.argv.slice(2);
const buf=readFileSync(file);
const events=JSON.parse((file.endsWith('.zst')?zstdDecompressSync:gunzipSync)(buf)).events.filter(e=>!e.voided);
const keyOf=id=>id.split('-').slice(0,2).join('-');
const isShot=d=>d.action.type==='proposeShot'||d.action.type==='selectShootingUnit';
const printable=d=>d&&({action:d.action,reason:d.reason});
const check=(s,seat,action)=>{
  if(!action) return null;
  try{
    withRecordedMatchRandom([],()=>applyAction(s,[],seat,action,[s.layout],s.missions.pack),true);
    return 'accepted';
  } catch(e) {
    if(e instanceof UnrecordedMatchRoll) return 'requires-randomness';
    if(e instanceof MatchError) return e.message;
    throw e;
  }
};
const rows=[];
let phaseStates=0, competing=0;
for(const [i,e] of events.entries()){
  const s=e.after, seat=s.active;
  if(s.preBattle||s.phase!==2||s.pending||!s.layout||s.missions?.players?.[seat]?.primary!=='Vital Link')continue;
  phaseStates++;
  const raw=objectiveMissionActions(s,seat);
  const markers=[...new Set(raw.map(a=>a.objective))].filter(objective=>raw.filter(a=>a.objective===objective).length>1);
  if(!markers.length)continue;
  competing++;
  const timeline=events.slice(0,i+1);
  const opening=timeline.find(t=>t.after.round===s.round&&t.after.active===seat&&t.after.phase===0&&!t.after.preBattle)?.after??s;
  const frame={state:playerView(s,seat),actor:seat,turnStart:playerView(opening,seat),layouts:[s.layout],missions:s.missions.pack,
    automaticMissionScoring:true, profile:'territory',...decisionHistory(timeline,s,seat)};
  const [base,opportunity,contribution]=[{}, {missionActorOpportunity:true}, {missionActorContribution:true}].map(flags=>
    candidates({...frame,tacticalPolicy:{...activeTacticalPolicy,...flags}}));
  const order=options=>options.find(d=>d.action.type==='beginObjectiveMissionAction');
  const act=order(base), alt=order(opportunity), scoringActor=order(contribution);
  const control=objectiveControlForState(s);
  const shotFor=unit=>base.find(d=>isShot(d)&&keyOf(d.action.attacker??d.action.id)===unit);
  rows.push({
    event:e.version, round:s.round,seat,phaseOpening:Boolean(s.phaseOpening), markers, eligible:raw,
    first:printable(base[0]), alternateFirst:printable(opportunity[0]),
    candidate:printable(act), alternate:printable(alt),
    contributor:printable(scoringActor), contributorFirst:printable(contribution[0]),
    controls:markers.map(index=>({index,...control[index]})),
    validity:[check(s,seat,act?.action),check(s,seat,alt?.action),check(s,seat,scoringActor?.action)],
    liveShots:[...new Set(raw.filter(a=>markers.includes(a.objective)).map(a=>a.unit))].flatMap(unit=>{
      const shot=shotFor(unit);
      return shot?[{unit,...printable(shot),reducer:check(s,seat,shot.action)}]:[];
    }),
    observed:events.slice(i+1).filter(t=>t.after.round===s.round&&t.after.active===seat&&t.after.phase===2)
      .flatMap(t=>t.label?.match(/Maintain Control|Стрельба|стреляет|Объяв.*атак/i)?[{v:t.version,label:t.label}]:[]).slice(0,20),
  });
}
console.log(JSON.stringify({file:file.split('/').at(-1),hash:createHash('sha256').update(buf).digest('hex'),factions:events.at(-1).after.armyFactions,phaseStates,competing,rows},null,2));
