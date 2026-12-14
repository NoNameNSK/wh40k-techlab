import {readFileSync} from 'node:fs';
import {gunzipSync,zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {objectiveMissionActions} from '@techlab/protocol';
const [path,seat='1']=process.argv.slice(2);const actor=Number(seat);
const events=JSON.parse((path.endsWith('.zst')?zstdDecompressSync:gunzipSync)(readFileSync(path))).events.filter(e=>!e.voided);
const rows=[];let last='',previous;
for(const e of events) {
 const s=e.after;if(s.preBattle||!s.firstPlayer||!s.missions?.players?.[actor]||!s.layout){previous=s;continue;}
 const tags=(s.missionObjectiveTokens??[]).filter(token=>token.owner===actor);
 const sites=effectiveControl(s);
 const index=s.layout.objectives.findIndex(o=>o.name.startsWith('Центральная'));
 const status=index<0?undefined:sites[index];
 const key=JSON.stringify([s.round,s.active,s.phase,s.scores?.[actor]?.primary,status?.controller,tags]);
 if(key===last)continue;
 last=key;
 const eligibility=s.active===actor&&s.phase===2&&!s.pending?objectiveMissionActions(s,actor).map(a=>[a.unit,a.objective,a.action]):undefined;
 rows.push({version:e.version,round:s.round,active:s.active,phase:s.phase,owner:status?.controller,
  oc:status?.oc,holders:[...new Set(status?.contributing.map(id=>id.split('-').slice(0,2).join('-')))],
  primary:s.scores?.[actor]?.primary??0,
  delta:(s.scores?.[actor]?.primary??0)-(previous?.scores?.[actor]?.primary??0),
  tag:tags.map(t=>[t.kind,t.objective]),eligible:eligibility,label:e.label});
 previous=s;
}
console.log(JSON.stringify(rows,null,2));
