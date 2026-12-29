import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, coherence, overlapsAt, type Roster,type Snapshot,type Command} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {maskSnapshot} from '../apps/server/replay-view.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {candidateCoverage,decisionOwners,generateCandidates,isPracticeAction,legalActions,mustWait} from '../apps/server/practice/candidates.ts';

function roster(name:string,count=1):Roster {
  return [{name,models:[{name,count,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,
    keywords:['INFANTRY'],footprint:{shape:'round',diameter:32},weapons:[
      {name:'Boltgun',range:12,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]},
      {name:'Knife',range:null,attacks:2,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}
    ]}]}];
}
function position(phase=1,count=1):Snapshot{
  let s=applyAction(initial,[],1,{type:'setRoster',roster:roster('Alpha',count)}).state;
  s=applyAction(s,[],2,{type:'setRoster',roster:roster('Beta')}).state;
  return {...s,firstPlayer:1,active:1,phase,pending:null,
    scores:{1:{primary:0,secondary:0,cp:1},2:{primary:0,secondary:0,cp:1}},
    layout:{id:'plain',name:'Plain',terrain:[],objectives:[{name:'marker',marker:{x:24,y:20}}]},
    models:s.models!.map((m,i)=>({...m,position:{x:m.owner===1?20+1.5*i:30,y:20}}))};
}
test('movement candidates are deterministic, only owned, checked and coherent; rejects overlap and separation',()=>{
  const s=position(1,2);
  const before=structuredClone(s);
  const c=generateCandidates(s,1,{maxCandidates:12});
  assert.deepEqual(c,generateCandidates(s,1,{maxCandidates:12}));
  assert.deepEqual(s,before);assert.deepEqual(generateCandidates(s,2),[]);
  const moves=c.filter(x=>x.action.type==='reformUnit');
  assert.ok(moves.length>0);for(const choice of moves){
    const after=withEvaluationSeed(6,()=>applyAction(s,[],1,choice.action)).state;
    const ours=after.models!.filter(m=>m.owner===1);
    assert.ok(coherence(ours));
    for(const m of ours)assert.ok(!overlapsAt(m,m.position!,m.angle??0,after.models!));
  }
  const [a,b]=s.models!,enemy=s.models!.at(-1)!;
  const bad:Command['action'][]=[
    {type:'reformUnit',id:a.id,moves:[{id:a.id,position:enemy.position!},{id:b.id,position:{x:31,y:20}}]},
    {type:'reformUnit',id:a.id,moves:[{id:a.id,position:{x:14,y:20}},{id:b.id,position:{x:27,y:20}}]},
    {type:'reformUnit',id:a.id,override:'manual',moves:[{id:a.id,position:{x:59,y:20}}]},
  ];
  assert.deepEqual(legalActions(s,1,bad),[]);
});
test('automatic shooting candidate legal at range; no attack out of range or when other player owns window',()=>{
  const s=position(2),attacks=generateCandidates(s,1).filter(x=>x.kind==='attack');
  assert.ok(attacks.length);
  const after=applyAction(s,[],1,attacks[0].action).state;
  assert.equal(after.pending?.type,'shot');
  assert.deepEqual(decisionOwners(after),[2]);
  assert.equal(mustWait(after,1),true);
  assert.deepEqual(generateCandidates(after,1),[]);
  assert.ok(generateCandidates(after,2).some(x=>x.action.type==='approve'));
  const farther=structuredClone(s);farther.models![1].position={x:45,y:20};
  assert.ok(!generateCandidates(farther,1).some(x=>x.kind==='attack'));
});
test('forced attack-roll prompt uses visible owner/choice only; hidden trace and future seed cannot alter candidates',()=>{
  const s=position(2);
  const pending=applyAction(s,[],1,{type:'proposeShot',attacker:s.models![0].id,target:s.models![1].id,weapon:0}).state;
  const attackRollWindow={owner:1,approver:2,source:s.models![0].id,stage:'lethalHits',rule:'Lethal Hits',lethalCriticalHits:3,approval:{},trace:[1,2,3],choices:[]} as NonNullable<Snapshot['attackRollWindow']>;
  const full={...pending,attackRollWindow};
  const hidden={...full,attackRollWindow:{...attackRollWindow,trace:[6,6,6]}};
  const a=generateCandidates(maskSnapshot(full,1),1,{seed:1});
  const b=generateCandidates(maskSnapshot(hidden,1),1,{seed:9});
  assert.deepEqual(a,b);assert.deepEqual(a.map(x=>x.action),[{type:'resolveAttackRoll',choice:{lethalAutoWounds:3}}]);
  assert.equal(a[0].validation,'public-window');
  assert.deepEqual(generateCandidates(maskSnapshot(full,2),2),[]);
});
test('elapsed search still returns a legal fallback and rejects administrative outcomes',()=>{
  const s=position(1);
  const c=generateCandidates(s,1,{deadlineMs:performance.now()-10});
  assert.equal(c.length,1);
  assert.equal(c[0].validation,'engine');
  const blocked:Command['action'][]=[
    {type:'setCP',value:999},{type:'proposeScore',category:'primary',value:999},
    {type:'editModelFreely',id:s.models![0].id,wounds:99},
    {type:'rollBattleShock',id:s.models![0].id,dice:[6,6]},
    {type:'setWounds',id:s.models![1].id,wounds:0},
    {type:'endMatch',reason:'cheat'},
  ];
  assert.ok(blocked.every(a=>!isPracticeAction(a)));
  assert.deepEqual(legalActions(s,1,[...blocked,{type:'endMatch',reason:'Завершено пять раундов'}]),[]);
  const final={...s,round:5,phase:4,finalScoring:true as const};
  assert.ok(generateCandidates(final,1).some(x=>x.action.type==='endMatch'));
});
test('illegal support profiles fail preflight',()=>{
  const a=roster('Alpha'),b=roster('Beta');
  assert.equal(candidateCoverage({1:a,2:b}).supported,true);
  b[0].models[0].keywords=['AIRCRAFT'];b[0].models[0].footprint=null;
  const report=candidateCoverage({1:a,2:b});
  assert.equal(report.supported,false);assert.ok(report.issues.some(i=>i.includes('missing measured footprint')));assert.ok(report.issues.some(i=>i.includes('unsupported deployment')));
});
test('sealed mission choices do not change another seat’s candidate list',async()=>{
  const {loadPracticeScenario,bootstrapPractice}=await import('../apps/server/practice/scenarios.ts');
  const scenario=await loadPracticeScenario();
  const sim=await bootstrapPractice(scenario,9);
  const config={layouts:scenario.layouts,missionPack:scenario.missionPack};
  let s=sim.snapshot();
  for(const seat of [1,2] as const){
    const option=generateCandidates(s,seat,config).find(x=>x.action.type==='selectFactionWarlord');
    if(option)s=applyAction(s,[],seat,option.action,scenario.layouts,scenario.missionPack).state;
  }
  const a=applyAction(s,[],1,{type:'chooseDisposition',disposition:scenario.seats[1].disposition},scenario.layouts,scenario.missionPack).state;
  const b={...a,missions:{...a.missions!,privateDispositions:{1:scenario.missionPack.dispositions.find(x=>x!==scenario.seats[1].disposition)!}}};
  const options=(state:Snapshot)=>generateCandidates(maskSnapshot(state,2),2,config);
  assert.deepEqual(options(a),options(b));assert.ok(options(a).length);
  assert.deepEqual(decisionOwners(maskSnapshot(a,2),config),[2]);
});
test('reserve placement candidates reject late or illegal ingress and validate actual positions',()=>{
  const s=position(1);s.round=2;
  s.setup={sideWinner:1,defender:1,ready:[1,2],declared:[1,2],
    formations:{1:{reserves:[0],deepStrike:[],passengers:[]},2:{reserves:[],passengers:[]}},
    deployment:{next:null,completed:['2-0'],skip:[]}};
  s.layout!.zones={defender:[{x:0,y:0},{x:12,y:0},{x:12,y:44},{x:0,y:44}],attacker:[{x:48,y:0},{x:60,y:0},{x:60,y:44},{x:48,y:44}]};
  s.models![0].position=null;
  const wrong:Command['action']={type:'arriveUnit',id:s.models![0].id,placements:[{id:s.models![0].id,position:s.models![1].position!}]};
  assert.deepEqual(legalActions(s,1,[wrong]),[]);
  const got=generateCandidates(s,1,{expanded:true,maxCandidates:8}).filter(c=>c.action.type==='arriveUnit');
  assert.ok(got.length,'legal edge position expected');
  const next=applyAction(s,[],1,got[0].action).state;
  assert.ok(next.models![0].position);
  const first={...s,round:1};
  assert.equal(generateCandidates(first,1).some(c=>c.action.type==='arriveUnit'),false);
});
test('Fight after both pile-in passes: melee proposal omits ranged weaponCount',()=>{
  const s=position(4);
  s.active=2;s.round=3;
  s.models![0].position={x:20,y:20};s.models![1].position={x:21.5,y:20};
  s.fightMovement={phase:'3:2:4',pileIn:{passes:[2,1],moved:['2-0','1-0']},consolidate:{passes:[],moved:[]},initialEngagement:['1-0','2-0']};
  assert.deepEqual(decisionOwners(s),[2]);
  const choices=generateCandidates(s,2);
  const attack=choices.find(c=>c.action.type==='proposeShot'&&c.action.mode==='melee');
  assert.ok(attack,'a legal melee choice must exist after pile-in');
  assert.equal('weaponCount' in attack.action,false);
  const applied=withEvaluationSeed(100,()=>applyAction(s,[],2,attack.action)).state;
  assert.ok(applied.pending,'Fight proposal creates the normal approval window');
});
test('engine probe counters include rejected attempts and respect hard cap',()=>{
  const s=position(1);
  let probes=0;
  const choices=generateCandidates(s,1,{maxEngineProbes:3,onEngineProbe:()=>probes++,validate:()=>false});
  assert.deepEqual(choices,[]);assert.equal(probes,3);
  assert.deepEqual(generateCandidates(s,1,{maxEngineProbes:0}),[]);
  probes=0;
  const legal=generateCandidates(s,1,{maxEngineProbes:1,onEngineProbe:()=>probes++});
  assert.equal(probes,1);assert.ok(legal.length<=1);
});

test('Movement establishes legal pass before optional probes exhaust budget',()=>{
  const s=position(1);
  const attempted:Command['action'][]=[];
  let probes=0;
  const opts={maxEngineProbes:2,onEngineProbe:()=>probes++,validate:(input:Snapshot,seat:1|2,action:Command['action'])=>{
    attempted.push(action);
    if(action.type!=='request')return false;
    return !!applyAction(input,[],seat,action).state;
  }};
  const choices=generateCandidates(s,1,opts);
  assert.equal(probes,2);
  assert.deepEqual(attempted[0],{type:'request'});
  assert.deepEqual(choices.map(c=>c.action),[{type:'request'}]);
  assert.equal(choices[0].validation,'engine');
});

test('Engrammatic Logic belongs to inactive Necrons player and both use/skip resolve opening',()=>{
  const warden=roster('Royal Warden');warden[0].models[0].rules=['Engrammatic Logic'];
  warden[0].models[0].keywords=['NECRONS','CHARACTER','INFANTRY'];
  const ally=roster('Immortals');ally[0].models[0].keywords=['NECRONS','INFANTRY'];
  let s=applyAction(initial,[],1,{type:'setRoster',roster:[...warden,...ally]}).state;
  s=applyAction(s,[],2,{type:'setRoster',roster:roster('Enemy')}).state;
  s={...s,firstPlayer:2,active:2,phase:2,phaseOpening:'1:2:2',pending:null,
    models:s.models!.map(m=>({...m,position:{x:m.id==='1-0-0-0'?20:m.id==='1-1-0-0'?26:40,y:20},
      battleShocked:m.id==='1-1-0-0'}))};
  assert.deepEqual(decisionOwners(s),[1]);
  assert.deepEqual(generateCandidates(s,2),[]);
  const c=generateCandidates(s,1);
  const use=c.find(v=>v.action.type==='useMoraleAbility');
  const skip=c.find(v=>v.action.type==='skipPhaseMoraleRecovery');
  assert.ok(use&&skip);
  const recovered=applyAction(s,[],1,use.action).state;
  assert.equal(recovered.models!.find(m=>m.id==='1-1-0-0')!.battleShocked,false);
  assert.deepEqual(decisionOwners(recovered),[2]);
  const declined=applyAction(s,[],1,skip.action).state;
  assert.equal(declined.phaseMoraleRecoveryPassed?.[1],'1:2:2');
  assert.equal(declined.models!.find(m=>m.id==='1-1-0-0')!.battleShocked,true);
  assert.deepEqual(decisionOwners(declined),[2]);
});

test('accepted engine callbacks expose independent, masked hypothesis and stop after deadline',()=>{
  const s=position(1);
  const callbacks:{action:Command['action'];after?:Snapshot}[]=[];
  const before=structuredClone(s);
  const opts={deadlineMs:performance.now()+10_000,onLegalCandidate:(candidate:ReturnType<typeof generateCandidates>[number],after?:Snapshot)=>{
    callbacks.push({action:candidate.action,after});opts.deadlineMs=performance.now()-1;
  }};
  const got=generateCandidates(s,1,opts);
  assert.equal(callbacks.length,1);
  assert.deepEqual(got.map(c=>c.action),callbacks.map(c=>c.action));
  assert.ok(callbacks[0].after?.pending);
  assert.deepEqual(s,before);
  const custom:unknown[]=[];
  generateCandidates(s,1,{maxCandidates:1,validate:()=>true,onLegalCandidate:(_c,after)=>custom.push(after)});
  assert.deepEqual(custom,[undefined]);
});

test('public attack-roll decisions stream without a hidden hypothesis or probe',()=>{
  const s=position(2);
  const pending=applyAction(s,[],1,{type:'proposeShot',attacker:s.models![0].id,target:s.models![1].id,weapon:0}).state;
  const attackRollWindow={owner:1,approver:2,source:s.models![0].id,stage:'lethalHits',rule:'Lethal Hits',lethalCriticalHits:2,approval:{},trace:[6,6],choices:[]} as NonNullable<Snapshot['attackRollWindow']>;
  let probes=0;const callbacks:unknown[]=[];
  const got=generateCandidates(maskSnapshot({...pending,attackRollWindow},1),1,{onEngineProbe:()=>probes++,
    onLegalCandidate:(c,after)=>callbacks.push({action:c.action,after})});
  assert.equal(probes,0);
  assert.deepEqual(callbacks,got.map(c=>({action:c.action,after:undefined})));
});
test('Fall Back mode is offered only when a coherent finish route is known',()=>{
  const s=position(1);
  s.models![0].position={x:20,y:20};s.models![1].position={x:21.5,y:20};
  const viable=generateCandidates(s,1,{maxEngineProbes:12});
  const ordered=viable.find(c=>c.action.type==='declareFallBack'&&c.action.mode==='ordered');
  assert.ok(ordered);
  const drafted=applyAction(s,[],1,ordered.action).state;
  const finish=generateCandidates(drafted,1,{maxEngineProbes:12}).find(c=>c.action.type==='finishFallBack');
  assert.ok(finish);
  assert.equal(applyAction(drafted,[],1,finish.action).state.fallBacks?.['1-0'].moved,true);
  // 1" of movement cannot clear engagement from directly adjacent bases.
  const trapped=structuredClone(s);trapped.models![0].movement=1;
  const noRoute=generateCandidates(trapped,1,{maxEngineProbes:12});
  assert.ok(!noRoute.some(c=>c.action.type==='declareFallBack'));
  assert.ok(noRoute.some(c=>c.action.type==='request'));
});

