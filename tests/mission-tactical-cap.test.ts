import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { initial, missionPack, secondaryCardMaximum, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const current = missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
const old = { ...current, scoring: { ...current.scoring!, tacticalCardMax: undefined } };
const fixture = (pack = current): Snapshot => ({
  ...initial, firstPlayer:1, active:1, phase:4, round:3,
  scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
  scoringByRound:{1:{'3':{secondary:0}}},
  missions:{pack,queued:[],players:{
    1:{primary:'Battlefield Dominance',mode:'tactical',active:['bring-it-down','no-prisoners'],spent:[],earned:{},replaced:false},
    2:{primary:'Battlefield Dominance',mode:'fixed',active:['assassination','bring-it-down'],spent:[],earned:{},replaced:false},
  }},
});

test('Tactical manual award and later correction obey the official card cap for new and old snapshots',()=>{
  for (const pack of [current,old]) {
    assert.equal(secondaryCardMaximum(pack,'tactical'),5);
    assert.equal(secondaryCardMaximum(pack,'fixed'),20);
    let state=applyAction(fixture(pack),[],1,{type:'scoreSecondary',card:'bring-it-down',points:8}).state;
    assert.equal(state.missions!.players![1].earned['bring-it-down'],5);
    assert.equal(state.scores![1]!.secondary,5);
    assert.throws(()=>applyAction(state,[],1,{type:'adjustMissionVP',card:'bring-it-down',delta:1}),/предел/i);
    state=applyAction(state,[],1,{type:'adjustMissionVP',card:'bring-it-down',delta:-1}).state;
    state=applyAction(state,[],1,{type:'adjustMissionVP',card:'bring-it-down',delta:1}).state;
    assert.equal(state.missions!.players![1].earned['bring-it-down'],5);
    assert.throws(()=>applyAction(state,[],1,{type:'scoreSecondary',card:'no-prisoners',points:9}),/No Prisoners/);
    assert.equal(state.missions!.players![1].earned['no-prisoners']??0,0);
    assert.equal(state.scores![1]!.secondary,5);
  }
});
test('custom mission packs retain their own configurable limits',()=>{
  const custom={...old,name:'Custom'};
  assert.equal(secondaryCardMaximum(custom,'tactical'),undefined);
  const state=applyAction(fixture(custom),[],1,{type:'scoreSecondary',card:'bring-it-down',points:8}).state;
  assert.equal(state.missions!.players![1].earned['bring-it-down'],8);
});
