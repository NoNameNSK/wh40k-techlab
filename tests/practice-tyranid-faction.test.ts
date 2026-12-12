import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, postShotSupportApplies, type Snapshot } from '@techlab/protocol';
import { practiceRoster } from '../apps/server/ai-presets.ts';
import { applyAction } from '../apps/server/match.ts';

test('the actual Tyranid Incursion practice preset supplies the canonical faction for linked attacks',async()=>{
  const roster=await practiceRoster('tyranids-incursion');
  assert.ok(roster.roster.length);
  for(const group of roster.roster) for(const model of group.models)
    assert.ok(model.keywords?.some(word=>word.toLowerCase()==='tyranids'),group.name);
  const board:Snapshot=applyAction(initial,[],1,roster).state;
  const tyrannofex=board.models?.find(model=>model.unit==='Tyrannofex');
  const fighter=board.models?.find(model=>model.unit==='Carnifexes');
  assert.ok(tyrannofex&&fighter);
  const shooting={rule:'Symbiotic Targeting',owner:1 as const,period:'2:1:2'};
  const fighting={rule:'Bio-stimulus',owner:1 as const,period:'2:1:4'};
  assert.equal(postShotSupportApplies(board,tyrannofex,shooting,false),true);
  assert.equal(postShotSupportApplies(board,fighter,fighting,true),true);
  assert.equal(postShotSupportApplies(board,tyrannofex,{...shooting,owner:2},false),false);
  // "Great Devourer" is also a lore keyword on other factions' datasheets.
  // It must not become a blanket synonym for the actual Tyranid faction.
  const wrong={...fighter,keywords:['Great Devourer','Genestealer Cults']};
  assert.equal(postShotSupportApplies(board,wrong,shooting,false),false);
  assert.equal(postShotSupportApplies(board,wrong,fighting,true),false);
});