test('ordinary movement probes different units before exhausting a blocked first unit',()=>{
  let s=applyAction(initial,[],1,{type:'setRoster',roster:[...roster('Alpha'),...roster('Gamma')]}).state;
  s=applyAction(s,[],2,{type:'setRoster',roster:roster('Beta')}).state;
  s={...s,firstPlayer:1,active:1,phase:1,pending:null,
    models:s.models!.map(m=>({...m,position:{x:m.owner===1?20:40,y:m.id==='1-1-0-0'?30:20}}))};
  const attempts:string[]=[];
  const got=generateCandidates(s,1,{maxEngineProbes:4,validate:(_s,_seat,a)=>{
    if(a.type==='request')return true;
    if(a.type==='reformUnit'){attempts.push(a.id);return a.id.startsWith('1-1');}
    return false;
  }});
  assert.ok(attempts.includes('1-0-0-0'));assert.ok(attempts.includes('1-1-0-0'));
  assert.ok(got.some(c=>c.action.type==='reformUnit'&&c.action.id==='1-1-0-0'));
});


// Actual terminal observations from exact replay of seven stalled games.
// These fixtures are regression evidence only, never lesson/training examples:
// no game outcomes, raw random tape, or future state enter the test.
test('required Punishment and post-shot windows recover before competing phase actions',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {contentHash}=await import('../apps/server/practice/simulator.ts');
  const {observePlayer}=await import('../apps/server/practice/observation.ts');
  const {punishmentTargetOptions,activePostShotChoice}=await import('@techlab/protocol');
  type Choice={owner:1|2;action:Command['action']};
  type Row={id:string;sourceTapePrefixSha:string;observationSha:string;seat:1|2;observation:Snapshot;expected:Choice;next?:Choice};
  const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-required-windows-real.json',import.meta.url),'utf8')) as {
    version:string;rows:Row[]};
  assert.equal(fixture.version,'required-window-legality-regression-v1');
  assert.equal(fixture.rows.length,7);
  assert.equal(fixture.rows.filter(r=>r.expected.action.type==='choosePunishmentTargets').length,4);
  assert.equal(fixture.rows.filter(r=>r.expected.action.type==='resolvePostShotImpact').length,3);
  for(const row of fixture.rows){
    const s=row.observation,context=row.id;
    assert.equal(contentHash(s),row.observationSha,context);
    assert.match(row.sourceTapePrefixSha,/^[a-f0-9]{64}$/);
    assert.equal(s.rosterSources,undefined,context);
    assert.equal(s.missions?.privateChoices,undefined,context);
    assert.equal(s.missions?.privateDispositions,undefined,context);
    assert.equal(s.setup?.privateFormations,undefined,context);
    const {owner,action}=row.expected;
    assert.deepEqual(decisionOwners(observePlayer(s,owner)),[owner],context+' routed real owner');
    const opponent=owner===1?2:1;
    assert.deepEqual(generateCandidates(observePlayer(s,opponent),opponent),[],context+' competing owner waits');
    const candidates=generateCandidates(observePlayer(s,owner),owner,{maxEngineProbes:16});
    assert.ok(candidates.some(c=>contentHash(c.action)===contentHash(action)),context+' engine-known required choice exists');
    assert.ok(candidates.every(c=>c.action.type===action.type),context+' no unrelated phase action');
    const after=withEvaluationSeed(12345,()=>applyAction(structuredClone(s),[],owner,action,[s.layout!],s.missions!.pack)).state;
    if(action.type==='choosePunishmentTargets'){
      assert.equal(punishmentTargetOptions(after,owner),undefined,context+' initial mark chosen');
      assert.deepEqual(after.punishmentMarks?.[owner]?.units,action.units,context);
    }else{
      assert.equal(activePostShotChoice(after),undefined,context+' post-shot effect resolved');
      assert.ok(row.next&&after.proximityMove,context+' genuine defender reaction still pending');
      assert.deepEqual(decisionOwners(observePlayer(after,row.next.owner)),[row.next.owner],context+' defender now owns window');
      const next=generateCandidates(observePlayer(after,row.next.owner),row.next.owner,{maxEngineProbes:64});
      assert.ok(next.some(c=>contentHash(c.action)===contentHash(row.next!.action)),context+' legal defender decline available');
      const finished=withEvaluationSeed(12345,()=>applyAction(structuredClone(after),[],row.next!.owner,row.next!.action,[s.layout!],s.missions!.pack)).state;
      assert.equal(finished.proximityMove,undefined,context+' reactive window resolved without edit or override');
    }
    assert.equal(contentHash(s),row.observationSha,context+' source snapshot unchanged');
  }
});

test('real Multi-threat Eliminator goes from reactive shooter declaration to the opponent approval',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {contentHash}=await import('../apps/server/practice/simulator.ts');
  const {observePlayer}=await import('../apps/server/practice/observation.ts');
  const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-reactive-shooting-real.json',import.meta.url),'utf8')) as {
    version:string;sourceTapePrefixSha:string;observationSha:string;preShotSha:string;observation:Snapshot;preShot:Snapshot};
  assert.equal(fixture.version,'reactive-shooting-approval-regression-v1');
  assert.match(fixture.sourceTapePrefixSha,/^[a-f0-9]{64}$/);
  const s=fixture.observation,pre=fixture.preShot;
  assert.equal(contentHash(s),fixture.observationSha);assert.equal(contentHash(pre),fixture.preShotSha);
  for(const observation of [s,pre]){
    assert.equal(observation.rosterSources,undefined);
    assert.equal(observation.missions?.privateChoices,undefined);
    assert.equal(observation.missions?.privateDispositions,undefined);
    assert.equal(observation.setup?.privateFormations,undefined);
    assert.equal(observation.proximityMove?.owner,2);
    assert.ok(observation.proximityMove?.options.some(o=>o.rule==='Multi-threat Eliminator'&&o.shooting));
  }
  const shot={type:'proposeShot' as const,attacker:'2-4-0-0',target:'1-0-0-0',weapon:0,weaponCount:1};
  assert.equal(pre.pending,null);
  assert.deepEqual(decisionOwners(pre),[2]);
  assert.deepEqual(generateCandidates(observePlayer(pre,1),1),[]);
  assert.ok(generateCandidates(pre,2).some(c=>contentHash(c.action)===contentHash(shot)));
  assert.ok(!generateCandidates(pre,2).some(c=>c.action.type==='approve'));
  const declared=withEvaluationSeed(123,()=>applyAction(structuredClone(pre),[],2,shot,[pre.layout!],pre.missions!.pack)).state;
  assert.equal(declared.pending?.type,'shot');
  assert.deepEqual(declared.pending?.approvals,[2]);
  assert.deepEqual(decisionOwners(s),[1]);
  assert.deepEqual(generateCandidates(observePlayer(s,2),2),[]);
  assert.deepEqual(generateCandidates(s,1,{maxEngineProbes:16}).map(c=>c.action),[{type:'approve'}]);
  const approve=(seat:1|2)=>withEvaluationSeed(123,()=>applyAction(structuredClone(s),[],seat,{type:'approve'},[s.layout!],s.missions!.pack));
  assert.throws(()=>approve(2),/Вы уже подтвердили/);
  assert.throws(()=>applyAction(structuredClone(s),[],2,{type:'skipProximityMove',unit:'2-4'},[s.layout!],s.missions!.pack),/Сначала завершите подтверждение/);
  const after=approve(1).state;
  assert.equal(after.pending,null);
  assert.equal(after.proximityMove,undefined);
  assert.ok(after.lastShot);
  assert.equal(contentHash(s),fixture.observationSha);
});

test('Code Chivalric is generated in the owned setup window before formation for either seat',()=>{
  for(const seat of [1,2] as const){
    const opponent=seat===1?2:1;
    const knight=roster('Knight Errant');
    Object.assign(knight[0].models[0],{keywords:['IMPERIAL KNIGHTS','VEHICLE','CHARACTER','TITANIC','Warlord'],rules:['Code Chivalric']});
    let s=applyAction(initial,[],opponent,{type:'setRoster',roster:roster('Opponent')}).state;
    s=applyAction(s,[],seat,{type:'setRoster',roster:knight,armyFaction:'Imperial Knights',detachments:['Valourstrike Lance']}).state;
    s={...s,layout:{id:'plain',name:'Plain',terrain:[],objectives:[]},setup:{sideWinner:opponent,defender:seat,ready:[],declared:[]}};
    const cs=generateCandidates(s,seat);
    assert.equal(cs.length,9);
    assert.ok(cs.every(c=>c.action.type==='selectChivalricOath'&&c.validation==='engine'));
    assert.ok(generateCandidates(s,opponent).some(c=>c.action.type==='declareFormation'));
    const first=cs[0].action;
    const swore=applyAction(s,[],seat,first).state;
    assert.ok(swore.chivalricOaths?.[seat]);
    assert.ok(!generateCandidates(swore,seat).some(c=>c.action.type==='selectChivalricOath'));
    const formation=generateCandidates(swore,seat).find(c=>c.action.type==='declareFormation');
    assert.ok(formation);
    const declared=applyAction(swore,[],seat,formation.action).state;
    assert.ok(declared.setup?.declared?.includes(seat));
    assert.deepEqual(generateCandidates(declared,seat),[]);
  }
});

test('mandatory Code Chivalric tyrant targets living enemy CHARACTER model IDs including attached/reserved for either seat',()=>{
  for(const seat of [1,2] as const){
    const enemy=seat===1?2:1;
    const s=position(0,2);
    s.armyFactions={[seat]:'Imperial Knights'};
    s.chivalricOaths={[seat]:{deed:'tyrant',quality:'valour'}};
    const member=s.models!.find(m=>m.owner===enemy)!;
    // Existing group leader remains a non-CHARACTER bodyguard. The
    // attached CHARACTER has its own exact model ID within the same unit.
    const attached={...member,id:enemy+'-0-1-0',name:'Attached CHARACTER',keywords:['INFANTRY','CHARACTER'],position:{x:32,y:22}};
    const reserve={...member,id:enemy+'-1-0-0',name:'Reserved CHARACTER',keywords:['CHARACTER'],position:null};
    const dead={...member,id:enemy+'-2-0-0',name:'Destroyed CHARACTER',keywords:['CHARACTER'],wounds:0};
    const own=s.models!.find(m=>m.owner===seat)!;own.keywords=['CHARACTER'];
    s.models!.push(attached,reserve,dead);
    const obs=maskSnapshot(s,seat),before=structuredClone(obs);
    assert.deepEqual(decisionOwners(obs),[seat]);
    const got=generateCandidates(obs,seat);
    assert.deepEqual(got.map(c=>c.action),[attached,reserve].map(m=>({type:'selectChivalricTyrant',target:m.id})));
    assert.ok(got.every(c=>c.validation==='engine'));
    assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[]);
    assert.deepEqual(obs,before);
    for(const c of got){
      const next=applyAction(s,[],seat,c.action).state;
      assert.equal(next.chivalricOaths?.[seat]?.target,c.action.type==='selectChivalricTyrant'?c.action.target:undefined);
    }
    for(const target of [enemy+'-0',member.id,dead.id,own.id])
      assert.throws(()=>applyAction(s,[],seat,{type:'selectChivalricTyrant',target}));
  }
});

test('initial mandatory Singular Purpose selects each exact owning model with legal objectives and enemy units even for inactive seat',()=>{
  for(const seat of [1,2] as const){
    const enemy=seat===1?2:1;
    const s=position(0,2);
    s.active=enemy;s.firstPlayer=enemy;
    s.armies![seat]![0].models[0].rules=['Singular Purpose'];
    const own=s.models!.filter(m=>m.owner===seat);
    const rival=s.models!.find(m=>m.owner===enemy)!;
    // Public reserve target included, destroyed opponent excluded.
    const reserve={...rival,id:enemy+'-1-0-0',position:null};
    const dead={...rival,id:enemy+'-2-0-0',wounds:0};
    s.models!.push(reserve,dead);
    s.layout!.objectives.push({name:'Second',marker:{x:34,y:20}});
    let current=s;
    for(const m of own){
      const obs=maskSnapshot(current,seat),before=structuredClone(obs);
      assert.deepEqual(decisionOwners(obs),[seat]);
      const candidates=generateCandidates(obs,seat);
      assert.ok(candidates.length&&candidates.every(c=>c.action.type==='selectSingularPurpose'&&c.validation==='engine'));
      assert.deepEqual(generateCandidates(maskSnapshot(current,enemy),enemy),[]);
      const choices=candidates.filter(c=>c.action.type==='selectSingularPurpose'&&c.action.id===m.id);
      assert.deepEqual(choices.map(c=>c.action),[
       {type:'selectSingularPurpose',id:m.id,purpose:{objective:0}},
       {type:'selectSingularPurpose',id:m.id,purpose:{objective:1}},
       {type:'selectSingularPurpose',id:m.id,purpose:{target:enemy+'-0'}},
       {type:'selectSingularPurpose',id:m.id,purpose:{target:enemy+'-1'}}
      ]);
      assert.deepEqual(obs,before);
      assert.throws(()=>applyAction(current,[],seat,{type:'selectSingularPurpose',id:m.id,purpose:{target:enemy+'-2'}}));
      assert.throws(()=>applyAction(current,[],seat,{type:'selectSingularPurpose',id:m.id,purpose:{target:seat+'-0'}}));
      const chosen=choices.at(-1)!;
      current=applyAction(current,[],seat,chosen.action).state;
      assert.deepEqual(current.singularPurpose?.[m.id],{target:enemy+'-1'});
      assert.throws(()=>applyAction(current,[],seat,chosen.action));
      assert.ok(!generateCandidates(current,seat).some(c=>c.action.type==='selectSingularPurpose'&&c.action.id===m.id));
    }
    assert.deepEqual(decisionOwners(current),[enemy]);
  }
});

