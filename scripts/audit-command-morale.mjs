import {readFileSync} from 'node:fs';
import {zstdDecompressSync} from 'node:zlib';
import {commandBattleShockTests} from '@techlab/protocol';
import {effectiveControl} from '../apps/server/ai-policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {awardMissionsAtTransition} from '../apps/server/mission-scoring.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';

const [file,rawSeat,rawRound,rawVersion]=process.argv.slice(2), actor=Number(rawSeat), round=Number(rawRound);
const root=JSON.parse(zstdDecompressSync(readFileSync(file))), events=root.events.filter(e=>!e.voided);
const index=events.findIndex(e=>e.after.round===round&&e.after.active===actor&&e.after.phase===0&&!e.after.pending&&(!rawVersion||e.version===Number(rawVersion)));
if(index<0)throw Error('No available Command fixture');
const prefix=events.slice(0,index+1), start=prefix.at(-1).after;
const rows=[];
const diceDistribution=n=>{
  let sums=new Map([[0,1]]);
  for(let k=0;k<n;k++){
    const next=new Map();
    for(const [sum,count] of sums)for(let die=1;die<=6;die++)next.set(sum+die,(next.get(sum+die)??0)+count);
    sums=next;
  }
  return sums;
};
function simulate(state,history,morale,weight){
  const tests=commandBattleShockTests(state,actor);
  if(!tests.length){
    const scored=structuredClone(state);
    const awards=awardMissionsAtTransition(scored,'command',history,start);
    rows.push({weight, tests:morale, held:effectiveControl(scored).flatMap((goal,i)=>goal.controller===actor?[i]:[]),
      primary:awards.filter(row=>row.category==='primary'&&row.player===actor).reduce((sum,row)=>sum+row.delta,0)});
    return;
  }
  if(morale.length>=5)throw Error('Fixture exceeds the five-test budget');
  const test=tests[0], {id,dice}=test;
  const settle=(state,action)=>withRecordedMatchRandom([],()=>applyAction(state,history,actor,action,[start.layout],start.missions.pack),true);
  const sample=(face)=>{
    let result=settle(state,{type:'rollBattleShock',id,dice:Array(dice).fill(face)});
    if(result.state.commanderBattleShock)result=settle(result.state,{type:'resolveCommanderBattleShock'});
    const receipt=result.state.battleShockResults?.at(-1);
    if(!receipt||receipt.unit!==test.unit||receipt.dice.length!==dice||result.state.pending)
      throw Error('Cannot isolate that Battle-shock window: '+result.label);
    return {result,receipt};
  };
  const low=sample(1),high=sample(6);
  if(low.receipt.penalty!==high.receipt.penalty||low.receipt.leadership!==high.receipt.leadership)throw Error('Dice vary rule threshold');
  const threshold=high.receipt.leadership+high.receipt.penalty;
  const pPass=[...diceDistribution(dice)].reduce((sum,[roll,count])=>sum+(roll>=threshold?count:0),0)/6**dice;
  for(const [passed,data,p] of [[true,high,pPass],[false,low,1-pPass]]){
    if(p===0)continue;
    if(data.receipt.passed!==passed)throw Error('Representative dice do not produce the expected outcome');
    const record={version:history.at(-1).version+1,actor,label:data.result.label,after:data.result.state,voided:false};
    simulate(record.after,[...history,record],[...morale,{id,unit:test.unit,name:test.members[0].unit,dice,threshold,passed}],weight*p);
  }
}
simulate(start,prefix,[],1);
const owned=layout=>Object.fromEntries(layout.objectives.map((_,i)=>[i,rows.reduce((w,row)=>w+(row.held.includes(i)?row.weight:0),0)]));
console.log(JSON.stringify({event:prefix.at(-1).version,actor,round,rows,mass:rows.reduce((w,row)=>w+row.weight,0),
  expectedPrimary:rows.reduce((w,row)=>w+row.weight*row.primary,0),probabilityHolding:owned(start.layout),
  scope:'Fixed command opening, mandatory Battle-shock only; same model positions; no optional abilities or rerolls; representative pass/fail rolls of the recorded rules.',
},null,2));
