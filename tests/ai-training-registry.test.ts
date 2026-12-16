import { test,type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { Database } from '../apps/server/database.ts';
import { critical,StaleStrategy } from '../apps/server/ai-registry.ts';
import { policyFingerprint as hash } from '../apps/server/ai-evaluation-version.ts';
import { activeTacticalPolicy as base } from '../apps/server/ai-tactical-policy.ts';
import { verifyPackage, type Package } from '../apps/server/ai-package.ts';
import { series,candidate,rules } from './training-series.ts';
import { practiceRoster } from '../apps/server/ai-presets.ts';
import { mkdtempSync,readFileSync,rmSync,renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { request } from 'node:https';
import { client,receiver } from '../apps/server/ai-channel.ts';
import { TrainingJournal } from '../scripts/training/journal.ts';
import { deliver } from '../scripts/training/delivery.ts';
import { activeBase } from '../scripts/training/coordinator.ts';

function release():Package{
  return {kind:'release',id:randomUUID(),generation:0,serial:1,base:hash(base),target:hash(candidate),rules,
    change:{group:'attackPressure',value:1.37},tournament:series(),
    evidence:{train:4,seeds:3,changed:true,complete:true,
      independent:[1,2,3,4].map(i=>({replay:hash(i),before:0,after:1}))}};
}
function audit():Package{
  return {kind:'audit',id:randomUUID(),generation:1,serial:2,base:hash(candidate),target:hash(base),rules,
    tournament:series(base,candidate,100)};
}
test('only numeric changes relative to the actual baseline and verified results',()=>{
  assert.deepEqual(verifyPackage(release(),base,undefined,rules).target,candidate);
  for(const change of [{group:'attackPressure',value:-1},{group:'attackPressure',value:3},
    {group:'movementWeights',value:{mission:2.1}},{group:'instructions',value:['a']},
    {group:'attackPressure',value:1.37,script:'code'}])
    assert.throws(()=>verifyPackage({...release(),change},base,undefined,rules));
  for(const change of [{target:hash(base)},{rules:hash(1)},{base:hash(1)},{instructions:[]},{evidence:{}}])
    assert.throws(()=>verifyPackage({...release(),...change},base,undefined,rules));
  const bad=release();
  bad.tournament.matches[0].score[1]++;
  assert.throws(()=>verifyPackage(bad,base,undefined,rules));
});
test('only critical failures cause recovery',()=>{
  assert.ok(critical('illegal',1));
  assert.ok(critical('exception',2));
  assert.ok(!critical('exception',1));
  for(const problem of ['waiting','timeout'] as const) assert.ok(!critical(problem,50));
});
async function isolated(t:TestContext){
  const connectionString=process.env.DATABASE_URL??'postgres://techlab:techlab@127.0.0.1:55432/techlab';
  assert.ok(['localhost','127.0.0.1'].includes(new URL(connectionString).hostname));
  const schema='ncf_'+randomUUID().replaceAll('-','');
  const admin=new pg.Pool({connectionString});
  await admin.query('CREATE SCHEMA '+schema);
  const pool=new pg.Pool({connectionString,options:'-c search_path='+schema});
  t.after(async()=>{await pool.end();await admin.query('DROP SCHEMA '+schema+' CASCADE');await admin.end();});
  assert.equal((await pool.query('SELECT current_schema() AS current')).rows[0].current,schema);
  const db=new Database(undefined,pool);
  await db.migrate(rules);
  return db;
}
const integration=process.env.TECHLAB_TEST_REGISTRY==='1'?test:test.skip;
integration('existing room, competing releases, restart and strength rollback',async t=>{
  const db=await isolated(t);
  await db.pool.query("INSERT INTO rooms(code,snapshot,practice_preset) VALUES('OLD','{}','listhammer')");
  await db.migrate(rules);
  await db.migrate(rules);
  assert.equal((await db.registry.timeline('OLD')).length,1);
  const item=release();
  await assert.rejects(db.registry.receive(item,async()=>{throw Error('probe');}),/probe/);
  assert.equal((await db.registry.status()).active,hash(base));
  const deliveries=[item,release()];
  const calls=await Promise.allSettled(deliveries.map(p=>db.registry.receive(p)));
  assert.equal(calls.filter(c=>c.status==='fulfilled').length,1,JSON.stringify(calls.map(c=>c.status==='rejected'?String(c.reason):'ok')));
  const sent=deliveries[calls.findIndex(c=>c.status==='fulfilled')];
  const {code}=await db.create('listhammer');
  const restored=new Database(undefined,db.pool);
  await restored.migrate(rules);
  assert.deepEqual(await restored.registry.room('OLD'),base);
  assert.deepEqual(await restored.registry.room(code),candidate);
  assert.equal((await restored.registry.receive(sent)).generation,1);
  const invalid=audit();
  invalid.tournament.matches.pop();
  await assert.rejects(db.registry.receive(invalid));
  assert.equal((await db.registry.status()).active,hash(candidate));
  const rollback=audit();
  await db.registry.receive(rollback);
  const retry=await db.registry.receive(sent);
  assert.equal(retry.active,hash(base));
  assert.equal(retry.receipt.active,hash(candidate));
  assert.equal(retry.generation,2);
  assert.deepEqual(await db.registry.room(code),candidate);
  assert.deepEqual(await db.registry.room((await db.create('listhammer')).code),base);
  await assert.rejects(db.registry.receive(audit()),/stale/);
});
integration('emergency switches before next command and keeps applied event exactly once',async t=>{
  const db=await isolated(t);
  await db.registry.receive(release());
  const {code}=await db.create('listhammer');
  const command={id:randomUUID(),version:0,action:await practiceRoster('knights')};
  await db.dispatch(code,2,command,[],undefined,undefined,undefined,true,hash(candidate));
  await db.registry.revoke(candidate,'illegal');
  await assert.rejects(db.dispatch(code,2,{...command,id:randomUUID()},[],undefined,undefined,undefined,true,hash(candidate)),StaleStrategy);
  await db.migrate(rules);
  assert.deepEqual(await db.registry.room(code),base);
  assert.deepEqual(await db.registry.room(code),base);
  assert.equal((await db.replayEvents(code)).length,1);
  assert.deepEqual((await db.registry.timeline(code)).map(e=>[e.reason,e.afterVersion]),[['created',0],['critical',1]]);
  await assert.rejects(db.registry.revoke(base,'exception'),/остановлены/);
  await assert.rejects(db.registry.receive({...release(),serial:2,generation:2,tournament:series(candidate,base,100)}),/revoked/);
});

integration('isolated HTTPS, key revocation, lost confirmation and stale outbox',async t=>{
  const db=await isolated(t);
  const home=mkdtempSync(join(tmpdir(),'trainer-channel-'));
  const file=(name:string)=>join(home,name);
  const journal=new TrainingJournal(home);
  t.after(()=>{journal.close();rmSync(home,{recursive:true,force:true});});
  const ssl=process.platform==='win32'?join(process.env.ProgramFiles!,'Git','usr','bin','openssl.exe'):'openssl';
  execFileSync(ssl,['req',...(process.platform==='win32'?['-config',join(process.env.ProgramFiles!,'Git','usr','ssl','openssl.cnf')]:[]),'-x509','-newkey','rsa:2048','-nodes','-keyout',file('tls.key'),'-out',file('tls.crt'),
    '-days','1','-subj','/CN=localhost','-addext','subjectAltName=IP:127.0.0.1'],{stdio:'ignore',windowsHide:true});
  for(const role of ['trainer','server'])execFileSync(process.execPath,['scripts/ai-keygen.ts',home,role],{windowsHide:true});
  const cert=readFileSync(file('tls.crt'));
  const server=receiver(db.registry,{privateKey:file('server.key'),peerKey:file('trainer.pub')},
    {key:readFileSync(file('tls.key')),cert});
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(()=>{server.closeAllConnections();server.close();});
  const origin='https://127.0.0.1:'+(server.address() as {port:number}).port;
  const keys={privateKey:file('trainer.key'),peerKey:file('server.pub')};
  const exchange=client(origin,keys,cert);
  assert.throws(()=>client('http://localhost',keys));
  await assert.rejects(client(origin,{...keys,privateKey:file('server.key')},cert)());
  await assert.rejects(client(origin,{...keys,peerKey:file('trainer.pub')},cert)());
  for(const length of [2,2**21]){
    const code=await new Promise<number|undefined>((resolve,reject)=>{
      const req=request(origin+'/v1/strategy',{method:'POST',ca:cert,headers:{authorization:'Basic Z2FtZQ==','content-length':length}},
        res=>{res.resume();resolve(res.statusCode);});
      req.on('error',reject);
      req.end('{}');
    });
    assert.equal(code,403);
  }
  const item=release();
  journal.set('outbox',item);
  journal.set('manual',true);
  assert.equal(await deliver(journal,exchange,rules),undefined);
  assert.equal((await exchange()).generation,0);
  journal.set('manual',false);
  await deliver(journal,async(id,p)=>{
    const result=await exchange(id,p);
    if(p) throw Error('response lost');
    return result;
  },rules);
  assert.equal(journal.get('offline',false),true);
  journal.set('retry',0);
  assert.equal(await deliver(journal,exchange,rules),'confirmed');
  assert.equal((await exchange()).generation,1);
  journal.set('outbox',release());
  assert.equal(await deliver(journal,exchange,rules),'stale');
  assert.equal(journal.get('server',{active:''}).active,hash(candidate));
  assert.deepEqual(activeBase(journal),{base:candidate,generation:1});
  await exchange(undefined,audit());
  assert.equal(await deliver(journal,exchange,rules),'stale');
  assert.deepEqual(activeBase(journal),{base,generation:2});
  const history=JSON.stringify(journal.db.prepare('SELECT * FROM history').all());
  assert.doesNotMatch(history,/PRIVATE KEY|PUBLIC KEY|x-signature|Basic |cookie|trainer.key/i);
  assert.ok(history.includes('transition'));
  renameSync(file('trainer.pub'),file('revoked'));
  await assert.rejects(exchange());
  assert.equal((await db.registry.status()).generation,2);
});
