import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, hasModelRule, boardModelProfile, destructionRevivalWounds, type Snapshot} from '@techlab/protocol';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed} from '../apps/server/match-random.ts';

const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const gsc='Genestealer Cults';
const profiles=Promise.all([
 card('Aberrants',gsc,row('Aberrant',5,'Aberrant weapons')),
 card('Abominant',gsc,row('Abominant',1,'Power sledgehammer')),
 card('Eliminator Squad','Space Marines',row('Eliminator Sergeant',1,'Instigator bolt carbine'),row('Eliminator',1,'Las fusil'),row('Eliminator',1,'Bolt sniper rifle'))
]);
const action=(s:Snapshot,n:1|2,a:any)=>applyAction(s,[],n,a).state;
async function state(mode:'attached'|'unled'|'solo'|'dead'|'support'){
 const [aberr,abom,elims]=await profiles;
 const own=mode==='support'?[aberr,{...await card('Biophagus',gsc,row('Biophagus',1,'Autopistol','Chemical vials','Injector goad','Alchemicus Familiar')),attachedTo:0}]:mode==='solo'?[abom]:mode==='unled'?[aberr]:[aberr,{...abom,attachedTo:0}];
 let s=action(initial,1,{type:'setRoster',roster:own});
 s=action(s,2,{type:'setRoster',roster:[elims]});
 s={...s,round:2,firstPlayer:2,active:2,phase:2,phaseOpening:'2:2:2'};
 const bodies=s.models!.filter(m=>m.owner===1&&m.name!=='Abominant'&&m.name!=='Biophagus'),leader=s.models!.find(m=>m.name==='Abominant');
 bodies.forEach((m,i)=>m.position={x:20+1.5*(i%2),y:16+1.5*Math.floor(i/2)});
 if(leader){leader.position={x:23,y:18};if(mode==='dead'){leader.wounds=0;leader.position=null;}}
 const support=s.models!.find(m=>m.name==='Biophagus');if(support)support.position={x:23,y:18};
 s.models!.filter(m=>m.owner===2).forEach((m,i)=>m.position={x:33,y:16+i*2});
 return s;
}
for(const mode of ['attached','unled','solo','dead','support'] as const)test('real Aberrant natural 3 wound: '+mode,async()=>{
 const s=await state(mode);
 const target=s.models!.find(m=>m.owner===1&&m.wounds>0)!;
 const attacker=s.models!.find(m=>m.owner===2&&boardModelProfile(s,m)?.weapons?.some(w=>w.name==='Las fusil'))!;
 const w=boardModelProfile(s,attacker)!.weapons!.findIndex(w=>w.name==='Las fusil');
 if(mode!=='solo')assert.ok(hasModelRule(boardModelProfile(s,target)!,'Hulking Bodyguards'));
 const declared=action(s,2,{type:'proposeShot',attacker:attacker.id,target:target.id,weapon:w,weaponCount:1});
 let hit;
 for(let seed=1;seed<200;seed++){const r=withEvaluationSeed(seed,()=>action(declared,1,{type:'approve'}));const pool=r.lastShot?.dicePools?.[0];if(pool?.wound.rolls[0]===3){hit=pool;break;}}
 assert.ok(hit);assert.equal(hit.wound.threshold,mode==='attached'||mode==='support'?4:3);assert.equal(hit.wound.successes?.[0],mode!=='attached'&&mode!=='support');
});
for(const mode of ['attached','solo'] as const)test('real Abominant returns full once: '+mode,async()=>{
 let s=await state(mode);const model=s.models!.find(m=>m.name==='Abominant')!;
 assert.ok(hasModelRule(boardModelProfile(s,model)!,'Regenerating Gene-mass'));
 const dead=action(s,1,{type:'destroyModels',ids:[model.id]});
 assert.equal(dead.willOfIron?.[0]?.rule,'Regenerating Gene-mass');assert.equal(destructionRevivalWounds(dead,model),5);
 const pending=action(action(dead,2,{type:'request'}),2,{type:'approve'});
 let rolled;
 for(let seed=1;seed<50;seed++){const r=withEvaluationSeed(seed,()=>action(pending,1,{type:'approve'}));if(r.willOfIron?.[0]?.roll===2){rolled=r;break;}}
 assert.ok(rolled?.willOfIron?.[0]?.nearest);
 const r=action(rolled,1,{type:'placeWillOfIron',id:model.id,position:rolled.willOfIron![0].nearest});
 assert.equal(r.models!.find(m=>m.id===model.id)?.wounds,5);
 assert.equal(action(r,1,{type:'destroyModels',ids:[model.id]}).willOfIron,undefined);
});
