import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,type Seat,type Snapshot} from '@techlab/protocol';
import {candidates} from '../apps/server/ai-policy.ts';
import {codexShouldDecide} from '../apps/server/codex-game.ts';
import {applyAction,MatchError} from '../apps/server/match.ts';

test('when non-active Tyranids owe Hyper-adaptation, bot holds transition and Codex can resolve it',()=>{
 // Matches the gating state of game 120011 just before the rejected command-phase transition.
 const s:Snapshot={...initial,phase:0,round:1,active:2,firstPlayer:2,rosterDetachments:{1:['Invasion Fleet']}};
 const choices=(state:Snapshot,actor:Seat)=>candidates({state,turnStart:state,actor,profile:'territory',layouts:[]}).map(x=>x.action);
 assert.throws(()=>applyAction(s,[],2,{type:'request'}), (e:unknown)=>e instanceof MatchError&&e.message.includes('Hyper-adaptation'));
 assert.equal(choices(s,2).some(a=>a.type==='request'),false);
 assert.equal(codexShouldDecide(s,undefined,2),false);
 assert.equal(codexShouldDecide(s,undefined,1),true);
 const adaptation=choices(s,1).find(a=>a.type==='selectHyperAdaptation');
 assert.ok(adaptation);
 const resolved=applyAction(s,[],1,adaptation).state;
 assert.ok(choices(resolved,2).some(a=>a.type==='request'));
 assert.equal(codexShouldDecide(resolved,undefined,2),true);
});
