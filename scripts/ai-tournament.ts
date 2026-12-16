import { z } from 'zod';
import { totalPoints } from '@techlab/protocol';
import { evaluationAssignment } from './ai-match-assignment.ts';
import { auditAiRelease } from './ai-release-gate.ts';
import { automatedPrimaryMissions } from './ai-primary-coverage.ts';
import { transferNovelty } from './ai-transfer.ts';
import { matchesIdentity } from '../apps/server/ai-release-policy.ts';
import type { TacticalPolicy } from '../apps/server/ai-tactical-policy.ts';
import { policyFingerprint } from '../apps/server/ai-evaluation-version.ts';

export const hashSchema=z.string().regex(/^[a-f0-9]{64}$/);
const name=z.string().min(1).max(150);
const version=z.string().regex(/^[a-z0-9-]{1,40}$/);
const pair=(item:z.ZodString)=>z.string().max(400).refine(text=>{
  try {
    const values=z.tuple([item,item]).parse(JSON.parse(text));
    return text===JSON.stringify(values.sort()) && values.every(s=>s.trim().toLowerCase()===s);
  } catch { return false; }
});
const automated=new Set([...automatedPrimaryMissions].map(s=>s.toLowerCase()));
export const scenarioSchema=z.strictObject({
  rosters:pair(hashSchema),factions:pair(name),layout:name,
  missions:pair(name).refine(text=>{try{return JSON.parse(text).every((s:string)=>automated.has(s));}catch{return false;}}),
});
const entrySchema=z.strictObject({scenario:scenarioSchema,armies:z.tuple([hashSchema,hashSchema]),
  points:z.tuple([z.int().min(1900).max(2000),z.int().min(1900).max(2000)])});
const seat=z.union([z.literal(1),z.literal(2)]);
const budget=z.strictObject({firstRound:z.literal(1),maxSearches:z.literal(5),timeoutMs:z.literal(30000)});
const natural=z.int().nonnegative();
const score=z.strictObject({primary:natural,secondary:natural,battleReady:natural.optional(),cp:z.int()});
const search=z.strictObject({actor:seat,round:z.int().min(1).max(5),reason:z.enum(['completed','no-options','timeout']),
  elapsedMs:natural,depth:natural,options:natural,selected:name});
export const gameSchema=z.strictObject({
  game:z.int().min(1).max(100),scenario:scenarioSchema,seed:natural,candidateSeat:seat,
  candidateRoster:hashSchema,baselineRoster:hashSchema,candidateVersion:version,baselineVersion:version,
  candidatePolicyFingerprint:hashSchema,baselinePolicyFingerprint:hashSchema,rulesFingerprint:hashSchema,
  candidateSearch:budget,baselineSearch:budget,missionModes:z.tuple([z.literal('tactical'),z.literal('tactical')]),
  finished:z.literal(true),score:z.tuple([natural,natural]),automatic:z.literal(true),
  rejected:z.literal(0),sources:z.strictObject({'1':score,'2':score}),searches:z.array(search).max(10),
  replayHash:hashSchema,decisions:z.int().positive(),durationMs:natural,longestMs:natural
});
export const tournamentSchema=z.strictObject({
  schedule:z.array(entrySchema).length(25),training:z.array(scenarioSchema).min(1),
  matches:z.array(gameSchema).length(100)
});
export type Tournament=z.infer<typeof tournamentSchema>;
export type Entry=Tournament['schedule'][number];
export type Game=Tournament['matches'][number];

export function assignments(schedule:Entry[]) {
  const entries=z.array(entrySchema).length(25).parse(schedule);
  if(new Set(entries.map(e=>JSON.stringify(e.scenario))).size!==25 ||
     entries.some(e=>e.armies[0]===e.armies[1])) throw Error('duplicate-scenario-or-army');
  return entries.flatMap(({scenario,armies},index)=>Array.from({length:4},(_,offset)=>{
    const number=index*4+offset;
    const {seed,candidateSeat,candidateArmy}=evaluationAssignment(number,true);
    return Object.freeze({game:number+1,seed,candidateSeat,scenario,candidateArmy,
      candidateRoster:armies[candidateArmy],baselineRoster:armies[1-candidateArmy]});
  }));
}

function difference(m:Game) { return m.score[m.candidateSeat-1]-m.score[2-m.candidateSeat]; }
function ratings(matches:Game[],initial:number) {
  let candidate=initial,baseline=initial;
  for(const m of matches) {
    const delta=16*((1+Math.sign(difference(m)))/2-1/(1+10**((baseline-candidate)/400)));
    candidate+=delta;
    baseline-=delta;
  }
  return {initial,candidate,baseline};
}

// The server receives signed replay hashes. Only the PC reads the private replay files.
export function auditTournament(input:unknown,candidate:TacticalPolicy,base:TacticalPolicy,rules:string,initial=1000) {
  const parsed=tournamentSchema.safeParse(input);
  const invalid=(reason:string)=>({valid:false as const,passed:false,failures:[reason]});
  if(!parsed.success) return invalid('invalid-series:'+parsed.error.issues[0].path.join('.'));
  const {schedule,training,matches}=parsed.data;
  let expected;
  try {expected=assignments(schedule);} catch {return invalid('invalid-manifest');}
  if(new Set(matches.map(m=>m.replayHash)).size!==100) return invalid('duplicate-replay');
  matches.sort((a,b)=>a.game-b.game);
  for(const [i,m] of matches.entries()){
    const e=expected[i];
    if(m.game!==e.game || m.seed!==e.seed || m.candidateSeat!==e.candidateSeat ||
      m.candidateRoster!==e.candidateRoster || m.baselineRoster!==e.baselineRoster ||
      JSON.stringify(m.scenario)!==JSON.stringify(e.scenario) || !transferNovelty(m.scenario,training).independent ||
      !matchesIdentity(m,candidate,base,rules) || candidate.version===base.version ||
      new Set(m.searches.map(s=>s.actor+'-'+s.round)).size!==m.searches.length ||
      m.longestMs>m.durationMs || ([1,2] as const).some(s=>totalPoints(m.sources[s])!==m.score[s-1]))
      return invalid('evidence-mismatch-'+(i+1));
  }
  const summary=auditAiRelease(matches,training);
  const totalVP=matches.reduce((sum,m)=>sum+difference(m),0);
  const draws=matches.filter(m=>!difference(m)).length;
  const failures=[...summary.failures];
  if(totalVP<500) failures.push('below-500-vp');
  const worst=[...summary.scenarioResults].sort((a,b)=>a.meanVP-b.meanVP)[0];
  const components=([true,false]).map(challenger=>{
    const rows=matches.map(m=>m.sources[challenger?m.candidateSeat:m.candidateSeat===1?2:1]);
    return {version:challenger?candidate.version:base.version,primary:rows.reduce((n,r)=>n+r.primary,0),
      secondary:rows.reduce((n,r)=>n+r.secondary,0),battleReady:rows.reduce((n,r)=>n+(r.battleReady??0),0)};
  });
  return {...summary,valid:true as const,passed:!failures.length,failures,totalVP,draws,
    losses:100-summary.wins-draws,components,worst,elo:ratings(matches,initial),
    series:policyFingerprint(parsed.data),meanMs:matches.reduce((n,m)=>n+m.durationMs,0)/matches.reduce((n,m)=>n+m.decisions,0),
    longestMs:Math.max(...matches.map(m=>m.longestMs))};
}
