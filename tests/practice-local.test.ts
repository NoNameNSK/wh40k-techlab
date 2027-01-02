import { test } from 'node:test';
import assert from 'node:assert/strict';
import Fastify from 'fastify';
import { matchesMissionPair } from '@techlab/protocol';
import { loadPracticeScenario } from '../apps/server/practice/scenarios.ts';
import { roomApiPath,enterApiPath,sessionStorageKey,practiceMode } from '../apps/web/practice-path.ts';
import { registerLocalPracticeApi,type PracticePreset } from '../apps/server/practice/local-api.ts';

test('Local practice API is isolated, authenticated and pins the version independently of default rollback',async t=>{
  const scenario=await loadPracticeScenario();
  const presets:PracticePreset[]=([1,2] as const).map(seat=>({...scenario.seats[seat],id:'seat'+seat,name:'Seat '+seat}));
  const invalid=structuredClone(presets[0]);invalid.id='invalid';invalid.roster[0].models[0].footprint=null;
  const first=presets[0].disposition,second=presets[1].disposition;
  const pair:[string,string]=[scenario.missionPack.primary[first][second],scenario.missionPack.primary[second][first]];
  const layout=scenario.layouts.find(l=>matchesMissionPair(l.missionPair,pair))!;
  const server=Fastify();
  // Test doubles represent compatible admitted versions. No assertion of
  // learned model strength is made by these route/registry checks.
  const registry=await registerLocalPracticeApi(server,{config:scenario.config,presets:[...presets,invalid],versions:[
    {id:'old',fingerprint:'a'.repeat(64),rulesVersion:scenario.config.rulesVersion,admission:'baseline'},
    {id:'new',fingerprint:'b'.repeat(64),rulesVersion:scenario.config.rulesVersion,admission:'baseline'},
  ],activeVersion:'old',choose:async()=>undefined});
  t.after(()=>server.close());
  const headers={host:'127.0.0.1:4234',origin:'http://127.0.0.1:4234'};
  const payload={humanRoster:'seat1',botRoster:'seat2',humanDisposition:first,botDisposition:second,layout:layout.id,humanSeat:1};
  assert.equal((await server.inject({url:'/api/practice/config',headers:{host:'evil.example'}})).statusCode,403);
  assert.equal((await server.inject({method:'POST',url:'/api/practice/create',headers:{...headers,origin:'http://evil.example'},payload})).statusCode,403);
  assert.equal((await server.inject({method:'POST',url:'/api/create',headers,payload:{}})).statusCode,404);
  assert.equal((await server.inject({url:'/api/replays',headers})).statusCode,404);
  assert.equal((await server.inject({method:'POST',url:'/api/practice/create',headers,payload:{...payload,layout:'missing'}})).statusCode,400);
  const unsupported=await server.inject({method:'POST',url:'/api/practice/create',headers,payload:{...payload,humanRoster:'invalid'}});
  assert.equal(unsupported.statusCode,400,unsupported.body);assert.match(unsupported.body,/missing measured footprint/);
  const created=await server.inject({method:'POST',url:'/api/practice/create',headers,payload});
  assert.equal(created.statusCode,200,created.body);
  const {code}=created.json(),cookie=String(created.headers['set-cookie']).split(';')[0];
  assert.match(cookie,/^techlab_practice_[A-F0-9]{10}=/);
  assert.match(String(created.headers['set-cookie']),/HttpOnly; SameSite=Strict/);
  const path='/api/practice/sessions/'+code;
  assert.equal((await server.inject({url:path+'/state',headers})).statusCode,401);
  assert.equal((await server.inject({url:'/api/rooms/'+code+'/layouts',headers:{...headers,cookie}})).statusCode,404);
  const state=await server.inject({url:path+'/state',headers:{...headers,cookie}});
  assert.equal(state.statusCode,200);
  assert.equal(state.json().practice.modelVersion,'old');
  assert.equal(state.json().snapshot.layout.id,layout.id);
  assert.equal(state.json().snapshot.rosterSources,undefined);
  assert.ok(state.json().snapshot.armies[1].length&&state.json().snapshot.armies[2].length);
  assert.equal((await server.inject({url:path+'/analysis',headers:{...headers,cookie}})).statusCode,409);
  assert.equal((await server.inject({method:'POST',url:'/api/practice/models/active',headers,payload:{version:'unverified'}})).statusCode,400);
  const updated=await server.inject({method:'POST',url:'/api/practice/models/active',headers,payload:{version:'new'}});
  assert.equal(updated.statusCode,200);
  assert.equal(registry.getActiveVersion(),'new');
  const next=await server.inject({method:'POST',url:'/api/practice/create',headers,payload});
  assert.equal(next.statusCode,200,next.body);
  const nextCode=next.json().code,nextCookie=String(next.headers['set-cookie']).split(';')[0];
  assert.equal((await server.inject({url:'/api/practice/sessions/'+nextCode+'/state',headers:{...headers,cookie:nextCookie}})).json().practice.modelVersion,'new');
  assert.equal((await server.inject({url:path+'/state',headers:{...headers,cookie}})).json().practice.modelVersion,'old');
  assert.equal((await server.inject({method:'POST',url:'/api/practice/models/active',headers,payload:{version:'old'}})).json().activeVersion,'old');
  const saved=await server.inject({url:path+'/replay',headers:{...headers,cookie}});
  assert.equal(saved.statusCode,200);
  assert.equal(saved.json().format,1);
  assert.ok(saved.json().events.length>=5);
  for(const event of saved.json().events){assert.equal(event.random,undefined);assert.equal(event.before,undefined);assert.equal(event.after.rosterSources,undefined);}
});

