import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Canoptek Spyders',model='Canoptek Spyder',claw='Automaton claws',gun='Particle beamer',prism='Gloom Prism (Aura)',array='Fabricator Claw Array (Aura)';
const row=(name:string,count:number,...weapons:(string|[string,number])[])=>({name,number:count,weapons:weapons.map(item=>typeof item==='string'?{name:item,number:1}:{name:item[0],number:item[1]})});
const get=async(points:number,...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,points,factionKeywords:['Necrons'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Spyders require mandatory claws, zero or two beamers, preserve per-bearer gear and physical sizes',async()=>{
 const [defaulted]=await get(60,row(model,1));assert.equal(defaulted.points,60);assert.deepEqual(defaulted.models[0].weapons?.map(w=>[w.name,w.count]),[[claw,1]]);
 const [mixed]=await get(100,row(model,1,prism),row(model,1,array,[gun,2]));assert.equal(mixed.points,100);
 assert.ok(mixed.models[0].rules?.includes(prism));assert.ok(!mixed.models[0].rules?.includes(array));
 assert.ok(mixed.models[1].rules?.includes(array));assert.ok(!mixed.models[1].rules?.includes(prism));
 assert.deepEqual(mixed.models[1].weapons?.map(w=>[w.name,w.count]),[[gun,2],[claw,1]]);
 assert.deepEqual(await enrichRegisteredRoster([mixed]),[mixed]);
 const [both]=await get(100,row(name,2,gun,gun,'Gloom Prism','Fabricator Claw Array'));assert.equal(both.models[0].count,2);
 assert.deepEqual(both.models[0].weapons?.map(w=>[w.name,w.count]),[[gun,2],[claw,1]]);
 assert.ok(both.models[0].rules?.includes(prism));assert.ok(both.models[0].rules?.includes(array));
 for(const rows of [[row(model,3)],[row('Canoptek Wraith',1)],[row(model,1,claw,claw)],[row(model,1,[claw,2])],[row(model,1,gun)],[row(model,1,[gun,3])],[row(model,1,prism,prism)],[row(model,1,[array,2])],[row(model,1,'Gauss cannon')]])await assert.rejects(get(60,...rows),/Spyders/);
});
test('A unit-level exported gear description does not equip an unequipped model',async()=>{
 const r=await prepareRoster({armyData:{unit:{name,points:100,factionKeywords:['Necrons'],abilities:{a:{name:prism},b:{name:array}},models:{models:{a:row(model,1,prism),b:row(model,1)}}}}});
 const [unit]=await enrichRegisteredRoster(r);assert.ok(unit.models[0].rules?.includes(prism));assert.ok(!unit.models[0].rules?.includes(array));assert.ok(!unit.models[1].rules?.includes(prism));assert.ok(!unit.models[1].rules?.includes(array));
});
