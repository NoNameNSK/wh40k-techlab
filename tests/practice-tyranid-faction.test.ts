import assert from 'node:assert/strict';
import { test } from 'node:test';
import { captureThrillSeekersEngagements, initial, postShotSupportApplies, type Snapshot } from '@techlab/protocol';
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

test('the Emperor’s Children Incursion preset can register a real Thrill Seekers engagement',async()=>{
  const left=applyAction(initial,[],1,await practiceRoster('tyranids-incursion')).state;
  const both=applyAction(left,[],2,await practiceRoster('emperors-children')).state;
  const lucius=both.models!.find(model=>model.owner===2&&model.unit==='Lucius the Eternal')!;
  const lord=both.models!.find(model=>model.owner===1&&model.unit==='The Swarmlord')!;
  const pos:Snapshot={...both,firstPlayer:1,active:2,round:2,phase:0,
    models:both.models!.map(m=>m.id===lucius.id?{...m,position:{x:28,y:18}}:
      m.id===lord.id?{...m,position:{x:31,y:18}}:m)};
  const canonical=structuredClone(pos);
  captureThrillSeekersEngagements(canonical);
  const key=(id:string)=>id.split('-').slice(0,2).join('-');
  assert.ok(canonical.thrillSeekersEngagements?.units[key(lucius.id)]?.includes(key(lord.id)));
  const old=structuredClone(pos);
  const ordinary=(words:string[])=>words.filter(word=>word!=='Emperor’s Children');
  for(const group of old.armies?.[2]??[])for(const model of group.models) model.keywords=ordinary(model.keywords);
  for(const model of old.models!.filter(m=>m.owner===2))model.keywords=ordinary(model.keywords ?? []);
  captureThrillSeekersEngagements(old);
  assert.equal(old.thrillSeekersEngagements,undefined);
});
