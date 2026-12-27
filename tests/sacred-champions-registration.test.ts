import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, type Roster, movementCharacteristic, objectiveControlForState } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const f='Adepta Sororitas',det='Sacred Champions',writ='Writ of Compunction (Upgrade)',haste='Perfervid Haste';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const mk=async(name:string,enh:string,...ms:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{u:{name,factionKeywords:[f],enhancements:enh?[enh]:[],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}));
const sac=(e:string)=>mk('Celestian Sacresants',e,row('Celestian Sacresant Superior',1,'Bolt pistol','Spear of the faithful'),row('Celestian Sacresant',4,'Bolt pistol','Anointed halberd'));
const ins=(e:string)=>mk('Celestian Insidiants',e,row('Celestian Insidiant Superior',1,'Condemnor bolt pistol','Null mace'),row('Celestian Insidiant',9,'Condemnor bolt pistol','Null mace'));
const pal=(e:string)=>mk('Palatine',e,row('Palatine',1,'Bolt pistol','Palatine blade'));
for(const owner of [1,2] as const)test('Sacred Champions validates Enhancement source and detachment seat '+owner,async()=>{
 const action=(roster:Roster,detachments=[det])=>({type:'setRoster' as const,roster,armyFaction:f,detachments});
 const a=await sac(writ),b=await pal(haste);
 const wa=applyAction(initial,[],owner,action(a)).state,ha=applyAction(initial,[],owner,action(b)).state;
 assert.throws(()=>applyAction(initial,[],owner,action(a,['Hallowed Martyrs'])),/Writ.*Sacred Champions/);
 assert.throws(()=>applyAction(initial,[],owner,action(b,['Hallowed Martyrs'])),/Perfervid.*Sacred Champions/);
 for(const invalid of [await ins(writ),await pal(writ)])assert.throws(()=>applyAction(initial,[],owner,action(invalid)),/Writ.*Celestian Sacresants/);
 const wrongHaste=await sac(haste);assert.throws(()=>applyAction(initial,[],owner,action(wrongHaste)),/Perfervid.*CHARACTER/);
 assert.throws(()=>applyAction(wa,[],owner,{type:'setRosterDetachments',detachments:['Hallowed Martyrs']}),/Writ/);
 assert.throws(()=>applyAction(ha,[],owner,{type:'setRosterDetachments',detachments:['Hallowed Martyrs']}),/Perfervid/);
 assert.equal(movementCharacteristic(ha,ha.models![0]),7);
 // The Writ's +1 OC is per living model in its unit.
 wa.models!.forEach((m,i)=>m.position={x:20+i%2*1.3,y:20+Math.floor(i/2)*1.3});
 wa.layout={id:'sac',name:'Sacresants',terrain:[],objectives:[{name:'Marker',marker:{x:20,y:21}}]};
 assert.equal(objectiveControlForState(wa)[0].oc[owner],10);
});

for(const owner of [1,2] as const)test('Sanctified Blows cannot be purchased after declaring external melee targets seat '+owner,async()=>{
 const enemy=await enrichRegisteredRoster(await prepareRoster({armyData:{u:{name:'Armiger Warglaive',factionKeywords:['Imperial Knights'],models:{models:{m:row('Armiger Warglaive',1,'Thermal spear','Reaper chain-cleaver')}}}}}));
 let s=applyAction(initial,[],owner,{type:'setRoster',roster:await sac(''),armyFaction:f,detachments:[det]}).state;
 const rival=owner===1?2:1;
 s=applyAction(s,[],rival,{type:'setRoster',roster:enemy,armyFaction:'Imperial Knights'}).state;
 s.round=2;s.active=owner;s.firstPlayer=owner;s.phase=4;s.scores={1:{primary:0,secondary:0,cp:2},2:{primary:0,secondary:0,cp:2}};
 const own=s.models!.filter(m=>m.owner===owner),target=s.models!.find(m=>m.owner===rival)!;
 for(const [i,m] of own.entries())m.position={x:20-i%2*1.3,y:18+Math.floor(i/2)*1.3};
 const source=own[0],id=source.id.split('-').slice(0,2).join('-'),tid=target.id.split('-').slice(0,2).join('-');
 target.position={x:23.1,y:18};target.angle=0;
 s.fightMovement={phase:'2:'+owner+':4',pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}};
 s.charges={[id]:{phase:'2:'+owner+':3',dice:[3,3],moved:true,successful:true,targets:[tid]}};
 const use={type:'useRosterStratagem' as const,rule:'Sanctified Blows' as const,units:[id]};
 const manual=applyAction(s,[],owner,{type:'declareManualAttack',id:source.id,targets:[tid],melee:true}).state;
 assert.equal(manual.manualAttack?.unit,id);
 assert.throws(()=>applyAction(manual,[],owner,use),/Sanctified Blows/);
 assert.equal(manual.scores?.[owner]?.cp,2);
 assert.equal(applyAction(s,[],owner,use).state.scores?.[owner]?.cp,1);
});
