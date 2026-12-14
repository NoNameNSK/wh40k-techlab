import { readFileSync } from 'node:fs';
import { gunzipSync, zstdDecompressSync } from 'node:zlib';
import { arrivalBlocksMovement, distanceToObjective, inMeleeRange, modelInObjectiveRange, movementPhaseKey, objectiveAreas } from '@techlab/protocol';
import { effectiveControl } from '../apps/server/ai-policy.ts';

const [file, side] = process.argv.slice(2);
const events=JSON.parse((file.endsWith('.zst')?zstdDecompressSync:gunzipSync)(readFileSync(file))).events;
const result=[];
const seen=new Set();
for(const e of events){
 const s=e.after;
 if(e.voided||!s.firstPlayer||s.preBattle||s.phase!==1||s.pending||s.round<2||s.round>5||
    !s.layout||side&&s.active!==Number(side)||!s.models)continue;
 const active=s.active,rival=active===1?2:1,phase=movementPhaseKey(s);
 const alive=s.models.filter(m=>m.wounds>0&&m.position);
 const enemy=alive.filter(m=>m.owner===rival);
 const units=new Map;
 for(const model of alive.filter(m=>m.owner===active)){
   const key=model.id.split('-').slice(0,2).join('-');if(!units.has(key))units.set(key,[]);units.get(key).push(model);
 }
 const control=effectiveControl(s);
 for(const [index,goal] of s.layout.objectives.entries()){
  if(control[index]?.controller===active||!objectiveAreas(goal).length||s.objectiveState?.[index]?.override)continue;
  for(const [key,g] of units){
   const m=g[0];
   if(g.length!==1||m.battleShocked||m.oc<=0||inMeleeRange(m,enemy)||m.movementUsed?.phase===phase||arrivalBlocksMovement(s,key))continue;
   if(modelInObjectiveRange(m,goal)||m.oc+control[index].oc[active]<=control[index].oc[rival])continue;
   const distance=distanceToObjective(m,goal);
   if(distance>.75)continue;
   const id=[active,s.round,index,key].join(':');
   if(seen.has(id))continue;
   seen.add(id);
   result.push({event:e.version,actor:active,round:s.round,marker:index,name:goal.name,unit:key,mover:m.unit,
     physicalGap:distance,control:control[index].oc,primary:s.missions?.players?.[active]?.primary});
  }
 }
}
console.log(JSON.stringify(result,null,2));
