import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial} from '@techlab/protocol';

for(const explicit of [false,true])test(
  'Krieg Heavy Weapons Squad imports both model footprints'+(explicit?' and keeps an explicit gunner base':''),
  async()=>{
    const roster=await prepareRoster({armyData:{card:{name:'Krieg Heavy Weapons Squad',models:{models:{
      gunner:{name:'Heavy Weapons Gunner',number:3,weapons:[{name:'Lascannon',number:3},{name:'Laspistol',number:3}],
        ...(explicit?{base:{shape:'round',w:52,h:52}}:{})},
      coordinator:{name:'Fire Coordinator',number:1,weapons:[{name:'Laspistol',number:1}]},
    }}}}});
    const diameter=explicit?52:50;
    assert.deepEqual(roster[0].models.map(m=>[m.name,m.count,m.footprint]),[
      ['Heavy Weapons Gunner',3,{shape:'round',diameter}],
      ['Fire Coordinator',1,{shape:'round',diameter:25}],
    ]);
    const {state}=applyAction(initial,[],1,{type:'setRoster',roster});
    assert.deepEqual(state.models?.map(model=>model.width),[diameter,diameter,diameter,25]);
  },
);
