import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {gunzipSync} from 'node:zlib';
import type {Seat,Snapshot} from '@techlab/protocol';
import {applyAction,MatchError} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
import {candidates,playerView} from '../apps/server/ai-policy.ts';
test('real round 2 replay: ordinary bot does not mix pistol and other fire for the same model',()=>{
 const {state,turnStart,actor}: {state:Snapshot;turnStart:Snapshot;actor:Seat} =
   JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-pistol-mode-120003.json.gz',import.meta.url))).toString());
 const actions=candidates({state:playerView(state,actor),turnStart:playerView(turnStart,actor),actor,autoFinish:true,
   automaticMissionScoring:true,profile:'territory',layouts:state.layout?[state.layout]:[],missions:state.missions?.pack})
   .map(d=>d.action).filter(a=>a.type==='proposeShot');
 assert.ok(actions.length>1);
 const errors=actions.flatMap(action=>{
  try{withEvaluationSeed(0,()=>applyAction(state,[],actor,action,state.layout?[state.layout]:[],state.missions?.pack));return [];}
  catch(error){if(!(error instanceof MatchError))throw error;return [error.message];}
 });
 assert.ok(errors.length<actions.length);
 assert.deepEqual(errors.filter(error=>/Модель выбирает либо Pistol/.test(error)),[]);
});
