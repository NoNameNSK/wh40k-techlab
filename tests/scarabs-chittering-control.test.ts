import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,missionPack,objectiveControlForState,cleanseOptions,baseDistance,type Roster,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {readFileSync} from 'node:fs';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
// Explicit test envelope, not physical model dimensions.
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[]):Promise<Roster>=>enrichRegisteredRoster(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i, /^Annihilation Barge$|^Catacomb Command Barge$/i.test(name) ? {...m,base:{shape:'hull',w:110,h:145}} : m]))}}}}));
const swarm=()=>card('Canoptek Scarab Swarms','Necrons',row('Canoptek Scarab Swarm',3,'Feeder mandibles'));
const cryptek=()=>card('Psychomancer','Necrons',row('Psychomancer',1,'Abyssal lance'));
const intercessors=()=>card('Intercessor Squad','Adeptus Astartes',row('Intercessor Sergeant',1,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'),row('Intercessor',4,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'));
function seed(own:Roster,enemy:Roster):Snapshot{
 const a=applyAction(initial,[],1,{type:'setRoster',roster:own}).state;
 return {...applyAction(a,[],2,{type:'setRoster',roster:enemy}).state,firstPlayer:1,round:2,active:1,phase:2,
 layout:{id:'scarab',name:'Scarab test',terrain:[],objectives:[{name:'Control',marker:{x:20,y:20}}]}};
}
function gap(a:any,b:any,d:number,sign=-1){let low=0,hi=20;for(let i=0;i<70;i++){const step=(low+hi)/2;b.position={x:a.position.x+sign*step,y:a.position.y};if(baseDistance(a,b)<d)low=step;else hi=step;}}
test('Chittering Swarm gives the whole unit OC1 in friendly Cryptek range, not to enemy scarabs or at 6.05; does not mutate raw OC',async()=>{
 const s=seed([...(await swarm()),...(await cryptek())],await intercessors()),ms=s.models!.filter(x=>x.id.startsWith('1-0-')),src=s.models!.find(x=>x.id.startsWith('1-1-'))!;
 ms.forEach((m,i)=>{m.position={x:20,y:18.2+1.8*i};m.angle=0;});s.models!.filter(x=>x.owner===2).forEach((x,i)=>x.position={x:45,y:30+i*1.5});
 gap(ms[1],src,6);assert.deepEqual(objectiveControlForState(s,false)[0].oc,{1:3,2:0});assert.ok(ms.every(x=>x.oc===0));
 const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
 s.missions={pack,queued:[],dispositions:{1:'Priority Assets',2:'Priority Assets'},players:{1:{primary:'Sabotage',mode:'tactical',active:['cleanse'],spent:[],earned:{},replaced:false},2:{primary:'Sabotage',mode:'tactical',active:[],spent:[],earned:{},replaced:false}}};
 assert.deepEqual(cleanseOptions(s,1,ms[0].id),[0]);gap(ms[1],src,6.05);assert.deepEqual(cleanseOptions(s,1,ms[0].id),[]);assert.equal(objectiveControlForState(s,false)[0].oc[1],0);
 gap(ms[1],src,6);ms.forEach(x=>x.battleShocked=true);assert.equal(objectiveControlForState(s,false)[0].oc[1],0);assert.deepEqual(cleanseOptions(s,1,ms[0].id),[]);ms.forEach(x=>x.battleShocked=false);
 src.wounds=0;assert.equal(objectiveControlForState(s,false)[0].oc[1],0);
});
test('Chittering Swarm reduces every model in enemy engaged unit once, even if swarms themselves shocked; no reduction away',async()=>{
 const s=seed([...(await swarm()),...(await swarm())],await intercessors()),ms=s.models!.filter(x=>x.id.startsWith('1-0-')),other=s.models!.filter(x=>x.id.startsWith('1-1-')),es=s.models!.filter(x=>x.owner===2);
 ms.forEach((m,i)=>{m.position={x:20,y:18.2+i*1.8};m.angle=0;m.battleShocked=true;});gap(ms[1],es[0],2,1);
 const p=es[0].position!;es.slice(1).forEach((x,i)=>{x.position={x:p.x+1.8*(1+Math.floor(i/3)),y:p.y-1.8+1.8*(i%3)};x.angle=0;});
 other.forEach((x,i)=>{x.position={x:p.x+3.6,y:p.y+2.9+1.8*i};x.angle=0;});
 s.layout!.objectives[0].marker={x:p.x+1.5,y:p.y};assert.deepEqual(objectiveControlForState(s,false)[0].oc,{1:0,2:5});
 [...ms,...other].forEach(x=>x.wounds=0);assert.deepEqual(objectiveControlForState(s,false)[0].oc,{1:0,2:10});
});
test('Carrier Wave affects live OC-zero action eligibility through shared objective calculation',async()=>{
 const barge=await card('Catacomb Command Barge','Necrons',row('Catacomb Command Barge',1,'Gauss cannon','Staff of light – Ranged','Staff of light – Melee'));
 const s=seed([...(await swarm()),...barge],await intercessors()),ms=s.models!.filter(x=>x.id.startsWith('1-0-')),src=s.models!.find(x=>x.id.startsWith('1-1-'))!;
 ms.forEach((m,i)=>{m.position={x:20,y:18.2+1.8*i};m.angle=0;});gap(ms[1],src,6);
 s.models!.filter(x=>x.owner===2).forEach((x,i)=>x.position={x:45,y:30+i*1.5});
 const pack=missionPack.parse(JSON.parse(readFileSync('data/armageddon-mission-pack-2026-27.json','utf8')));
 s.missions={pack,queued:[],dispositions:{1:'Priority Assets',2:'Priority Assets'},players:{1:{primary:'Sabotage',mode:'tactical',active:['cleanse'],spent:[],earned:{},replaced:false},2:{primary:'Sabotage',mode:'tactical',active:[],spent:[],earned:{},replaced:false}}};
 assert.deepEqual(objectiveControlForState(s,false)[0].oc,{1:3,2:0});assert.deepEqual(cleanseOptions(s,1,ms[0].id),[0]);
 gap(ms[1],src,6.05);assert.deepEqual(objectiveControlForState(s,false)[0].oc,{1:0,2:0});assert.deepEqual(cleanseOptions(s,1,ms[0].id),[]);
});
