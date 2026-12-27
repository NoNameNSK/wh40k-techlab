import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const jack='Atalan Jackal',quad='Atalan Wolfquad',name='Atalan Jackals',small='Atalan small arms',close='Close combat weapon',power='Atalan power weapon',stub='Heavy stubber',inc='Atalan incinerator',laser='Mining laser',grenade='Grenade launcher',krak='Grenade launcher – Krak',frag='Grenade launcher – Frag';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const resolve=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{card:{name,factionKeywords:['Genestealer Cults'],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('registered Atalan equipment defaults and exact roles, idempotent modes',async()=>{
 const r=await resolve(row(jack,2,grenade,power),row(jack,2,power),row(jack,4),row(quad,1,inc),row(quad,1,laser));
 const kit=r[0].models.map(m=>m.weapons?.map(w=>w.name));
 assert.deepEqual(kit,[[krak,frag,power],[small,power],[small,close],[small,inc,close],[small,laser,close]]);
 const modes=r[0].models[0].weapons!;assert.equal(modes[0].modeGroup,modes[1].modeGroup);assert.ok(modes[0].modeGroup);
 assert.deepEqual((await enrichRegisteredRoster(r))[0].models.map(m=>m.weapons?.map(w=>w.name)),kit);
 const d=await resolve(row(jack,5),row(quad,1));
 assert.deepEqual(d[0].models.map(m=>m.weapons?.map(w=>w.name)),[[small,close],[small,stub,close]]);
 const partial=await resolve(row(jack,1,krak),row(jack,3),row(quad,1));
 assert.deepEqual(partial[0].models[0].weapons?.map(w=>w.name),[krak,frag,close]);
});
test('Atalan registration rejects invalid composition, caps and incompatible equipment',async()=>{
 for(const rows of [[row(jack,5)],[row(jack,3),row(quad,1)],[row(jack,9),row(quad,1)],[row(jack,7),row(quad,2)],[row(jack,8),row(quad,3)],
 [row(jack,2,grenade),row(jack,5),row(quad,1)],[row(jack,3,power),row(jack,1),row(quad,1)],
 [row(jack,1,stub),row(jack,3),row(quad,1)],[row(jack,4),row(quad,1,grenade)],[row(jack,4),row(quad,1,power)],
 [row(jack,4),row(quad,1,stub,inc)],[row(jack,4),row(quad,1,inc,laser)],[row(jack,1,grenade,small),row(jack,3),row(quad,1)],
 [row(jack,1,power,close),row(jack,3),row(quad,1)],[row(jack,1,grenade,grenade),row(jack,3),row(quad,1)],[row(jack,4),row(quad,1,stub,stub)]]){
  await assert.rejects(()=>resolve(...rows),/Atalan Jackals/);
 }
});
