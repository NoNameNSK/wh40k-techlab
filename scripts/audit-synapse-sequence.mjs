import { readFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { baseDistance, chargeTargetUnits, hasSynapseKeyword, unitInSynapseRange, boardModelProfile } from '@techlab/protocol';
import { effectiveControl } from '../apps/server/ai-policy.ts';

const unit=id=>typeof id==='string'?id.split('-').slice(0,2).join('-'):'';
const fields=(s,actor)=> (s.models??[]).filter(m=>m.owner===actor&&m.position&&m.wounds>0);
function detail(s,actor,id){
  const models=fields(s,actor);
  const victims=models.filter(m=>unit(m.id)===id);
  const near=models.filter(m=>hasSynapseKeyword(s,m)).map(m=>({
    id:unit(m.id),name:m.unit,distance:victims.length?Math.min(...victims.map(v=>baseDistance(m,v))):null,
  })).filter(m=>m.distance!==null).sort((a,b)=>a.distance-b.distance);
  const sources=near.filter((m,k)=>near.findIndex(x=>x.id===m.id)===k).slice(0,3);
  return { alive:victims.length, name:victims[0]?.unit, inRange:unitInSynapseRange(s,actor,id),sources };
}
const idKey=p=>p?.type==='shot'?[p.attacker,p.target,p.weapon,p.mode].join(':'):null;
const result=[];
for (const path of process.argv.slice(2)){
 const r=JSON.parse(zstdDecompressSync(readFileSync(path)));
 const file=path.split('/').slice(-2).join('/');
 const es=r.events.filter(e=>!e.voided);
 for(const [i,e] of es.entries()){
  if(i===0)continue;
  const old=es[i-1].after,s=e.after,actor=old.active;
  if(!String(old.armyFactions?.[actor]).toLowerCase().includes('tyranid'))continue;
  const step=old.phase;
  // Samples are restricted to actual own-turn fight or successful Charge events.
  const rows=[];
  if(step===3){
   for(const [id,c] of Object.entries(s.charges??{})) {
    if(id.startsWith(actor+'-')&&c.successful&&!c.countercharge&&
        !(old.charges?.[id]?.successful&&old.charges[id].phase===c.phase)) rows.push({type:'charge-landed',id,targets:chargeTargetUnits(c)});
   }
  }
  const attack=s.pending;
  if(step===4&&attack?.type==='shot'&&attack.mode==='melee'&&attack.attacker.startsWith(actor+'-')&&idKey(attack)!==idKey(old.pending)){
    const source=fields(s,actor).find(m=>m.id===attack.attacker);
    const victim=(s.models??[]).find(m=>m.id===attack.target);
    const weapon=source&&boardModelProfile(s,source)?.weapons?.[attack.weapon];
    rows.push({type:'melee-proposal',id:unit(attack.attacker),targets:[unit(attack.target)],
      weapon:weapon?.name,weaponStrength:weapon?.strength,targetToughness:victim&&boardModelProfile(s,victim)?.toughness});
  }
  for(const row of rows){
    const ownStart=es.findIndex(q=>q.after.active===actor&&q.after.round===old.round&&q.after.phase===1&&!q.after.pending);
    if(ownStart<0||ownStart>=i)continue;
    const fightTurn=es.slice(ownStart,i+1);
    let prev;
    const toggles=[];
    for(const frame of fightTurn){
      const d=detail(frame.after,actor,row.id);
      const changed=d.inRange!==prev?.inRange;
      if(changed)toggles.push({version:frame.version,step:frame.after.phase,d,label:frame.label});
      prev=d;
    }
    const afterMove=fightTurn.find(q=>q.after.active===actor&&q.after.phase>=2);
    const before=detail(old,actor,row.id);
    const held=effectiveControl(old).map(m=>m.controller);
    result.push({file,actor,round:old.round,event:e.version,label:e.label,...row,
      start:detail(es[ownStart].after,actor,row.id),movementEnd:afterMove?detail(afterMove.after,actor,row.id):null,
      before,after:detail(s,actor,row.id),toggles,held,scope:'Exact reducer Synapse eligibility at actual move/attack events. No inferred successful attack or damage.'});
  }
 }
}
console.log(JSON.stringify(result,null,2));
