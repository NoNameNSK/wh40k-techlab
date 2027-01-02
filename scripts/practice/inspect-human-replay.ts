/** Inspect an explicitly supplied replay archive without touching a database.
 * Format 1 contains public frames, not full exact command/entropy tape.
 * The caller's declaration of human participants is not independent evidence.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import { event, snapshot, primaryPair, totalPoints, type Snapshot, type MatchEvent } from '@techlab/protocol';
import { spectatorFrame, publicStep } from '../../apps/server/replay-view.ts';
import { parseArgs } from 'node:util';
const {values}=parseArgs({options:{file:{type:'string'},out:{type:'string'},kind:{type:'string',default:'unverified'} }});
if(!values.file||!values.out||!['unverified','scripted-control','owner-declared-human'].includes(values.kind!))throw Error('Use --file REPLAY.json[.gz] --out NEW_PUBLIC.json --kind unverified|scripted-control|owner-declared-human');
const bytes=await readFile(values.file);
const max=256*1024*1024;
if(bytes.length>max)throw Error('Archive exceeds 256 MiB');
const raw=values.file.endsWith('.gz')?gunzipSync(bytes,{maxOutputLength:max}):bytes;
if(raw.length>max)throw Error('Archive exceeds 256 MiB uncompressed');
const input=JSON.parse(raw.toString('utf8'));
if(input.format!==1||!Array.isArray(input.events)||!input.events.length)throw Error('Unsupported replay journal');
const digest=(x:Buffer|string)=>createHash('sha256').update(x).digest('hex');
const initial=spectatorFrame(snapshot.parse(input.initial));
let previous=0;let final:Snapshot=initial;const actors=new Set<number>();
const sealedKeys=new Set(['privateChoices','privateDispositions','privateFormations','privateFormationSplits','rosterSources','botRosterSource','futureDice','randomTape','authToken','accessToken','password','sessionToken']);
const leaks=(node:unknown,path='') :string[]=>{
 if(!node||typeof node!=='object')return [];
 return Object.entries(node).flatMap(([k,v])=>{
  const next=path+'.'+k;
  const nonempty=v!==null&&v!==undefined&&v!==''&&(!Array.isArray(v)||v.length>0)&&(!(v&&typeof v==='object')||Object.keys(v).length>0);
  const attackHidden=path.endsWith('.attackRollWindow')&&['trace','choices','approval','taxChoices'].includes(k);
  const taxResume=path.endsWith('.stratagemTaxWindow')&&k==='resume';
  return [...(nonempty&&(sealedKeys.has(k)||attackHidden||taxResume)?[next]:[]),...leaks(v,next)];
 });
};
const events:MatchEvent[]=input.events.map((r:unknown,i:number)=>{
 const item=event.parse(r);
 if(item.version<=previous)throw Error('Non-increasing replay version at '+i);
 previous=item.version;actors.add(item.actor);const step=publicStep(item);
 final=spectatorFrame(item.after);
 return {version:step.version,actor:step.actor,voided:step.voided,label:step.label,after:final};
});
const safe={format:1,initial,events} as const;
const found=leaks(safe);if(found.length)throw Error('Secret-bearing fields survived sanitization: '+found.slice(0,8).join(', '));
const factions=[final.armyFactions?.[1],final.armyFactions?.[2]];
const detachment=[final.rosterDetachments?.[1],final.rosterDetachments?.[2]];
const mission=primaryPair(final.missions);
const rosters=[final.armies?.[1],final.armies?.[2]];
const rosterUnitCounts=rosters.map(r=>r?.length??0);
const rosterModelCounts=rosters.map(r=>r?.reduce((n,g)=>n+g.models.reduce((m,x)=>m+x.count,0),0)??0);
const armageddonLayouts=JSON.parse(await readFile(new URL('../../data/armageddon-layout-v1.4.json',import.meta.url),'utf8')) as {id:string}[];
const knownArmageddon=!!final.layout?.id&&armageddonLayouts.some(l=>l.id===final.layout!.id);
if(!final.finished||actors.size!==2||!actors.has(1)||!actors.has(2)||!factions.every(Boolean)||!detachment.every(x=>x?.length)||
 !rosterUnitCounts.every(n=>n>0)||!rosterModelCounts.every(n=>n>0)||!knownArmageddon||mission?.length!==2||!mission.every(Boolean))
 throw Error('Replay must have two complete rosters, both players, finished game, known factions, detachments, current Armageddon layout and both missions');
const publicText=JSON.stringify(safe)+'\n';
await writeFile(values.out,publicText,{flag:'wx'});
const report={version:'practice-public-replay-inspection-v1',sourceSha256:digest(bytes),publicSha256:digest(publicText),kind:values.kind,
 humanParticipantsIndependentlyVerified:false,finished:true,events:events.length,actors:[...actors].sort(),
 factions,detachment,rosterUnitCounts,rosterModelCounts,mission,layout:final.layout.id,knownArmageddon,finalRound:final.round,finalScore:[totalPoints(final.scores?.[1]),totalPoints(final.scores?.[2])],
 secretFieldsFound:0,exactCommandReplayPossible:false,limitation:'public snapshot journal; no full command payload/random tape; human provenance must be established independently'};
await writeFile(values.out+'.report.json',JSON.stringify(report,null,2)+'\n',{flag:'wx'});
console.log(JSON.stringify(report,null,2));
