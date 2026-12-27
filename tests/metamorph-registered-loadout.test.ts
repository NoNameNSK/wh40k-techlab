import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const name='Hybrid Metamorphs',gsc='Genestealer Cults',leader='Metamorph Leader',body='Hybrid Metamorph',pistol='Autopistol',flamer='Hand flamer',icon='Cult Icon',strike='Metamorph mutations – Strike',sweep='Metamorph mutations – Sweep',mut='Metamorph mutations',cult='Leader’s cult weapons';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const l=(...w:string[])=>row(leader,1,...w),b=(n:number,...w:string[])=>row(body,n,...w);
const get=async(...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Metamorph legal loadouts canonical, modes and default restoration idempotent',async()=>{
 for(const rows of [[l(),b(4)],[l(flamer),b(9,flamer,mut)],[l(cult),b(1,icon,strike),b(3,pistol,sweep)],[l(pistol,cult),b(4,pistol,strike,sweep)]]){
  const [s]=await get(...rows);const [lead,...group]=s.models;
  assert.equal(lead.weapons!.at(-1)!.name,cult);
  for(const m of group){const melee=m.weapons!.filter(w=>w.range===null);assert.deepEqual(melee.map(w=>[w.name,w.attacks,w.strength,w.damage]),[[strike,3,5,2],[sweep,5,4,1]]);assert.ok(melee[0].modeGroup);assert.equal(melee[0].modeGroup,melee[1].modeGroup);assert.equal(m.weapons!.filter(w=>w.range!==null).length,m.rules?.includes(icon)?0:1);}
  assert.deepEqual(await enrichRegisteredRoster([s]),[s]);
 }
});
test('Metamorph rejects invalid composition, role, icons, replacements, duplicates and foreign equipment',async()=>{
 for(const rows of [[b(5)],[row(leader,2),b(4)],[l(),b(3)],[l(),b(10)],[l(),b(3),row('Aberrant',1)],[l(strike),b(4)],[l(),b(4,cult)],[l(icon),b(4)],[l(),b(2,icon),b(2)],[l(),b(1,icon,pistol),b(3)],[l(),b(1,icon,flamer),b(3)],[l(pistol,flamer),b(4)],[l(),b(1,flamer,flamer),b(3)],[l(),b(1,strike,strike),b(3)],[l(),b(4,'Mining laser')]])await assert.rejects(get(...rows),/Hybrid Metamorphs/);
});
