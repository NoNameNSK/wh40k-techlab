import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {commandBattleShockTests} from '@techlab/protocol';
import {effectiveControl} from '../apps/server/ai-policy.ts';

const [file]=process.argv.slice(2);
const root=JSON.parse(zstdDecompressSync(readFileSync(file)));
const events=root.events.filter(e=>!e.voided);
const got=new Set(),rows=[];
for(const [i,e] of events.entries()){
  const s=e.after,actor=s.active;
  if(!s.firstPlayer||s.preBattle||s.phase!==0||s.pending)continue;
  const key=s.round+':'+actor;
  if(got.has(key))continue;
  got.add(key);
  const tests=commandBattleShockTests(s,actor);
  if(!tests.length)continue;
  const exiting=events.slice(i+1).find(row=>row.after.active!==actor||row.after.round!==s.round||row.after.phase!==0);
  if(!exiting||exiting.after.active!==actor||exiting.after.round!==s.round)continue;
  const before=effectiveControl(s),after=effectiveControl(exiting.after);
  const own=sites=>sites.flatMap((g,i)=>g.controller===actor?[i]:[]);
  const gains=after.flatMap((g,i)=>g.controller===actor&&before[i]?.controller!==actor?[i]:[]);
  const losses=before.flatMap((g,i)=>g.controller===actor&&after[i]?.controller!==actor?[i]:[]);
  rows.push({actor,round:s.round,event:e.version,exit:exiting.version,tests:tests.map(t=>({unit:t.unit,
    name:t.members[0].unit,shocked:t.members.some(m=>m.battleShocked),dice:t.dice,leadership:t.leadership})),
    ownOpening:own(before),ownExit:own(after), gained:gains,lost:losses,
    primaryDelta:(exiting.after.scores?.[actor]?.primary??0)-(s.scores?.[actor]?.primary??0),
    recorded:events.slice(i).filter(row=>row.version<=exiting.version&&/Battle-shock|Авто VP/.test(row.label)).map(row=>[row.version,row.label])});
}
console.log(JSON.stringify({factions:events.at(-1).after.armyFactions,layout:events.at(-1).after.layout.id,rows},null,2));