test('ordinary web mode retains original room and storage paths',()=>{
  assert.equal(practiceMode,false);assert.equal(roomApiPath('ABC'),'/api/rooms/ABC');
  assert.equal(enterApiPath('create'),'/api/create');assert.equal(sessionStorageKey,'techlab-session');
});

test('local websocket enforces both directions of a genuine shooting confirmation',async t=>{
  const {randomUUID}=await import('node:crypto');
  const {default:WS}=await import('ws');
  const {PracticeSimulator}=await import('../apps/server/practice/simulator.ts');
  const {boardModelProfile,initial}=await import('@techlab/protocol');
  const {choosePracticeAction}=await import('../apps/server/practice/policy.ts');
  const scenario=await loadPracticeScenario();
  const presets:PracticePreset[]=([1,2] as const).map(seat=>({...scenario.seats[seat],id:'seat'+seat,name:'Seat '+seat}));
  const first=presets[0].disposition,second=presets[1].disposition;
  const pair:[string,string]=[scenario.missionPack.primary[first][second],scenario.missionPack.primary[second][first]];
  const layout=scenario.layouts.find(l=>matchesMissionPair(l.missionPair,pair))!;
  const shot=(state:import('@techlab/protocol').Snapshot,seat:1|2):import('@techlab/protocol').Command['action']=>{
    const attacker=state.models!.find(m=>m.owner===seat&&m.position)!;
    const target=state.models!.find(m=>m.owner!==seat&&m.position)!;
    const weapons=boardModelProfile(state,attacker)!.weapons!;
    const weapon=weapons.findIndex(w=>w.name===(seat===1?'Bio-plasmic cannon':'Bolt Pistol'));
    assert.ok(weapon>=0);
    return {type:'proposeShot',attacker:attacker.id,target:target.id,weapon,weaponCount:1};
  };
  const server=Fastify();
  const registry=await registerLocalPracticeApi(server,{config:scenario.config,presets,versions:[
    {id:'test-baseline',fingerprint:'a'.repeat(64),rulesVersion:scenario.config.rulesVersion,admission:'baseline'},
  ],activeVersion:'test-baseline',choose:async(state,seat,opts)=>{
    // Deterministic window driver, not an opponent-strength assertion. Every
    // proposed shot/approval resolves through the real engine on the socket.
    if(state.pending?.type==='shot')return {action:{type:'approve'},explanation:['test defender confirms'],elapsedMs:0,fallback:false,simulations:0};
    if(state.attackRollWindow)return choosePracticeAction(state,seat,opts);
    if(state.phase===2&&state.active===seat&&!state.pending&&!state.lastShot)
      return {action:shot(state,seat),explanation:['test attacker proposes real weapon'],elapsedMs:0,fallback:false,simulations:0};
    return undefined;
  }});
  await server.listen({host:'127.0.0.1',port:0});
  t.after(()=>server.close());
  const port=(server.server.address() as import('node:net').AddressInfo).port;
  const base='http://127.0.0.1:'+port,headers={host:'127.0.0.1:'+port,origin:base};
  const until=async(f:()=>boolean)=>{
    for(let i=0;i<300;i++){if(f())return;await new Promise(r=>setTimeout(r,20));}
    throw Error('did not observe required reaction');
  };
  for(const attacker of [1,2] as const){
    const response=await server.inject({method:'POST',url:'/api/practice/create',headers,payload:{
      humanRoster:'seat1',botRoster:'seat2',humanDisposition:first,botDisposition:second,layout:layout.id,humanSeat:1}});
    assert.equal(response.statusCode,200,response.body);
    const code=response.json().code,cookie=String(response.headers['set-cookie']).split(';')[0];
    const s=registry.sessions.get(code)!;
    // Isolated fixture: actual registered models placed on an empty board at
    // a legal range; new match seed, no override or manual outcome. This
    // reaches both reaction directions quickly instead of depending on whether
    // an entire strategic test game happens to choose a ranged attack.
    const seeded=s.simulator.snapshot();
    const own=seeded.models!.find(m=>m.owner===1&&m.name==='Exocrine')!,opp=seeded.models!.find(m=>m.owner===2&&m.name==='Lord Exultant')!;
    assert.ok(own&&opp);
    seeded.models=seeded.models!.map(m=>({...m,position:m.id===own.id?{x:20,y:20}:m.id===opp.id?{x:28,y:20}:null}));
    seeded.firstPlayer=1;seeded.active=attacker;seeded.phase=2;seeded.round=2;seeded.pending=null;
    seeded.layout={id:'local-practice-reaction',name:'Test-only clear table',terrain:[],objectives:[]};
    seeded.setup={sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}};
    const sim=new PracticeSimulator({...scenario.config,layouts:[seeded.layout]},seeded,777);
    s.simulator=sim;s.stopped=undefined;
    const ws=new WS(base.replace('http','ws')+'/api/practice/sessions/'+code+'/live',{headers:{Cookie:cookie,Origin:base}});
    t.after(()=>ws.close());
    await new Promise<void>((resolve,reject)=>{ws.once('open',resolve);ws.once('error',reject)});
    const send=async(action:import('@techlab/protocol').Command['action'])=>{
      const id=randomUUID();
      return new Promise<any>((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('socket reply timeout')),5_000);
        const listener=(raw:import('ws').RawData)=>{
          const value=JSON.parse(raw.toString());if(value.id!==id)return;
          clearTimeout(timer);ws.off('message',listener);resolve(value);
        };
        ws.on('message',listener);ws.send(JSON.stringify({action,id,version:sim.version}));
      });
    };
    if(attacker===1){
      const ack=await send(shot(sim.observe(1),1));assert.equal(ack.type,'ack',JSON.stringify(ack));
      await until(()=>sim.events().some(e=>e.actor===2&&e.action.type==='approve'));
      assert.equal(sim.events()[0].actor,1);assert.equal(sim.events()[0].action.type,'proposeShot');
    }else{
      await until(()=>sim.snapshot().pending?.type==='shot'||!!s.stopped);
      assert.equal(sim.snapshot().pending?.type,'shot',s.stopped);
      const version=sim.version;
      await new Promise(r=>setTimeout(r,150));
      assert.equal(sim.version,version,'bot cannot resolve human pending defence');
      const ack=await send({type:'approve'});assert.equal(ack.type,'ack',JSON.stringify(ack));
      assert.ok(sim.events().some(e=>e.actor===1&&e.action.type==='approve'));
    }
    assert.ok(sim.events().some(e=>e.action.type==='proposeShot'));
    await new Promise<void>(resolve=>{ws.once('close',()=>resolve());ws.close()});
  }
});

