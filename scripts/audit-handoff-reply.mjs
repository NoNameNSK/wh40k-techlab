import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';

const [path,rawMarker,...explicit]=process.argv.slice(2), marker=Number(rawMarker);
const unit=id=>id.split('-').slice(0,2).join('-');
const root=JSON.parse(zstdDecompressSync(readFileSync(path)));
const events=root.events.filter(e=>!e.voided&&e.version>=root.forkedAt);
const actors=new Set(explicit);
const data=events.map(e=>{
 const s=e.after,g=effectiveControl(s)[marker];
 for(const id of g.contributing)actors.add(unit(id));
 return {v:e.version,active:s.active,r:s.round,p:s.phase,who:e.actor,scores:s.scores,owner:g.controller,oc:g.oc,
   holders:[...new Set(g.contributing.map(unit))],label:e.label,models:s.models};
});
const simpl=m=>[m.id,m.unit,m.position,m.wounds,m.battleShocked??false];
const changes=[], scoreKey=(prev,now,side)=> (now?.[side]?.primary??0)-(prev?.[side]?.primary??0);
for(const [i,d] of data.entries()){
 const p=data[i-1], past=new Map(p?.models?.filter(m=>actors.has(unit(m.id))).map(m=>[m.id,m])??[]);
 const moved=d.models.filter(m=>actors.has(unit(m.id))).flatMap(m=>{
   const old=past.get(m.id);
   if((old?.wounds??0)<=0&&m.wounds<=0)return [];
   const now=simpl(m), pre=old&&simpl(old);
   return JSON.stringify(pre)===JSON.stringify(now)?[]:[{pre,now}];
 });
 const delta=p?[scoreKey(p.scores,d.scores,1),scoreKey(p.scores,d.scores,2)]:[0,0];
 if(!p||p.owner!==d.owner||JSON.stringify(p.oc)!==JSON.stringify(d.oc)||moved.length||delta.some(Boolean)){
  const {models,...row}=d;
  changes.push({...row,moved,primaryDelta:delta});
 }
}
console.log(JSON.stringify({file:path.split('/').at(-1),seed:root.seed,forkedAt:root.forkedAt,marker,
  actors:[...actors],changes},null,2));
