import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { snapshot, chargeFor, chargeLimit, chargeTargetUnits, chargeDraftIssues, type Snapshot } from '@techlab/protocol';
import { candidates,playerView } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

const data=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-confirmed-charge-completion.json.gz',import.meta.url))).toString());
const state=snapshot.parse(data.state), start=snapshot.parse(data.start);
const unit='2-6-0-0';
const calculate = (w: Snapshot) => candidates({state:playerView(w,2),actor:2,turnStart:playerView(start,2),
  layouts:[w.layout!],missions:w.missions!.pack,profile:'territory',autoFinish:true,automaticMissionScoring:true});

test('an already successful charge uses an engine-valid recovered route rather than standing still',()=>{
 const roll=chargeFor(state,unit)!;
 assert.equal(roll.dice[0]+roll.dice[1],10);
 const selected=calculate(state)[0];
 assert.equal(selected?.action.type,'reformUnit');
 assert.match(selected?.reason??'',/Восстановлен подтверждённый маршрут/);
 const next=withEvaluationSeed(0,()=>applyAction(state,[],2,selected.action,[state.layout!],state.missions!.pack));
 assert.equal(chargeFor(next.state,unit)?.moved,true);
 assert.notDeepEqual(next.state.models!.find(m=>m.id===unit)?.position,state.models!.find(m=>m.id===unit)?.position);
});
test('the fallback cannot use a wider route unless legal with the actual rolled dice',()=>{
 const key='2-6';
 const original=state.charges![key];
 const low={...state,charges:{...state.charges,[key]:{...original,dice:[4,5] as [number,number]}}};
 const choices=calculate(low);
 const after=chargeFor(low,unit)!;
 const members=(low.models??[]).filter(m=>m.id.startsWith(key+'-')&&m.position&&m.wounds>0) as Array<NonNullable<Snapshot['models']>[number] & {position:NonNullable<NonNullable<Snapshot['models']>[number]['position']>}>;
 for(const {action} of choices){
   if(action.type!=='reformUnit')continue;
   const draft=Object.fromEntries(action.moves.map(m=>[m.id,m]));
   assert.equal(chargeDraftIssues(low,members,chargeTargetUnits(after),chargeLimit(after),draft).issues.size,0);
 }
 assert.ok(!choices.some(x=>x.reason?.includes('Восстановлен подтверждённый маршрут')));
});
