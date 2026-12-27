import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const faction='Adepta Sororitas',name='Celestian Sacresants',sup='Celestian Sacresant Superior',body='Celestian Sacresant';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const input=async(...ms:ReturnType<typeof row>[])=>prepareRoster({armyData:{u:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}});
const legit=(n=4)=>row(body,n,'Bolt pistol','Hallowed mace');
test('Sacresants restore mandatory default weapons, preserve legal mixed loadouts, idempotent',async()=>{
 const [u]=await enrichRegisteredRoster(await input(row(sup,1),row(body,4)));
 for(const m of u.models)assert.deepEqual(m.weapons?.map(w=>w.name),['Bolt pistol','Hallowed mace']);
 const [mix]=await enrichRegisteredRoster(await input(row(sup,1,'Inferno pistol','Spear of the faithful'),row(body,2,'Bolt pistol','Anointed halberd'),row(body,3,'Bolt pistol','Hallowed mace')));
 assert.equal(mix.models.reduce((n,m)=>n+m.count,0),6);
 const [again]=await enrichRegisteredRoster([mix]);assert.deepEqual(again.models.map(m=>m.weapons),mix.models.map(m=>m.weapons));
});
test('Sacresants accept physical plasma alias and alternate profiles once',async()=>{
 for(const gear of [['Plasma pistol'],['Plasma pistol – Standard'],['Plasma pistol – Standard','Plasma pistol – Supercharge']]) {
  const [u]=await enrichRegisteredRoster(await input(row(sup,1,...gear,'Spear of the faithful'),legit(9)));
  const ranged=u.models[0].weapons!.filter(w=>w.range!==null);
  assert.deepEqual(ranged.map(w=>w.name),['Plasma pistol – Standard','Plasma pistol – Supercharge']);assert.equal(ranged[0].modeGroup,ranged[1].modeGroup);
  const [repeat]=await enrichRegisteredRoster([u]);assert.deepEqual(repeat.models[0].weapons,u.models[0].weapons);
 }
});
test('Sacresants reject bad composition, role, exclusive and duplicate gear, foreign weapon',async()=>{
 const cases=[
 [row(sup,1),legit(3)],[row(sup,1),legit(10)],[row(sup,2),legit()],[legit(5)],
 [row(sup,1),row(body,4,'Inferno pistol','Hallowed mace')],
 [row(sup,1),row(body,4,'Bolt pistol','Spear of the faithful')],
 [row(sup,1,'Bolt pistol','Inferno pistol','Hallowed mace'),legit()],
 [row(sup,1,'Bolt pistol','Hallowed mace','Spear of the faithful'),legit()],
 [row(sup,1,'Bolt pistol','Hallowed mace','Thermal spear'),legit()],
 [row(sup,1,'Bolt pistol','Bolt pistol','Hallowed mace'),legit()]
 ];
 for(const ms of cases)await assert.rejects(async()=>enrichRegisteredRoster(await input(...ms)),/Celestian Sacresants/);
});
