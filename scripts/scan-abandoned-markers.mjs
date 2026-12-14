import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';

const unitOf=id=>id.split('-').slice(0,2).join('-');
for(const path of process.argv.slice(2)){
 const events=JSON.parse(zstdDecompressSync(readFileSync(path))).events.filter(row=>!row.voided);
 const findings=[];
 for(let i=1;i<events.length;i++){
  const left=events[i-1],right=events[i],s=left.after,t=right.after,actor=s.active;
  if(s.preBattle||!s.firstPlayer||s.pending||t.pending||t.active!==actor||right.actor!==actor||
    t.phase!==1||s.phase!==1||!/^Перемещ[её]н отряд/.test(right.label)||s.round!==t.round)continue;
  const initial=effectiveControl(s),next=effectiveControl(t),moved=new Map();
  const before=new Map(s.models?.map(m=>[m.id,m])??[]);
  for(const m of t.models??[]){
   const old=before.get(m.id);
   if(m.owner!==actor||m.wounds<=0||!m.position||!old?.position||JSON.stringify(old.position)===JSON.stringify(m.position))continue;
   const id=unitOf(m.id);
   if(!moved.has(id))moved.set(id,[]);
   moved.get(id).push({id:m.id,position:m.position,angle:m.angle,unit:m.unit});
  }
  if(moved.size!==1)continue;
  const [id,members]=moved.entries().next().value;
  for(const [j,goal] of initial.entries()){
   const supports=goal.contributing.filter(model=>model.startsWith(actor+'-'));
   if(goal.controller!==actor||next[j]?.controller===actor||!supports.length||!supports.every(model=>unitOf(model)===id))continue;
   const away=events.findIndex((row,k)=>k>i&&row.after.active!==actor);
   const back=away<0?-1:events.findIndex((row,k)=>k>away&&row.after.active===actor);
   const scoring=back<0?undefined:events.slice(back).find(row=>row.after.active!==actor||row.after.phase>=1);
   findings.push({event:left.version,accepted:right.version,r:s.round,actor,marker:j,mission:s.missions?.players?.[actor]?.primary,unit:members[0].unit,members,
    goneTo:next[j]?.controller,afterOwnTurn:away<0?null:effectiveControl(events[away].after)[j]?.controller,
    afterReply:back<0?null:effectiveControl(events[back].after)[j]?.controller,
    afterNextCommand:scoring?.after.active===actor?effectiveControl(scoring.after)[j]?.controller:null,label:right.label});
  }
 }
 console.log(JSON.stringify({file:path.split('/').slice(-2).join('/'),factions:events.at(-1).after.armyFactions,findings}));
}