test('local registry pins synthetic V2, V3 and deterministic role artifacts with their sealed budgets',async t=>{
  // Temporary zero-weight models and a deterministic descriptor, not
  // actually admitted candidates. local-server.ts is the independent-admission boundary; this
  // test verifies its registry's contract once it receives a checked artifact.
  const {mkdtemp,writeFile,readFile,rm}=await import('node:fs/promises');
  const {tmpdir}=await import('node:os');
  const {join}=await import('node:path');
  const {createHash}=await import('node:crypto');
  const {PRACTICE_FEATURE_NAMES,PRACTICE_FEATURE_VERSION}=await import('../apps/server/practice/learning.ts');
  const {INTENT_FEATURE_NAMES,INTENT_FEATURE_VERSION}=await import('../apps/server/practice/intent-features-v3.ts');
  const {loadAnyPracticeModel,PRACTICE_INTENT_MODEL_VERSION}=await import('../apps/server/practice/intent-model.ts');
  const scenario=await loadPracticeScenario();
  const rulesVersion=scenario.config.rulesVersion;
  const presets:PracticePreset[]=([1,2] as const).map(seat=>({...scenario.seats[seat],id:'seat'+seat,name:'Seat '+seat}));
  const folder=await mkdtemp(join(tmpdir(),'local-practice-synthetic-models-'));
  t.after(()=>rm(folder,{recursive:true,force:true}));
  const datasetSha256='a'.repeat(64),splitManifestSha256='b'.repeat(64);
  const shared={rulesVersion,datasetSha256,splitManifestSha256};
  const vec=(names:readonly string[],value:number)=>names.map(()=>value);
  const v2zero=vec(PRACTICE_FEATURE_NAMES,0),v3zero=vec(INTENT_FEATURE_NAMES,0);
  const sampleMetrics={changedVsBaseline:0,distinctParents:1,groups:1,informativeGroups:1,
    informativeOptimalChoiceRate:1,informativePairs:1,meanLossDiff:0,optimalChoiceRate:1,
    pairwiseAccuracy:1,shortVpRegret:0,terminalRegret:0};
  const v2body={...shared,version:'practice-linear-ranker-v1',featureVersion:PRACTICE_FEATURE_VERSION,
    featureNames:PRACTICE_FEATURE_NAMES,weights:v2zero,mean:v2zero,scale:vec(PRACTICE_FEATURE_NAMES,1),limit:12,
    metrics:{},training:{algorithm:'pairwise-logistic',epochs:1,learningRate:.1,l2:0,pairCount:1},
    parity:[{actionId:'fixture',features:v2zero,score:0}]};
  const v3body={...shared,version:PRACTICE_INTENT_MODEL_VERSION,featureVersion:INTENT_FEATURE_VERSION,
    featureNames:INTENT_FEATURE_NAMES,weights:v3zero,mean:v3zero,scale:vec(INTENT_FEATURE_NAMES,1),cap:1,
    epochs:1,learningRate:.1,l2:0,trainingPairs:1,metrics:{train:sampleMetrics,validation:sampleMetrics},
    parity:[{actionId:'fixture',features:v3zero,heuristic:2,score:2}]};
  const writeModel=async(name:string,body:Record<string,unknown>)=>{
    const file=join(folder,name),raw=JSON.stringify(body);await writeFile(file,raw,{mode:0o600});
    const sha256=createHash('sha256').update(raw).digest('hex');
    return loadAnyPracticeModel(file,{rulesVersion,sha256});
  };
  const strategySha256=createHash('sha256').update(await readFile(new URL('../apps/server/practice/strategy.ts',import.meta.url))).digest('hex');
  const roleBody={version:'practice-role-policy-v1',featureVersion:'practice-role-allocation-v1',rulesVersion,splitManifestSha256,
    designEvidenceSha256:'e'.repeat(64),strategySha256,allocation:'role-aware-candidate'};
  const v2=await writeModel('v2.json',v2body),v3=await writeModel('v3.json',v3body),role=await writeModel('role.json',roleBody);
  assert.equal(v2.version,'practice-linear-ranker-v1');
  assert.equal(v3.version,PRACTICE_INTENT_MODEL_VERSION);
  assert.equal(role.version,'practice-role-policy-v1');
  const oldBudget={decisionMs:333,maxSimulationsPerDecision:17,maxDecisionsPerGame:2000,maxGameMs:600000};
  const newBudget={...oldBudget,decisionMs:444,maxSimulationsPerDecision:29};
  const roleBudget={...oldBudget,decisionMs:555,maxSimulationsPerDecision:31};
  const server=Fastify();
  t.after(()=>server.close());
  const {sessions}=await registerLocalPracticeApi(server,{config:scenario.config,presets,versions:[
    {id:'baseline',admission:'baseline',fingerprint:'c'.repeat(64),rulesVersion},
    {id:'synthetic-v2',admission:'verified',fingerprint:v2.sha256,rulesVersion,model:v2,search:false,budget:oldBudget},
    {id:'synthetic-v3',admission:'verified',fingerprint:v3.sha256,rulesVersion,model:v3,search:true,budget:newBudget},
    {id:'synthetic-role',admission:'verified',fingerprint:role.sha256,rulesVersion,model:role,search:false,budget:roleBudget},
  ],activeVersion:'baseline',choose:async()=>undefined});
  const headers={host:'127.0.0.1:4234',origin:'http://127.0.0.1:4234'};
  const first=presets[0].disposition,second=presets[1].disposition;
  const pair:[string,string]=[scenario.missionPack.primary[first][second],scenario.missionPack.primary[second][first]];
  const layout=scenario.layouts.find(l=>matchesMissionPair(l.missionPair,pair))!;
  const payload={humanRoster:'seat1',botRoster:'seat2',humanDisposition:first,botDisposition:second,layout:layout.id,humanSeat:1};
  const change=async(version:string)=>server.inject({method:'POST',url:'/api/practice/models/active',headers,payload:{version}});
  const create=async(modelVersion?:string)=>{
    const response=await server.inject({method:'POST',url:'/api/practice/create',headers,payload:{...payload,modelVersion}});
    assert.equal(response.statusCode,200,response.body);return sessions.get(response.json().code)!;
  };
  const base=await create();assert.equal(base.version.model,undefined);
  assert.equal((await change('synthetic-v2')).statusCode,200);const old=await create();
  assert.equal((await change('synthetic-v3')).statusCode,200);const next=await create();
  assert.equal((await change('synthetic-role')).statusCode,200);const allocated=await create();
  assert.equal((await change('baseline')).statusCode,200);
  assert.equal((await change('non-admitted-v3')).statusCode,400);
  assert.equal((await change('non-admitted-role')).statusCode,400);
  assert.equal((await server.inject({method:'POST',url:'/api/practice/create',headers,payload:{...payload,modelVersion:'non-admitted-role'}})).statusCode,400);
  assert.equal((await server.inject({method:'POST',url:'/api/practice/create',headers,payload:{...payload,modelVersion:'non-admitted-v3'}})).statusCode,400);
  const cfg=(await server.inject({url:'/api/practice/config',headers})).json();
  assert.equal(cfg.activeVersion,'baseline');assert.equal(cfg.versions.length,4);
  assert.ok(cfg.versions.every((v:any)=>!Object.hasOwn(v,'model')));
  assert.deepEqual(old.version.budget,oldBudget);assert.equal(old.version.search,false);
  assert.equal(old.version.model?.version,'practice-linear-ranker-v1');assert.equal(old.version.model?.sha256,v2.sha256);
  assert.deepEqual(next.version.budget,newBudget);assert.equal(next.version.search,true);
  assert.equal(next.version.model?.version,PRACTICE_INTENT_MODEL_VERSION);assert.equal(next.version.model?.sha256,v3.sha256);
  assert.notEqual(next.version.model,v3);
  assert.deepEqual(allocated.version.budget,roleBudget);assert.equal(allocated.version.search,false);
  assert.equal(allocated.version.model?.version,'practice-role-policy-v1');
  assert.equal(allocated.version.model?.sha256,role.sha256);assert.notEqual(allocated.version.model,role);
  assert.equal('weights' in allocated.version.model!,false);
  assert.equal(base.version.id,'baseline');assert.equal(base.version.model,undefined);
  // An artifact/rules hash that differs from the manifest-derived registry
  // entry is rejected rather than being treated as another model.
  for(const version of [
    {id:'bad-sha',admission:'verified' as const,fingerprint:'d'.repeat(64),rulesVersion,model:v3,budget:newBudget},
    {id:'bad-rules',admission:'verified' as const,fingerprint:v3.sha256,rulesVersion,model:{...v3,rulesVersion:'old-rules'},budget:newBudget},
    {id:'bad-role-sha',admission:'verified' as const,fingerprint:'d'.repeat(64),rulesVersion,model:role,budget:roleBudget},
    {id:'bad-role-rules',admission:'verified' as const,fingerprint:role.sha256,rulesVersion,model:{...role,rulesVersion:'old-rules'},budget:roleBudget},
  ]){
    const invalidServer=Fastify();
    try{await assert.rejects(registerLocalPracticeApi(invalidServer,{config:scenario.config,presets,
      versions:[version],activeVersion:version.id,choose:async()=>undefined}),/Invalid\/incompatible practice model version/);}
    finally{await invalidServer.close();}
  }
});
