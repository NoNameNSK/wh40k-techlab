import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { initial, command, timedEnemyMarkOptions, type Command, type Layout, type MissionPack, type RoomEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { executeCommandStep, scoreChanges } from '../command-step.ts';
import { blightBombardmentTargetVisible } from '../match.ts';
import { withExactMatchRandom, withEvaluationSeed, withCommandMatchRandom } from '../match-random.ts';
import { observePlayer, observeHistory } from './observation.ts';
import { automatedPracticeActionAllowed,ordinaryTerminalProposal } from './action-policy.ts';

export type Action = Command['action'];
export type PracticeConfig = {
  rulesVersion: string;
  layouts: Layout[];
  missionPack?: MissionPack;
  withMovementTraits?: (state: Snapshot) => Snapshot;
};
export type PracticeEvent = RoomEvent & { before:Snapshot; after:Snapshot; action:Action; random:number[] };
export type TapeEntry = {actor:Seat; action:Action; random:number[]; digest:string; vp:RoomEvent['vp']};
export type Tape = {format:1; rulesVersion:string; initial:Snapshot; entries:TapeEntry[]};

/** Canonical hash ignores Object key order but preserves arrays. JSON snapshots
 * in DB omit undefined; compare exactly the same representation in memory. */
export function canonicalJson(value:unknown):string {
  function norm(v:unknown):unknown {
    if(Array.isArray(v))return v.map(x=>norm(x) ?? null);
    if(v && typeof v==='object')return Object.fromEntries(Object.entries(v).filter(([,x])=>x!==undefined)
      .sort(([a],[b])=>a<b?-1:a>b?1:0).map(([k,x])=>[k,norm(x)]));
    return v;
  }
  return JSON.stringify(norm(value));
}
export const contentHash=(value:unknown)=>createHash('sha256').update(canonicalJson(value)).digest('hex');

/** Context-free autonomous action safety. A legal terminal proposal is
 * handled by dispatch separately, with the authoritative final state. */
export const automatedActionAllowed = automatedPracticeActionAllowed;

export class PracticeSimulator {
  readonly config: PracticeConfig;
  private state:Snapshot;
  private origin:Snapshot;
  private journal:PracticeEvent[];
  private generatorSeed:number;
  private versionValue:number;
  private inFlight=false;
  readonly startedAt=performance.now();
  constructor(config:PracticeConfig,state:Snapshot=initial,seed=1,version=1,history:PracticeEvent[]=[],historyOrigin:Snapshot=state){
    this.config=config;
    this.origin=structuredClone(historyOrigin);
    this.state=structuredClone(state);
    this.generatorSeed=seed>>>0;
    this.versionValue=version;
    this.journal=structuredClone(history);
  }
  get version(){return this.versionValue;}
  get seed(){return this.generatorSeed;}
  get finished(){return !!this.state.finished;}
  /** Authoritative runner only. Never expose to a policy. */
  snapshot(){return structuredClone(this.state);}
  events(){return structuredClone(this.journal);}
  observe(seat:Seat){return observePlayer(this.state,seat);}
  publicHistory(){return observeHistory(this.journal);}
  private historyProjection():RoomEvent[]{
    return this.journal.map(({before,after,action,random,...event})=>event);
  }
  private turnStart(round:number,seat:Seat){
    return this.journal.find(e=>!e.voided && e.after.round===round&&e.after.active===seat&&e.after.phase===0&&!e.after.preBattle)?.after;
  }
  fork(seed:number=this.generatorSeed){
    // Full ownership isolation; snapshots and event history in the new
    // continuation are copies and cannot change the source or another fork.
    return new PracticeSimulator(this.config,this.state,seed,this.versionValue,this.journal,this.origin);
  }
  async dispatch(actor:Seat,action:Action,options:{version?:number; exactRandom?:readonly number[]; human?:boolean}={}){
    action=command.shape.action.parse(action);
    if(this.inFlight)throw Error('Practice command already in flight');
    if(options.version!==undefined&&options.version!==this.versionValue)throw Error('Stale practice version');
    const terminalProposal=!!this.state.finalScoring&&ordinaryTerminalProposal(action);
    if(!options.human&&!automatedActionAllowed(action)&&!terminalProposal)throw Error('Administrative/external action prohibited for bot: '+action.type);
    // The tabletop human may adjudicate no visible target manually, and
    // exact historical human tapes retain that contract. The autonomous
    // actor may use that response only when authoritative shared geometry
    // finds no eligible visible enemy for the exact mandatory source.
    if(!options.human&&action.type==='markForTimedEffect'&&action.rule==='Blight Bombardment'&&!action.target){
      const option=timedEnemyMarkOptions(this.state,actor,action.id).find(o=>o.rule.rule==='Blight Bombardment');
      if(option&&[...option.targets.keys()].some(id=>blightBombardmentTargetVisible(this.state,option.source,id)))
        throw Error('Blight Bombardment: a visible eligible target is required for the automated response');
    }
    if(action.type==='endMatch'&&!terminalProposal)throw Error('Training can finish only at final scoring after round five');
    if(action.type==='rollback'||action.type==='redoRollback')throw Error('Practice rollback is not supported');
    if(this.finished)throw Error('Practice game already finished');
    this.inFlight=true;
    try{
      const random:number[]=options.exactRandom?[...options.exactRandom]:[];
      let nextSeed=this.generatorSeed;
      const run=()=>executeCommandStep({
        snapshot:structuredClone(this.state),events:this.historyProjection(),actor,action:structuredClone(action),
        layouts:this.config.layouts,missionPack:this.config.missionPack,withMovementTraits:this.config.withMovementTraits,
        turnStart:async(round,seat)=>this.turnStart(round,seat),
        historicalSnapshots:async versions=>new Map(this.journal.filter(e=>versions.includes(e.version))
          .map(e=>[e.version,{version:e.version,after:e.after,before_state:e.before}])),
      });
      const {before,result,awards}=options.exactRandom?await withExactMatchRandom(random,run):
        await withEvaluationSeed(this.generatorSeed,async currentSeed=>{
          const r=await withCommandMatchRandom(random,run);nextSeed=currentSeed();return r;
        });
      if(result.voidFrom!==undefined)throw Error('Practice command attempted to void history');
      const event:PracticeEvent={
        version:this.versionValue+1,actor,label:result.label,voided:false,actionType:action.type,
        before:structuredClone(before),after:structuredClone(result.state),action:structuredClone(action),
        random:[...random],vp:scoreChanges(before.round,before.scores,result.state.scores,awards),
      };
      this.state=structuredClone(result.state);this.journal.push(event);
      this.generatorSeed=nextSeed;this.versionValue++;
      return structuredClone(event);
    }finally{this.inFlight=false;}
  }
  tape():Tape{return {format:1,rulesVersion:this.config.rulesVersion,initial:structuredClone(this.origin),
    entries:this.journal.map(e=>({actor:e.actor,action:structuredClone(e.action),random:[...e.random],digest:contentHash(e.after),vp:structuredClone(e.vp)}))};}
  metrics(){const seconds=(performance.now()-this.startedAt)/1000;return {
    commands:this.journal.length,seconds,commandsPerSecond:seconds>0?this.journal.length/seconds:0,
    heapBytes:process.memoryUsage().heapUsed,rssBytes:process.memoryUsage().rss,
  };}
}
export async function replayTape(config:PracticeConfig,tape:Tape){
  if(config.rulesVersion!==tape.rulesVersion)throw Error('Incompatible rules version');
  const replay=new PracticeSimulator(config,tape.initial);
  for(let i=0;i<tape.entries.length;i++){
    const entry=tape.entries[i];
    try{
      const event=await replay.dispatch(entry.actor,entry.action,{exactRandom:entry.random,human:true});
      if(contentHash(event.after)!==entry.digest||canonicalJson(event.vp)!==canonicalJson(entry.vp))
        return {ok:false as const,step:i+1,reason:'snapshot or source VP differs',expected:entry.digest,actual:contentHash(event.after)};
    }catch(error){return {ok:false as const,step:i+1,reason:String(error)};}
  }
  return {ok:true as const,steps:tape.entries.length,snapshot:replay.snapshot(),metrics:replay.metrics()};
}
