import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,boardModelProfile,hasModelRule, type Snapshot,type Roster} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';
const f='Adepta Sororitas',sm='Adeptus Astartes';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const mk=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=> (await prepareRoster({armyData:{u:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
for(const mode of ['led','unled','dead leader','bodyguards dead'] as const)test('real Sworn Protectors wound modifier '+mode,async()=>{
 const own:Roster=[await mk('Celestian Sacresants',f,row('Celestian Sacresant Superior',1,'Bolt pistol','Spear of the faithful'),row('Celestian Sacresant',4,'Bolt pistol','Hallowed mace'))];
 if(mode!=='unled')own.push({...await mk('Palatine',f,row('Palatine',1,'Bolt pistol','Palatine blade')),attachedTo:0});
 const enemy=await enrichRegisteredRoster([await mk('Techmarine',sm,row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'))]);
 let s=applyAction(initial,[],1,{type:'setRoster',roster:await enrichRegisteredRoster(own),armyFaction:f}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:enemy,armyFaction:sm}).state;
 s={...s,round:2,firstPlayer:2,active:2,phase:2,phaseOpening:'2:2:2'} as Snapshot;
 const bodies=s.models!.filter(m=>m.owner===1&&m.name!=='Palatine'),leader=s.models!.find(m=>m.name==='Palatine'),attacker=s.models!.find(m=>m.owner===2)!;
 bodies.forEach((m,i)=>m.position={x:20+i%2*1.35,y:16+Math.floor(i/2)*1.35});
 assert.ok(hasModelRule(boardModelProfile(s,bodies[0])!,'Sworn Protectors'));
 if(leader)leader.position={x:21.35,y:18.7};
 if(mode==='dead leader'){leader!.wounds=0;leader!.position=null;}
 if(mode==='bodyguards dead')bodies.forEach(m=>{m.wounds=0;m.position=null;});
 attacker.position={x:30,y:18};const target=mode==='bodyguards dead'?leader!:bodies[0];
 const w=boardModelProfile(s,attacker)!.weapons!.findIndex(w=>w.name==='Forge bolter');
 const pending=applyAction(s,[],2,{type:'proposeShot',attacker:attacker.id,target:target.id,weapon:w,weaponCount:1}).state;
 let pool;
 for(let seed=1;seed<100;seed++){const result=withEvaluationSeed(seed,()=>applyAction(pending,[],1,{type:'approve'})).state;const p=result.lastShot?.dicePools?.[0];if(p?.wound.rolls[0]===3){pool=p;break;}}
 assert.ok(pool);assert.equal(pool.wound.threshold,mode==='led'?4:3);assert.equal(pool.wound.successes?.[0],mode!=='led');
});
