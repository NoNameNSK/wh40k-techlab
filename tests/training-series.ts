import { assignments, type Entry, type Game, type Tournament } from '../scripts/ai-tournament.ts';
import { activeTacticalPolicy as base } from '../apps/server/ai-tactical-policy.ts';
import { searchBudget,policyFingerprint as hash } from '../apps/server/ai-evaluation-version.ts';
import { policyVariant } from '../scripts/training/learning.ts';
export const candidate=policyVariant(base,'attackPressure',1.37);
export const rules=hash('fixture');
export function series(challenger=candidate,baseline=base,offset=0):Tournament {
  const pair=(a:string,b:string)=>JSON.stringify([a,b].sort());
  const entry=(i:number):Entry=>({armies:[hash('a'+i),hash('b'+i)],points:[1900,2000],scenario:{
    rosters:pair(hash(i),hash(-i)),layout:'l'+i,factions:pair('a'+i,'b'+i),
    missions:i<0?pair('sabotage','sabotage'):offset?pair('meatgrinder','meatgrinder'):pair('secure asset','secure asset')}});
  const schedule=Array.from({length:25},(_,i)=>entry(i+1+offset));
  const matches=assignments(schedule).map(({candidateArmy,...e},i):Game=>{
    const sign=e.candidateSeat===1?1:-1;
    const value=40+sign*(i<60?9:-1);
    return {...e,score:[value,40],sources:{1:{primary:30,secondary:value-30,cp:0},2:{primary:30,secondary:10,cp:1}},
      missionModes:['tactical','tactical'],automatic:true,finished:true,rejected:0,searches:[],
      decisions:10,durationMs:150,longestMs:100,candidateVersion:challenger.version,baselineVersion:baseline.version,
      candidatePolicyFingerprint:hash(challenger),baselinePolicyFingerprint:hash(baseline),rulesFingerprint:rules,
      candidateSearch:{firstRound:1,maxSearches:5,timeoutMs:30000},baselineSearch:{...searchBudget(),firstRound:1,maxSearches:5,timeoutMs:30000},
      replayHash:hash('replay'+(i+offset))};
  });
  return {schedule,training:[entry(-500).scenario],matches};
}
