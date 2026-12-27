import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, unitDoctrineOptions, combatDoctrineActive, visibleToShooter, baseDistance, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,f:string,...ms:ReturnType<typeof row>[])=> (await prepareRoster({armyData:{u:{name,factionKeywords:[f],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const tech=(f:string)=>card('Techmarine',f,row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'));
const inter=(f:string)=>card('Intercessor Squad',f,row('Intercessor Sergeant',1,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'),row('Intercessor',4,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'));
const unit=(id:string)=>id.split('-').slice(0,2).join('-');
const wall=(h:number)=>{const polygon=[{x:24.9,y:20-h},{x:25.1,y:20-h},{x:25.1,y:20+h},{x:24.9,y:20+h}];return {id:'qa',name:'qa',objectives:[],terrainAreas:[polygon],terrain:[{name:'measured wall',category:'light' as const,height:8,polygon,platforms:[]}]};};
for(const c of [
 {name:'Azrael',f:'Dark Angels',weapons:["Lion's Wrath",'The Sword of Secrets'],range:9},
 {name:'Marneus Calgar',f:'Adeptus Astartes',weapons:['Gauntlets of Ultramar','Gauntlets of Ultramar – Overhead Smash'],range:9},
 {name:'Roboute Guilliman',f:'Adeptus Astartes',weapons:['Hand of Dominion','Emperor’s Sword'],range:12}
])test('Named local doctrine uses bearer line of sight: '+c.name,async()=>{
 const roster=await enrichRegisteredRoster([await card(c.name,c.f,row(c.name,1,...c.weapons)),await tech(c.f),await inter(c.f)]);
 const s=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:c.f}).state;
 s.firstPlayer=1;s.active=1;s.phase=1;s.round=2;
 const src=s.models!.find(m=>m.name===c.name)!,target=s.models!.find(m=>m.name==='Techmarine')!,group=s.models!.filter(m=>unit(m.id)==='1-2');
 src.position={x:20,y:20};src.angle=0;target.angle=0;
 let lo=0,hi=40;for(let i=0;i<70;i++){const d=(lo+hi)/2;target.position={x:20+d,y:20};if(baseDistance(src,target)<c.range)lo=d;else hi=d;}
 target.position={x:20+(lo+hi)/2,y:20};
 group.forEach((m,i)=>{m.position={x:12+i*1.5,y:15};m.angle=0;});
 const action={type:'selectUnitDoctrine' as const,id:src.id,mode:'tactical' as const,target:unit(target.id),visible:true as const};
 s.layout=wall(6);assert.equal(visibleToShooter(s,src,target),false);assert.equal(unitDoctrineOptions(s,1,src.id)?.targets?.has(unit(target.id)),false);assert.throws(()=>applyAction(s,[],1,action),/Combat Doctrine/);
 s.layout=wall(.1);assert.equal(visibleToShooter(s,src,target),true);assert.equal(unitDoctrineOptions(s,1,src.id)?.targets?.has(unit(target.id)),true);
 const accepted=applyAction(s,[],1,action).state;assert.ok(combatDoctrineActive(accepted,target,'tactical'));
 target.position.x+=.05;assert.equal(unitDoctrineOptions(s,1,src.id)?.targets?.has(unit(target.id)),false);
});
