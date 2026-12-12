import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';
import {type Seat,type Snapshot} from '@techlab/protocol';
import {candidates} from '../apps/server/ai-policy.ts';
import {applyAction} from '../apps/server/match.ts';

test('game 120039: resolve the after-shot reaction before selecting a hunted unit',()=>{
 const state:Snapshot=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-reaction-before-hunt-120039.json.gz',import.meta.url))).toString());
 const owner=state.proximityMove!.owner;
 const choices=(snapshot:Snapshot,actor:Seat)=>candidates({state:snapshot,turnStart:state,actor,layouts:[],autoFinish:true,profile:'territory'});
 const initialChoices=choices(state,owner);
 assert.equal(initialChoices[0]?.action.type,'skipProximityMove');
 assert.equal(initialChoices.some(choice=>choice.action.type==='selectHuntedUnit'),false);
 const other=owner===1?2:1;
 assert.equal(choices(state,other).some(choice=>choice.action.type==='selectHuntedUnit'),false);
 const resolved=applyAction(state,[],owner,initialChoices[0].action).state;
 assert.equal(resolved.proximityMove,undefined);
 const next=choices(resolved,owner)[0];
 assert.ok(next);
 assert.equal(next.action.type,'selectHuntedUnit');
 assert.doesNotThrow(()=>applyAction(resolved,[],owner,next.action));
});
