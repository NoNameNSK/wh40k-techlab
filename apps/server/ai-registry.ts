import type pg from 'pg';
import { aiEvaluationVersion, policyFingerprint as hash } from './ai-evaluation-version.ts';
import { activeTacticalPolicy as builtin,tacticalPolicySchema,type TacticalPolicy } from './ai-tactical-policy.ts';
import { packageSchema,probePolicy,verifyPackage } from './ai-package.ts';
import { transferNovelty } from '../../scripts/ai-transfer.ts';

type Client=pg.PoolClient;
type Head={active:string;previous:string|null;generation:number;serial:number;awaiting:boolean;rules:string};
const builtInHash=hash(builtin);
export class StaleStrategy extends Error {}
export function critical(problem:'waiting'|'timeout'|'illegal'|'exception',attempts:number) {
  return problem==='illegal'||problem==='exception'&&attempts>=2;
}

async function profile(db:Client,id:string) {
  const row=(await db.query('SELECT policy, revoked FROM ai_profiles WHERE hash=$1',[id])).rows[0];
  if(!row||row.revoked) return;
  const parsed=tacticalPolicySchema.parse(row.policy);
  if(hash(parsed)!==id) throw Error('corrupt-profile');
  return parsed;
}
async function head(db:Client,exclusive=false) {
  return (await db.query<Head>('SELECT * FROM ai_head WHERE singleton'+(exclusive?' FOR UPDATE':''))).rows[0];
}
async function status(db:Client,id?:string) {
  const h=await head(db);
  const receipt=id?(await db.query('SELECT receipt FROM ai_history WHERE id=$1',[id])).rows[0]?.receipt:undefined;
  const transitions=(await db.query('SELECT seq,receipt FROM ai_history ORDER BY seq DESC LIMIT 20')).rows;
  return {...h,policy:await profile(db,h.active),receipt,transitions};
}

