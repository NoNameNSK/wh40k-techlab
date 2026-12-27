import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, boardModelProfile, type Snapshot, type Seat} from '@techlab/protocol';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const act=(s:Snapshot,owner:Seat,a:any)=>applyAction(s,[],owner,a).state;
const key=(id:string)=>id.split('-').slice(0,2).join('-');
async function fixture(gear='Survey Augur',count=1){
 const rr=await card('Achilles Ridgerunners','Genestealer Cults',row('Achilles Ridgerunner',count,'Heavy mining laser','Twin heavy stubber','Armoured hull',gear));
 const enemy=await card('Cadian Castellan','Astra Militarum',row('Cadian Castellan',1,'Laspistol','Chainsword'));
 let s=act(act(initial,1,{type:'setRoster',roster:[rr]}),2,{type:'setRoster',roster:[enemy,enemy]});
 s={...s,firstPlayer:1,round:2,active:1,phase:2,layout:{id:'test',name:'test',terrain:[],objectives:[]}};
 const own=s.models!.filter(m=>m.owner===1),foes=s.models!.filter(m=>m.owner===2);
 own.forEach((m,i)=>m.position={x:17,y:17+i*4.5});foes.forEach((m,i)=>m.position={x:29,y:15+i*8});
 const weapon=(id:string,name:string)=>boardModelProfile(s,s.models!.find(m=>m.id===id)!)!.weapons!.findIndex(w=>w.name===name);
 return {s,own,foes,weapon};
}
test('real Ridgerunner external misses still yield independent targets',async()=>{
 const {s,own:[m],foes:[a,b],weapon}=await fixture();
 const r=act(act(s,1,{type:'proposeManualShooting',attacker:m.id,targets:[
  {unit:key(a.id),hit:false,weapons:[{model:m.id,index:weapon(m.id,'Heavy mining laser')}]},
  {unit:key(b.id),hit:false,weapons:[{model:m.id,index:weapon(m.id,'Twin heavy stubber')}]}
 ],remaining:[]}),2,{type:'approve'});
 assert.equal(r.postShotChoice?.length,2);
 for(const choice of r.postShotChoice!)assert.deepEqual(choice.targets,[key(a.id),key(b.id)]);
});
test('real two Ridgerunners may only mark their own declared targets',async()=>{
 const {s,own:[m,n],foes:[a,b],weapon}=await fixture('Survey Augur',2);
 const r=act(act(s,1,{type:'proposeManualShooting',attacker:m.id,targets:[
  {unit:key(a.id),hit:false,weapons:[{model:m.id,index:weapon(m.id,'Heavy mining laser')}]},
  {unit:key(b.id),hit:true,weapons:[{model:n.id,index:weapon(n.id,'Twin heavy stubber')}]}
 ],remaining:[]}),2,{type:'approve'});
 assert.equal(r.postShotChoice?.length,4);
 for(const choice of r.postShotChoice!)assert.deepEqual(choice.targets,[choice.source===m.id?key(a.id):key(b.id)]);
});
test('missed external target cannot supply casualties or unrelated shooter evidence',async()=>{
 const {s,own:[m],foes:[a,b],weapon}=await fixture();
 const entry={unit:key(a.id),hit:false,weapons:[{model:m.id,index:weapon(m.id,'Heavy mining laser')}]};
 assert.throws(()=>act(s,1,{type:'proposeManualShooting',attacker:m.id,targets:[{unit:key(a.id),hit:false}],remaining:[]}),/укажите оружие/);
 assert.throws(()=>act(s,1,{type:'proposeManualShooting',attacker:m.id,targets:[entry],remaining:[{id:a.id,wounds:1}]}));
 assert.throws(()=>act(s,1,{type:'proposeManualShooting',attacker:m.id,targets:[{...entry,weapons:[{model:b.id,index:0}]}],remaining:[]}));
});
test('Crossfire consumes a shared target immediately for all current bearer offers',async()=>{
 const {s,own:[m,n],foes:[a],weapon}=await fixture('Flare launcher',2);
 let r=act(act(s,1,{type:'proposeManualShooting',attacker:m.id,targets:[
  {unit:key(a.id),hit:false,weapons:[{model:m.id,index:weapon(m.id,'Heavy mining laser')},{model:n.id,index:weapon(n.id,'Heavy mining laser')}]}
 ],remaining:[]}),2,{type:'approve'});
 assert.equal(r.postShotChoice?.length,2);
 r=act(r,1,{type:'resolvePostShotImpact',id:m.id,target:key(a.id)});
 assert.equal(r.postShotChoice,undefined);
 assert.equal(r.postShotEffects?.[key(a.id)].filter(e=>e.rule==='Crossfire').length,1);
});
test('Spotter and Flare launcher explicit gear retain correct individual profile',async()=>{
 const a=await fixture('Spotter'),b=await fixture('Flare launcher'),c=await fixture('Survey Augur');
 const p=(x:typeof a)=>boardModelProfile(x.s,x.own[0])!;
 assert.equal(p(a).weapons?.find(w=>w.name==='Heavy mining laser')?.hit,3);
 assert.equal(p(a).weapons?.find(w=>w.name==='Twin heavy stubber')?.hit,3);
 assert.equal(p(a).weapons?.find(w=>w.name==='Armoured hull')?.hit,4);
 assert.ok(p(a).rules?.includes('Spotter'));assert.ok(!p(a).unresolvedWeapons?.includes('Spotter'));
 assert.ok(p(b).keywords.includes('SMOKE'));assert.ok(b.own[0].keywords?.includes('SMOKE'));
 assert.ok(!p(c).keywords.includes('SMOKE'));assert.equal(p(c).weapons?.[0].hit,4);
});
