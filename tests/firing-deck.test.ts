import assert from 'node:assert/strict';
import test from 'node:test';
import { firingDeckSelections, initial, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';

test('Firing Deck offers one copy per Cadian crew, even for an aggregate roster row', async () => {
  const roster = await prepareRoster({armyData:{
    carrier:{name:'Chimera',models:{models:{entry:{name:'Chimera',number:1,weapons:[{name:'Multi-laser',number:1}]}}}},
    crew:{name:'Cadian Heavy Weapons Squad',models:{models:{entry:{name:'Heavy Weapons Team',number:3,weapons:[{name:'Lascannon',number:3}]}}}},
  }});
  const ship = '1-0-0-0';
  const base = applyAction(initial, [], 1, {type:'setRoster',roster}).state;
  const state: Snapshot = {...base,firstPlayer:1,active:1,phase:2,
    models:base.models!.map(m=>({...m,position:m.id===ship?{x:10,y:10}:null})),
    setup:{sideWinner:1,defender:1,ready:[1,2],formations:{
      1:{reserves:[],passengers:[{unit:1,transport:ship}]},
      2:{reserves:[],passengers:[]},
    }},
  };
  assert.equal(roster[1].models[0].weapons!.find(w=>w.name==='Lascannon')!.count,3);
  const deck = firingDeckSelections(state,1,ship);
  assert.equal(deck.limit,2);
  assert.deepEqual(deck.weapons.filter(w=>w.weapon.name==='Lascannon').map(({model,weapon,cost})=>[model.id,weapon.count,cost]),[
    ['1-1-0-0',1,2],['1-1-0-1',1,2],['1-1-0-2',1,2],
  ]);
  assert.equal(roster[1].models[0].weapons!.find(w=>w.name==='Lascannon')!.count,3);
});
