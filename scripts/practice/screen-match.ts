import {flankProposal,routeDecision} from './flank-proposal.ts';
import {mkdir,writeFile} from 'node:fs/promises';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {legalActions} from '../../apps/server/practice/candidates.ts';
import {replayTape} from '../../apps/server/practice/simulator.ts';
import {screenProposal} from './screen-proposal.ts';
import {objectiveControlForState,type Seat,type Snapshot} from '@techlab/protocol';

const [variant,seedText,side,page]=process.argv.slice(2);
const seed=Number(seedText),seat=Number(side) as Seat;
if (!['v1','base','v2','v3','v4','v5'].includes(variant)||![1,2].includes(seat)||!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)
  throw Error('Expected variant, uint32 seed, candidate seat (1 or 2)');
const scenario=await loadPracticeScenario();
if(page){
  const layout=scenario.layouts.find(l=>l.id.endsWith('-p'+page));
  if(!layout)throw Error('Unknown board');
  scenario.config.layouts=scenario.layouts=[layout];
}
const out='.practice-artifacts/screens';
await mkdir(out,{recursive:true});
const name=[variant,seed,seat,...(page?['p'+page]:[])].join('-');
const moves:{changed:boolean;version:number;[key:string]:unknown}[]=[];
const policy={clock:()=>0,maxSimulations:256,budgetMs:2000};
const control=(s:Snapshot)=>objectiveControlForState(s).map(o=>o.controller);
const result=await runPracticeGame(scenario,{seed,policies:{1:policy,2:policy},maxGameMs:900000,maxCommands:2000,
  onDecision(sim,actor,d){
    if(sim.version%100===0)console.log(name,sim.version,d.action.type);
    if(actor!==seat||d.action.type!=='reformUnit')return;
    const s=sim.observe(actor);
    if(variant==='v5'){
      const change=routeDecision(s,seat,d);
      if(!change)return;
      moves.push({version:sim.version,round:s.round,unit:d.action.id,original:d.action,...change,
        changed:change.legal,control:control(s),reason:d.explanation});
      d.action=change.action;
      return;
    }
    const unit=d.action.id.split('-').slice(0,2).join('-');
    const task=d.plan.assignments.find(a=>a.unit===unit)?.task;
    if((variant==='v3'||variant==='v4')&&['hold','mission','deliver'].includes(task??''))return;
    const captureOnly=variant==='v3'||(variant==='v4'&&task!=='capture');
    const flank=['v2','v3','v4'].includes(variant)?flankProposal(s,seat,d.action,captureOnly):undefined;
    const proposal=flank?.action??screenProposal(s,seat,d.action);
    if(!proposal)return;
    const legal=legalActions(s,seat,[proposal]).length===1;
    const changed=legal && variant!=='base';
    moves.push({version:sim.version,round:s.round,unit:d.action.id,original:d.action,proposal,legal,changed,
      task,
      flank,control:control(s),reason:d.explanation});
    if(changed)d.action=proposal;
  }
});
const proof=await replayTape(scenario.config,result.tape);
const s=result.state;
const points=(who:Seat)=>{const p=s.scores?.[who];return (p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0)};
const report={name,variant,seed,seat,scenario:scenario.id,armies:[scenario.seats[1].faction,scenario.seats[2].faction],
  layout:s.layout?.id,first:s.firstPlayer,round:s.round,finished:result.finished,illegal:result.illegal,failure:result.failure,
  replay:proof.ok,commands:result.metrics.commands,fallback:result.decisions.filter(d=>d.fallback).length,
  scores:s.scores,margin:points(seat)-points(seat===1?2:1),moves,digest:result.digest};
export type ScreenMatchReport=typeof report;
await writeFile(out+'/'+name+'.json',JSON.stringify({report,tape:result.tape}));
console.log(name,report.finished,report.round,report.margin,moves.length,report.replay,report.failure);
if(!proof.ok||!result.finished||result.illegal||s.round!==5||result.failure)process.exitCode=1;
