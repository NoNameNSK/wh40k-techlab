import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';
import {chargeFor,snapshot} from '@techlab/protocol';
import {candidates,playerView} from '../apps/server/ai-policy.ts';
import {activeTacticalPolicy} from '../apps/server/ai-tactical-policy.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {policyFingerprint} from '../apps/server/ai-evaluation-version.ts';
import {probeFailure} from '../scripts/training/probe.ts';

const {before} = JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-countercharge-short-route.json.gz',import.meta.url))).toString());
const state = snapshot.parse(before);
const id = '2-12-0-0', target = '1-5-0-0', actor = 2 as const;
const rolling = (total: number) => withRecordedMatchRandom([Math.floor(total/2),Math.ceil(total/2)], () =>
  applyAction(state,[],actor,{type:'rollCountercharge',id,mode:'defend',targets:[target]},[state.layout!],state.missions!.pack),true).state;
const opts = (s: typeof state) => candidates({state:playerView(s,actor),actor,turnStart:playerView(s,actor),
  layouts:[s.layout!],missions:s.missions!.pack,profile:'territory',autoFinish:true});
test('the bot only opens a reaction when its trade policy would take the countercharge', () => {
  const wounded = structuredClone(state);
  assert.ok(wounded.pending?.type === 'transition');
  wounded.models!.find(model => model.id === id)!.wounds = 1;
  const transition = wounded.pending;
  function first(reaction: typeof actor | null, aggressiveTrade: boolean) {
    const view = playerView({ ...wounded, pending: { ...transition, reaction } }, actor);
    return candidates({ state: view, actor, turnStart: view, layouts: [view.layout!],
      missions: view.missions!.pack, profile: 'territory', autoFinish: true,
      tacticalPolicy: { ...activeTacticalPolicy, aggressiveTrade } })[0]?.action.type;
  }
  assert.equal(first(actor, true), 'finishReaction');
  assert.equal(first(null, true), 'approve');
  assert.equal(first(actor, false), 'rollCountercharge');
  assert.equal(first(null, false), 'react');
});
test('a higher paid countercharge roll retains a legal shorter single-base route',()=>{
  for(let total=6;total<=12;total++){
    const rolled=rolling(total);
    assert.equal(chargeFor(rolled,id)?.dice.reduce((sum,d)=>sum+d,0),total);
    const plan=opts(rolled).find(d=>d.action.type==='reformUnit'&&d.action.id===id);
    assert.ok(plan, 'missing a legal landing on raw '+total);
    const moved=applyAction(rolled,[],actor,plan.action,[rolled.layout!],rolled.missions!.pack).state;
    assert.equal(chargeFor(moved,id)?.moved,true);
  }
});
test('shorter landing search does not add an unverified landing at roll five',()=>{
  const low=rolling(5);
  assert.equal(opts(low).some(d=>d.action.type==='reformUnit'&&d.action.id===id),false);
});

test('Horrifying Visage selects its target before closing a countercharge reaction',()=>{
  const rolled=rolling(10);
  const profile=rolled.armies![actor]![12].models[0];
  profile.rules=[...(profile.rules??[]),'Horrifying Visage'];
  const move=opts(rolled).find(d=>d.action.type==='reformUnit'&&d.action.id===id)!;
  const moved=applyAction(rolled,[],actor,move.action,[rolled.layout!],rolled.missions!.pack).state;
  assert.equal(moved.chargeBattleShock?.owner,actor);
  assert.equal(moved.pending?.type,'transition');
  assert.throws(()=>applyAction(moved,[],actor,{type:'finishReaction'}),/Horrifying Visage/);
  assert.deepEqual(candidates({state:moved,turnStart:state,actor:1,layouts:[moved.layout!]}),[]);
  const [choice]=opts(moved);
  assert.equal(choice.action.type,'resolveChargeBattleShock');
  assert.ok(moved.chargeBattleShock.targets.includes(choice.action.target));
  const resolved=withRecordedMatchRandom([4,4],()=>applyAction(moved,[],actor,choice.action)).state;
  assert.equal(resolved.chargeBattleShock,undefined);
  const finish=opts(resolved).find(d=>d.action.type==='finishReaction')!;
  const after=applyAction(resolved,[],actor,finish.action).state;
  assert.ok(after.pending?.type!=='transition'||after.pending.reaction!==actor);
});

