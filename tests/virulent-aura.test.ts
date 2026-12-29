import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withExactMatchRandom,withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {initial,boardModelProfile,virulentAuraApplies,movementPhaseKey,choosesMultipleRerolls,type Seat,type Snapshot} from '@techlab/protocol';
const gear=(name:string)=>({name,number:1});
// Fixed cached source 119500aa3b1959a620 entries 0/1, explicit selected kits.
const roster=await prepareRoster({order:['0','1'],armyData:{
 '0':{name:'Lord of Virulence',points:115,attachedTo:'1',enhancements:['Host of the Hybridised Pox'],warlord:true,models:{models:{a:{name:'Lord of Virulence',number:1,weapons:[gear('Power fist'),gear('Twin plague spewer')]}}}},
 '1':{name:'Blightlord Terminators',points:390,models:{models:{a:{name:'Blightlord Champion',number:1,weapons:[gear('Bubotic blade'),gear('Combi-bolter')]},b:{name:'Blightlord Terminator',number:9,weapons:[gear('Bubotic blade'),gear('Combi-bolter')]}}}}
}});
const targetProfile={name:'Synthetic infantry',count:1,movement:6,wounds:10,toughness:4,save:4,oc:1,leadership:6,footprint:{shape:'round' as const,diameter:25.4},keywords:['INFANTRY']};
function build(seat:Seat,mode:'attached'|'dead'|'unattached'|'offboard'|'noBodyguard'|'otherUnit'='attached'){
 const opponent=(3-seat) as Seat,army=structuredClone(roster);
 if(mode==='unattached')delete army[0].attachedTo;
 if(mode==='otherUnit')army.push({name:'Distant unrelated infantry',models:[{...targetProfile,weapons:structuredClone(army[1].models[1].weapons),keywords:['DEATH GUARD','INFANTRY']}]});
 let state=applyAction(initial,[],seat,{type:'setRoster',roster:army,detachments:['Paragons of Putrescence','Shamblerot Vectorium'],armyFaction:'Death Guard'}).state;
 state=applyAction(state,[],opponent,{type:'setRoster',roster:[{name:'Synthetic target',models:[structuredClone(targetProfile)]}]}).state;
 state={...state,firstPlayer:seat,active:seat,phase:2,round:2};
 const own=state.models!.filter(m=>m.owner===seat),leader=own.find(m=>m.name==='Lord of Virulence')!,original=own.find(m=>m.name==='Blightlord Terminator')!;
 const attacker=mode==='otherUnit'?own.find(m=>m.unit==='Distant unrelated infantry')!:original,target=state.models!.find(m=>m.owner===opponent)!;
 attacker.position={x:15,y:20};leader.position={x:15,y:22.5};target.position={x:34,y:20};
 if(mode==='dead')leader.wounds=0;
 if(mode==='offboard')leader.position=null;
 if(mode==='noBodyguard')for(const m of own)if(m!==leader)m.wounds=0;
 return {state,seat,opponent,leader,attacker,target,own};
}
function declare(f:ReturnType<typeof build>,model=f.attacker,weapon='Combi-bolter',melee=false){
 const index=boardModelProfile(f.state,model)!.weapons!.findIndex(w=>w.name===weapon);
 return applyAction(f.state,[],f.seat,{type:'proposeShot',attacker:model.id,target:f.target.id,weapon:index,mode:melee?'melee':undefined}).state;
}
function manual(s:Snapshot,seat:Seat,action:Parameters<typeof applyAction>[3]){
 return applyAction(s,[],seat,action,[],undefined,false,false,false,undefined,undefined,undefined,[1,2]).state;
}
for(const seat of [1,2] as const){
 test(`seat${seat} alive actually leading rerolls ranged wounds, dead/unattached/offboard/other enemy unit unchanged`,()=>{
  for(const mode of ['attached','dead','unattached','offboard','otherUnit'] as const){
   const f=build(seat,mode);assert.equal(virulentAuraApplies(f.state,f.attacker),mode==='attached');
   const draft=declare(f);
   const expected=mode==='attached';
   const result=withRecordedMatchRandom(expected?[3,3,1,1,4,4,1,1]:[3,3,1,1],()=>applyAction(draft,[],f.opponent,{type:'approve'})).state;
   assert.equal(result.attackRollWindow,undefined);
   assert.equal(result.lastShot!.dicePools![0].woundRerolls.length,expected?2:0);
   assert.equal(result.models!.find(m=>m.id===f.target.id)!.wounds,expected?8:10);
  }
  const last=build(seat,'noBodyguard');assert.equal(virulentAuraApplies(last.state,last.leader),false);
  assert.equal(virulentAuraApplies(last.state,last.target),false);
 });
 test(`seat${seat} optional manual wound-pool rerolls choose exact indices or pass, wrong owner denied`,async()=>{
  const f=build(seat),draft=declare(f);
  const offered=await withExactMatchRandom([3,3,1,1],()=>manual(draft,f.opponent,{type:'approve'}));
  assert.equal(offered.attackRollWindow?.rule,'Virulent Aura');
  assert.equal(offered.attackRollWindow?.owner,f.seat);
  assert.equal(offered.attackRollWindow?.stage,'wound');
  assert.deepEqual(offered.attackRollWindow?.rerollDice,[{index:0,value:1,failed:true},{index:1,value:1,failed:true}]);
  assert.ok(choosesMultipleRerolls('Virulent Aura'));
  assert.throws(()=>manual(offered,f.opponent,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}}));
  const result=await withExactMatchRandom([4,1],()=>manual(offered,f.seat,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}}));
  assert.equal(result.lastShot?.dicePools?.[0].woundRerolls.length,1);
  assert.equal(result.lastShot?.dicePools?.[0].woundRerolls[0].source,'Virulent Aura');
  assert.equal(result.models!.find(m=>m.id===f.target.id)!.wounds,9);
  const pass=await withExactMatchRandom([],()=>manual(offered,f.seat,{type:'resolveAttackRoll',choice:'pass'}));
  assert.equal(pass.lastShot?.dicePools?.[0].woundRerolls.length,0);
  assert.equal(pass.models!.find(m=>m.id===f.target.id)!.wounds,10);
  const successful=await withExactMatchRandom([3,3,4,1],()=>manual(draft,f.opponent,{type:'approve'}));
  assert.equal(successful.attackRollWindow?.rule,'Virulent Aura');
  assert.deepEqual(successful.attackRollWindow?.rerollDice,[{index:0,value:4,failed:false},{index:1,value:1,failed:true}]);
  const discarded=await withExactMatchRandom([1],()=>manual(successful,f.seat,{type:'resolveAttackRoll',choice:{rerollIndices:[0]}}));
  assert.equal(discarded.lastShot?.dicePools?.[0].woundRerolls.length,1);
  assert.equal(discarded.lastShot?.dicePools?.[0].woundRerolls[0].source,'Virulent Aura');
  assert.equal(discarded.models!.find(m=>m.id===f.target.id)!.wounds,10);
 });
 test(`seat${seat} leader itself and existing Twin-linked reroll once, melee weapons do not inherit`,()=>{
  const f=build(seat);assert.ok(virulentAuraApplies(f.state,f.leader));
  // actual Torrent/Twin-linked gun; no added second reroll when aura also applies.
  f.target.position={x:23,y:22.5};
  const draft=declare(f,f.leader,'Twin plague spewer');
  const result=withRecordedMatchRandom([2,1,1,1,1],()=>applyAction(draft,[],f.opponent,{type:'approve'})).state;
  assert.equal(result.lastShot?.dicePools?.[0].woundRerolls.length,2);
  assert.equal(result.lastShot?.dicePools?.[0].wounds,0);
  const melee=build(seat);melee.state.phase=4;melee.target.position={x:16.5,y:20};
  melee.state.fightMovement={phase:movementPhaseKey(melee.state),pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}};
  // Use body's actual 3 attack Bubotic blade, all hit and all wound fails.
  const sword=declare(melee,melee.attacker,'Bubotic blade',true);
  const struck=withRecordedMatchRandom([3,3,3,1,1,1],()=>applyAction(sword,[],melee.opponent,{type:'approve'})).state;
  assert.equal(struck.lastShot?.dicePools?.[0].woundRerolls.length,0);
 });
}

for(const seat of [1,2] as const)test(`seat${seat} ordinary Command Re-roll cannot reroll already rerolled wound dice`,async()=>{
 const f=build(seat);f.state.scores={1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}};
 f.state.scores[seat]!.cp=1;
 const draft=declare(f);
 const offered=await withExactMatchRandom([3,3,1,1],()=>manual(draft,f.opponent,{type:'approve'}));
 assert.equal(offered.attackRollWindow?.rule,'Virulent Aura');
 let resolved=await withExactMatchRandom([1,1],()=>manual(offered,seat,{type:'resolveAttackRoll',choice:{rerollIndices:[0,1]}}));
 assert.equal(resolved.attackRollWindow,undefined);
 assert.equal(resolved.lastShot?.dicePools?.[0].woundRerolls.length,2);
 assert.equal(resolved.lastShot?.dicePools?.[0].wounds,0);
 assert.equal(resolved.scores?.[seat]?.cp,1);
});
