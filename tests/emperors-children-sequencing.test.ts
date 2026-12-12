import assert from 'node:assert/strict';
import { test } from 'node:test';
import { freeChargeRerollRule, initial, objectiveControlForState, type Snapshot, type ModelProfile } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates } from '../apps/server/ai-policy.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

test('Lethal Obsession marks a chargeable hit without blocking the point-taking charge', () => {
  const firearm = { name: 'First flamer', range: 30, attacks: 1, hit: null, strength: 4, ap: 0, damage: 1, count: 1, keywords: ['Torrent'] };
  const sword = {...firearm,name:'Power weapon',range:null,attacks:3,hit:3,strength:5,ap:-1,keywords:[]};
  const profile:ModelProfile={name:'Chaos Terminator',count:1,wounds:10,oc:2,toughness:4,save:4,movement:6,leadership:7,
    keywords:["Emperor's Children",'Infantry','Chaos Terminators'],rules:['Lethal Obsession'],footprint:{shape:'round',diameter:40},
    weapons:[firearm,{...firearm,name:'Second flamer'},sword]};
  const target = {...profile,name:'Screen',keywords:['Infantry'],rules:[],oc:1,weapons:[sword]};
  const first=applyAction(initial,[],1,{type:'setRoster',roster:[{name:'Chaos Terminators',models:[profile]}]}).state;
  const both=applyAction(first,[],2,{type:'setRoster',roster:[{name:'Far',models:[target]},{name:'Near',models:[target]}]}).state;
  const [source,far,near]=both.models!;
  source.position={x:20,y:20}; far.position={x:41,y:30}; near.position={x:27,y:20};
  const layout={id:'obsession',name:'Obsession',terrain:[],objectives:[{name:'Центральная цель 1',marker:{x:25,y:20}}]};
  const state:Snapshot={...both,layout,firstPlayer:1,active:1,round:2,phase:2,scores:{1:{cp:0,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}}};
  const shot = (also: boolean, board: Snapshot = state) => {
    const pending=applyAction(board,[],1,{type:'proposeShot',attacker:source.id,target:far.id,weapon:0,
      ...(also?{additionalWeapons:[{attacker:source.id,weapon:1,target:near.id}]}:{})}).state;
    return withRecordedMatchRandom(Array(20).fill(4),()=>applyAction(pending,[],2,{type:'approve'})).state;
  };
  const decide=(s:Snapshot)=>candidates({state:s,actor:1,turnStart:state,layouts:[layout]})[0]?.action;
  const bothHit = shot(true);
  assert.deepEqual(bothHit.postShotChoice?.[0]?.targets, ['2-0', '2-1']);
  const use = decide(bothHit);
  assert.equal(use?.type, 'resolvePostShotImpact');
  assert.equal(use?.type === 'resolvePostShotImpact' && use.target, '2-1');
  const reordered = structuredClone(bothHit);
  reordered.postShotChoice![0].targets.reverse();
  assert.deepEqual(decide(reordered), use);

  const wrong = applyAction(bothHit, [], 1, { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  const roll = { type: 'rollCharge', id: source.id, targets: [near.id] } as const;
  assert.throws(() => applyAction({ ...wrong, phase: 3 }, [], 1, { ...roll, targets: [...roll.targets] }), /Lethal Obsession/);
  assert.equal(objectiveControlForState(wrong)[0].controller, 2);
  const charge = (resolved: Snapshot) => {
    const rolled = withRecordedMatchRandom([5, 5], () =>
      applyAction({ ...resolved, phase: 3 }, [], 1, { ...roll, targets: [...roll.targets] })).state;
    const move = decide(rolled);
    if (move?.type !== 'reformUnit') throw new Error('No executable charge move');
    return objectiveControlForState(applyAction(rolled, [], 1, move).state)[0];
  };
  if (use?.type !== 'resolvePostShotImpact') throw new Error('No optional reaction');
  const marked = applyAction(bothHit, [], 1, use).state;
  const failed = withRecordedMatchRandom([1, 1], () =>
    applyAction({ ...marked, phase: 3 }, [], 1, { ...roll, targets: [...roll.targets] })).state;
  assert.equal(freeChargeRerollRule(failed, 1, source.id), 'Lethal Obsession');
  assert.equal(charge(marked).controller, 1);

  const farOnly = shot(false);
  assert.deepEqual(farOnly.postShotChoice?.[0]?.targets, ['2-0']);
  const skip = decide(farOnly);
  if (skip?.type !== 'resolvePostShotImpact') throw new Error('No explicit decline action');
  assert.equal(skip.target, undefined);
  const preserved = applyAction(farOnly, [], 1, skip).state;
  assert.equal(charge(preserved).controller, 1);

  // A legal reroll is still not worth binding the charge to the wrong flank.
  const reachableFar = structuredClone(state);
  reachableFar.models!.find(model => model.id === far.id)!.position = { x: 28, y: 29 };
  const otherFlank = shot(false, reachableFar);
  assert.deepEqual(otherFlank.postShotChoice?.[0]?.targets, ['2-0']);
  const chosen = decide(otherFlank);
  assert.equal(chosen?.type, 'resolvePostShotImpact');
  assert.equal(chosen?.type === 'resolvePostShotImpact' && chosen.target, undefined);
  const farMarked = applyAction(otherFlank, [], 1,
    { type: 'resolvePostShotImpact', id: source.id, target: '2-0' }).state;
  assert.doesNotThrow(() => withRecordedMatchRandom([6, 6], () =>
    applyAction({ ...farMarked, phase: 3 }, [], 1, { type: 'rollCharge', id: source.id, targets: [far.id] })));
});
