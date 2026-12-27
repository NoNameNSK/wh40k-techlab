import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial, gscUnitEnhancement, boardModelProfile} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const gsc='Genestealer Cults',sm='Adeptus Astartes',hoa='Brood Brothers Auxilia';
const names=['The Hero Returned','Martial Espionage','Adaptive Reprisal','Fire-point Commander'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await enrichRegisteredRoster(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}})))[0];
test('Brood Brothers Auxilia standard enhancements must belong to one eligible Character in selected detachment, not a bodyguard or duplicate',async()=>{
 const p=await card('Primus',gsc,row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw'));
 const a=await card('Acolyte Hybrids with Autopistols',gsc,row('Acolyte Leader',1,'Autopistol','Cult claws and knife'),row('Acolyte Hybrid',4,'Autopistol','Cult claws and knife'));
 const sanctus=await card('Sanctus',gsc,row('Sanctus',1,'Sanctus bio-dagger'));
 const am='Astra Militarum',t=await card('Cadian Castellan',am,row('Cadian Castellan',1,'Bolt pistol','Power weapon'));
 const jackal=await card('Jackal Alphus',gsc,row('Jackal Alphus',1,'Autopistol','Cult sniper rifle','Close combat weapon'));
 for(const rule of names){
  const attached=applyAction(initial,[],1,{type:'setRoster',roster:[a,{...p,attachedTo:0,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}).state;
  assert.equal(attached.models?.length,6);
  assert.equal(gscUnitEnhancement(attached,'1-0',hoa,rule,['GENESTEALER CULTS','INFANTRY']),true);
  assert.ok(gscUnitEnhancement(applyAction(initial,[],1,{type:'setRoster',roster:[{...sanctus,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}).state,'1-0',hoa,rule,['GENESTEALER CULTS','INFANTRY']));
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...jackal,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...a,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...p,enhancements:[rule]}],armyFaction:gsc,detachments:['Host of Ascension']}),/Brood Brothers Auxilia/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[a,p,{...t,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
  assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...p,enhancements:[rule]},{...p,enhancements:[rule]}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
 }
 assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:[{...p,enhancements:names.slice(0,2)}],armyFaction:gsc,detachments:[hoa]}),/улучшение/);
});
test('Martial Espionage decline is selection-specific, and used enhancement is once per phase',async()=>{
 const P=await import('@techlab/protocol');
 const leader=await card('Primus',gsc,row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw'));
 const ally=await card('Cadian Castellan','Astra Militarum',row('Cadian Castellan',1,'Bolt pistol','Power weapon'));
 const target=await card('Techmarine',sm,row('Techmarine',1,'Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'));
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[{...leader,enhancements:['Martial Espionage']},ally,ally],armyFaction:gsc,detachments:[hoa]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[target],armyFaction:sm}).state;
 s={...s,round:2,firstPlayer:1,active:1,phase:2,models:s.models!.map((m,i)=>({...m,position:{x:15+(i%2)*3,y:15+4*Math.floor(i/2)}}))};
 const [src,a,b]=s.models!,rule='Martial Espionage';
 const key=(id:string)=>id.split('-').slice(0,2).join('-');
 const select=(s:typeof initial,target:string)=>({...s,shootingSelection:{unit:target,phase:P.movementPhaseKey(s)}});
 s=select(s,key(a.id));
 const declined=applyAction(s,[],1,{type:'markForTimedEffect',id:src.id,rule}).state;
 assert.equal(P.timedEnemyMarkOptions(declined,1,src.id).some(x=>x.rule.rule===rule),false);
 const second=select(declined,key(b.id));
 assert.equal(P.timedEnemyMarkOptions(second,1,src.id).some(x=>x.rule.rule===rule),true);
 const used=applyAction(second,[],1,{type:'markForTimedEffect',id:src.id,rule,target:key(b.id)}).state;
 assert.equal(P.timedEnemyMarkEffects(used,b,s.models![3].id,false).has('broodPenetration'),true);
 assert.equal(P.timedEnemyMarkOptions(select(used,key(a.id)),1,src.id).some(x=>x.rule.rule===rule),false);
});
