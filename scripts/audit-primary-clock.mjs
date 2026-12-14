import {readFileSync} from 'node:fs';
import {gunzipSync,zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {objectiveControlForState} from '@techlab/protocol';

const [path,seat='1',floor]=process.argv.slice(2),actor=Number(seat);
const root=JSON.parse((path.endsWith('.zst')?zstdDecompressSync:gunzipSync)(readFileSync(path)));
const from=Number(floor??root.forkedAt??0);
const events=root.events.filter(event=>!event.voided);
const snapshots=[];
const ownPrimary=s=>s.scores?.[actor]?.primary??0;
function view(e){
  const s=e.after,raw=objectiveControlForState(s);
  return {version:e.version,round:s.round,active:s.active,phase:s.phase,primary:ownPrimary(s),
    markers:effectiveControl(s).map((goal,index)=>({index,owner:goal.controller,raw:raw[index]?.controller,
      oc:goal.oc,units:[...new Set(goal.contributing.map(id=>id.split('-').slice(0,2).join('-')))]})),
    label:e.label};
}
let commandOpening=undefined;
for(const [i,e] of events.entries()){
  const s=e.after,p=events[i-1];
  if(e.version<from||s.preBattle||!s.firstPlayer||!p)continue;
  if(s.active===actor&&s.phase===0&&(p.after.active!==actor||p.after.round!==s.round||!commandOpening))commandOpening=e;
  const delta=ownPrimary(s)-ownPrimary(p.after);
  if(delta===0)continue;
  const commandPath=commandOpening&&s.round===commandOpening.after.round?
    events.filter(row=>row.version>=commandOpening.version&&row.version<=e.version&&row.after.active===actor&&row.after.phase===0)
      .map(row=>[row.version,row.label]):[];
  snapshots.push({delta,prior:view(p),scored:view(e),commandOpening:commandOpening?.after.round===s.round?view(commandOpening):null,commandPath});
}
console.log(JSON.stringify({path:path.split('/').at(-1),actor,from,seed:root.seed,forkedAt:root.forkedAt,snapshots},null,2));
