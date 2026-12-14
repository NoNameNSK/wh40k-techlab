import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
const [path,...args]=process.argv.slice(2),root=JSON.parse(zstdDecompressSync(readFileSync(path)));
const requested=args.filter(x=>!x.startsWith('--'));
const cutoff=Number(args.find(x=>x.startsWith('--from='))?.slice(7)??root.forkedAt??0);
let events=root.events.filter(e=>!e.voided&&e.version>=cutoff);
if(!events.length)throw Error('No events in the requested window');
if(args.includes('--own-turn-only')){
 const first=events[0].after.active,last=events.findIndex(e=>e.after.active!==first);
 if(last>=0)events=events.slice(0,last);
}
const names=new Map(),unit=id=>typeof id==='string'?id.split('-').slice(0,2).join('-'):'';
for(const m of events[0].after.models??[])names.set(unit(m.id),m.unit);
const listed=new Set(requested);
const records=[];
const wounds=(action,before,after)=>{
 const victim=unit(action.target);
 const old=before.models.filter(m=>unit(m.id)===victim&&m.wounds>0);
 const next=new Map(after.models.filter(m=>unit(m.id)===victim).map(m=>[m.id,m.wounds]));
 return {wounds:old.reduce((sum,m)=>sum+Math.max(0,m.wounds-(next.get(m.id)??0)),0),
   kills:old.filter(m=>(next.get(m.id)??0)===0).length};
};
for(const [i,e] of events.entries()){
 const p=events[i-1]?.after,t=e.after,a=p?.pending,b=t.pending;
 if(b?.type==='shot'&&listed.has(unit(b.attacker))&&
    (a?.type!=='shot'||a.attacker!==b.attacker||a.target!==b.target||a.weapon!==b.weapon)){
  records.push({event:e.version,round:t.round,active:t.active,kind:'proposed',source:unit(b.attacker),
    target:unit(b.target),mode:b.mode??'ranged',label:e.label});
 }
 if(a?.type==='shot'&&listed.has(unit(a.attacker))&&
    (b?.type!=='shot'||a.attacker!==b.attacker||a.target!==b.target||a.weapon!==b.weapon)){
  records.push({event:e.version,round:p.round,active:p.active,kind:'resolved',source:unit(a.attacker),
    target:unit(a.target),mode:a.mode??'ranged',...wounds(a,p,t),label:e.label});
 }
 if(e.label.startsWith('Чардж · ')&&[...listed].some(id=>e.label.startsWith('Чардж · '+names.get(id)+' →'))){
  records.push({event:e.version,round:t.round,active:t.active,kind:'declared charge',label:e.label});
 }
}
console.log(JSON.stringify({source:path.split('/').slice(-2).join('/'),forkedAt:root.forkedAt,analysedFrom:cutoff,analysedThrough:events.at(-1).version,seed:root.seed,
 names:Object.fromEntries(names),records,
 scope:'Damage only to declared victim across a proposal closing; excludes distinct abilities, later triggered damage and other targets.'},null,2));