test('mandatory Paroxysm prompt belongs to its inactive owner and only the optional targetless decline is automatic',async()=>{
 const P=await import('@techlab/protocol');
 for(const seat of [1,2] as const){
  const enemy=seat===1?2:1;
  const s=position(4);
  s.active=enemy;s.phaseOpening=P.movementPhaseKey(s);
  s.armies![seat]![0].models[0].rules=['Paroxysm'];
  const source=s.models!.find(m=>m.owner===seat)!;
  const target=s.models!.find(m=>m.owner===enemy)!;
  source.position={x:20,y:20};target.position={x:24,y:20};
  const opts=P.timedEnemyMarkOptions(s,seat,source.id).filter(o=>o.rule.rule==='Paroxysm');
  assert.equal(opts.length,1);assert.ok(opts[0].targets.size);
  assert.ok(P.visibleToShooter(s,source,target));
  const obs=maskSnapshot(s,seat),before=structuredClone(obs),c=generateCandidates(obs,seat);
  assert.deepEqual(decisionOwners(obs),[seat]);
  assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[]);
  const expected={type:'markForTimedEffect',id:source.id,rule:'Paroxysm'};
  assert.deepEqual(c.map(x=>x.action),[expected]);assert.equal(c[0].validation,'engine');
  assert.deepEqual(obs,before);
  const next=applyAction(s,[],seat,c[0].action).state;
  assert.equal(next.timedEnemyMarks?.[opts[0].key]?.rule,'Paroxysm');
  assert.equal(next.timedEnemyMarks?.[opts[0].key]?.target,undefined);
  assert.ok(!P.timedEnemyMarkOptions(next,seat,source.id).some(o=>o.rule.rule==='Paroxysm'));
  assert.ok(!generateCandidates(next,seat).some(x=>x.action.type==='markForTimedEffect'));
  assert.throws(()=>applyAction(next,[],seat,c[0].action));
 }
});
test('Virulent Blessing optional Fight opening belongs to actual owner, decline first, geometry verified targets without assertion or repeat',async()=>{
 const P=await import('@techlab/protocol');
 for(const seat of [1,2] as const){
  const active=seat===1?2:1;
  const s=position(4);
  s.active=active;s.phaseOpening=P.movementPhaseKey(s);
  s.armies![seat]![0].models[0].rules=['Virulent Blessing'];
  const source=s.models!.find(m=>m.owner===seat)!;
  const target=s.models!.find(m=>m.owner===active)!;
  source.position={x:20,y:20};target.position={x:24,y:20};
  const option=P.timedEnemyMarkOptions(s,seat,source.id).find(o=>o.rule.rule==='Virulent Blessing')!;
  assert.ok(option.targets.size);assert.ok(P.visibleToShooter(s,source,target));
  const obs=maskSnapshot(s,seat),before=structuredClone(obs);
  const expected={type:'markForTimedEffect',id:source.id,rule:'Virulent Blessing'} as const;
  assert.deepEqual(decisionOwners(obs),[seat]);assert.deepEqual(generateCandidates(maskSnapshot(s,active),active),[]);
  const positive={...expected,target:target.id.split('-').slice(0,2).join('-')};
  for(const budget of [1,256]){
    let probes=0;
    const c=generateCandidates(obs,seat,{maxCandidates:budget,maxEngineProbes:budget,onEngineProbe:()=>probes++});
    assert.deepEqual(c.map(x=>x.action),budget===1?[expected]:[expected,positive]);
    assert.equal(probes,c.length);assert.ok(c.every(x=>x.validation==='engine'));
  }
  const marked=applyAction(s,[],seat,positive).state;
  assert.equal(marked.timedEnemyMarks?.[option.key]?.target,positive.target);
  assert.throws(()=>applyAction(marked,[],seat,positive));
  assert.throws(()=>applyAction(s,[],active,positive));
  assert.throws(()=>applyAction(s,[],seat,{...positive,target:seat+'-0'}));
  // A unit may be within the printed 24 inches but not publicly visible.
  // Lone Operative is part of the shared protocol visibility predicate.
  const hidden=structuredClone(s);
  hidden.armies![active]![0].models[0].rules=['Lone Operative'];
  const member=hidden.models!.find(m=>m.owner===active)!;
  member.position={x:38,y:20};
  assert.ok(P.timedEnemyMarkOptions(hidden,seat,source.id).some(o=>o.rule.rule==='Virulent Blessing'&&o.targets.has(positive.target)));
  assert.equal(P.visibleToShooter(hidden,hidden.models!.find(m=>m.id===source.id)!,member),false);
  assert.deepEqual(generateCandidates(maskSnapshot(hidden,seat),seat).map(x=>x.action),[expected]);
  assert.throws(()=>applyAction(hidden,[],seat,positive));
  // Preserve the human manual visibility assertion contract explicitly.
  assert.equal(applyAction(hidden,[],seat,{...positive,visible:true}).state.timedEnemyMarks?.[option.key]?.target,positive.target);

  assert.deepEqual(obs,before);
  assert.throws(()=>applyAction(s,[],active,expected));
  const next=applyAction(s,[],seat,expected).state;
  assert.equal(next.timedEnemyMarks?.[option.key]?.rule,'Virulent Blessing');
  assert.equal(next.timedEnemyMarks?.[option.key]?.target,undefined);
  assert.ok(!P.timedEnemyMarkOptions(next,seat,source.id).some(o=>o.rule.rule==='Virulent Blessing'));
  assert.throws(()=>applyAction(next,[],seat,expected));
  assert.ok(!generateCandidates(next,seat).some(x=>x.action.type==='markForTimedEffect'));
  const late={...s,phaseOpening:undefined};
  assert.ok(!P.timedEnemyMarkOptions(late,seat,source.id).some(o=>o.rule.rule==='Virulent Blessing'));
  assert.throws(()=>applyAction(late,[],seat,expected));
 }
});
test('real War Cry Command opening routes inactive Ork owner and resolves both legal choices',async()=>{
  const {readFile}=await import('node:fs/promises');
  const {contentHash,PracticeSimulator}=await import('../apps/server/practice/simulator.ts');
  const {observePlayer}=await import('../apps/server/practice/observation.ts');
  const {canWarCry}=await import('@techlab/protocol');
  const {loadPracticeScenario}=await import('../apps/server/practice/scenarios.ts');
  type Row={source:string;sourceTapePrefixSha:string;seat:1|2;observationSha:string;observation:Snapshot;controls:{action:Command['action'];exact:boolean}[]};
  const fixture=JSON.parse(await readFile(new URL('./fixtures/practice-war-cry-real.json',import.meta.url),'utf8')) as {version:string;rows:Row[]};
  assert.equal(fixture.version,'war-cry-opening-regression-v1');assert.equal(fixture.rows.length,4);
  assert.deepEqual(fixture.rows.map(r=>r.seat).sort(),[1,1,2,2]);
  const base=await loadPracticeScenario();
  for(const row of fixture.rows){
    const s=row.observation,owner=row.seat,active=s.active;
    assert.equal(contentHash(s),row.observationSha,row.source);
    assert.match(row.sourceTapePrefixSha,/^[a-f0-9]{64}$/);
    assert.equal(s.rosterSources,undefined);
    assert.equal(s.missions?.privateChoices,undefined);
    assert.equal(s.missions?.privateDispositions,undefined);
    assert.equal(s.setup?.privateFormations,undefined);
    assert.notEqual(active,owner);assert.ok(canWarCry(s,owner));assert.ok(!canWarCry(s,active));
    assert.deepEqual(decisionOwners(observePlayer(s,active)),[owner]);
    assert.deepEqual(generateCandidates(observePlayer(s,active),active),[]);
    const options={layouts:[s.layout!],missionPack:s.missions!.pack,maxEngineProbes:8};
    const candidates=generateCandidates(s,owner,options);
    assert.deepEqual(candidates.map(c=>c.action),[{type:'warCry',use:false},{type:'warCry',use:true}]);
    assert.ok(candidates.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));
    assert.throws(()=>applyAction(s,[],active,{type:'request'},options.layouts,options.missionPack),/War Cry/);
    for(const choice of candidates){
      const sim=new PracticeSimulator({...base.config,layouts:options.layouts,missionPack:options.missionPack},s,12345);
      assert.equal(choice.action.type,'warCry');
      await assert.rejects(sim.dispatch(active,choice.action),/War Cry/);
      const result=await sim.dispatch(owner,choice.action);
      assert.equal(result.after.phase,0);assert.ok(!canWarCry(result.after,owner));
      assert.equal(result.after.warCry?.[owner]!==undefined,choice.action.use);
      assert.equal(result.after.warCrySkipped?.[owner]!==undefined,!choice.action.use);
      assert.deepEqual(decisionOwners(sim.observe(active)),[active]);
      await assert.rejects(sim.dispatch(owner,choice.action),/War Cry/);
    }
    const closed={...s,phase:1};
    assert.ok(!canWarCry(closed,owner));
    assert.throws(()=>applyAction(closed,[],owner,{type:'warCry',use:true},options.layouts,options.missionPack),/War Cry/);
    assert.equal(contentHash(s),row.observationSha);
  }
});

test('mandatory Neural Disruption follows Battle-shock, uses known Leadership and exact enemy units for both active seats',async()=>{
 const P=await import('@techlab/protocol');
 for(const seat of [1,2] as const){
  const enemy=seat===1?2:1;
  const s=position(0,1);s.active=seat;s.round=2;
  s.armies![seat]![0].models[0].rules=['Neural Disruption'];
  const source=s.models!.find(m=>m.owner===seat)!,target=s.models!.find(m=>m.owner===enemy)!;
  source.position={x:20,y:20};target.position={x:24,y:20};
  s.models!.push({...target,id:enemy+'-1-0-0',position:null},{...target,id:enemy+'-2-0-0',wounds:0},
    {...target,id:enemy+'-3-0-0',position:{x:55,y:20}});
  const expected={type:'useNeuralDisruption',id:source.id,target:enemy+'-0'};
  assert.deepEqual([...P.neuralDisruptionTargets(s,seat,source.id).keys()],[enemy+'-0']);
  assert.deepEqual(decisionOwners(s),[seat]);
  const obs=maskSnapshot(s,seat),before=structuredClone(obs),candidates=generateCandidates(obs,seat);
  assert.deepEqual(candidates.map(c=>c.action),[expected]);assert.equal(candidates[0].validation,'engine');
  assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[]);assert.deepEqual(obs,before);
  const next=withEvaluationSeed(42,()=>applyAction(s,[],seat,candidates[0].action)).state;
  assert.equal(next.neuralDisruptionUsed?.[source.id],2);
  assert.ok(!generateCandidates(next,seat).some(c=>c.action.type==='useNeuralDisruption'));
  assert.throws(()=>applyAction(next,[],seat,candidates[0].action));
  for(const invalid of [enemy+'-1',enemy+'-2',enemy+'-3',seat+'-0',target.id])
   assert.throws(()=>applyAction(s,[],seat,{type:'useNeuralDisruption',id:source.id,target:invalid}));
  const unknown=structuredClone(s);delete unknown.armies![enemy]![0].models[0].leadership;
  assert.deepEqual([...P.neuralDisruptionTargets(unknown,seat,source.id).keys()],[enemy+'-0']);
  assert.equal(P.battleShockLeadership(unknown,[target]),undefined);
  const diagnoses:string[]=[];
  assert.deepEqual(generateCandidates(unknown,seat,{diagnostic:d=>diagnoses.push(d.reason)}),[]);
  assert.ok(diagnoses.some(x=>/Leadership unavailable/.test(x)));
  const damaged=structuredClone(s);damaged.models!.find(m=>m.id===source.id)!.wounds=1;
  assert.ok(P.commandBattleShockTests(damaged,seat).length);
  assert.equal(P.neuralDisruptionTargets(damaged,seat,source.id).size,0);
  const pre=generateCandidates(damaged,seat);
  assert.ok(!pre.some(c=>c.action.type==='useNeuralDisruption'));
  const shock=pre.find(c=>c.action.type==='rollBattleShock');assert.ok(shock);
  const checked=withEvaluationSeed(9,()=>applyAction(damaged,[],seat,shock.action)).state;
  assert.ok(generateCandidates(checked,seat).some(c=>c.action.type==='useNeuralDisruption'));
 }
});

test('mandatory public faction windows generate only actual owner choices for both mirrored seats',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){
  const enemy=actor===1?2:1;
  for(const rule of ['Acquisition objective','Combat Drugs','Harbingers of Dread','Doctrina Imperatives'] as const){
   const roundOpening=rule==='Harbingers of Dread'||rule==='Doctrina Imperatives';
   const active=roundOpening?enemy:actor;
   const ours=roster('Fixture');const profile=ours[0].models[0];
   if(rule==='Acquisition objective'){profile.name='Tech-Priest';profile.keywords=['Adeptus Mechanicus','Tech-Priest','Character','Infantry'];}
   if(rule==='Combat Drugs'){profile.name='Succubus';profile.keywords=['Drukhari','Wych Cult','Succubus','Character'];}
   if(rule==='Harbingers of Dread'){profile.name='Knight';profile.keywords=['Chaos Knights','Vehicle'];profile.rules=[rule];}
   if(rule==='Doctrina Imperatives'){profile.name='Skitarii Rangers';profile.keywords=['Adeptus Mechanicus','Battleline'];profile.rules=[rule];}
   let s=initial;for(const seat of [1,2] as const)s=applyAction(s,[],seat,{type:'setRoster',roster:seat===actor?ours:roster('Enemy'),...(seat===actor&&rule==='Acquisition objective'?{detachments:['Explorator Maniple']}:seat===actor&&rule==='Combat Drugs'?{detachments:['Spectacle of Spite']}:{})}).state;
   s={...s,firstPlayer:active,active,round:1,phase:0,phaseOpening:`1:${active}:0`,layout:{id:'fixture',name:'Fixture',terrain:[],objectives:[{name:'A',marker:{x:24,y:20}},{name:'B',marker:{x:40,y:20}}]},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))};
   const action=rule==='Acquisition objective'?'selectAcquisitionObjective':rule==='Combat Drugs'?'selectCombatDrugs':rule==='Harbingers of Dread'?'selectDread':'selectImperative';
   const obs=maskSnapshot(s,actor),before=structuredClone(obs);
   assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[actor],rule);
   assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[],rule);
   assert.throws(()=>applyAction(s,[],active,{type:'request'}),new RegExp(rule));
   const cs=generateCandidates(obs,actor);assert.ok(cs.length>0,rule);assert.ok(cs.every(c=>c.action.type===action&&c.validation==='engine'&&isPracticeAction(c.action)),rule);
   assert.deepEqual(obs,before);
   for(const c of cs){
    assert.throws(()=>applyAction(s,[],enemy,c.action),rule);
    const next=withEvaluationSeed(4312,()=>applyAction(s,[],actor,c.action)).state;
    assert.ok(!generateCandidates(maskSnapshot(next,actor),actor).some(c=>c.action.type===action),rule);
    assert.throws(()=>applyAction(next,[],actor,c.action),rule);
    assert.throws(()=>applyAction({...s,phase:1},[],actor,c.action),rule);
   }
   if(rule==='Acquisition objective')assert.deepEqual(cs.map(c=>c.action),[{type:action,index:0},{type:action,index:1}]);
   if(rule==='Combat Drugs')assert.equal(cs.length,P.combatDrugs.length+1);
   if(rule==='Doctrina Imperatives')assert.equal(cs.length,3);
   if(rule==='Harbingers of Dread'){
    assert.equal(cs.length,P.dreadAbilities.length+2);
    const extra={...s,harbingersOfDread:{[actor]:{round:1,active:['Despair' as const],extra:true as const}}};
    const ex=generateCandidates(maskSnapshot(extra,actor),actor);
    assert.equal(ex.length,P.dreadAbilities.length);assert.ok(ex.every(c=>c.action.type==='selectDread'&&c.action.choice!=='Despair'&&c.action.choice!=='random'));
    for(const c of ex)assert.ok(!P.dreadChoiceWindow(withEvaluationSeed(9,()=>applyAction(extra,[],actor,c.action)).state,actor));
    const reroll={...s,harbingersOfDread:{[actor]:{round:1,active:[],reroll:[1,2] as [number,number]}}};
    const rc=generateCandidates(maskSnapshot(reroll,actor),actor);
    assert.deepEqual(rc.map(c=>c.action),[[],[0],[1],[0,1]].map(reroll=>({type:'selectDread',reroll})));
    for(const c of rc)assert.ok(!P.dreadChoiceWindow(withEvaluationSeed(9,()=>applyAction(reroll,[],actor,c.action)).state,actor));
   }
  }
 }
});

