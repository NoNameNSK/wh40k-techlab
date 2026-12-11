// Recompute compact evidence from completed fixtures, without editing the league.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {join} from 'node:path';
const dir=process.argv[2];
if(!dir)throw Error('strategy100-report.mjs <league directory>');
const read=(f)=>JSON.parse(readFileSync(join(dir,f)));
const man=read('frozen-manifest.json');
const stats=read('summary.json');
if(!stats.complete||stats.verified!==100||stats.mirroredPairs?.complete!==50||stats.failures?.length||man.schedule.length!==50)
  throw Error('Cannot write a completed report for an incomplete league');
const label=(pair,leg)=>'p'+String(pair).padStart(2,'0')+'-leg'+leg;
const rows=[];
for(const pair of man.schedule){
 for(const i of [0,1]){
  const run=label(pair.pair,i+1), stem='games/'+run+'/'+pair.gameNumbers[i], x=read(stem+'-result.json');
  if(x.error||!x.finished||x.round!==5||x.seed!==pair.seed||x.layout!==pair.layout||
    x.rulesFingerprint!==man.rulesFingerprint||x.candidateSeat!==pair.candidateSeats[i]||
    x.candidatePolicyFingerprint===x.baselinePolicyFingerprint) throw Error('Bad result: '+run);
  const score=[x.score[x.candidateSeat-1],x.score[2-x.candidateSeat]];
  const {movementSamplesMs,...safe}=x;
  rows.push({...safe,label:run,pair:pair.pair,leg:i+1,score,delta:score[0]-score[1],
    family:pair.armies.join(' / '),replaySha256:createHash('sha256').update(readFileSync(join(dir,stem+'-replay.json.gz'))).digest('hex')});
 }
}
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length;
const members=rows.map(x=>x.delta);
const pairs=man.schedule.map(p=>{
 const [a,b]=rows.filter(x=>x.pair===p.pair);
 if(a.candidateSeat===b.candidateSeat||a.firstPlayer!==b.firstPlayer||
    a.candidateRoster!==b.baselineRoster||a.baselineRoster!==b.candidateRoster||
    a.configuration.layoutSha256!==b.configuration.layoutSha256) throw Error('Not mirrored: '+p.pair);
 return {id:p.pair,layout:p.layout,family:a.family,deltas:[a.delta,b.delta],mean:mean([a.delta,b.delta])};
});
const group=(key)=>[...Map.groupBy(pairs,x=>x[key])].map(([name,group])=>({name,pairs:group.length,
  meanVP:mean(group.map(x=>x.mean)),positive:group.filter(x=>x.mean>0).length}));
const avg=mean(members);
const counts=a=>({wins:a.filter(x=>x>0).length,draws:a.filter(x=>x===0).length,losses:a.filter(x=>x<0).length});
const raw=counts(members), paired=counts(pairs.map(x=>x.mean));
const subtotal=rows.reduce((out,r)=>{for(const [k,v] of Object.entries(r.strategyTelemetry??{}))out[k]=(out[k]??0)+v;return out;},{});
const families=group('family');
console.log(JSON.stringify({meanVP:avg,raw,paired,families,layouts:group('layout').sort((a,b)=>a.meanVP-b.meanVP),
  exactTwoSidedSignP:stats.mirroredPairs.exactTwoSidedSignP,telemetry:subtotal,
  worst:[...pairs].sort((a,b)=>a.mean-b.mean).slice(0,5),
  gateScore:paired.wins>=30&&avg>=1&&families.every(x=>x.meanVP>=0),
  pairs,rows},null,2));
