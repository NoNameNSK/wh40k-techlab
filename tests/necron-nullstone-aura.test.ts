import assert from 'node:assert/strict';
import { test } from 'node:test';
import { feelNoPainThreshold, loneOperativeDistance, initial, type Snapshot } from '@techlab/protocol';

type BoardModel = NonNullable<Snapshot['models']>[number];

const model = (id: string, name: string, x: number, keywords: string[]=['NECRONS']): BoardModel => ({
  id, name, unit:name, owner:id.startsWith('1-') ? 1 : 2, keywords,
  position:{x,y:16}, width:25.4, length:25.4, shape:'round', wounds:2,
  oc:1, angle:0, movement:6, diameter:25.4, maxWounds:2,
});

test('Nullstone applies FNP 5+ to the whole friendly Necron unit within six inches, only against mortals or Psychic Attacks',()=>{
 const source=model('1-0-0-0','Nekrosor Ammentar',10,['NECRONS','NEKROSOR AMMENTAR']);
 const lead=model('1-1-0-0','Warrior',16.9);
 const trailing=model('1-1-0-1','Warrior',24);
 const outside=model('1-2-0-0','Warrior',17.2);
 const ally=model('1-3-0-0','Non-Necron Ally',12,['IMPERIUM']);
 const enemy=model('2-1-0-0','Warrior',12);
 const state={...initial,models:[source,lead,trailing,outside,ally,enemy]} as Snapshot;
 assert.equal(feelNoPainThreshold(state,source,true),5);
 assert.equal(feelNoPainThreshold(state,lead,true),5);
 assert.equal(feelNoPainThreshold(state,trailing,false,true),5);
 for(const invalid of [outside,ally,enemy]) assert.equal(feelNoPainThreshold(state,invalid,true),undefined);
 assert.equal(feelNoPainThreshold(state,lead,false,false),undefined);
 assert.equal(feelNoPainThreshold({...state,models:[{...source,wounds:0},lead]},lead,true),undefined);
 assert.equal(feelNoPainThreshold({...state,models:[{...source,position:null},lead]},lead,true),undefined);
});

test('Protective Disciples grants Lone Operative only next to another live friendly Destroyer Cult unit',()=>{
 const source=model('1-0-0-0','Nekrosor Ammentar',10,['NECRONS','NEKROSOR AMMENTAR','DESTROYER CULT']);
 const near=model('1-1-0-0','Destroyer',14,['NECRONS','DESTROYER CULT']);
 const ordinary=model('1-2-0-0','Warrior',12,['NECRONS']);
 const sameUnit=model('1-0-0-1','Destroyer',12,['NECRONS','DESTROYER CULT']);
 const far={...near,position:{x:14.2,y:16}};
 const enemy=model('2-1-0-0','Destroyer',12,['NECRONS','DESTROYER CULT']);
 const tested=(models:BoardModel[])=>loneOperativeDistance({...initial,models:[source,...models]},[source]);
 assert.equal(tested([near]),12);
 for(const possibilities of [[],[far],[sameUnit],[enemy],[ordinary],[{...near,wounds:0}],[{...near,position:null}]])
   assert.equal(tested(possibilities),undefined);
});