test('mandatory round opening Blessings, Benediction, contract and Bombardment are owned and engine validated in both mirrors',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const enemy=actor===1?2:1;
  for(const rule of ['Blessings of Khorne','Benedictions of the Omnissiah','Murderous Agenda','Rad-Bombardment'] as const){
   const ours=roster('Fixture');const profile=ours[0].models[0];
   let detachments:string[]|undefined;
   if(rule==='Blessings of Khorne'){profile.name='Khorne Berzerker';profile.keywords=['WORLD EATERS','INFANTRY'];profile.rules=[rule];}
   if(rule==='Benedictions of the Omnissiah'){profile.name='Tech-Priest';profile.keywords=['ADEPTUS MECHANICUS','TECH-PRIEST','CHARACTER'];detachments=['Data-psalm Conclave'];}
   if(rule==='Murderous Agenda'){profile.name='Archon';profile.keywords=['DRUKHARI','ARCHON','CHARACTER'];detachments=['Kabalite Cartel'];}
   if(rule==='Rad-Bombardment'){profile.name='Tech-Priest';profile.keywords=['ADEPTUS MECHANICUS','TECH-PRIEST','CHARACTER'];detachments=['Rad-Zone Corps'];}
   const source=rule==='Rad-Bombardment'?enemy:actor;
   let s=initial;for(const seat of [1,2] as const)s=applyAction(s,[],seat,{type:'setRoster',roster:seat===source?ours:roster('Enemy'),...(seat===source&&detachments?{detachments}:{})}).state;
   const zone=(l:number,r:number)=>[{x:l,y:0},{x:r,y:0},{x:r,y:44},{x:l,y:44}];
   s={...s,firstPlayer:enemy,active:enemy,phase:0,round:1,phaseOpening:`1:${enemy}:0`,setup:{sideWinner:1,defender:1,ready:[1,2]},layout:{id:'fixture',name:'Fixture',terrain:[],objectives:[],zones:{defender:zone(0,12),attacker:zone(40,60)}},models:s.models!.map(m=>({...m,position:{x:m.owner===1?8:48,y:12}}))};
   const obs=maskSnapshot(s,actor),before=structuredClone(obs);
   assert.deepEqual(decisionOwners(maskSnapshot(s,enemy)),[actor],rule);assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[],rule);
   assert.throws(()=>applyAction(s,[],enemy,{type:'request'}),new RegExp(rule));
   const cs=generateCandidates(obs,actor);assert.ok(cs.length>0,rule);assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)),rule);assert.deepEqual(obs,before);
   if(rule==='Blessings of Khorne'){
    assert.deepEqual(cs.map(c=>c.action),[{type:'rollKhorneBlessings'}]);
    const rolled=withEvaluationSeed(686,()=>applyAction(s,[],actor,cs[0].action)).state;const dice=rolled.khorneBlessings![actor]!;assert.equal(dice.dice.length,8);
    assert.throws(()=>applyAction(rolled,[],actor,cs[0].action));assert.throws(()=>applyAction(s,[],enemy,cs[0].action));
    const options=P.khorneBlessingOptions(dice.dice,dice.active),choices=generateCandidates(maskSnapshot(rolled,actor),actor);
    assert.ok(options.length);assert.deepEqual(choices.filter(c=>c.action.type==='chooseKhorneBlessing'&&c.action.choice).map(c=>c.action),options.map(choice=>({type:'chooseKhorneBlessing',choice})));
    for(const c of choices){const n=applyAction(rolled,[],actor,c.action).state;assert.throws(()=>applyAction(rolled,[],enemy,c.action));if(c.action.type==='chooseKhorneBlessing'&&c.action.choice)assert.equal(n.khorneBlessings![actor]!.active[0],c.action.choice.name);}
    let n=rolled;for(let i=0;i<2&&P.khorneBlessingWindow(n,actor);i++){const c=generateCandidates(maskSnapshot(n,actor),actor).find(c=>c.action.type==='chooseKhorneBlessing'&&c.action.choice)??generateCandidates(maskSnapshot(n,actor),actor)[0];n=applyAction(n,[],actor,c.action).state;}
    assert.equal(P.khorneBlessingWindow(n,actor),false);assert.throws(()=>applyAction(n,[],actor,{type:'chooseKhorneBlessing'}));
   }else{
    const action=rule==='Benedictions of the Omnissiah'?'selectOmnissiahBenediction':rule==='Murderous Agenda'?'selectMurderousAgenda':'resolveRadBombardment';
    assert.ok(cs.every(c=>c.action.type===action));
    if(rule==='Benedictions of the Omnissiah')assert.deepEqual(cs.map(c=>c.action),P.omnissiahBenedictions.map(mode=>({type:action,mode})));
    if(rule==='Murderous Agenda')assert.deepEqual(cs.map(c=>c.action),P.murderousAgendaOptions(s,actor).map(({mode,target})=>({type:action,mode,target})));
    if(rule==='Rad-Bombardment')assert.deepEqual(cs.map(c=>c.action),[{type:action,cover:[]},{type:action,cover:[`${actor}-0`]}]);
    for(const c of cs){const n=withEvaluationSeed(42,()=>applyAction(s,[],actor,c.action)).state;assert.throws(()=>applyAction(s,[],enemy,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));assert.throws(()=>applyAction({...s,phase:1},[],actor,c.action));assert.ok(!generateCandidates(maskSnapshot(n,actor),actor).some(c=>c.action.type===action));}
   }
  }
 }
});

test('actual Angron Wrathful Presence prerequisite is selected before rolling Blessings even as inactive owner',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const enemy=actor===1?2:1;const ours=roster('Angron');Object.assign(ours[0].models[0],{name:'Angron',keywords:['WORLD EATERS','MONSTER','CHARACTER'],rules:['Wrathful Presence','Blessings of Khorne']});
 let s=initial;for(const seat of [1,2] as const)s=applyAction(s,[],seat,{type:'setRoster',roster:seat===actor?ours:roster('Enemy')}).state;
 s={...s,firstPlayer:enemy,active:enemy,phase:0,round:1,phaseOpening:`1:${enemy}:0`,models:s.models!.map(m=>({...m,position:{x:m.owner===1?8:48,y:12}}))};
 const id=`${actor}-0-0-0`;const opt=P.commanderModeOptions(s,actor,id);assert.equal(opt?.config.rule,'Wrathful Presence');
 assert.throws(()=>applyAction(s,[],enemy,{type:'request'}),/Wrathful Presence/);assert.throws(()=>applyAction(s,[],actor,{type:'rollKhorneBlessings'}),/Wrathful Presence/);
 assert.deepEqual(decisionOwners(maskSnapshot(s,enemy)),[actor]);const cs=generateCandidates(maskSnapshot(s,actor),actor);assert.deepEqual(cs.map(c=>c.action),opt!.config.modes.map(mode=>({type:'selectCommanderMode',id,mode})));assert.ok(cs.every(c=>c.validation==='engine'));
 for(const c of cs){const n=applyAction(s,[],actor,c.action).state;assert.throws(()=>applyAction(s,[],enemy,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));assert.deepEqual(generateCandidates(maskSnapshot(n,actor),actor).map(c=>c.action),[{type:'rollKhorneBlessings'}]);}
 }
});

test('mandatory Manifold Maladies, Experimental Augmentations, Pledges and Motivation use both mirrored authoritative owners',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const enemy=actor===1?2:1;
  for(const rule of ['Manifold Maladies','Experimental Augmentations','Pledges to the Dark Prince','Tyrannical Motivation'] as const){
   const ours=roster('Fixture');const profile=ours[0].models[0];
   let detachment:string;
   if(rule==='Manifold Maladies'){profile.name='Lord of Poxes';profile.keywords=['DEATH GUARD','INFANTRY','CHARACTER','LORD OF POXES'];profile.rules=['Nurgle’s Gift (Aura)'];detachment='Champions of Contagion';}
   else if(rule==='Experimental Augmentations'){profile.name='Fabius Bile';ours[0].name='Fabius Bile';profile.keywords=['HERETIC ASTARTES','CHARACTER','WARLORD'];detachment='Creations of Bile';}
   else if(rule==='Pledges to the Dark Prince'){profile.name='Lord Exultant';profile.keywords=["Emperor's Children",'CHARACTER','WARLORD'];detachment='Coterie of the Conceited';}
   else{profile.name='Huron Blackheart';profile.keywords=['HERETIC ASTARTES','CHARACTER'];detachment='Huron’s Marauders';}
   let s=initial;for(const seat of [1,2] as const)s=applyAction(s,[],seat,{type:'setRoster',roster:seat===actor?ours:roster('Enemy'),...(seat===actor?{detachments:[detachment]}:{})}).state;
   const active=rule==='Tyrannical Motivation'?actor:enemy;
   s={...s,firstPlayer:active,active,round:1,phase:0,phaseOpening:`1:${active}:0`,layout:{id:'fixture',name:'Fixture',terrain:[],objectives:[]},setup:{sideWinner:1,defender:1,ready:[1,2],formations:{1:{reserves:[],passengers:[]},2:{reserves:[],passengers:[]}}},models:s.models!.map(m=>({...m,position:{x:m.owner===1?8:48,y:12}}))};
   const obs=maskSnapshot(s,actor),before=structuredClone(obs);
   assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[actor],rule);assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[],rule);
   assert.throws(()=>applyAction(s,[],active,{type:'request'}),new RegExp(rule));
   const cs=generateCandidates(obs,actor);assert.ok(cs.length>0,rule);assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)),rule);assert.deepEqual(obs,before);
   if(rule==='Experimental Augmentations'){
    assert.ok(P.bileAugmentationOptions(s,actor)?.fabius);
    assert.deepEqual(cs.map(c=>c.action),[...P.bileAugmentationNames,'random'].map(mode=>({type:'chooseBileAugmentations',mode})));
    for(const c of cs){
     const n=withEvaluationSeed(686,()=>applyAction(s,[],actor,c.action)).state;assert.throws(()=>applyAction(s,[],enemy,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));assert.throws(()=>applyAction({...s,phase:1},[],actor,c.action));
     if(c.action.type==='chooseBileAugmentations'&&c.action.mode==='random'){
      assert.ok(P.bileAugmentationOptions(n,actor)?.reroll);const rerolls=generateCandidates(maskSnapshot(n,actor),actor);
      assert.deepEqual(rerolls.map(c=>c.action),[[],[0],[1],[0,1]].map(indices=>({type:'rerollBileAugmentations',indices})));
      for(const r of rerolls){const final=withEvaluationSeed(43,()=>applyAction(n,[],actor,r.action)).state;assert.equal(P.bileAugmentationOptions(final,actor),undefined);assert.throws(()=>applyAction(final,[],actor,r.action));assert.throws(()=>applyAction(n,[],enemy,r.action));}
     }else assert.equal(P.bileAugmentationOptions(n,actor),undefined);
    }
   }else{
    const action=rule==='Manifold Maladies'?'chooseDeathGuardPlague':rule==='Pledges to the Dark Prince'?'pledgeToDarkPrince':'chooseHuronMotivation';assert.ok(cs.every(c=>c.action.type===action));
    if(rule==='Manifold Maladies')assert.deepEqual(cs.map(c=>c.action),[...P.nurglePlagues.map(plague=>({type:action,rule,plague})),{type:action,rule}]);
    if(rule==='Pledges to the Dark Prince'){
     assert.deepEqual(cs.map(c=>c.action),[0,1].map(pledge=>({type:action,warlord:`${actor}-0-0-0`,pledge})));
     const reserve={...s,models:s.models!.map(m=>m.owner===actor?{...m,position:null}:m)};
     assert.deepEqual(generateCandidates(maskSnapshot(reserve,actor),actor).map(c=>c.action),[{type:action,warlord:`${actor}-0-0-0`,pledge:0}]);
     assert.throws(()=>applyAction(reserve,[],actor,{type:action,warlord:`${actor}-0-0-0`,pledge:1}));
    }
    if(rule==='Tyrannical Motivation')assert.deepEqual(cs.map(c=>c.action),P.huronMotivationModes.map(mode=>({type:action,mode})));
    for(const c of cs){const n=withEvaluationSeed(43,()=>applyAction(s,[],actor,c.action)).state;assert.throws(()=>applyAction(s,[],enemy,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));assert.throws(()=>applyAction({...s,phase:1},[],actor,c.action));assert.ok(!generateCandidates(maskSnapshot(n,actor),actor).some(c=>c.action.type===action));}
   }
  }
 }
});

