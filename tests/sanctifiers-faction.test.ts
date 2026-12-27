import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial,boardModelProfile,scoutRange,hasModelRule,type Snapshot} from '@techlab/protocol';
const sisters='Adepta Sororitas',agents='Agents of the Imperium',med='Salvationist Medikit',san='Sanctifiers',pr='Ministorum Priest';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const rows=(mode='legal')=>[
 row('Miraculist',1,'Holy fire','Burning hands',...(mode==='wrong'?[med]:[])),
 row('Salvationist',1,'Close combat weapon',...(mode==='missing'||mode==='wrong'?[]:[med]),...(mode==='duplicate'?[med]:[])),
 row('Death Cult Assassin',1,'Death Cult blades'),
 row('Missionary',1,'Plasma gun – standard','Plasma gun – supercharge','Sanctifier melee weapon'),
 row('Missionary',1,'Ministorum flamer','Sanctifier melee weapon'),
 row('Sanctifier',4,'Ministorum hand flamer','Sanctifier melee weapon')];
const card=async(name:string,faction:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
const body=(f=sisters,mode='legal')=>card(san,f,...rows(mode));
const priest=(f=sisters)=>card(pr,f,row(pr,1,'Zealot’s vindictor – Ranged','Zealot’s vindictor – Melee'));
const grey=()=>card('Inquisitor Greyfax',agents,row('Inquisitor Greyfax',1));
test('Salvationist has mandatory single Medikit; wrong bearer and duplicate are rejected',async()=>{
 for(const f of [sisters,agents]) {
  for(const mode of ['legal','missing']){const roster=await enrichRegisteredRoster([await body(f,mode)]);assert.deepEqual(roster[0].models.filter(m=>hasModelRule(m,med)).map(m=>m.name),['Salvationist']);assert.deepEqual(await enrichRegisteredRoster(roster),roster);}
  for(const mode of ['wrong','duplicate'])await assert.rejects(enrichRegisteredRoster([await body(f,mode)]),/Salvationist Medikit/);
 }
});
test('Sororitas Ministorum Sermon supplies only melee Sustained Hits with a living Priest and native Sanctifier',async()=>{
 const roster=await enrichRegisteredRoster([await body(),{...await priest(),attachedTo:0}]);
 const state:Snapshot=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:sisters}).state;
 const leader=state.models!.find(m=>m.name===pr)!;const bodyguard=state.models!.find(m=>m.name==='Sanctifier')!;
 state.models!.forEach((m,i)=>{m.position={x:10+i*1.5,y:20};});
 const sustained=(m:typeof leader)=>boardModelProfile(state,m)?.weapons?.map(w=>[w.range,w.keywords.includes('Sustained Hits 1')]);
 for(const m of [leader,bodyguard]){assert.ok(sustained(m)?.some(([range,has])=>range===null&&has));assert.ok(sustained(m)?.every(([range,has])=>range===null||!has));}
 leader.wounds=0;assert.ok(sustained(bodyguard)?.every(([,has])=>!has));leader.wounds=3;
 for(const m of state.models!.filter(m=>m!==leader))m.wounds=0;
 assert.ok(sustained(leader)?.every(([,has])=>!has));
});
test('Sanctifiers Scouts: Priest in Sisters and Agents, Greyfax only in Agents',async()=>{
 for(const faction of [sisters,agents])for(const type of ['priest','greyfax']){
  const host=await body(faction),lead=type==='priest'?await priest(faction):await grey();
  const roster=await enrichRegisteredRoster([host,{...lead,attachedTo:0}]);
  const s:Snapshot=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:faction}).state;
  s.preBattle={next:1,passes:0};s.models!.forEach((m,i)=>{m.position={x:10+(i%2)*1.6,y:12+Math.floor(i/2)*1.6};});
  const m=s.models!.find(m=>m.name===lead.name)!;
  assert.equal(hasModelRule(boardModelProfile(s,m)!,'Scouts 6'),type==='priest'||faction===agents);
  assert.equal(scoutRange(s,1,s.models!),type==='priest'||faction===agents?6:undefined);
 }
});
test('Sisters and Agents Priest and Sermon sources retain distinct effects after casualties',async()=>{
 const {ministorumPriestEffects}=await import('@techlab/protocol');
 for(const faction of [sisters,agents]){
  const roster=await enrichRegisteredRoster([await body(faction),{...await priest(faction),attachedTo:0}]);
  const s=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:faction}).state;
  s.models!.forEach((m,i)=>{m.position={x:10+(i%2)*1.6,y:12+Math.floor(i/2)*1.6};});
  const leader=s.models!.find(m=>m.name===pr)!,member=s.models!.find(m=>m.name==='Sanctifier')!;
  assert.deepEqual(ministorumPriestEffects(s,member),{sustained:true,wound:1});
  assert.ok(boardModelProfile(s,leader)?.rules?.includes(faction===sisters?'Righteous Smiting':'Holy Hatred'));
  leader.wounds=0;assert.deepEqual(ministorumPriestEffects(s,member),{sustained:false,wound:0});leader.wounds=3;
  for(const m of s.models!.filter(m=>m!==leader))m.wounds=0;
  assert.deepEqual(ministorumPriestEffects(s,leader),faction===sisters?{sustained:false,wound:1}:{sustained:true,wound:0});
  const solo=applyAction(initial,[],1,{type:'setRoster',roster:await enrichRegisteredRoster([await priest(faction)]),armyFaction:faction}).state;
  solo.models![0].position={x:10,y:10};
  assert.deepEqual(ministorumPriestEffects(solo,solo.models![0]),{sustained:false,wound:0});
 }
});
test('Priest registration resolves the complete card-specific kit for both faction versions',async()=>{
 const v='Zealot’s vindictor',r=v+' – Ranged',m=v+' – Melee',h='Holy pistol',p='Power weapon';
 for(const f of [sisters,agents]){
  for(const [items,want] of [[[],[r,m]],[[v],[r,m]],[[r],[r,m]],[[r,m],[r,m]],[[h,p],[h,p]]] as const){
   const roster=await enrichRegisteredRoster([await card(pr,f,row(pr,1,...items))]);
   assert.deepEqual(roster[0].models[0].weapons?.map(w=>w.name),want);
   if(items.some(item=>item===h))assert.equal(roster[0].models[0].weapons?.find(w=>w.name===p)?.hit,f===sisters?3:4);
   assert.deepEqual(await enrichRegisteredRoster(roster),roster);
  }
  for(const items of [[h],[h,r,m],[h,p,h],[v,r]])await assert.rejects(enrichRegisteredRoster([await card(pr,f,row(pr,1,...items))]),/Ministorum Priest/);
 }
});
test('Holy fire registration preserves one mandatory and one optional plasma bearer, independently',async()=>{
 for(const f of [sisters,agents]){
  const make=async(mode:string)=>{
   const r=rows();
   if(mode==='missing')r[0].weapons=r[0].weapons.filter(w=>w.name!=='Holy fire');
   if(mode==='duplicate')r[0].weapons.push({name:'Holy fire',number:1});
   if(mode==='wrong')r[2].weapons.push({name:'Holy fire',number:1});
   if(mode==='flamer')r[4].weapons.push({name:'Holy fire',number:1});
   if(mode==='extra'||mode==='melta')r[3].weapons.push({name:'Holy fire',number:1});
   if(mode==='melta')r[3].weapons=r[3].weapons.filter(w=>!w.name.startsWith('Plasma')).concat([{name:'Meltagun',number:1}]);
   return enrichRegisteredRoster([await card(san,f,...r)]);
  };
  for(const mode of ['missing','extra']){
   const roster=await make(mode);assert.deepEqual(roster[0].models.flatMap(m=>m.weapons?.filter(w=>w.name==='Holy fire').map(w=>[m.name,w.count])??[]),mode==='extra'?[['Miraculist',1],['Missionary',1]]:[['Miraculist',1]]);
   assert.deepEqual(await enrichRegisteredRoster(roster),roster);
  }
  for(const mode of ['duplicate','wrong','flamer','melta'])await assert.rejects(make(mode),/Holy fire/);
 }
});
test('Agents Cherub is a unit-scoped free Command Re-roll, separate from Sisters Miracle Dice',async()=>{
 const {stratagemDiscounts,commandRerollOffers}=await import('@techlab/protocol');
 for(const f of [agents,sisters]){
  const roster=await enrichRegisteredRoster([await body(f)]);
  const state=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:f}).state;
  state.models!.forEach((m,i)=>{m.position={x:10+(i%2)*1.6,y:12+Math.floor(i/2)*1.6};});
  state.phase=1;state.round=2;state.firstPlayer=1;state.active=1;state.scores={1:{cp:0,primary:0,secondary:0}};
  state.chargeRerollUsed={1:'2:1:1'};
  assert.equal(stratagemDiscounts(state,1,'1-0','commandReroll').has('cherub:1-0'),f===agents);
  assert.equal(commandRerollOffers(state,1,'1-0').some(o=>o.source==='cherub:1-0'&&o.cost===0),f===agents);
  assert.ok(!stratagemDiscounts(state,1,'1-0','fireOverwatch').has('cherub:1-0'));
  state.stratagemDiscountUses={'1-0:Cherub':1};assert.ok(!stratagemDiscounts(state,1,'1-0','commandReroll').has('cherub:1-0'));
 }
});
test('Agents Simulacrum validates the shared Sanctifiers bearer and changes live leadership only for Agents',async()=>{
 const sim='Simulacrum Imperialis';
 for(const f of [sisters,agents]){
  const legal=rows();legal.splice(5,1,row('Sanctifier',1,'Ministorum hand flamer','Close combat weapon',sim),row('Sanctifier',3,'Ministorum hand flamer','Sanctifier melee weapon'));
  const roster=await enrichRegisteredRoster([await card(san,f,...legal),{...await priest(f),attachedTo:0}]);
  const state=applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:f}).state;
  state.models!.forEach((m,i)=>{m.position={x:10+(i%2)*1.6,y:12+Math.floor(i/2)*1.6};});
  const bearer=state.models!.find(m=>boardModelProfile(state,m)?.simulacrumImperialis)!;
  assert.ok(bearer);
  assert.ok(state.models!.every(m=>boardModelProfile(state,m)?.leadership===(f===agents?6:7)));
  bearer.wounds=0;assert.ok(state.models!.filter(m=>m.wounds>0).every(m=>boardModelProfile(state,m)?.leadership===7));
  const wrong=rows();wrong[1].weapons.push({name:sim,number:1});await assert.rejects(enrichRegisteredRoster([await card(san,f,...wrong)]),/Simulacrum Imperialis/);
 }
});
