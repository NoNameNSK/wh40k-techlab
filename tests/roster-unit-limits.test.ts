import test from 'node:test';
import assert from 'node:assert/strict';
import {initial,rosterUnitLimitViolations,hasKeyword,boardModelProfile,type Roster,type Snapshot,type Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {maskSnapshot} from '../apps/server/replay-view.ts';
const da='Dark Angels',dr='Drukhari';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
async function card(name:string,faction:string,points:number,...ms:ReturnType<typeof row>[]):Promise<Roster[number]>{
 const [u]=await enrichRegisteredRoster(await prepareRoster({armyData:{u:{name,points,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}));return u;
}
const regs=async(seat:Seat,entries:Roster,faction=da,det='Wrath of the Rock')=>applyAction(initial,[],seat,{type:'setRoster',roster:entries,armyFaction:faction,detachments:[det]}).state;
const sam=()=>card('Sammael',da,120,row('Sammael',1,'Bolt Pistol','Master-crafted Plasma Cannon','Twin Storm Bolter','The Raven Sword'));
const rw=()=>card('Outrider Squad',da,90,row('Outrider Sergeant',1,'Twin Bolt Rifle','Heavy Bolt Pistol','Chainsword'),row('Outrider',2,'Twin Bolt Rifle','Heavy Bolt Pistol','Chainsword'));
const tech=()=>card('Techmarine',da,55,row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'));
const inter=()=>card('Intercessor Squad',da,80,row('Intercessor Sergeant',1,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'),row('Intercessor',4,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'));
const imp=()=>card('Impulsor',da,90,row('Impulsor',1,'Storm Bolters','Armoured Hull'));
test('Core 25.03 counts originally purchased attached Epic Heroes and ordinary/Battleline/DT caps with actual data',async()=>{
 const [s,o,t,i,p]=await Promise.all([sam(),rw(),tech(),inter(),imp()]);
 for(const seat of [1,2] as const){
  const st=await regs(seat,[o,{...s,attachedTo:0},s]);
  assert.equal(st.armies![seat]!.length,2);assert.equal(st.rosterSources![seat]!.length,3);
  for(const points of [1000,2000,3000])assert.deepEqual(rosterUnitLimitViolations(st,seat,points),[{name:'Sammael',count:2,limit:1}]);
  assert.deepEqual(rosterUnitLimitViolations(st,seat),[]);
  for(const [u,limit,pts] of [[t,2,1000],[t,3,2000],[i,4,1000],[i,6,2000],[p,4,1000],[p,6,2000]] as const){
   const legal=await regs(seat,Array(limit).fill(u));assert.deepEqual(rosterUnitLimitViolations(legal,seat,pts),[]);
   const illegal=await regs(seat,Array(limit+1).fill(u));assert.deepEqual(rosterUnitLimitViolations(illegal,seat,pts),[{name:u.name,count:limit+1,limit}]);
  }
  const darkflight=await regs(seat,[t,...Array(4).fill(o)],da,'Darkflight Pursuit');assert.deepEqual(rosterUnitLimitViolations(darkflight,seat,1000),[]);
  const plain=await regs(seat,Array(3).fill(o));assert.deepEqual(rosterUnitLimitViolations(plain,seat,1000),[{name:o.name,count:3,limit:2}]);
 }
});
test('Private Venom split does not increase purchased datasheet count in either server or browser projection',async()=>{
 const venom=await card('Venom',dr,65,row('Venom',1,'Splinter cannon','Twin splinter rifle','Bladevanes'));
 const kabal=await card('Kabalite Warriors',dr,100,row('Sybarite',1,'Splinter rifle','Close combat weapon'),row('Kabalite Warrior',9,'Splinter rifle','Close combat weapon'));
 for(const seat of [1,2] as const)for(const count of [4,5]){
  const st=await regs(seat,[venom,...Array(count).fill(kabal)],dr,'Kabalite Cartel');
  st.setup={defender:seat,sideWinner:seat,ready:[]};st.models!.forEach(m=>m.position=null);
  const ids=st.models!.filter(m=>m.id.startsWith(seat+'-1-')).slice(-5).map(m=>m.id);
  const split=applyAction(st,[],seat,{type:'splitFormationUnit',unit:1,transport:seat+'-0-0-0',models:ids}).state;
  const view=maskSnapshot(split,seat),opposite=maskSnapshot(split,seat===1?2:1);
  assert.equal(view.privateFormationSplits,undefined);assert.equal(view.armies![seat]!.length,count+2);
  assert.equal(opposite.armies![seat]!.length,count+1);
  const expected=count===4?[]:[{name:'Kabalite Warriors',count:5,limit:4}];
  for(const s of [split,view,opposite])assert.deepEqual(rosterUnitLimitViolations(s,seat,1000),expected);
 }
});
test('Changing detachment cannot remove the Battleline permission of a sealed matched army',async()=>{
 const [o,t]=await Promise.all([rw(),tech()]);
 for(const seat of [1,2] as const){
  for(const mode of ['private','revealed','override','unformatted','legal'] as const){
   const n=mode==='legal'?2:4,st=await regs(seat,[t,...Array(n).fill(o)],da,'Darkflight Pursuit');
   const formation={reserves:[],passengers:[],...(mode==='unformatted'?{}:{pointLimit:1000}),...(mode==='override'?{override:'Agreed practice'}:{})};
   st.setup={defender:seat,sideWinner:seat,ready:[],declared:mode==='revealed'?[1,2]:[seat],...(mode==='revealed'?{formations:{[seat]:formation,[seat===1?2:1]:{reserves:[],passengers:[],pointLimit:1000}}}:{privateFormations:{[seat]:formation}})};
   const update={type:'setRosterDetachments',detachments:['Wrath of the Rock']} as const;
   if(mode==='private'||mode==='revealed'){
    assert.throws(()=>applyAction(st,[],seat,update as any),/Лимит отрядов.*Outrider Squad/);
    assert.deepEqual(st.rosterDetachments![seat],['Darkflight Pursuit']);
   }else{
    const next=applyAction(st,[],seat,update as any).state;assert.deepEqual(next.rosterDetachments![seat],['Wrath of the Rock']);
   }
  }
 }
});
test('Legacy merged registration without rosterSources counts each represented Leader once',async()=>{
 const [s,o]=await Promise.all([sam(),rw()]);
 for(const seat of [1,2] as const){
  const merged={...o,points:o.points!+s.points!,models:[...o.models,...s.models.map(m=>({...m,sourceUnit:s.name}))]};
  const legal=await regs(seat,[merged]);assert.equal(legal.rosterSources?.[seat],undefined);assert.deepEqual(rosterUnitLimitViolations(legal,seat,1000),[]);
  const illegal=await regs(seat,[merged,{...s,name:s.name.toLowerCase()}]);assert.deepEqual(rosterUnitLimitViolations(illegal,seat,1000),[{name:'Sammael',count:2,limit:1}]);
 }
});