test('Experimental Augmentations preBattle resolves owner-specific choices without consuming setup step or passes',async()=>{
 const P=await import('@techlab/protocol');
 function initialBile(owners:readonly (1|2)[],active:1|2):Snapshot{
  let s=initial;for(const seat of [1,2] as const){const own=owners.includes(seat),r=roster(own?'Fabius Bile':'Enemy');if(own)r[0].models[0].keywords=['HERETIC ASTARTES','CHARACTER','WARLORD'];s=applyAction(s,[],seat,{type:'setRoster',roster:r,...(own?{detachments:['Creations of Bile']}:{})}).state;}
  return {...s,firstPlayer:active,active,round:1,phase:0,phaseOpening:`1:${active}:0`,models:s.models!.map(m=>({...m,position:{x:m.owner===1?8:48,y:12}}))};
 }
 for(const actor of [1,2] as const){const other=actor===1?2:1;
  for(const next of [actor,other])for(const passes of [0,1] as const){
   const s:Snapshot={...initialBile([actor],other),preBattle:{next,passes}};const obs=maskSnapshot(s,actor),before=structuredClone(obs);
   assert.deepEqual(decisionOwners(maskSnapshot(s,next)),[actor]);assert.deepEqual(generateCandidates(maskSnapshot(s,other),other),[]);
   assert.throws(()=>applyAction(s,[],next,{type:'passPreBattle'}),/Experimental Augmentations/);
   assert.throws(()=>applyAction(s,[],other,{type:'chooseBileAugmentations',mode:'random'}));
   assert.throws(()=>applyAction(s,[],actor,{type:'request'}),/предбоевые действия/);
   const cs=generateCandidates(obs,actor);assert.deepEqual(cs.map(c=>c.action),[...P.bileAugmentationNames,'random'].map(mode=>({type:'chooseBileAugmentations',mode})));assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));
   for(const c of cs){
    const n=withEvaluationSeed(686,()=>applyAction(s,[],actor,c.action)).state;assert.deepEqual(n.preBattle,s.preBattle);assert.throws(()=>applyAction(n,[],actor,c.action));
    if(c.action.type==='chooseBileAugmentations'&&c.action.mode==='random'){
     assert.throws(()=>applyAction(n,[],next,{type:'passPreBattle'}),/Experimental Augmentations/);
     const rr=generateCandidates(maskSnapshot(n,actor),actor);assert.deepEqual(rr.map(c=>c.action),[[],[0],[1],[0,1]].map(indices=>({type:'rerollBileAugmentations',indices})));
     assert.throws(()=>applyAction(n,[],actor,{type:'rerollBileAugmentations',indices:[0,0]}));
     for(const r of rr){const done=withEvaluationSeed(31,()=>applyAction(n,[],actor,r.action)).state;assert.deepEqual(done.preBattle,s.preBattle);assert.equal(P.bileAugmentationOptions(done,actor),undefined);assert.throws(()=>applyAction(done,[],actor,r.action));assert.throws(()=>applyAction(n,[],other,r.action));if(passes===0){const resumed=applyAction(done,[],next,{type:'passPreBattle'}).state;assert.equal(resumed.preBattle?.passes,1);assert.notEqual(resumed.preBattle?.next,next);}}
    }else{assert.equal(P.bileAugmentationOptions(n,actor),undefined);if(passes===0){const resumed=applyAction(n,[],next,{type:'passPreBattle'}).state;assert.equal(resumed.preBattle?.passes,1);assert.notEqual(resumed.preBattle?.next,next);}}
   }
   assert.deepEqual(obs,before);
  }
 }
 // When both armies have the detachment, one resolution cannot unlock the
 // pre-battle pass while the other army's independent required choice remains.
 const both:Snapshot={...initialBile([1,2],1),preBattle:{next:1,passes:0}};const action={type:'chooseBileAugmentations',mode:P.bileAugmentationNames[0]} as const;
 let current=applyAction(both,[],2,action).state;assert.deepEqual(current.preBattle,both.preBattle);assert.throws(()=>applyAction(current,[],1,{type:'passPreBattle'}),/Experimental Augmentations/);assert.deepEqual(decisionOwners(current),[1]);
 current=applyAction(current,[],1,action).state;assert.deepEqual(current.preBattle,both.preBattle);assert.equal(P.bileAugmentationOptions(current,1),undefined);assert.equal(P.bileAugmentationOptions(current,2),undefined);
 assert.equal(applyAction(current,[],1,{type:'passPreBattle'}).state.preBattle?.next,2);
});

test('mandatory Cornucophagus preformation, Fated Hero and shared Chaos marked target resolve exact mirrored owners',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const other=actor===1?2:1;
  // Cornucophagus is a required private-setup precursor for its bearer.
  const lord=roster('Lord of Poxes');lord[0].enhancements=['Cornucophagus'];Object.assign(lord[0].models[0],{keywords:['DEATH GUARD','INFANTRY','CHARACTER','LORD OF POXES'],rules:['Nurgle’s Gift (Aura)']});
  let s=initial;for(const seat of [1,2] as const)s=applyAction(s,[],seat,{type:'setRoster',roster:seat===actor?lord:roster('Enemy'),...(seat===actor?{armyFaction:'Death Guard',detachments:['Champions of Contagion']}: {})}).state;
  s={...s,layout:{id:'fixture',name:'Fixture',terrain:[],objectives:[]},setup:{sideWinner:other,defender:actor,ready:[],declared:[]}};
  const id=`${actor}-0-0-0`,obs=maskSnapshot(s,actor),before=structuredClone(obs);
  assert.equal(P.deathGuardPlagueChoice(s,actor,id),'Cornucophagus');
  assert.throws(()=>applyAction(s,[],actor,{type:'declareFormation',formation:{reserves:[],passengers:[],plague:'Rattlejoint Ague'}}),/Cornucophagus/);
  assert.ok(generateCandidates(maskSnapshot(s,other),other).some(c=>c.action.type==='declareFormation'));
  const cc=generateCandidates(obs,actor);assert.deepEqual(cc.map(c=>c.action),P.nurglePlagues.map(plague=>({type:'chooseDeathGuardPlague',id,rule:'Cornucophagus',plague})));assert.ok(cc.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(obs,before);
  for(const c of cc){const n=applyAction(s,[],actor,c.action).state;assert.equal(P.deathGuardPlagueChoice(n,actor,id),undefined);assert.throws(()=>applyAction(s,[],other,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));const formation=generateCandidates(maskSnapshot(n,actor),actor).find(c=>c.action.type==='declareFormation');assert.ok(formation);const declared=applyAction(n,[],actor,formation.action).state;assert.ok(declared.setup?.declared?.includes(actor));assert.deepEqual(generateCandidates(maskSnapshot(declared,actor),actor),[]);}
  // Wraithlord abilities are per model, including the inactive owner.
  const wr=roster('Wraithlord');Object.assign(wr[0].models[0],{keywords:['AELDARI','MONSTER'],rules:['Fated Hero']});
  let f=initial;for(const seat of [1,2] as const)f=applyAction(f,[],seat,{type:'setRoster',roster:seat===actor?[...wr,...structuredClone(wr)]:roster('Enemy')}).state;
  f={...f,firstPlayer:other,active:other,round:1,phase:0,phaseOpening:`1:${other}:0`,models:f.models!.map((m,i)=>({...m,position:{x:8+4*i,y:12}}))};
  assert.throws(()=>applyAction(f,[],other,{type:'request'}),/Fated Hero/);assert.deepEqual(decisionOwners(maskSnapshot(f,other)),[actor]);assert.deepEqual(generateCandidates(maskSnapshot(f,other),other),[]);
  let current=f;for(const model of f.models!.filter(m=>m.owner===actor)){
   const masked=maskSnapshot(current,actor),snapshot=structuredClone(masked),choices=generateCandidates(masked,actor).filter(c=>c.action.type==='selectFatedHero'&&c.action.id===model.id);
   assert.deepEqual(choices.map(c=>c.action),P.fatedHeroKeywords.map(keyword=>({type:'selectFatedHero',id:model.id,keyword})));assert.ok(choices.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(masked,snapshot);
   for(const c of choices){assert.throws(()=>applyAction(current,[],other,c.action));assert.throws(()=>applyAction({...current,phase:1},[],actor,c.action));const n=applyAction(current,[],actor,c.action).state;assert.throws(()=>applyAction(n,[],actor,c.action));assert.ok(!generateCandidates(maskSnapshot(n,actor),actor).some(x=>x.action.type==='selectFatedHero'&&x.action.id===model.id));}
   current=applyAction(current,[],actor,choices[0].action).state;
  }
  assert.deepEqual(decisionOwners(maskSnapshot(current,other)),[other]);
  // Both named detachment rules share the exact marked-enemy unit mechanism.
  for(const detachment of ['Renegade Warband','Veterans of the Long War']){
   const chaos=roster('Chaos Lord');chaos[0].models[0].keywords=['HERETIC ASTARTES','CHARACTER'];
   let m=initial;for(const seat of [1,2] as const)m=applyAction(m,[],seat,{type:'setRoster',roster:seat===actor?chaos:[...roster('Enemy board'),...roster('Enemy reserve'),...roster('Enemy dead')],...(seat===actor?{detachments:[detachment]}:{})}).state;
   m={...m,firstPlayer:actor,active:actor,round:1,phase:0,phaseOpening:`1:${actor}:0`,models:m.models!.map((model,i)=>({...model,position:model.id===`${other}-1-0-0`?null:{x:8+4*i,y:12},wounds:model.id===`${other}-2-0-0`?0:model.wounds}))};
   const offer=P.chaosMarkedEnemyOptions(m,actor);assert.ok(offer);assert.deepEqual([...offer.targets.keys()],[`${other}-0`,`${other}-1`]);
   assert.throws(()=>applyAction(m,[],actor,{type:'request'}),new RegExp(offer.rule));assert.deepEqual(decisionOwners(m),[actor]);assert.deepEqual(generateCandidates(maskSnapshot(m,other),other),[]);
   const masked=maskSnapshot(m,actor),copy=structuredClone(masked),choices=generateCandidates(masked,actor);assert.deepEqual(choices.map(c=>c.action),[...offer.targets.keys()].map(unit=>({type:'chooseChaosMarkedEnemy',unit})));assert.ok(choices.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(masked,copy);
   for(const c of choices){const n=applyAction(m,[],actor,c.action).state;assert.throws(()=>applyAction(m,[],other,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));assert.throws(()=>applyAction({...m,phase:1},[],actor,c.action));assert.ok(!generateCandidates(maskSnapshot(n,actor),actor).some(x=>x.action.type==='chooseChaosMarkedEnemy'));
    const next={...n,round:2,phaseOpening:`2:${actor}:0`};assert.ok(P.chaosMarkedEnemyOptions(next,actor));assert.ok(generateCandidates(maskSnapshot(next,actor),actor).some(x=>x.action.type==='chooseChaosMarkedEnemy'));}
   for(const unit of [`${actor}-0`,`${other}-2`,`${other}-99`])assert.throws(()=>applyAction(m,[],actor,{type:'chooseChaosMarkedEnemy',unit}));
  }
 }
});

test('simultaneous Harbingers of Dread resolves its owning inactive seat before active HyperAdaptation in both orientations',async()=>{
 const P=await import('@techlab/protocol');
 for(const tyr of [1,2] as const){
  const ck=tyr===1?2:1;
  const t=roster('Tyranid');t[0].models[0].keywords=['TYRANIDS','INFANTRY'];
  const k=roster('Knight');k[0].models[0].keywords=['CHAOS KNIGHTS','VEHICLE'];k[0].models[0].rules=['Harbingers of Dread'];
  let s=applyAction(initial,[],tyr,{type:'setRoster',roster:t,armyFaction:'Tyranids',detachments:['Invasion Fleet']}).state;
  s=applyAction(s,[],ck,{type:'setRoster',roster:k,armyFaction:'Chaos Knights'}).state;
  s={...s,firstPlayer:tyr,active:tyr,round:1,phase:0,phaseOpening:'1:'+tyr+':0',
   layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))};
  assert.ok(P.canSelectHyperAdaptation(s,tyr));assert.ok(P.dreadChoiceWindow(s,ck));
  assert.throws(()=>applyAction(s,[],tyr,{type:'selectHyperAdaptation',mode:'Swarming Instincts'}),/Harbingers of Dread/);
  assert.deepEqual(decisionOwners(maskSnapshot(s,tyr)),[ck]);
  assert.deepEqual(generateCandidates(maskSnapshot(s,tyr),tyr),[]);
  const obs=maskSnapshot(s,ck),before=structuredClone(obs),dread=generateCandidates(obs,ck);
  assert.ok(dread.length&&dread.every(c=>c.action.type==='selectDread'&&c.validation==='engine'));
  assert.deepEqual(obs,before);
  for(const c of dread){
   const next=withEvaluationSeed(9,()=>applyAction(s,[],ck,c.action)).state;
   if(P.dreadChoiceWindow(next,ck))continue; // actual pending extra/reroll retains ownership
   assert.deepEqual(decisionOwners(maskSnapshot(next,ck)),[tyr]);
   const hyper=generateCandidates(maskSnapshot(next,tyr),tyr);
   assert.equal(hyper.length,3);assert.ok(hyper.every(x=>x.action.type==='selectHyperAdaptation'));
   const done=applyAction(next,[],tyr,hyper[0].action).state;
   assert.ok(done.hyperAdaptations?.[tyr]);
  }
 }
});

