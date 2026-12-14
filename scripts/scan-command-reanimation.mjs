import {readFileSync} from 'node:fs';
import {gunzipSync,zstdDecompressSync} from 'node:zlib';
import {awardMissionsAtTransition} from '../apps/server/mission-scoring.ts';
import {effectiveControl} from '../apps/server/ai-policy.ts';
for(const path of process.argv.slice(2)){
 const decode=path.endsWith('.zst')?zstdDecompressSync:gunzipSync;
 const all=JSON.parse(decode(readFileSync(path))).events.filter(e=>!e.voided);
 const cases=[];
 for(let i=1;i<all.length;i++){
  const last=all[i-1], next=all[i], before=last.after, after=next.after;
  if(before.phase!==0||after.phase!==1||before.active!==after.active||!before.reanimation?.commandEnd||after.reanimation)continue;
  const seat=after.active;
  const prefix=all.slice(0,i);
  const opening=prefix.find(row=>row.after.round===before.round&&row.after.active===seat&&row.after.phase===0&&!row.after.preBattle)?.after;
  const gain=(after.scores?.[seat]?.primary??0)-(before.scores?.[seat]?.primary??0);
  const probe={...structuredClone(after),phase:0,scores:structuredClone(before.scores),scoringByRound:structuredClone(before.scoringByRound)};
  const scored=awardMissionsAtTransition(probe,'command',prefix,opening).filter(row=>row.player===seat&&row.category==='primary');
  const revived=after.models?.filter(m=>m.wounds>0&&before.models?.some(old=>old.id===m.id&&old.wounds<=0)).map(m=>({id:m.id,position:m.position}));
  cases.push({event:last.version,completed:next.version,round:after.round,seat,mission:after.missions?.players?.[seat]?.primary,observed:gain,expectedOnExit:scored.reduce((n,row)=>n+row.delta,0),held:effectiveControl(after).flatMap((goal,index)=>goal.controller===seat?[index]:[]),queuedUnit:before.reanimation.queue[0]?.unit,revived,label:next.label});
 }
 console.log(JSON.stringify({source:path.split('/').slice(-2).join('/'),events:all.length,factions:all.at(-1).after.armyFactions,cases}));
}
