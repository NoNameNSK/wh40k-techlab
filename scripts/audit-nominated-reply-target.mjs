import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {command} from '@techlab/protocol';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {UnrecordedMatchRoll,withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,replyEvent,target]=process.argv.slice(2),road=Number(replyEvent);
const all=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided);
const ix=all.findIndex(e=>e.version===road),beforeReply=all[ix].after,actor=3-beforeReply.active;
let end=ix;
while(end>=0&&all[end].after.active!==actor)end--;
const round=all[end].after.round,records=[];
const key=id=>id.split('-').slice(0,2).join('-');
let originals=0,rejected={};
for(const [i,e] of all.entries()){
 if(i<1||i>end||records.length>=5)continue;
 const s=all[i-1].after,b=e.after.pending,p=s.pending;
 if(s.active!==actor||s.round!==round||s.phase!==2||p||e.actor!==actor||b?.type!=='shot'||b.player!==actor||key(b.target)===target)continue;
 const primary=command.shape.action.safeParse({...b,type:'proposeShot'});
 if(!primary.success)continue;
 const check=action=>{
  try{
   const t=withRecordedMatchRandom([],()=>applyAction(s,[],actor,action,[s.layout],s.missions.pack).state,true);
   return t.pending?.type==='shot'&&key(t.pending.target)===key(action.target);
  }catch(err){if(!(err instanceof MatchError||err instanceof UnrecordedMatchRoll))throw err;
   rejected[err.message]=(rejected[err.message]??0)+1;return false;}
 };
 if(!check(primary.data))continue;
 originals++;
 const enemies=s.models.filter(m=>key(m.id)===target&&m.owner!==actor&&m.wounds>0&&m.position);
 for(const model of enemies.slice(0,3)){
  // A multi-weapon declaration that assigns other targets must retain them.
  const action={...primary.data,target:model.id};
  if(!check(action))continue;
  records.push({event:all[i-1].version,observed:e.version,actor,round,actualTarget:key(b.target),nominee:model.unit,
   baseline:primary.data,prioritized:action,label:e.label});
  break;
 }
}
console.log(JSON.stringify({file:file.split('/').slice(-2).join('/'),replyEvent:road,actor,round,target,originals,rejected,records,
  scope:'The same actual weapon package is redirected to a known later challenger. Legal shot declaration only; no promise of damage or scoring.'},null,2));