test('initial compulsory hunted marks route inactive owner, exact model or unit key, public reserve targets and distinct optional response',async()=>{
 const P=await import('@techlab/protocol');
 for(const seat of [1,2] as const){
  const enemy=seat===1?2:1;
  const hunter=roster('Hunter',2);hunter[0].models[0].rules=['Stalker'];
  const unitHunter=roster('Unit Hunter',2);unitHunter[0].models[0].rules=['Focused Hunters'];
  let s=applyAction(initial,[],seat,{type:'setRoster',roster:[hunter[0],unitHunter[0]]}).state;
  s=applyAction(s,[],enemy,{type:'setRoster',roster:roster('Enemy')}).state;
  s={...s,firstPlayer:enemy,active:enemy,round:1,phase:0,phaseOpening:'1:'+enemy+':0',
   layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))};
  const rival=s.models!.find(m=>m.owner===enemy)!;
  s.models!.push({...rival,id:enemy+'-1-0-0',position:null},{...rival,id:enemy+'-2-0-0',wounds:0});
  const first=s.models!.filter(m=>m.owner===seat&&m.id.startsWith(seat+'-0-'));
  const unitFirst=s.models!.find(m=>m.owner===seat&&m.id.startsWith(seat+'-1-'))!;
  const markedSources=[...first,unitFirst];
  assert.ok(first.length===2);
  assert.throws(()=>applyAction(s,[],enemy,{type:'request'}),/отмеченный отряд/);
  let current=s;
  for(const source of markedSources){
   const option=P.huntedUnitOptions(current,seat,source.id)!;
   assert.ok(option&&!option.optional);assert.deepEqual([...option.targets.keys()],[enemy+'-0',enemy+'-1']);
   assert.deepEqual(decisionOwners(maskSnapshot(current,enemy)),[seat]);
   assert.deepEqual(generateCandidates(maskSnapshot(current,enemy),enemy),[]);
   const obs=maskSnapshot(current,seat),before=structuredClone(obs),cs=generateCandidates(obs,seat);
   assert.ok(cs.every(c=>c.action.type==='selectHuntedUnit'&&c.validation==='engine'));
   const choices=cs.filter(c=>c.action.type==='selectHuntedUnit'&&c.action.id===source.id);
   assert.equal(choices.length,2);assert.deepEqual(obs,before);
   for(const target of [enemy+'-2',seat+'-0',enemy+'-0-0-0',undefined]){
    assert.throws(()=>applyAction(current,[],seat,{type:'selectHuntedUnit',id:source.id,target}));
   }
   assert.throws(()=>applyAction(current,[],enemy,choices[0].action));
   current=applyAction(current,[],seat,choices[1].action).state;
   assert.equal(current.huntedUnits?.[option.key]?.target,enemy+'-1');
   assert.throws(()=>applyAction(current,[],seat,choices[0].action));
  }
  assert.deepEqual(decisionOwners(current),[enemy]);
  assert.deepEqual(generateCandidates(current,seat),[]);
  // The referee requires a response to an optional mark or replacement,
  // but the targetless decline remains legal and must not force a target.
  const optional=structuredClone(s);
  for(const u of optional.armies![seat]!)u.models[0].rules=['Purgatus Quarry'];
  assert.ok(P.huntedUnitOptions(optional,seat,first[0].id)?.optional);
  assert.deepEqual(decisionOwners(optional),[seat]);
  assert.ok(generateCandidates(optional,seat).some(c=>c.action.type==='selectHuntedUnit'&&!c.action.target));
  const later={...optional,round:2,huntedUnits:{[seat+'-0']:{rule:'Purgatus Quarry',target:enemy+'-2',destroyed:true as const}}};
  assert.ok(P.huntedUnitOptions(later,seat,first[0].id)?.optional);
  assert.deepEqual(decisionOwners(later),[seat]);
  assert.ok(generateCandidates(later,seat).some(c=>c.action.type==='selectHuntedUnit'&&!c.action.target));
 }
});

test('simultaneous HyperAdaptation defers six other verified compulsory opening rules in both mirrors without losing legal choices',async()=>{
 const P=await import('@techlab/protocol');
 const cases=[
  {rule:'War Cry',name:'Warboss',keywords:['ORKS','INFANTRY'],rules:['Waaagh!'],action:'warCry'},
  {rule:'Fated Hero',name:'Wraithlord',keywords:['AELDARI','MONSTER'],rules:['Fated Hero'],action:'selectFatedHero'},
  {rule:'Doctrina Imperatives',name:'Skitarii Rangers',keywords:['ADEPTUS MECHANICUS','BATTLELINE'],rules:['Doctrina Imperatives'],action:'selectImperative'},
  {rule:'Blessings of Khorne',name:'Khorne Berzerker',keywords:['WORLD EATERS','INFANTRY'],rules:['Blessings of Khorne'],action:'rollKhorneBlessings'},
  {rule:'Benedictions of the Omnissiah',name:'Tech-Priest',keywords:['ADEPTUS MECHANICUS','TECH-PRIEST','CHARACTER'],detachments:['Data-psalm Conclave'],action:'selectOmnissiahBenediction'},
  {rule:'Murderous Agenda',name:'Archon',keywords:['DRUKHARI','ARCHON','CHARACTER'],detachments:['Kabalite Cartel'],action:'selectMurderousAgenda'},
 ] as const;
 const hyper={type:'selectHyperAdaptation',mode:'Swarming Instincts'} as const;
 for(const tyr of [1,2] as const){const other=tyr===1?2:1;
  for(const fixture of cases){const own=roster('Tyranid');own[0].models[0].keywords=['TYRANIDS','INFANTRY'];const rival=roster(fixture.name);Object.assign(rival[0].models[0],{keywords:[...fixture.keywords],rules:'rules' in fixture?[...fixture.rules]:[]});
   let s=applyAction(initial,[],tyr,{type:'setRoster',roster:own,armyFaction:'Tyranids',detachments:['Invasion Fleet']}).state;
   s=applyAction(s,[],other,{type:'setRoster',roster:rival,...('detachments'in fixture?{detachments:[...fixture.detachments]}:{})}).state;
   s={...s,firstPlayer:tyr,active:tyr,round:1,phase:0,phaseOpening:`1:${tyr}:0`,layout:{id:'fixture',name:'Fixture',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))};
   assert.ok(P.canSelectHyperAdaptation(s,tyr));assert.throws(()=>applyAction(s,[],tyr,hyper),new RegExp(fixture.rule));
   assert.deepEqual(decisionOwners(maskSnapshot(s,tyr)),[other]);assert.deepEqual(generateCandidates(maskSnapshot(s,tyr),tyr),[]);
   const obs=maskSnapshot(s,other),before=structuredClone(obs),cs=generateCandidates(obs,other);assert.ok(cs.length&&cs.every(c=>c.action.type===fixture.action&&c.validation==='engine'),fixture.rule);assert.deepEqual(obs,before);
   for(const c of cs){assert.throws(()=>applyAction(s,[],tyr,c.action));let n=withEvaluationSeed(686,()=>applyAction(s,[],other,c.action)).state;
    if(fixture.rule==='Blessings of Khorne'){
     assert.ok(P.khorneBlessingWindow(n,other));assert.deepEqual(decisionOwners(n),[other]);assert.deepEqual(generateCandidates(maskSnapshot(n,tyr),tyr),[]);
     assert.throws(()=>applyAction(n,[],tyr,hyper),/Blessings of Khorne/);assert.throws(()=>applyAction(n,[],other,c.action));
     for(let i=0;i<2&&P.khorneBlessingWindow(n,other);i++){
      const choices=generateCandidates(maskSnapshot(n,other),other);assert.ok(choices.length&&choices.every(c=>c.action.type==='chooseKhorneBlessing'));
      n=applyAction(n,[],other,(choices.find(c=>c.action.type==='chooseKhorneBlessing'&&c.action.choice)??choices[0]).action).state;
     }
     assert.equal(P.khorneBlessingWindow(n,other),false);
    }else assert.throws(()=>applyAction(n,[],other,c.action));
    assert.deepEqual(decisionOwners(maskSnapshot(n,other)),[tyr],fixture.rule);
    const hs=generateCandidates(maskSnapshot(n,tyr),tyr);assert.equal(hs.length,3);assert.ok(hs.every(c=>c.action.type==='selectHyperAdaptation'&&c.validation==='engine'));
    for(const h of hs){const end=applyAction(n,[],tyr,h.action).state;assert.ok(end.hyperAdaptations?.[tyr]);assert.throws(()=>applyAction(end,[],tyr,h.action));}
   }
  }
 }
});

test('optional hunted response clears actual request guard both at initial and later replacement without forcing a target',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const active=actor===1?2:1;
  for(const later of [false,true]){
   const own=roster('Hunter',2);own[0].models[0].rules=['Purgatus Quarry'];
   let s=applyAction(initial,[],actor,{type:'setRoster',roster:own}).state;s=applyAction(s,[],active,{type:'setRoster',roster:[...roster('Alive'),...roster('Destroyed'),...roster('Reserve')]}).state;
   const round=later?2:1;
   s={...s,firstPlayer:active,active,phase:0,round,phaseOpening:`${round}:${active}:0`,models:s.models!.map((m,i)=>({...m,position:m.id===`${active}-2-0-0`?null:{x:12+4*i,y:12},wounds:m.id===`${active}-1-0-0`?0:m.wounds})),...(later?{huntedUnits:{[`${actor}-0`]:{rule:'Purgatus Quarry',target:`${active}-1`,destroyed:true as const}}}:{})};
   const id=`${actor}-0-0-0`,option=P.huntedUnitOptions(s,actor,id);assert.ok(option?.optional);assert.deepEqual([...option.targets.keys()],[`${active}-0`,`${active}-2`]);assert.throws(()=>applyAction(s,[],active,{type:'request'}),/отмеченный отряд/);
   assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[actor]);assert.deepEqual(generateCandidates(maskSnapshot(s,active),active),[]);
   const obs=maskSnapshot(s,actor),before=structuredClone(obs),cs=generateCandidates(obs,actor);
   assert.deepEqual(cs.map(c=>c.action),[{type:'selectHuntedUnit',id},...Array.from(option.targets.keys()).map(target=>({type:'selectHuntedUnit',id,target}))]);assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(obs,before);
   assert.deepEqual(generateCandidates(obs,actor,{maxEngineProbes:1}).map(c=>c.action),[{type:'selectHuntedUnit',id}]);
   for(const c of cs){const n=applyAction(s,[],actor,c.action).state;assert.equal(P.huntedUnitOptions(n,actor,id),undefined);assert.deepEqual(decisionOwners(maskSnapshot(n,active)),[active]);assert.ok(generateCandidates(maskSnapshot(n,active),active).some(x=>x.action.type==='request'));assert.throws(()=>applyAction(n,[],actor,c.action));assert.throws(()=>applyAction(s,[],active,c.action));}
   for(const target of [`${active}-1`,`${actor}-0`,`${active}-99`,`${active}-0-0-0`])assert.throws(()=>applyAction(s,[],actor,{type:'selectHuntedUnit',id,target}));
  }
 }
});

test('Merciless Fusillade emits legal enemy and optional War Dog beneficiaries, decline first, both active seats',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const other=actor===1?2:1;
  const knight=roster('Knight');Object.assign(knight[0].models[0],{keywords:['CHAOS KNIGHTS','TITANIC'],weapons:[{name:'Rifle',range:30,attacks:1,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]});
  const dog=roster('War Dog');Object.assign(dog[0].models[0],{keywords:['CHAOS KNIGHTS','WAR DOG'],weapons:structuredClone(knight[0].models[0].weapons)});
  let s=applyAction(initial,[],actor,{type:'setRoster',detachments:['Helhunt Lance'],roster:[...knight,...structuredClone(dog),...structuredClone(dog),...structuredClone(dog),...structuredClone(dog)]}).state;
  s=applyAction(s,[],other,{type:'setRoster',roster:[...roster('Target'),...roster('Distant'),...roster('Dead')]}).state;
  const ownPositions=[[20,20],[21,25],[21,28],[58,42],[22,24]],enemyPositions=[[30,20],[55,40],[31,20]];
  s={...s,firstPlayer:actor,active:actor,round:1,phase:2,phaseOpening:`1:${actor}:2`,scores:{[actor]:{cp:1,primary:0,secondary:0}},models:s.models!.map(m=>{const i=Number(m.id.split('-')[1]),pos=(m.owner===actor?ownPositions:enemyPositions)[i];return {...m,position:{x:pos[0],y:pos[1]},wounds:m.owner===actor&&i===4||m.owner===other&&i===2?0:m.wounds};})};
  const rule='Merciless Fusillade' as const,unit=`${actor}-0`,enemyTarget=`${other}-0`;
  const o=P.openingRosterStratagemOptions(s,actor).find(o=>o.rule===rule);assert.ok(o?.targets.length);
  const t=o.targets.find(t=>t.unit===unit);assert.deepEqual(t?.enemyTargets?.map(e=>e.unit),[enemyTarget]);
  assert.deepEqual(P.chaosPackPartners(s,actor,unit,enemyTarget).map(p=>p.unit),[`${actor}-1`,`${actor}-2`]);
  const obs=maskSnapshot(s,actor),before=structuredClone(obs);assert.deepEqual(generateCandidates(maskSnapshot(s,other),other),[]);assert.deepEqual(decisionOwners(obs),[actor]);
  const cs=generateCandidates(obs,actor),decline={type:'declineOpeningRosterStratagem',rule} as const;
  assert.deepEqual(cs[0].action,decline);assert.deepEqual(generateCandidates(obs,actor,{maxEngineProbes:1}).map(c=>c.action),[decline]);
  const uses=cs.filter(c=>c.action.type==='useRosterStratagem'&&c.action.rule===rule);assert.equal(uses.length,4);assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(obs,before);
  assert.deepEqual(uses.map(c=>c.action.type==='useRosterStratagem'?c.action.beneficiaries??[]:null),[[],[`${actor}-1`],[`${actor}-2`],[`${actor}-1`,`${actor}-2`]]);
  const base={type:'useRosterStratagem',rule,units:[unit],enemyTarget} as const;
  for(const c of uses){assert.equal(c.action.type,'useRosterStratagem');assert.equal(c.action.enemyTarget,enemyTarget);const n=applyAction(s,[],actor,c.action).state;assert.equal(n.scores?.[actor]?.cp,0);assert.equal(n.rosterStratagemEffects?.[`Attack boost enemy:${unit}`],enemyTarget);assert.equal(n.rosterStratagemEffects?.[`Attack boost:${unit}`],rule);for(const beneficiary of c.action.beneficiaries??[]){assert.equal(n.rosterStratagemEffects?.[`Attack boost enemy:${beneficiary}`],enemyTarget);assert.equal(n.rosterStratagemEffects?.[`Attack boost:${beneficiary}`],rule);}
   assert.throws(()=>applyAction(s,[],other,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));}
  const skipped=applyAction(s,[],actor,decline).state;assert.equal(skipped.scores?.[actor]?.cp,1);assert.ok(!P.openingRosterStratagemOptions(skipped,actor).some(o=>o.rule===rule));
  for(const bad of [{...base,enemyTarget:undefined},{...base,enemyTarget:`${other}-1`},{...base,enemyTarget:`${other}-2`},{...base,enemyTarget:unit},{...base,beneficiaries:[`${actor}-3`]},{...base,beneficiaries:[`${actor}-4`]},{...base,beneficiaries:[`${actor}-1`,`${actor}-1`]},{...base,beneficiaries:[`${other}-0`]}])assert.throws(()=>applyAction(s,[],actor,{...bad,units:[...bad.units]}));
 }
});

