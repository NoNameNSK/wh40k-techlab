import {Database} from '../../apps/server/database.ts';
import {withExactMatchRandom} from '../../apps/server/match-random.ts';
import {contentHash,canonicalJson,replayTape,type PracticeConfig,type Tape} from '../../apps/server/practice/simulator.ts';
import {observePlayer} from '../../apps/server/practice/observation.ts';
import {randomUUID} from 'node:crypto';

/** Compare each actual database dispatch against the tape and independent
 * memory replay. This is for isolated PostgreSQL only, not a production DB. */
export async function verifyRoomTape(db:Database, config:PracticeConfig, tape:Tape){
 const replay=await replayTape(config,tape);if(!replay.ok)return {ok:false as const,step:replay.step,reason:replay.reason};
 const created=await db.create();await db.join(created.code);
 await db.pool.query('UPDATE rooms SET snapshot=$2 WHERE code=$1',[created.code,tape.initial]);
 let version=(await db.state(created.code)).version;
 for(let i=0;i<tape.entries.length;i++){
  const e=tape.entries[i];
  try{
   const result=await withExactMatchRandom(e.random,()=>db.dispatch(created.code,e.actor,{id:randomUUID(),version,action:e.action},config.layouts,config.missionPack));
   version=result.version;const actual=contentHash(result.room.snapshot);
   const vp=result.room.events.at(-1)?.vp;
   if(actual!==e.digest||canonicalJson(vp)!==canonicalJson(e.vp))return {ok:false as const,step:i+1,reason:'room snapshot/VP differs',expected:e.digest,actual};
   // Reading both projections also confirms the engine's mandatory-window
   // metadata is representable through the same masking functions.
   for(const seat of [1,2] as const) observePlayer(result.room.snapshot,seat);
  }catch(error){return {ok:false as const,step:i+1,reason:String(error)};}
 }
 return {ok:true as const,steps:tape.entries.length,digest:contentHash((await db.state(created.code)).snapshot),score:(await db.state(created.code)).snapshot.scores};
}
