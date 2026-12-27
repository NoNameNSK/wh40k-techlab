import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial,boardModelProfile} from '@techlab/protocol';
const name='Geomancer',blade='Tremorglaive',beam=blade+' – Reverberating beam',pulse=blade+' – Shock wave pulse',fixed=[beam,pulse,blade];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Geomancer restores the three Tremorglaive profiles, only groups ranged modes, and rejects invalid composition or duplicates',async()=>{
 for(const w of [[],[beam],[pulse],[blade],[blade+' - Reverberating beam'],[blade+' - Shock wave pulse'],fixed]){
  const [r]=await get(row(name,1,...w)),m=r.models[0];
  assert.deepEqual(m.weapons!.map(w=>w.name),fixed);assert.ok(m.weapons![0].modeGroup);assert.equal(m.weapons![0].modeGroup,m.weapons![1].modeGroup);assert.equal(m.weapons![2].modeGroup,undefined);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,beam)],[row(name,1),row(name,1)],[row('Plasmancer',1)],[row(name,1,beam,beam)],[row(name,1,blade,blade)],[row(name,1,'Gauss cannon')]])await assert.rejects(get(...rows),/Geomancer/);
});
test('Vanguard Protocols recognizes actual Macrocytes with separate CANOPTEK and MACROCYTES keywords',async()=>{
 const [geo]=await get(row(name,1,blade));
 const [macro]=await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name:'Canoptek Macrocytes',factionKeywords:['Necrons'],models:{models:{m:row('Canoptek Macrocytes',5,'Gauss scalpel','Claws')}}}}}));
 const state=applyAction(initial,[],1,{type:'setRoster',roster:[macro,{...geo,attachedTo:0}],armyFaction:'Necrons'}).state;
 const source=state.models!.find(m=>m.name===name)!;assert.ok(boardModelProfile(state,source)?.rules?.includes('Scouts 8'));
});