test('Hungry for Combat emits nonempty jointly engaged War Dog beneficiaries and actual enemy with legal decline first',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const){const other=actor===1?2:1;
  const dog=roster('War Dog');Object.assign(dog[0].models[0],{keywords:['CHAOS KNIGHTS','WAR DOG'],footprint:{shape:'round',diameter:25.4},weapons:[{name:'Claw',range:null,attacks:2,hit:3,strength:8,ap:-2,damage:2,count:1,keywords:[]}]});
  let s=applyAction(initial,[],actor,{type:'setRoster',detachments:['Houndpack Lance'],roster:[...structuredClone(dog),...structuredClone(dog),...structuredClone(dog),...structuredClone(dog),...structuredClone(dog)]}).state;
  s=applyAction(s,[],other,{type:'setRoster',roster:[...roster('Target'),...roster('Distant'),...roster('Dead')]}).state;
  const ownPositions=[[20,20],[21,21],[22,20],[58,42],[22,21]],enemyPositions=[[21,20],[55,40],[23,20]];
  s={...s,firstPlayer:actor,active:actor,round:1,phase:4,phaseOpening:`1:${actor}:4`,scores:{[actor]:{cp:1,primary:0,secondary:0}},models:s.models!.map(m=>{const i=Number(m.id.split('-')[1]),pos=(m.owner===actor?ownPositions:enemyPositions)[i];return {...m,position:{x:pos[0],y:pos[1]},wounds:m.owner===actor&&i===4||m.owner===other&&i===2?0:m.wounds};})};
  const rule='Hungry for Combat' as const,unit=`${actor}-0`,enemyTarget=`${other}-0`;
  const o=P.openingRosterStratagemOptions(s,actor).find(o=>o.rule===rule);assert.ok(o?.targets.length);const t=o.targets.find(t=>t.unit===unit);assert.deepEqual(t?.enemyTargets?.map(e=>e.unit),[enemyTarget]);assert.deepEqual(P.chaosPackPartners(s,actor,unit,enemyTarget).map(p=>p.unit),[`${actor}-1`,`${actor}-2`]);
  const obs=maskSnapshot(s,actor),before=structuredClone(obs);assert.deepEqual(decisionOwners(obs),[actor]);assert.deepEqual(generateCandidates(maskSnapshot(s,other),other),[]);const cs=generateCandidates(obs,actor),decline={type:'declineOpeningRosterStratagem',rule} as const;
  assert.deepEqual(cs[0].action,decline);assert.deepEqual(generateCandidates(obs,actor,{maxEngineProbes:1}).map(c=>c.action),[decline]);
  const uses=cs.filter(c=>c.action.type==='useRosterStratagem'&&c.action.rule===rule&&c.action.units[0]===unit);assert.equal(uses.length,3);assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(obs,before);
  assert.deepEqual(uses.map(c=>c.action.type==='useRosterStratagem'?c.action.beneficiaries:null),[[`${actor}-1`,`${actor}-2`],[`${actor}-1`],[`${actor}-2`]]);
  const source=s.models!.find(m=>m.id===`${actor}-0-0-0`)!;const target=s.models!.find(m=>m.id===`${other}-0-0-0`)!;const weapon=dog[0].models[0].weapons![0];
  const base={type:'useRosterStratagem',rule,units:[unit],enemyTarget,beneficiaries:[`${actor}-1`]} as const;
  for(const c of uses){assert.equal(c.action.type,'useRosterStratagem');assert.ok(c.action.beneficiaries?.length);assert.equal(c.action.enemyTarget,enemyTarget);const n=applyAction(s,[],actor,c.action).state;assert.equal(n.scores?.[actor]?.cp,0);assert.equal(P.attackBoostRollEffects(n,source,[target],weapon)?.criticalHit,5);for(const beneficiary of c.action.beneficiaries!){const m=s.models!.find(m=>m.id.startsWith(beneficiary+'-'))!;assert.equal(P.attackBoostRollEffects(n,m,[target],weapon)?.criticalHit,5);}
   assert.throws(()=>applyAction(s,[],other,c.action));assert.throws(()=>applyAction(n,[],actor,c.action));}
  const skipped=applyAction(s,[],actor,decline).state;assert.equal(skipped.scores?.[actor]?.cp,1);assert.ok(!P.openingRosterStratagemOptions(skipped,actor).some(o=>o.rule===rule));
  for(const bad of [{...base,enemyTarget:undefined},{...base,enemyTarget:`${other}-1`},{...base,enemyTarget:`${other}-2`},{...base,enemyTarget:unit},{...base,beneficiaries:undefined},{...base,beneficiaries:[`${actor}-3`]},{...base,beneficiaries:[`${actor}-4`]},{...base,beneficiaries:[`${actor}-1`,`${actor}-1`]},{...base,beneficiaries:[`${other}-0`]}])assert.throws(()=>applyAction(s,[],actor,{...bad,units:[...bad.units],beneficiaries:bad.beneficiaries?[...bad.beneficiaries]:undefined}));
 }
});

test('mandatory assault ingress and ordinary formations preserve explicit supported format, both seats',()=>{
  // Small artificial control, not a replacement for the actual published
  // Tyrannocyte roster replay. Engine still inserts mandatory reserves.
  for(const seat of [1,2] as const){
    const opponent=seat===1?2:1;
    const carrier=roster('Tyrannocyte');
    carrier[0].points=80;
    Object.assign(carrier[0].models[0],{keywords:['MONSTER','TRANSPORT'],rules:['Aerial Seeding','Deep Strike']});
    const normal=roster('Normal');normal[0].points=100;normal[0].models[0].keywords.push('DEEP STRIKE');normal[0].models[0].rules=['Deep Strike'];
    const line=roster('Ordinary line')[0];line.points=100;normal.push(line);
    let s=applyAction(initial,[],opponent,{type:'setRoster',roster:normal}).state;
    s=applyAction(s,[],seat,{type:'setRoster',roster:carrier}).state;
    s={...s,layout:{id:'plain',name:'Plain',terrain:[],objectives:[]},setup:{sideWinner:opponent,defender:seat,ready:[],declared:[]}};
    const view=maskSnapshot(s,seat),ordinary=maskSnapshot(s,opponent);
    const ordinaryDefault=generateCandidates(ordinary,opponent);
    assert.deepEqual(generateCandidates(ordinary,opponent,{formationPointLimit:999 as 1000}),ordinaryDefault);
    for(const limit of [1000,2000,3000] as const){
      const choices=generateCandidates(ordinary,opponent,{formationPointLimit:limit});
      assert.ok(choices.length>0&&choices.every(c=>c.action.type==='declareFormation'&&c.action.formation.pointLimit===limit));
      const stripped=choices.map(c=>({...c,action:c.action.type==='declareFormation'?{...c.action,formation:{...c.action.formation,pointLimit:undefined}}:c.action})).map(c=>JSON.parse(JSON.stringify(c)));
      // A known format can additionally certify a previously unknown reserve.
      assert.deepEqual(stripped.filter(c=>ordinaryDefault.some(d=>JSON.stringify(d)===JSON.stringify(c))),ordinaryDefault);
      assert.ok(choices.some(c=>c.action.type==='declareFormation'&&c.action.formation.deepStrike?.length));
      assert.equal(applyAction(s,[],opponent,choices[0].action).state.setup?.privateFormations?.[opponent]?.pointLimit,limit);
    }
    assert.throws(()=>applyAction(s,[],seat,{type:'declareFormation',formation:{reserves:[],passengers:[]}}),/лимиты очков резерва/);
    const direct=generateCandidates(view,seat,{formationPointLimit:1000}).find(c=>c.action.type==='declareFormation'&&!c.action.formation.reserves.length);
    assert.ok(direct?.action.type==='declareFormation');assert.equal(direct.action.formation.pointLimit,1000);
    assert.equal(direct.action.formation.override,undefined);assert.equal(direct.action.formation.acceptUnknownReservePoints,undefined);
    const accepted=applyAction(s,[],seat,direct.action).state;
    assert.deepEqual(accepted.setup?.privateFormations?.[seat]?.reserves,[0]);
    assert.equal(accepted.setup?.privateFormations?.[seat]?.pointLimit,1000);
    assert.ok(generateCandidates(view,seat).every(c=>c.action.type!=='declareFormation'||c.action.formation.pointLimit===undefined));
    assert.ok(generateCandidates(view,seat,{formationPointLimit:999 as 1000}).every(c=>c.action.type!=='declareFormation'||c.action.formation.pointLimit===undefined));
  }
});

test('dedicated transport formation alternatives use complete compatible groups, no duplicates or excess capacity, both seats',async()=>{
  const {dedicatedTransportFormationCredit}=await import('../apps/server/practice/transport-formation.ts');
  const {choosePracticeAction}=await import('../apps/server/practice/policy.ts');
  for(const seat of [1,2] as const){
    const other=seat===1?2:1;
    const carrier=(name:string)=>{const r=roster(name)[0];r.points=90;Object.assign(r.models[0],{keywords:['VEHICLE','TRANSPORT','DEDICATED TRANSPORT'],transport:{capacity:4,requires:['INFANTRY'],accepts:[]}});return r;};
    const passenger=(name:string,count:number)=>{const r=roster(name,count)[0];r.points=80;r.models[0].weapons![0].ap=-2;return r;};
    const normal=roster('Opponent');normal[0].points=100;
    const list=[carrier('Carrier A'),carrier('Carrier B'),passenger('Payload A',3),passenger('Payload B',3),passenger('Too large',5)];
    // Source-like attached two-profile group: the leader's seat also counts,
    // and the whole group must remain intact.
    const mixed=passenger('Attached payload',3);
    mixed.models.push({...mixed.models[0],name:'Attached leader',count:1,keywords:['INFANTRY','CHARACTER'],sourceUnit:'Leader'});
    list.push(mixed);
    let s=applyAction(initial,[],other,{type:'setRoster',roster:normal}).state;
    s=applyAction(s,[],seat,{type:'setRoster',roster:list}).state;
    s={...s,layout:{id:'plain',name:'Plain',terrain:[],objectives:[]},setup:{sideWinner:other,defender:seat,ready:[],declared:[]}};
    const view=maskSnapshot(s,seat),actions=generateCandidates(view,seat,{formationPointLimit:1000}).map(c=>c.action).filter(a=>a.type==='declareFormation');
    assert.ok(actions.some(a=>!a.formation.passengers.length));
    assert.ok(actions.every(a=>a.formation.pointLimit===1000));
    const loaded=actions.filter(a=>a.formation.passengers.length);
    assert.ok(loaded.length>=2&&loaded.length<=4);assert.ok(loaded.some(a=>new Set(a.formation.passengers.map(p=>p.transport)).size===2));assert.ok(loaded.some(a=>new Set(a.formation.passengers.map(p=>p.transport)).size===1));
    for(const a of loaded){
      assert.equal(new Set(a.formation.passengers.map(p=>p.unit)).size,a.formation.passengers.length);
      assert.ok(a.formation.passengers.every(p=>p.unit!==4&&p.transport.startsWith(seat+'-')));
      assert.doesNotThrow(()=>applyAction(s,[],seat,a));
    }
    const d=await choosePracticeAction(view,seat,{formationPointLimit:1000,budgetMs:3000,maxSimulations:256});
    assert.ok(d?.action.type==='declareFormation'&&d.action.formation.passengers.length>0);
    const accepted=applyAction(s,[],seat,d.action).state;
    assert.ok(dedicatedTransportFormationCredit(view,maskSnapshot(accepted,seat),seat,d.action.formation)>0);
    const duplicate={...d.action.formation,passengers:[...d.action.formation.passengers,d.action.formation.passengers[0]]};
    assert.equal(dedicatedTransportFormationCredit(view,maskSnapshot(accepted,seat),seat,duplicate),0);
    assert.throws(()=>applyAction(s,[],seat,{type:'declareFormation',formation:duplicate}));
    const excess={...d.action.formation,passengers:[{unit:4,transport:seat+'-0-0-0'}]};
    assert.equal(dedicatedTransportFormationCredit(view,maskSnapshot(accepted,seat),seat,excess),0);
    assert.throws(()=>applyAction(s,[],seat,{type:'declareFormation',formation:excess}));
    const linked={type:'declareFormation' as const,formation:{reserves:[],passengers:[{unit:5,transport:seat+'-0-0-0'}]}};
    const linkedState=applyAction(s,[],seat,linked).state;
    assert.deepEqual(linkedState.setup?.privateFormations?.[seat]?.passengers,linked.formation.passengers);
    // No compatible payload: preserve ordinary empty alternative exactly.
    const none=structuredClone(s);none.armies![seat]=[none.armies![seat]![0]];none.models=none.models!.filter(m=>m.owner!==seat||m.id.startsWith(seat+'-0-'));
    assert.ok(generateCandidates(maskSnapshot(none,seat),seat).every(c=>c.action.type!=='declareFormation'||!c.action.formation.passengers.length));
  }
});

test('mandatory assault ingress passenger alternatives retain explicit format and reject over-limit reserve payload',()=>{
  const carrier=roster('Tyrannocyte')[0];carrier.points=80;
  Object.assign(carrier.models[0],{keywords:['TRANSPORT','DEDICATED TRANSPORT','MONSTER'],rules:['Aerial Seeding','Deep Strike'],transport:{capacity:20,requires:['INFANTRY'],accepts:[]}});
  const too=roster('Too expensive',4)[0];too.points=480;
  const okay=roster('Affordable',3)[0];okay.points=120;
  const normal=roster('Opponent');normal[0].points=100;
  let s=applyAction(initial,[],2,{type:'setRoster',roster:normal}).state;
  s=applyAction(s,[],1,{type:'setRoster',roster:[carrier,too,okay]}).state;
  s={...s,layout:{id:'plain',name:'Plain',terrain:[],objectives:[]},setup:{sideWinner:2,defender:1,ready:[],declared:[]}};
  const view=maskSnapshot(s,1);
  assert.ok(generateCandidates(view,1).every(c=>c.action.type!=='declareFormation'||!c.action.formation.passengers.length));
  const loaded=generateCandidates(view,1,{formationPointLimit:1000}).map(c=>c.action).filter(a=>a.type==='declareFormation'&&a.formation.passengers.length>0);
  assert.ok(loaded.length);
  for(const a of loaded){assert.equal(a.formation.pointLimit,1000);assert.deepEqual(a.formation.passengers.map(p=>p.unit),[2]);const after=applyAction(s,[],1,a).state;assert.deepEqual(after.setup?.privateFormations?.[1]?.reserves,[0]);}
  assert.throws(()=>applyAction(s,[],1,{type:'declareFormation',formation:{reserves:[],passengers:[{unit:1,transport:'1-0-0-0'}],pointLimit:1000}}),/лимит стратегических резервов/);
});


