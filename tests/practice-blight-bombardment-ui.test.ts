import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import {applyAction,blightBombardmentTargetVisible} from '../apps/server/match.ts';
import {automatedActionAllowed} from '../apps/server/practice/simulator.ts';
import {generateCandidates} from '../apps/server/practice/candidates.ts';
import {practiceBlightBombardmentOffer} from '../apps/web/practice-blight-bombardment.ts';
import {observePlayer} from '../apps/server/practice/observation.ts';

import {blightUiFixture as fixture,blightUiOption as option} from './fixtures/practice-blight-bombardment-ui.ts';
for(const seat of [1,2] as const){
 test('local practice Blight Bombardment: exact range and visibility, no assertion or targetless when visible; network unchanged seat '+seat,()=>{
  const enemy=seat===1?2:1,s=observePlayer(fixture(seat),seat),original=structuredClone(s),op=option(s,seat);
  assert.ok(op);assert.deepEqual([...op.targets.keys()],[enemy+'-0',enemy+'-1',enemy+'-2']);
  const hidden=s.models!.find(m=>m.id===enemy+'-0-0-0')!,mixedHidden=s.models!.find(m=>m.id===enemy+'-2-0-0')!,mixedVisible=s.models!.find(m=>m.id===enemy+'-2-0-1')!;
  assert.equal(P.visibleToShooter(s,op.source,hidden),false);
  assert.equal(P.visibleToShooter(s,op.source,mixedHidden),false);
  assert.equal(P.visibleToShooter(s,op.source,mixedVisible),true);
  assert.ok(P.baseDistance(op.source,mixedVisible)>30); // range established by a different member
  const offer=practiceBlightBombardmentOffer(s,op,true)!;
  assert.deepEqual([...offer.targets.keys()],[enemy+'-1',enemy+'-2']);assert.equal(offer.targetless,false);
  assert.deepEqual([...offer.targets.keys()],[...op.targets.keys()].filter(t=>blightBombardmentTargetVisible(s,op.source,t)));
  assert.deepEqual(generateCandidates(s,seat,{clock:()=>0}).map(c=>c.action),[...offer.targets.keys()].map(t=>offer.command(t)));
  for(const target of offer.targets.keys()){
   const a=offer.command(target);
   assert.deepEqual(a,{type:'markForTimedEffect',id:seat+'-0-0-0',rule:'Blight Bombardment',target});
   assert.deepEqual(P.command.shape.action.parse(a),a);assert.equal(Object.hasOwn(a,'visible'),false);
   assert.ok(automatedActionAllowed(a));
   assert.equal(applyAction(s,[],seat,a).state.timedEnemyMarks?.[op.key]?.target,target);
   assert.equal(automatedActionAllowed({...a,visible:true}),false);
   assert.equal(applyAction(s,[],seat,{...a,visible:true}).state.timedEnemyMarks?.[op.key]?.target,target);
  }
  assert.throws(()=>offer.command());assert.throws(()=>offer.command(enemy+'-0'));assert.throws(()=>offer.command(enemy+'-3'));
  assert.equal(practiceBlightBombardmentOffer(s,op,false),undefined);
  // Existing network human can explicitly assert visibility even for the obstructed legal-range target.
  assert.equal(applyAction(s,[],seat,{type:'markForTimedEffect',id:op.source.id,rule:'Blight Bombardment',target:enemy+'-0',visible:true}).state.timedEnemyMarks?.[op.key]?.target,enemy+'-0');
  assert.deepEqual(s,original);assert.deepEqual([...op.targets.keys()],[enemy+'-0',enemy+'-1',enemy+'-2']);
 });
 test('local practice Blight Bombardment only targetless when every in-range enemy is obstructed, no false living/reserve member seat '+seat,()=>{
  const enemy=seat===1?2:1,s=fixture(seat,true);
  const op=option(s,seat),offer=practiceBlightBombardmentOffer(s,op,true)!;
  assert.ok(op.targets.size);assert.equal(offer.targets.size,0);assert.equal(offer.targetless,true);assert.equal(offer.targetlessLabel,'нет видимых целей');
  const a=offer.command();assert.deepEqual(a,{type:'markForTimedEffect',id:seat+'-0-0-0',rule:'Blight Bombardment'});
  assert.equal(Object.hasOwn(a,'target'),false);assert.equal(Object.hasOwn(a,'visible'),false);
  assert.ok(automatedActionAllowed(a));assert.deepEqual(generateCandidates(s,seat,{clock:()=>0}).map(c=>c.action),[a]);
  assert.ok(applyAction(s,[],seat,a).state.timedEnemyMarks?.[op.key]);
  for(const target of op.targets.keys())assert.throws(()=>offer.command(target));
  const other={...op,rule:P.timedEnemyMarkRules.find(r=>r.rule==='Virulent Blessing')!};
  assert.equal(practiceBlightBombardmentOffer(s,other,true),undefined);
  assert.equal(practiceBlightBombardmentOffer(s,op,false),undefined);
 });
}
