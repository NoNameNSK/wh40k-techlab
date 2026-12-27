import assert from 'node:assert/strict';
import { test } from 'node:test';
import { infectiousMurderMadnessAura, initial, type Snapshot } from '@techlab/protocol';

type BoardModel = NonNullable<Snapshot['models']>[number];

const model = (id: string, name: string, x: number, keywords: string[]=['NECRONS']): BoardModel => ({
  id, name, unit:name, owner:id.startsWith('1-') ? 1 : 2, keywords,
  position:{x,y:16}, width:25.4, length:25.4, shape:'round', wounds:2,
  oc:1, angle:0, movement:6, diameter:25.4, maxWounds:2,
});

test('Infectious Murder-madness uses entire living eligible unit within six, excludes Monster/Titanic and enemy sources',()=>{
 const source=model('1-0-0-0','Nekrosor Ammentar',10,['NECRONS','NEKROSOR AMMENTAR','DESTROYER CULT']);
 const near=model('1-1-0-0','Warrior',17);
 const trailing=model('1-1-0-1','Warrior',18.5);
 const outside=model('1-2-0-0','Destroyer',17.05,['NECRONS','DESTROYER CULT']);
 const monster=model('1-3-0-0','Ctan',13,['NECRONS','MONSTER']);
 const titanic=model('1-4-0-0','Monolith',13,['NECRONS','TITANIC']);
 const ally=model('1-5-0-0','Ally',13,['IMPERIUM']);
 const enemy=model('2-1-0-0','Enemy',13,['NECRONS']);
 const tested=(models:BoardModel[],m:BoardModel)=>infectiousMurderMadnessAura({...initial,models},m);
 const all=[source,near,trailing,outside,monster,titanic,ally,enemy];
 for(const m of [source,near,trailing])assert.equal(tested(all,m),true);
 for(const m of [outside,monster,titanic,ally,enemy])assert.equal(tested(all,m),false);
 assert.equal(tested([{...source,wounds:0},near],near),false);
 assert.equal(tested([{...source,position:null},near],near),false);
 assert.equal(tested([source,{...near,wounds:0},trailing],trailing),false);
});
