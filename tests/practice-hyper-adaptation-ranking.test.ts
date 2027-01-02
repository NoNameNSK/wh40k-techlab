import assert from 'node:assert/strict';import {test} from 'node:test';import {readFile} from 'node:fs/promises';import {existsSync} from 'node:fs';import {createHash} from 'node:crypto';import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {rankHyperAdaptation} from '../apps/server/practice/hyper-adaptation-ranking.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';
import {contentHash} from '../apps/server/practice/simulator.ts';
import {evaluatePracticeCandidate,choosePracticeAction,type PracticePolicyOptions} from '../apps/server/practice/policy.ts';
const profile:P.ModelProfile={name:'Fixture',count:1,movement:6,wounds:4,toughness:4,save:4,leadership:7,oc:1,keywords:['INFANTRY'],footprint:{shape:'round',diameter:40},weapons:[{name:'Claw',range:null,attacks:4,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]};
function fixture(seat:P.Seat,enemies:P.Roster,weapons=structuredClone(profile.weapons!),ours=8){
 const other=seat===1?2:1;
 let s=applyAction(P.initial,[],seat,{type:'setRoster',armyFaction:'Tyranids',detachments:['Invasion Fleet'],roster:[{name:'Tyranids',models:[{...profile,count:ours,keywords:['TYRANIDS','INFANTRY'],weapons}]}]}).state;
 s=applyAction(s,[],other,{type:'setRoster',roster:enemies}).state;
 return {...s,firstPlayer:seat,active:seat,round:1,phase:0,phaseOpening:`1:${seat}:0`,layout:{id:'fixture',name:'Fixture',terrain:[],objectives:[]},models:s.models!.map((m,i)=>({...m,position:m.owner===seat?{x:20,y:20}:{x:30,y:20}}))} satisfies P.Snapshot;
}
const enemy=(name:string,keywords:string[],points=100,extra:Partial<P.ModelProfile>={}):P.Roster[number]=>({name,points,models:[{...profile,name,keywords,...extra}]});
const modes=['Swarming Instincts','Hyper-aggression','Hive Predators'] as const;
function legal(s:P.Snapshot,seat:P.Seat,r:ReturnType<typeof rankHyperAdaptation>){
 assert.deepEqual(r.legalModes,modes);for(const mode of r.legalModes){const n=applyAction(s,[],seat,{type:'selectHyperAdaptation',mode}).state;assert.equal(n.hyperAdaptations?.[seat],mode);}
}

test('matchup HyperAdaptation prototype exact disclosed full-size v46 prefers anti-vehicle while baseline scoring tied',async(t)=>{
 const path=new URL('../.practice-artifacts/fullsize-plan-execution-v1/adaptation-before-v46.json',import.meta.url);
 if(!existsSync(path)){t.skip('Exact disclosed engineering checkpoint not installed');return;}
 const raw=await readFile(path);assert.equal(createHash('sha256').update(raw).digest('hex'),'8240749e04443501d2855bab97548262372119c971655efccb5035f0a295adae');
 const fixture=JSON.parse(raw.toString()) as {actor:P.Seat;mask:P.Snapshot;maskSha:string;actualAction:P.Command['action']};
 assert.equal(contentHash(fixture.mask),fixture.maskSha);assert.deepEqual(fixture.actualAction,{type:'selectHyperAdaptation',mode:'Swarming Instincts'});
 const r=rankHyperAdaptation(fixture.mask,fixture.actor,'composition-v1');legal(fixture.mask,fixture.actor,r);
 assert.equal(r.observationSha,fixture.maskSha);assert.equal(r.recommendation,'Hyper-aggression');assert.deepEqual(r.categories.vehicleMonster,{units:10,knownPoints:1815});assert.deepEqual(r.categories.infantrySwarm,{units:2,knownPoints:180});assert.equal(r.categories.protectedCharacters.units,0);assert.equal(r.scores['Hive Predators'],0);assert.ok(r.scores['Hyper-aggression']>r.scores['Swarming Instincts']);
 const scores=modes.map(mode=>evaluatePracticeCandidate(fixture.mask,fixture.actor,{type:'selectHyperAdaptation',mode}).heuristic);
 assert.ok(scores.every(x=>Math.abs(x-scores[0])<1e-9),`baseline actual scores ${scores}`);
 assert.equal(contentHash(fixture.mask),fixture.maskSha);
});

test('mirrored vehicle, infantry, balanced tie and inapplicable printed attacks',()=>{
 for(const seat of [1,2] as const){
  const mv=fixture(seat,[enemy('Vehicle',['VEHICLE'],200,{toughness:9})]);const vr=rankHyperAdaptation(mv,seat,'composition-v1');legal(mv,seat,vr);assert.equal(vr.recommendation,'Hyper-aggression');assert.equal(vr.scores['Swarming Instincts'],0);
  const inf=fixture(seat,[enemy('Infantry',['INFANTRY'],100)]);const ir=rankHyperAdaptation(inf,seat,'composition-v1');legal(inf,seat,ir);assert.equal(ir.recommendation,'Swarming Instincts');assert.equal(ir.scores['Hyper-aggression'],0);
  // Equal-strength, same resilience, points, OC, positions; neither
  // mode's marginal advantage should be exaggerated into a confident pick.
  const balanced=fixture(seat,[enemy('Infantry',['INFANTRY']),enemy('Vehicle',['VEHICLE'])]);const br=rankHyperAdaptation(balanced,seat,'composition-v1');legal(balanced,seat,br);assert.equal(br.recommendation,undefined);
  const torrent=[{...profile.weapons![0],name:'Torrent',range:12,hit:null,keywords:['Torrent']}];const noCrit=fixture(seat,[enemy('Vehicle',['VEHICLE']),enemy('Infantry',['INFANTRY'])],torrent);const cr=rankHyperAdaptation(noCrit,seat,'composition-v1');legal(noCrit,seat,cr);assert.deepEqual(Object.values(cr.scores),[0,0,0]);assert.equal(cr.recommendation,undefined);
  const repeats=[{...profile.weapons![0],keywords:['Lethal Hits','Sustained Hits 1']}];const noStack=fixture(seat,[enemy('Vehicle',['VEHICLE']),enemy('Infantry',['INFANTRY'])],repeats);const nr=rankHyperAdaptation(noStack,seat,'composition-v1');legal(noStack,seat,nr);assert.deepEqual(Object.values(nr.scores),[0,0,0]);assert.equal(nr.recommendation,undefined);
  const standalone=fixture(seat,[enemy('Standalone',['CHARACTER','MONSTER'],200)],repeats);const sr=rankHyperAdaptation(standalone,seat,'composition-v1');legal(standalone,seat,sr);assert.equal(sr.scores['Hive Predators'],0);assert.equal(sr.recommendation,undefined);
 }
});

test('protected leader Precision strategic redirection and no hidden enemy private setup dependency',()=>{
 for(const seat of [1,2] as const){const other=seat===1?2:1;
  const leader=enemy('Leader',['CHARACTER','INFANTRY'],100,{rules:['Leader','Command aura'],wounds:6});
  // Explicit existing attachment field; the authority forms the public
  // bodyguard+leader profile/sourceUnit, not an invented hidden model.
  const body=enemy('Bodyguard',['INFANTRY'],100,{count:3});const combined:P.Roster=[body,{...leader,attachedTo:0}];
  const repeats=[{...profile.weapons![0],keywords:['Lethal Hits','Sustained Hits 1']}];
  const s=fixture(seat,combined,repeats),r=rankHyperAdaptation(s,seat,'composition-v1');legal(s,seat,r);
  assert.equal(r.categories.protectedCharacters.units,1);assert.ok(r.scores['Hive Predators']>0);assert.equal(r.recommendation,'Hive Predators');
  const hidden=structuredClone(s);hidden.setup={sideWinner:seat,defender:other,ready:[1,2],privateFormations:{[other]:{reserves:[0],passengers:[]}}};
  const changed=structuredClone(hidden);changed.setup!.privateFormations![other]={reserves:[],passengers:[]};
  const a=rankHyperAdaptation(hidden,seat,'composition-v1'),b=rankHyperAdaptation(changed,seat,'composition-v1');
  assert.equal(contentHash(observePlayer(hidden,seat)),contentHash(observePlayer(changed,seat)));assert.deepEqual(a,b);
  // An opponent's sealed formation split substitutes only the public
  // archived army/models in the observation. Change hidden authoritative
  // enemy composition and positions; both visible decisions must coincide.
  const sealed=structuredClone(s);sealed.privateFormationSplits={[other]:{army:structuredClone(s.armies![other]!),models:structuredClone(s.models!.filter(m=>m.owner===other)),labels:[]}};
  const secretVariant=structuredClone(sealed);secretVariant.armies![other]![0].models[0].keywords=['VEHICLE'];
  secretVariant.models!.filter(m=>m.owner===other).forEach(m=>{m.position={x:58,y:42};m.keywords=['VEHICLE'];});
  assert.equal(contentHash(observePlayer(sealed,seat)),contentHash(observePlayer(secretVariant,seat)));
  assert.deepEqual(rankHyperAdaptation(sealed,seat,'composition-v1'),rankHyperAdaptation(secretVariant,seat,'composition-v1'));
  const blocker={...s,finished:'done'};assert.equal(rankHyperAdaptation(blocker,seat,'composition-v1').recommendation,undefined);
  const competing=fixture(seat,[enemy('Wraithlord',['AELDARI','MONSTER'],200,{rules:['Fated Hero']})]);
  assert.equal(rankHyperAdaptation(competing,seat,'composition-v1').legalModes.length,0);assert.equal(rankHyperAdaptation(competing,seat,'composition-v1').recommendation,undefined);
 }
});

test('explicit matchup-v1 policy uses only already-scored legal choices and preserves ordinary default action/shape',async(t)=>{
 const path=new URL('../.practice-artifacts/fullsize-plan-execution-v1/adaptation-before-v46.json',import.meta.url);if(!existsSync(path)){t.skip('Exact disclosed engineering checkpoint not installed');return;}
 const fixture=JSON.parse(await readFile(path,'utf8')) as {actor:P.Seat;mask:P.Snapshot;maskSha:string};
 const opts={budgetMs:3000,maxSimulations:256,clock:()=>0};const incumbent=await choosePracticeAction(fixture.mask,fixture.actor,opts);const candidate=await choosePracticeAction(fixture.mask,fixture.actor,{...opts,hyperAdaptationRanking:'matchup-v1'});
 assert.ok(incumbent&&candidate);assert.deepEqual(incumbent.action,{type:'selectHyperAdaptation',mode:'Swarming Instincts'});assert.deepEqual(candidate.action,{type:'selectHyperAdaptation',mode:'Hyper-aggression'});
 assert.equal(candidate.simulations,incumbent.simulations);assert.equal(candidate.heuristic,incumbent.heuristic);assert.deepEqual(candidate.plan,incumbent.plan);assert.equal(candidate.fallback,false);assert.equal(incumbent.hyperAdaptationRankingUsed,undefined);assert.equal(incumbent.hyperAdaptationRankingTrace,undefined);
 assert.equal(candidate.hyperAdaptationRankingUsed,'matchup-v1');const trace=candidate.hyperAdaptationRankingTrace;assert.ok(trace);assert.equal(trace.status,'applied');assert.equal(trace.changed,true);assert.deepEqual(trace.legalModes,modes);assert.deepEqual(trace.scoredModes,modes);assert.equal(trace.recommendation,'Hyper-aggression');assert.ok(trace.scores&&trace.scores['Hyper-aggression']>trace.scores['Swarming Instincts']);
 const n=applyAction(fixture.mask,[],fixture.actor,candidate.action).state;assert.equal(n.hyperAdaptations?.[fixture.actor],'Hyper-aggression');assert.equal(contentHash(fixture.mask),fixture.maskSha);
});

test('matchup-v1 incomplete, deadline and non-adaptation controls preserve actual legal incumbent; incompatible modes rejected',async()=>{
 for(const seat of [1,2] as const){const s=fixture(seat,[enemy('Vehicle',['VEHICLE'],200,{toughness:9})]);let calls=0;
  const opts={budgetMs:1000,maxSimulations:64};const incumbent=await choosePracticeAction(s,seat,{...opts,clock:()=>{calls++;return 0;}});assert.ok(incumbent);assert.equal(incumbent.action.type,'selectHyperAdaptation');
  for(const cut of [calls,calls+20]){let seen=0;const exhausted=await choosePracticeAction(s,seat,{...opts,hyperAdaptationRanking:'matchup-v1',clock:()=>++seen>=cut?1001:0});assert.ok(exhausted);assert.deepEqual(exhausted.action,incumbent.action);assert.equal(exhausted.simulations,incumbent.simulations);assert.equal(exhausted.elapsedMs,1001);assert.equal(exhausted.hyperAdaptationRankingTrace?.status,'deadline');assert.equal(exhausted.hyperAdaptationRankingTrace?.changed,false);assert.equal(exhausted.hyperAdaptationRankingTrace?.scores,undefined);assert.doesNotThrow(()=>applyAction(s,[],seat,exhausted.action));}
  const incomplete=await choosePracticeAction(s,seat,{...opts,maxSimulations:1,clock:()=>0,hyperAdaptationRanking:'matchup-v1'});assert.ok(incomplete);assert.equal(incomplete.simulations,1);assert.equal(incomplete.hyperAdaptationRankingTrace?.status,'incomplete');assert.equal(incomplete.hyperAdaptationRankingTrace?.changed,false);assert.doesNotThrow(()=>applyAction(s,[],seat,incomplete.action));
  const active=await choosePracticeAction(s,seat,{...opts,clock:()=>0,hyperAdaptationRanking:'matchup-v1'});assert.ok(active);const after=applyAction(s,[],seat,active.action).state;
  const a=await choosePracticeAction(after,seat,{...opts,clock:()=>0}),b=await choosePracticeAction(after,seat,{...opts,clock:()=>0,hyperAdaptationRanking:'matchup-v1'});assert.ok(a&&b);assert.deepEqual(a.action,b.action);assert.equal(a.simulations,b.simulations);assert.equal(a.heuristic,b.heuristic);assert.equal(b.hyperAdaptationRankingTrace,undefined);
  const conflicts:Partial<PracticePolicyOptions>[]=[{search:true},{expanded:true},{plan:incumbent.plan},{combatGeneration:'target-aware-v1'},{chargeTargetRanking:'target-specific-v1'},{auditChargeChoices:true},{roleAllocation:'role-aware-candidate'},{model:{} as NonNullable<PracticePolicyOptions['model']>},{hyperAdaptationRanking:'unrecognized' as 'matchup-v1'},{hyperAdaptationRanking:'' as 'matchup-v1'}];
  for(const conflict of conflicts)await assert.rejects(choosePracticeAction(s,seat,{hyperAdaptationRanking:'matchup-v1',...conflict}),/matchup HyperAdaptation ranking requires unmodified legacy heuristic/);
 }
});
