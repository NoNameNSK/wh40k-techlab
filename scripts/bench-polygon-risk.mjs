import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {decisionHistory,effectiveControl,movementHoldRisk,movementPrimaryForecast} from '../apps/server/ai-policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [base]=process.argv.slice(2);
const replay=file=>JSON.parse(zstdDecompressSync(readFileSync(base+'/'+file))).events.filter(e=>!e.voided);
const specs=[
 {file:'calibration/necron-83173-r3/01-replay.json.zst',at:180,marker:2,recipe:'input/necron-r3-centre-backfill.json'},
 {file:'calibration/blood-angels-orks-b10/06-replay.json.zst',at:268,marker:2,rivalActive:true},
 {file:'input/custodes-base.json.zst',at:186,marker:3,rivalActive:true},
];
const rows=[];
for(const spec of specs){
 const history=replay(spec.file).filter(e=>e.version<=spec.at),s=history.at(-1).after;
 const actor=spec.rivalActive?3-s.active:s.active;
 const round=spec.rivalActive?s.round-Number(s.firstPlayer===s.active):s.round;
 let stop={...s,active:actor,round};
 if(spec.recipe){
   const p=JSON.parse(readFileSync(base+'/'+spec.recipe)).primaryReference.all;
   stop=withRecordedMatchRandom([],()=>[p.decision.action,...(p.follow??[])].reduce((last,action)=>applyAction(last,[],actor,action,[s.layout],s.missions.pack).state,stop),true);
 }
 const opening=history.find(e=>e.after.active===actor&&e.after.round===round&&e.after.phase===0)?.after??stop;
 const f={state:{...s,active:actor,round},actor,turnStart:opening,layouts:[s.layout],missions:s.missions.pack,
   automaticMissionScoring:true,profile:'territory',...decisionHistory(history,s,actor)};
 const control=effectiveControl(stop),intact=movementPrimaryForecast(f,stop).hold;
 const run=on=>{const t=performance.now(),risk=movementHoldRisk(f,stop,control,[spec.marker],intact,on);return {risk,ms:performance.now()-t};};
 run(false);run(true);
 const baseRuns=[],fullRuns=[];
 for(let i=0;i<6;i++){
  if(i%2){fullRuns.push(run(true));baseRuns.push(run(false));}
  else{baseRuns.push(run(false));fullRuns.push(run(true));}
 }
 const median=a=>{const t=a.map(x=>x.ms).sort((a,b)=>a-b);return (t[2]+t[3])/2;};
 rows.push({...spec,actor,intact,baseRuns,fullRuns,medianBaseMs:median(baseRuns),medianWithBoundedProbeMs:median(fullRuns)});
}
console.log(JSON.stringify({scope:'Same warmed exact snapshot. One focused objective per call; overlapping machine work may affect wall time; not production latency.',rows},null,2));
