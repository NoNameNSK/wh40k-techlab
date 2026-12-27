import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {gscDetachmentIssue,detachmentSelection} from '../apps/server/army-reference.ts';
const faction='Genestealer Cults',name='Neophyte Hybrids',l='Neophyte Leader',b='Neophyte Hybrid',p='Autopistol',r='Hybrid firearm',cc='Close combat weapon';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const raw=async(...ms:ReturnType<typeof row>[])=>prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}});
const load=async(...ms:ReturnType<typeof row>[])=>enrichRegisteredRoster(await raw(...ms));
test('Neophyte mandatory equipment, leader and both legal per-ten replacement pools',async()=>{
 for(const n of [10,15,20]){
  const [u]=await load(row(l,1),row(b,n-1));
  assert.equal(u.points,n===10?70:135);
  for(const m of u.models)assert.deepEqual(m.weapons?.map(w=>w.name),[p,r,cc]);
 }
 const [u]=await load(row(l,1,'Anointed pistol','Power weapon'),row(b,2,'Mining laser'),row(b,2,'Seismic cannon'),
 row(b,2,'Grenade launcher'),row(b,2,'Webber'),row(b,1,'Cult Icon'),row(b,10));
 assert.equal(u.points,135);
 assert.deepEqual(u.models[0].weapons?.map(w=>w.name),[p,'Anointed pistol','Power weapon']);
 const gl=u.models[3].weapons!.filter(w=>w.name.startsWith('Grenade launcher'));
 assert.equal(gl.length,2);assert.ok(gl[0].modeGroup);assert.equal(gl[0].modeGroup,gl[1].modeGroup);
 assert.equal(u.models.filter(m=>m.rules?.includes('Cult Icon')).length,1);
 assert.ok(u.models[5].weapons!.some(w=>w.name===r));
 for(const ms of [
  [row(l,1),row(b,8)], [row(b,10)], [row(l,1),row(l,1),row(b,8)],
  [row(l,1,'Mining laser'),row(b,9)], [row(l,1,'Anointed pistol'),row(b,9)],
  [row(l,1),row(b,1,'Mining laser',r),row(b,8)], [row(l,1),row(b,2,'Mining laser'),row(b,7)],
  [row(l,1),row(b,1,'Mining laser'),row(b,1,'Seismic cannon'),row(b,1,'Heavy stubber'),row(b,6)],
  [row(l,1),row(b,1,'Cult Icon','Cult Icon'),row(b,8)], [row(l,1),row(b,2,'Cult Icon'),row(b,7)]
 ])await assert.rejects(()=>load(...ms),/Neophyte Hybrids/);
});
test('GSC detachment validation uses explicit battle size, unique tags, faction and accessible dispositions',async()=>{
 const roster=await load(row(l,1),row(b,9)),host='Host of Ascension',pure='Purestrain Broodswarm',bio='Biosanctic Broodsurge',mass='Xenocult Masses';
 assert.equal(await gscDetachmentIssue(roster,[host],faction,1000,['Take and Hold','Reconnaissance']),undefined);
 assert.equal(await gscDetachmentIssue(roster,[bio,pure],faction,2000,['Take and Hold','Priority Assets']),undefined);
 assert.equal(await gscDetachmentIssue(roster,[bio,pure],faction),undefined);
 assert.match((await gscDetachmentIssue(roster,[bio,pure],faction,1000))!,/3 из 2/);
 assert.match((await gscDetachmentIssue(roster,[host,mass],faction))!,/Hosts/);
 assert.match((await gscDetachmentIssue(roster,[pure,pure.toLowerCase()],faction))!,/повторный/);
 assert.match((await gscDetachmentIssue(roster,[pure],faction,1000,['Disruption']))!,/Force Disposition/);
 assert.match((await gscDetachmentIssue(roster,['Gladius Task Force'],faction))!,/детачмент/);
 assert.equal((await detachmentSelection(roster,[pure,pure],faction)).ready,false);
});