test('mandatory destroyed-target hunted replacement routes exact source in later phase, both owners, no optional or early reoffer',async()=>{
 const P=await import('@techlab/protocol');
 for(const actor of [1,2] as const)for(const inactive of [false,true])for(const rule of ['Methodical Destruction','Prey of the Blood God']){
  const enemy=actor===1?2:1,active=inactive?enemy:actor;
  const own=roster('Hunter',2);own[0].models[0].rules=[rule];
  let s=applyAction(initial,[],actor,{type:'setRoster',roster:own}).state;
  s=applyAction(s,[],enemy,{type:'setRoster',roster:[...roster('Alive'),...roster('Destroyed'),...roster('Reserve')]}).state;
  const id=actor+'-0-0-0',key=rule==='Methodical Destruction'?id:actor+'-0';
  // Distinct model-key rules may be offered by each living exact source;
  // unit-key rules deduplicate the same option across multiple members.
  s={...s,firstPlayer:active,active,phase:2,round:3,models:s.models!.map((m,i)=>({...m,position:m.id===enemy+'-2-0-0'?null:{x:12+4*i,y:12},wounds:m.id===enemy+'-1-0-0'?0:m.wounds})),
    huntedUnits:{[key]:{rule,target:enemy+'-1',destroyed:true as const}}};
  const option=P.huntedUnitOptions(s,actor,id);assert.ok(option&&!option.optional);assert.deepEqual([...option.targets.keys()],[enemy+'-0',enemy+'-2']);
  assert.throws(()=>applyAction(s,[],active,{type:'request'}),/отмеченный отряд/);
  assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[actor]);
  if(inactive)assert.deepEqual(generateCandidates(maskSnapshot(s,active),active),[]);
  const obs=maskSnapshot(s,actor),before=structuredClone(obs),cs=generateCandidates(obs,actor);
  assert.deepEqual(cs.map(c=>c.action),[...option.targets.keys()].map(target=>({type:'selectHuntedUnit',id,target})));
  assert.ok(cs.every(c=>c.validation==='engine'&&isPracticeAction(c.action)));assert.deepEqual(obs,before);
  assert.equal(generateCandidates(obs,actor,{maxEngineProbes:1}).length,1);
  for(const target of [undefined,enemy+'-1',actor+'-0',enemy+'-99',enemy+'-0-0-0'])assert.throws(()=>applyAction(s,[],actor,{type:'selectHuntedUnit',id,target}));
  for(const c of cs){
    assert.throws(()=>applyAction(s,[],enemy,c.action));
    const n=applyAction(s,[],actor,c.action).state;
    assert.equal(P.huntedUnitOptions(n,actor,id),undefined);
    assert.deepEqual(decisionOwners(maskSnapshot(n,active)),[active]);
    assert.ok(generateCandidates(maskSnapshot(n,active),active).some(c=>c.action.type==='request'));
    assert.throws(()=>applyAction(n,[],actor,c.action));
  }
  const retained=structuredClone(s);retained.huntedUnits![key]={rule,target:enemy+'-0'};
  assert.equal(P.huntedUnitOptions(retained,actor,id),undefined);
  assert.ok(generateCandidates(retained,active).some(c=>c.action.type==='request'));
  const dead=structuredClone(s);dead.models=dead.models!.map(m=>m.owner===actor?{...m,wounds:0}:m);
  assert.equal(P.huntedUnitOptions(dead,actor,id),undefined);
 }
});

test('fresh Beacon waits for actual active or inactive Harbingers of Dread owner, both seats',async()=>{
 const P=await import('@techlab/protocol');
 const pack=P.missionPack.parse({name:'Audit',dispositions:['A','B'],primary:{A:{A:'Vital Link',B:'Vital Link'},B:{A:'Vital Link',B:'Vital Link'}},secondary:[{id:'beacon',name:'Beacon'},{id:'cleanse',name:'Cleanse'}]});
 for(const active of [1,2] as const)for(const ck of [1,2] as const){
  const other=ck===1?2:1,k=roster('Knight');k[0].models[0].keywords=['CHAOS KNIGHTS','VEHICLE'];k[0].models[0].rules=['Harbingers of Dread'];
  let s=applyAction(initial,[],ck,{type:'setRoster',roster:k,armyFaction:'Chaos Knights'}).state;
  s=applyAction(s,[],other,{type:'setRoster',roster:roster('Other')}).state;
  s={...s,firstPlayer:active,active,round:1,phase:0,phaseOpening:'1:'+active+':0',layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===1?12:28,y:12}}))};
  const player={mode:'tactical' as const,primary:'Vital Link',active:[],spent:[],earned:{},replaced:false};
  s.missions={pack,queued:[],players:{1:{...player},2:{...player}}};
  s.missions.players![active]={...player,active:['beacon'],drawn:['beacon'],lastDraw:P.cpTurn(s)};
  const unit=active+'-0';
  assert.ok(P.dreadChoiceWindow(s,ck));assert.ok(P.beaconDesignationOptions(s,active).has(unit));
  assert.throws(()=>applyAction(s,[],active,{type:'designateBeacon',unit}),/Harbingers of Dread/);
  assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[ck]);
  const choices=generateCandidates(maskSnapshot(s,ck),ck);
  assert.ok(choices.length&&choices.every(c=>c.action.type==='selectDread'));
  if(ck!==active)assert.deepEqual(generateCandidates(maskSnapshot(s,active),active),[]);
  const direct=choices.find(c=>c.action.type==='selectDread'&&c.action.choice==='Despair');
  assert.ok(direct);
  const next=applyAction(s,[],ck,direct.action).state;
  assert.ok(!P.dreadChoiceWindow(next,ck));assert.deepEqual(decisionOwners(maskSnapshot(next,ck)),[active]);
  const designation=generateCandidates(maskSnapshot(next,active),active);
  assert.ok(designation.some(c=>c.action.type==='designateBeacon'));
  const done=applyAction(next,[],active,{type:'designateBeacon',unit}).state;
  assert.equal(done.missions?.players?.[active].beaconUnit,unit);
 }
});

test('rolled current-phase destruction revival routes actual owner and nearest position before transition, both seats',async()=>{
 const P=await import('@techlab/protocol');
 for(const owner of [1,2] as const)for(const active of [1,2] as const){
  const other=owner===1?2:1;
  let s=position(2,1);
  const returning=s.models!.find(m=>m.owner===owner)!,nearest=returning.position!;
  s={...s,active,phase:2,round:1,phaseOpening:undefined,pending:{type:'transition',approvals:[],reaction:null}};
  const entry={id:returning.id,origin:nearest,phase:P.movementPhaseKey(s),roll:3,nearest,rule:'Ordained Sacrifice'};
  s={...s,models:s.models!.map(m=>m.id===returning.id?{...m,wounds:0,position:null}:m),willOfIron:[entry]};
  assert.throws(()=>applyAction(s,[],active,{type:'approve'}),/завершите возвращение/);
  assert.throws(()=>applyAction(s,[],other,{type:'placeWillOfIron',id:returning.id,position:nearest}),/нельзя вернуть/);
  assert.throws(()=>applyAction(s,[],owner,{type:'placeWillOfIron',id:returning.id}),/подходящее место/);
  assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[owner]);
  assert.deepEqual(generateCandidates(maskSnapshot(s,other),other),[]);
  const choices=generateCandidates(maskSnapshot(s,owner),owner);
  assert.deepEqual(choices.map(c=>c.action),[{type:'placeWillOfIron',id:returning.id,position:nearest}]);
  const next=applyAction(s,[],owner,choices[0].action).state;
  assert.equal(next.willOfIron,undefined);assert.equal(next.models!.find(m=>m.id===returning.id)!.wounds,3);
  assert.deepEqual(next.pending,s.pending);assert.deepEqual(decisionOwners(maskSnapshot(next,owner)),[1,2]);
  assert.throws(()=>applyAction(next,[],owner,choices[0].action),/нельзя вернуть/);
  assert.ok(generateCandidates(maskSnapshot(next,active),active).every(c=>c.action.type!=='placeWillOfIron'));
  // Unrolled entry is not a voluntary placement window: ordinary phase
  // approval must remain in control until the referee supplies the roll.
  const unrolled={...s,willOfIron:[{id:entry.id,origin:entry.origin,phase:entry.phase,rule:entry.rule}]};
  assert.ok(generateCandidates(maskSnapshot(unrolled,active),active).some(c=>c.action.type==='approve'));
  assert.ok(generateCandidates(maskSnapshot(unrolled,active),active).every(c=>c.action.type!=='placeWillOfIron'));
  // Explicit authoritative no-position branch (artificial recorded state
  // without nearest, not an inference from the bot's geometric search).
  const noPosition={...s,willOfIron:[{...entry,nearest:undefined}]};
  const none=generateCandidates(maskSnapshot(noPosition,owner),owner);
  assert.deepEqual(none.map(c=>c.action),[{type:'placeWillOfIron',id:returning.id}]);
  const cleared=applyAction(noPosition,[],owner,none[0].action).state;
  assert.equal(cleared.willOfIron,undefined);assert.equal(cleared.models!.find(m=>m.id===returning.id)!.wounds,0);
 }
});

test('Fight-opening public morale owner and exact combined targets resolve before ordinary fight, both orientations',async()=>{
 const P=await import('@techlab/protocol');
 for(const owner of [1,2] as const)for(const active of [1,2] as const){
  const enemy=owner===1?2:1;
  const source=roster('Daemonettes',2);source[0].models[0].rules=['Horrifying Beauty'];source[0].models[0].keywords=['INFANTRY'];
  let s=applyAction(initial,[],owner,{type:'setRoster',roster:source}).state;
  s=applyAction(s,[],enemy,{type:'setRoster',roster:roster('Enemy')}).state;
  s={...s,firstPlayer:active,active,phase:4,round:1,phaseOpening:'1:'+active+':4',layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map((m,i)=>({...m,position:{x:m.owner===owner?20:21.7,y:m.owner===owner?20+i*1.5:20}}))};
  const options=s.models!.flatMap(m=>P.moraleAbilityOptions(s,m.owner,m.id).filter(o=>o.rule==='Horrifying Beauty').map(o=>({id:m.id,owner:m.owner,option:o})));
  assert.ok(options.length);
  const first=options[0];
  assert.deepEqual(decisionOwners(maskSnapshot(s,active)),[owner]);
  assert.deepEqual(generateCandidates(maskSnapshot(s,enemy),enemy),[]);
  assert.throws(()=>applyAction(s,[],active,{type:'request'}),/Horrifying Beauty/);
  const choices=generateCandidates(maskSnapshot(s,owner),owner);
  assert.ok(choices.length&&choices.every(c=>c.action.type==='useMoraleAbility'&&c.action.id===first.id&&c.action.rule==='Horrifying Beauty'));
  assert.deepEqual(choices.map(c=>c.action.target),first.option.targets.map(t=>t.key));
  assert.ok(!choices.some(c=>c.action.type==='useMoraleAbility'&&c.action.target==='skip'));
  assert.throws(()=>applyAction(s,[],enemy,choices[0].action));
  const after=withEvaluationSeed(10,()=>applyAction(s,[],owner,choices[0].action)).state;
  assert.ok(!after.models!.some(m=>P.moraleAbilityOptions(after,m.owner,m.id).some(o=>o.rule==='Horrifying Beauty')));
  assert.throws(()=>applyAction(after,[],owner,choices[0].action));
  const notOpening={...s,phaseOpening:undefined};
  assert.ok(generateCandidates(maskSnapshot(notOpening,owner),owner).every(c=>c.action.type!=='useMoraleAbility'||c.action.rule!=='Horrifying Beauty'));
 }
});

test('Fight-opening morale retains only the actual optional skip when source rule permits it',async()=>{
 const P=await import('@techlab/protocol');
 for(const owner of [1,2] as const){
  const enemy=owner===1?2:1,source=roster('Fearful fighter');source[0].models[0].rules=['Terror of Khorne'];
  let s=applyAction(initial,[],owner,{type:'setRoster',roster:source}).state;
  s=applyAction(s,[],enemy,{type:'setRoster',roster:roster('Enemy')}).state;
  s={...s,firstPlayer:enemy,active:enemy,phase:4,round:1,phaseOpening:'1:'+enemy+':4',layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===owner?20:21.7,y:20}}))};
  const choices=generateCandidates(maskSnapshot(s,owner),owner);
  assert.ok(choices.some(c=>c.action.type==='useMoraleAbility'&&c.action.rule==='Terror of Khorne'&&c.action.target==='skip'));
  assert.ok(choices.some(c=>c.action.type==='useMoraleAbility'&&c.action.rule==='Terror of Khorne'&&c.action.target===enemy+'-0'));
  const skip=choices.find(c=>c.action.type==='useMoraleAbility'&&c.action.target==='skip')!;
  const limited=generateCandidates(maskSnapshot(s,owner),owner,{maxEngineProbes:1});
  assert.equal(limited.length,1);assert.deepEqual(limited[0].action,skip.action);
  const next=applyAction(s,[],owner,skip.action).state;
  assert.ok(!next.models!.some(m=>P.moraleAbilityOptions(next,m.owner,m.id).some(o=>o.rule==='Terror of Khorne')));
 }
});


test('known ordinary formation size cannot bypass roster cap and binds strategic reserve limit, both seats',()=>{
  for(const seat of [1,2] as const){
    const other=seat===1?2:1;
    const reserve=roster('Reserve heavy');reserve[0].points=1010;
    const line=roster('Line');line[0].points=900;
    const foe=roster('Opponent');foe[0].points=100;
    let s=applyAction(initial,[],seat,{type:'setRoster',roster:[reserve[0],line[0]]}).state;
    s=applyAction(s,[],other,{type:'setRoster',roster:foe}).state;
    s={...s,layout:{id:'plain',name:'Plain',terrain:[],objectives:[]},setup:{sideWinner:other,defender:seat,ready:[],declared:[]}};
    const obs=maskSnapshot(s,seat),unknown=generateCandidates(obs,seat);
    assert.ok(unknown.length>0&&unknown.every(c=>c.action.type==='declareFormation'&&c.action.formation.pointLimit===undefined));
    assert.deepEqual(generateCandidates(obs,seat,{formationPointLimit:999 as 1000}),unknown);
    assert.deepEqual(generateCandidates(obs,seat,{formationPointLimit:1000}),[]);
    assert.throws(()=>applyAction(s,[],seat,{type:'declareFormation',formation:{reserves:[],passengers:[],pointLimit:1000}}),/Лимит армии/);
    for(const limit of [2000,3000] as const){
      const cs=generateCandidates(obs,seat,{formationPointLimit:limit});
      assert.ok(cs.length>0&&cs.every(c=>c.action.type==='declareFormation'&&c.action.formation.pointLimit===limit));
      assert.equal(applyAction(s,[],seat,cs[0].action).state.setup?.privateFormations?.[seat]?.pointLimit,limit);
    }
    const action=(pointLimit?:1000|2000|3000):Command['action']=>({type:'declareFormation',formation:{reserves:[0],passengers:[],...(pointLimit===undefined?{}:{pointLimit})}});
    assert.throws(()=>applyAction(s,[],seat,action()),/лимиты очков резерва/);
    assert.throws(()=>applyAction(s,[],seat,action(2000)),/лимит стратегических резервов/);
    assert.equal(applyAction(s,[],seat,action(3000)).state.setup?.privateFormations?.[seat]?.pointLimit,3000);
  }
});
