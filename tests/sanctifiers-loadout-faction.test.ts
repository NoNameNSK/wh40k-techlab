import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const sisters='Adepta Sororitas',agents='Agents of the Imperium',san='Sanctifiers';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const sanctifierRows=()=>[
 row('Miraculist',1,'Holy fire','Burning hands'),
 row('Salvationist',1,'Close combat weapon','Salvationist Medikit'),
 row('Death Cult Assassin',1,'Death Cult blades'),
 row('Missionary',1,'Plasma gun – standard','Plasma gun – supercharge','Sanctifier melee weapon'),
 row('Missionary',1,'Ministorum flamer','Sanctifier melee weapon'),
 row('Sanctifier',4,'Ministorum hand flamer','Sanctifier melee weapon')];
const hand='Ministorum hand flamer',melee='Sanctifier melee weapon',cc='Close combat weapon',sim='Simulacrum Imperialis';
const gearRows=(mode:string)=>{
 const r=sanctifierRows();
 const ordinary=3;
 if(['two flamers','combined','separate','duplicate rows','one count','two upgrades','missing default','wrong count','wrong bearer','conflict','three flamers'].includes(mode)){
 const handCount=mode==='three flamers'?3:mode==='missing default'?1:2;
 const item={name:hand,number:handCount};
 const newRow={name:'Sanctifier',number:mode==='two upgrades'?2:1,weapons:[...(mode==='duplicate rows'?[{name:hand,number:1},{name:hand,number:1}]:[item]),{name:mode==='conflict'?melee:cc,number:1},...(mode==='combined'?[{name:sim,number:1}]:[])]};
 if(mode==='wrong bearer'){r[2].weapons.push({name:hand,number:2});return r;}
 r.splice(5,1,newRow,...(mode==='separate'?[row('Sanctifier',1,hand,cc,sim)]:[]),row('Sanctifier',mode==='separate'||mode==='two upgrades'?2:mode==='wrong count'?2:ordinary,hand,melee));
 }
 if(mode==='missing burning')r[0].weapons=r[0].weapons.filter(w=>w.name!=='Burning hands');
 if(mode==='missing blades')r[2].weapons=[];
 if(mode==='plasma plus melta')r[3].weapons.push({name:'Meltagun',number:1});
 if(mode==='two plasma')r[4].weapons=[{name:'Plasma gun – standard',number:1},{name:'Plasma gun – supercharge',number:1},{name:melee,number:1}];
 if(mode==='melta')r[3].weapons=[{name:'Meltagun',number:1},{name:melee,number:1}];
 if(mode==='sparse plasma')r[3].weapons=[{name:melee,number:1}];
 if(mode==='sparse flamer')r[4].weapons=[{name:melee,number:1}];
 if(mode==='sparse grouped')r.splice(3,2,row('Missionary',2,melee));

 return r;
};
const valid=['standard','two flamers','separate','duplicate rows','missing burning','missing blades','melta','sparse plasma','sparse flamer','sparse grouped'];

const load=async(faction:string,mode:string)=>enrichRegisteredRoster(await prepareRoster({armyData:{card:{name:san,factionKeywords:[faction],models:{models:Object.fromEntries(gearRows(mode).map((m,i)=>[i,m]))}}}}));
for(const faction of [sisters,agents]){
 test(faction+' Sanctifiers actual 9-model composition and exclusive upgrades',async()=>{
  for(const mode of ['wrong count','two upgrades','missing default','wrong bearer','conflict','three flamers','combined','plasma plus melta','two plasma'])
   await assert.rejects(load(faction,mode),/Sanctifiers|Simulacrum Imperialis/);
 });
 test(faction+' Sanctifiers complete default kit; two hand flamers are separate copies and exclusive of Simulacrum',async()=>{
  for(const mode of valid){
   const r=await load(faction,mode),models=r[0].models;
   assert.equal(models.reduce((a,m)=>a+m.count,0),9);
   assert.equal(models.filter(m=>m.name==='Missionary'&&m.weapons?.some(w=>w.name==='Ministorum flamer')).reduce((n,m)=>n+m.count,0),1);
   assert.ok(models.find(m=>m.name==='Miraculist')?.weapons?.some(w=>w.name==='Burning hands'));
   assert.ok(models.find(m=>m.name==='Death Cult Assassin')?.weapons?.some(w=>w.name==='Death Cult blades'));
   const double=models.filter(m=>m.name==='Sanctifier'&&m.weapons?.some(w=>w.name===hand&&w.count===2));
   assert.equal(double.length,['two flamers','separate','duplicate rows'].includes(mode)?1:0);
   if(double.length){
    assert.equal(double[0].weapons?.filter(w=>w.name===hand).length,1);
    assert.ok(double[0].weapons?.some(w=>w.name===cc));assert.equal(double[0].simulacrumImperialis,undefined);
   }
   const missionary=models.find(m=>m.name==='Missionary'&&m.weapons?.some(w=>w.name.startsWith('Plasma gun')));
   if(missionary){const guns=missionary.weapons!.filter(w=>w.name.startsWith('Plasma gun'));assert.equal(guns.length,2);assert.equal(guns[0].modeGroup,guns[1].modeGroup);assert.ok(guns[0].modeGroup);}
   assert.deepEqual(await enrichRegisteredRoster(r),r);
  }
 });
}
