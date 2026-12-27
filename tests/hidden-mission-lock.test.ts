import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {initial, missionPack, type Seat, type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {maskSnapshot} from '../apps/server/replay-view.ts';

const pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
const disp=(seat:Seat)=>seat===1?'Take and Hold':'Reconnaissance';
const opponent=(seat:Seat):Seat=>seat===1?2:1;
const scenario=():Snapshot=>({...structuredClone(initial),missions:{pack,queued:[]},armyDispositions:{1:[disp(1),'Priority Assets'],2:[disp(2),'Priority Assets']}});
for(const player of [1,2] as const){
 test('confirmed Force Disposition cannot be replaced before reveal, seat '+player,()=>{
  let state=scenario();
  state=applyAction(state,[],player,{type:'chooseDisposition',disposition:disp(player)}).state;
  assert.deepEqual(state.missions?.dispositionQueued,[player]);assert.equal(maskSnapshot(state).missions?.privateDispositions,undefined);
  assert.throws(()=>applyAction(state,[],player,{type:'chooseDisposition',disposition:'Priority Assets'}),/зафиксирован/);
  state=applyAction(state,[],opponent(player),{type:'chooseDisposition',disposition:disp(opponent(player))}).state;
  assert.deepEqual(state.missions?.dispositions,{1:disp(1),2:disp(2)});
 });
 test('confirmed Fixed selection cannot silently change to Tactical, seat '+player,()=>{
  let state=scenario();state.missions!.dispositions={1:disp(1),2:disp(2)};state.setup={defender:1,sideWinner:1,ready:[]};
  const fixed=pack.secondary.filter(c=>c.fixed).slice(0,2).map(c=>c.id);
  state=applyAction(state,[],player,{type:'chooseMissions',choice:{disposition:disp(player),mode:'fixed',fixed}}).state;
  assert.deepEqual(state.missions?.queued,[player]);assert.equal(maskSnapshot(state).missions?.privateChoices,undefined);
  assert.throws(()=>applyAction(state,[],player,{type:'chooseMissions',choice:{disposition:disp(player),mode:'tactical',fixed:[]}}),/зафиксирован/);
  state=applyAction(state,[],opponent(player),{type:'chooseMissions',choice:{disposition:disp(opponent(player)),mode:'tactical',fixed:[]}}).state;
  assert.deepEqual(state.missions?.players?.[player].active,fixed);assert.equal(state.missions?.players?.[player].mode,'fixed');
  assert.equal(state.missions?.players?.[opponent(player)].mode,'tactical');
 });
}