function counterchargeWithImpacts(rules:string[]) {
  const rolled=rolling(10);
  const profile=rolled.armies![actor]![12].models[0];
  profile.rules=[...(profile.rules??[]),...rules];
  const move=opts(rolled).find(d=>d.action.type==='reformUnit'&&d.action.id===id)!;
  return applyAction(rolled,[],actor,move.action,[rolled.layout!],rolled.missions!.pack).state;
}

test('Krushin’ Impetus resolves before finishReaction during a countercharge',()=>{
  const moved=counterchargeWithImpacts(['Krushin’ Impetus']);
  assert.equal(moved.chargeImpacts?.[0].rule,'Krushin’ Impetus');
  assert.throws(()=>applyAction(moved,[],actor,{type:'finishReaction'}),/эффект завершённого чарджа/);
  assert.deepEqual(candidates({state:moved,turnStart:state,actor:1,layouts:[moved.layout!]}),[]);
  const actions=opts(moved).map(d=>d.action);
  assert.deepEqual(actions,[{type:'resolveChargeImpact',target:'1-5'}]);
  const resolved=withRecordedMatchRandom([1],()=>applyAction(moved,[],actor,actions[0])).state;
  assert.equal(resolved.chargeImpacts,undefined);
  assert.ok(resolved.pending?.type==='transition' && resolved.pending.reaction===actor);
  const finish=opts(resolved).find(d=>d.action.type==='finishReaction')!;
  const after=applyAction(resolved,[],actor,finish.action).state;
  assert.ok(after.pending?.type!=='transition'||after.pending.reaction!==actor);
});

test('training probe checks a saved decision without changing the failed position or trusting a preview',()=>{
  const moved=counterchargeWithImpacts(['Krushin’ Impetus']);
  const policy=policyFingerprint(activeTacticalPolicy);
  const frame={format:1,game:2,seed:1717,runFingerprint:'run',rulesFingerprint:'rules',
    candidateSeat:2,candidatePolicy:policy,baselinePolicy:policy,firstRoster:'a',secondRoster:'b',
    event:403,state:moved,reason:'finishReaction',refused:[]};
  const saved={partial:false,frame};
  const original=structuredClone(saved);
  const check=(input:typeof saved)=>probeFailure(input,activeTacticalPolicy,activeTacticalPolicy);
  assert.deepEqual(check(saved),{event:403,phase:moved.phase,actions:['resolveChargeImpact'],rejected:[],passed:true});
  assert.deepEqual(saved,original);
  assert.throws(()=>check({...saved,partial:true}),/точного снимка/);
  assert.throws(()=>check({...saved,frame:{...frame,candidatePolicy:'other'}}),/версии политик/);
});

test('countercharge resolves battle-shock, then each live impact in order, before the transition',()=>{
  let moved=counterchargeWithImpacts(['Horrifying Visage','Krushin’ Impetus','Hammer of Wrath']);
  const shock=opts(moved)[0].action;
  assert.equal(shock.type,'resolveChargeBattleShock');
  moved=withRecordedMatchRandom([4,4],()=>applyAction(moved,[],actor,shock)).state;
  assert.equal(moved.chargeImpacts?.length,2);
  for(const rule of ['Krushin’ Impetus','Hammer of Wrath']) {
    assert.equal(moved.chargeImpacts?.[0].rule,rule);
    const [choice]=opts(moved);
    assert.equal(choice.action.type,'resolveChargeImpact');
    moved=withRecordedMatchRandom([1],()=>applyAction(moved,[],actor,choice.action)).state;
  }
  assert.equal(moved.chargeImpacts,undefined);
  assert.ok(opts(moved).some(d=>d.action.type==='finishReaction'));
});

test('charge impacts skip lost sources and targets exactly as the reducer does',()=>{
  const moved=counterchargeWithImpacts(['Krushin’ Impetus']);
  const live=moved.chargeImpacts![0];
  moved.chargeImpacts=[{...live,source:'2-99-0-0'},{...live,targets:['1-99']},
    {...live,targets:['1-99',...live.targets]}];
  const before=structuredClone(moved.chargeImpacts);
  const [choice]=opts(moved);
  assert.deepEqual(choice.action,{type:'resolveChargeImpact',target:'1-5'});
  assert.deepEqual(moved.chargeImpacts,before);
  const resolved=withRecordedMatchRandom([1],()=>applyAction(moved,[],actor,choice.action)).state;
  assert.equal(resolved.chargeImpacts,undefined);
  moved.chargeImpacts=before.slice(0,2);
  assert.ok(opts(moved).some(d=>d.action.type==='finishReaction'));
});
