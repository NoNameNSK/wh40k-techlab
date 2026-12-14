import {readFileSync} from 'node:fs'; import {zstdDecompressSync} from 'node:zlib';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {executionRosterKey} from '../apps/server/ai-roster-plan.ts';
const unit=id=>id.split('-').slice(0,2).join('-');
const [path,round='4', side='1'] = process.argv.slice(2); const actor=Number(side);
const events=JSON.parse(zstdDecompressSync(readFileSync(path))).events;
let previous='',key='',groupKey='',before;
for (const e of events) {
 const s=e.after;
 if(e.voided || s.round<Number(round) || s.preBattle) {before=s; continue;}
 if(s.round>Number(round)) break;
 const board=effectiveControl(s);
 const detail=board.map(x=>[x.controller,x.oc[1],x.oc[2],Object.fromEntries([...new Set(x.contributing.map(unit))].map(id=>[id,s.models.find(m=>unit(m.id)===id)?.unit??id]))]);
 const str=JSON.stringify(detail); const next=executionRosterKey(s,actor); const nextGroup=executionRosterKey(s,actor,true);
 if(str!==previous || s.active!==before?.active) console.log(JSON.stringify({version:e.version,round:s.round,active:s.active,phase:s.phase,label:e.label,detail,keyChanged:key!==next,groupKeyChanged:groupKey!==nextGroup}));
 key=next;groupKey=nextGroup;previous=str;before=s;
}
