import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial,aspectLeaderEnhancement,guardianLeaderEnhancement,boardModelProfile,pathOfTheWarriorApplies,availableOverwatchAbilities,type Snapshot} from '@techlab/protocol';
const eldar='Aeldari',army='Asuryani',aspect='Aspect Host',guardian='Guardian Battlehost';
const row=(name:string,number:number,...wp:string[])=>({name,number,weapons:wp.map(name=>({name,number:1}))});
const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[eldar],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
const autarch=()=>card('Autarch',row('Autarch',1,'Shuriken pistol','Star glaive'));
const avengers=()=>card('Dire Avengers',row('Dire Avenger Exarch',1,'Avenger shuriken catapult','Close combat weapon'),row('Dire Avenger',4,'Avenger shuriken catapult','Close combat weapon'));
const defenders=()=>card('Guardian Defenders',row('Guardian Defender',10,'Shuriken catapult','Close combat weapon'),row('Heavy Weapon Platform',1,'Shuriken cannon','Close combat weapon'));
const storm=()=>card('Storm Guardians',row('Storm Guardian',10,'Shuriken pistol','Close combat weapon'),row('Serpent’s Scale Platform',1,'Close combat weapon','Serpent shield'));
async function state(det:string,enh:string,host:'aspect'|'guardians'|'storm',mode:'attached'|'lost'|'solo'|'dead'){
 const b=host==='aspect'?await avengers():host==='guardians'?await defenders():await storm(),lead={...await autarch(),enhancements:[enh]};
 const roster=await enrichRegisteredRoster(mode==='solo'?[lead]:[b,{...lead,attachedTo:0}]);
 const s:Snapshot={...applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:army,detachments:[det]}).state,round:2,active:1,firstPlayer:1,phase:2};
 const m=s.models!.find(m=>m.name==='Autarch')!;
 for(const [i,x] of s.models!.entries()){x.position={x:10+i*1.5,y:20};if(mode==='lost'&&x!==m||mode==='dead'&&x===m){x.position=null;x.wounds=0;}}
 return {s,m};
}
test('Aspect Host own enhancements retain eligibility after original Bodyguard loss, never give live ASPECT WARRIORS keyword',async()=>{
 for(const rule of ['Strategic Savant','Shimmerstone','Mantle of Wisdom'] as const)for(const mode of ['attached','lost','solo','dead'] as const){
  const {s,m}=await state(aspect,rule,'aspect',mode);
  assert.equal(aspectLeaderEnhancement(s,m.id,rule),mode==='attached'||mode==='lost');
  assert.equal(pathOfTheWarriorApplies(s,m.id),mode==='attached'||mode==='dead');
  if(mode==='lost')assert.ok(!boardModelProfile(s,m)!.keywords.includes('ASPECT WARRIORS'));
  if(rule==='Strategic Savant'&&mode!=='dead')assert.equal(boardModelProfile(s,m)!.oc,mode==='attached'||mode==='lost'?2:1);
 }
 for(const rule of ['Strategic Savant','Shimmerstone','Mantle of Wisdom'] as const){const {s,m}=await state(aspect,rule,'guardians','lost');assert.equal(aspectLeaderEnhancement(s,m.id,rule),false);}
});
test('Guardian Battlehost own enhancements retain original qualifying host; wrong host, solo, dead and repeat are excluded',async()=>{
 for(const [rule,host] of [['Protector of the Paths','aspect'],['Protector of the Paths','guardians'],['Breath of Vaul','storm']] as const)
 for(const mode of ['attached','lost','solo','dead'] as const){
  const {s,m}=await state(guardian,rule,host,mode);
  assert.equal(guardianLeaderEnhancement(s,m.id,rule),mode==='attached'||mode==='lost');
  if(rule==='Protector of the Paths'){
   assert.equal(availableOverwatchAbilities(s,1,m.id).includes('protectorOfThePaths'),mode==='attached'||mode==='lost');
   s.stratagemDiscountUses={'1:Protector of the Paths':s.round};assert.ok(!availableOverwatchAbilities(s,1,m.id).includes('protectorOfThePaths'));
  }
 }
 const {s,m}=await state(guardian,'Breath of Vaul','aspect','lost');assert.equal(guardianLeaderEnhancement(s,m.id,'Breath of Vaul'),false);
});