export class AiRegistry {
  pool:pg.Pool;
  constructor(pool:pg.Pool){this.pool=pool;}
  private async transaction<T>(fn:(db:Client)=>Promise<T>) {
    const db=await this.pool.connect();
    try {
      await db.query('BEGIN');
      const value=await fn(db);
      await db.query('COMMIT');
      return value;
    } catch(e){await db.query('ROLLBACK');throw e;}
    finally{db.release();}
  }
  async migrate(rules?:string) {
    const fingerprint=rules??(await aiEvaluationVersion()).rulesFingerprint;
    await this.transaction(async db=>{
      await db.query(`
        CREATE TABLE IF NOT EXISTS ai_profiles(hash text PRIMARY KEY,policy jsonb NOT NULL,revoked boolean NOT NULL DEFAULT false);
        CREATE TABLE IF NOT EXISTS ai_head(singleton boolean PRIMARY KEY CHECK(singleton),active text NOT NULL REFERENCES ai_profiles,
          previous text REFERENCES ai_profiles,generation integer NOT NULL,serial integer NOT NULL,awaiting boolean NOT NULL,rules text NOT NULL);
        CREATE TABLE IF NOT EXISTS ai_history(seq bigserial PRIMARY KEY,id uuid UNIQUE,digest text,receipt jsonb NOT NULL,
          scenarios jsonb,created timestamptz DEFAULT now());
        CREATE TABLE IF NOT EXISTS ai_bindings(code text REFERENCES rooms,after_version integer NOT NULL,
          hash text REFERENCES ai_profiles,reason text NOT NULL,seq bigserial PRIMARY KEY);
        CREATE INDEX IF NOT EXISTS ai_room_profile ON ai_bindings(code,seq DESC);
      `);
      await db.query('INSERT INTO ai_profiles(hash,policy) VALUES($1,$2) ON CONFLICT DO NOTHING',[builtInHash,builtin]);
      await db.query('INSERT INTO ai_head VALUES(true,$1,NULL,0,0,false,$2) ON CONFLICT DO NOTHING',[builtInHash,fingerprint]);
      await db.query(`INSERT INTO ai_bindings(code,after_version,hash,reason)
        SELECT code,0,$1,'migration' FROM rooms r WHERE practice_preset IS NOT NULL AND NOT codex_opponent
        AND NOT EXISTS(SELECT 1 FROM ai_bindings a WHERE a.code=r.code)`,[builtInHash]);
      await db.query('UPDATE ai_head SET rules=$1,generation=generation+1 WHERE rules<>$1',[fingerprint]);
    });
  }
  async bind(db:Client,code:string) {
    await db.query(`INSERT INTO ai_bindings(code,after_version,hash,reason) SELECT $1,0,active,'created' FROM ai_head`,[code]);
  }
  async timeline(code:string) {
    return (await this.pool.query(`SELECT after_version AS "afterVersion",policy->>'version' AS version,reason
      FROM ai_bindings JOIN ai_profiles USING(hash) WHERE code=$1 ORDER BY seq`,[code])).rows;
  }
  async guard(db:Client,code:string,expected:string) {
    await db.query('SELECT singleton FROM ai_head FOR SHARE');
    const row=(await db.query('SELECT hash FROM ai_bindings WHERE code=$1 ORDER BY seq DESC LIMIT 1',[code])).rows[0];
    if(row?.hash!==expected||!await profile(db,expected)) throw new StaleStrategy();
  }
  async room(code:string) {
    return this.transaction(async db=>{
      const h=await head(db,true);
      const row=(await db.query('SELECT hash FROM ai_bindings WHERE code=$1 ORDER BY seq DESC LIMIT 1',[code])).rows[0];
      if(!row) throw Error('unbound-room');
      const pinned=await profile(db,row.hash);
      if(pinned) return pinned;
      const fallback=await profile(db,h.active);
      if(!fallback) throw Error('Нет исправной стратегии');
      await db.query(`INSERT INTO ai_bindings(code,after_version,hash,reason)
        SELECT code,version,$2,'critical' FROM rooms WHERE code=$1`,[code,h.active]);
      return fallback;
    });
  }
  async revoke(broken:TacticalPolicy,reason:'illegal'|'exception') {
    return this.transaction(async db=>{
      const h=await head(db,true);
      const id=hash(broken);
      if(id===builtInHash) throw Error('Ошибка встроенной стратегии. Автоматические действия остановлены');
      const update=await db.query('UPDATE ai_profiles SET revoked=true WHERE hash=$1 AND NOT revoked',[id]);
      if(!update.rowCount) return;
      if(h.active===id){
        const backup=h.previous&&await profile(db,h.previous)?h.previous:builtInHash;
        if(!await profile(db,backup)) throw Error('Нет резервной стратегии');
        await db.query('UPDATE ai_head SET active=$1,previous=NULL,generation=generation+1,awaiting=false',[backup]);
      }
      await db.query('INSERT INTO ai_history(receipt) VALUES($1)',[{kind:'critical',reason,id,active:(await head(db)).active}]);
    });
  }
  status(id?:string){ return this.transaction(async db=>{await head(db,true);return status(db,id);}); }
  async receive(input:unknown,probe=probePolicy) {
    const item=packageSchema.parse(input);
    const digest=hash(item);
    return this.transaction(async db=>{
      const h=await head(db,true);
      const old=(await db.query('SELECT digest FROM ai_history WHERE id=$1',[item.id])).rows[0];
      if(old){
        if(old.digest!==digest) throw Error('conflicting-id');
        return status(db,item.id);
      }
      if(item.generation!==h.generation||item.serial<=h.serial||h.awaiting!==(item.kind==='audit')) throw Error('stale-package');
      const base=await profile(db,h.active);
      if(!base) throw Error('unavailable-base');
      const {target,audit}=verifyPackage(item,base,h.previous?await profile(db,h.previous):undefined,h.rules);
      const history=(await db.query('SELECT scenarios FROM ai_history WHERE scenarios IS NOT NULL')).rows.flatMap(r=>r.scenarios);
      const scenarios=item.tournament.schedule.map(e=>e.scenario);
      if(scenarios.some(s=>!transferNovelty(s,history).independent)) throw Error('reused-scenarios');
      if((await db.query('SELECT revoked FROM ai_profiles WHERE hash=$1',[item.target])).rows[0]?.revoked) throw Error('revoked');
      if(audit.passed){
        await probe(target);
        await db.query('INSERT INTO ai_profiles(hash,policy) VALUES($1,$2) ON CONFLICT DO NOTHING',[item.target,target]);
      }
      const active=audit.passed?item.target:h.active;
      const receipt={id:item.id,kind:item.kind,changed:audit.passed,active,generation:h.generation+Number(audit.passed),
        wins:audit.wins,margin:audit.totalVP,series:audit.series};
      const result=await db.query(`UPDATE ai_head SET active=$1,previous=$2,generation=$3,serial=$4,awaiting=$5
        WHERE generation=$6 AND active=$7`,[active,audit.passed?h.active:h.previous,receipt.generation,item.serial,
        item.kind==='release',item.generation,item.base]);
      if(!result.rowCount) throw new StaleStrategy();
      await db.query('INSERT INTO ai_history(id,digest,receipt,scenarios) VALUES($1,$2,$3,$4)',
        [item.id,digest,receipt,JSON.stringify([...item.tournament.training,...scenarios])]);
      return status(db,item.id);
    });
  }
}
