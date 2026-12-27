import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, stratagemDiscounts, type Roster, type Seat, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const tactical='Tactical Leader (Once per battle round, per army)';
const card=(name:string,faction:string,rules:string[]):Roster[number]=>({name,models:[{name,count:1,movement:6,wounds:5,oc:1,
 save:3,toughness:5,leadership:6,keywords:[faction,'CHARACTER','INFANTRY','REGIMENT'],rules,
 footprint:{shape:'round',diameter:40}}]});
const setup=(owner:Seat,roster:Roster)=> {
 const state=applyAction(initial,[],owner,{type:'setRoster',roster}).state;
 state.firstPlayer=owner;state.active=owner;state.phase=1;state.round=2;
 state.models!.forEach((m,i)=>m.position={x:12+i*4,y:12});
 return state;
};
const replacements=[
 ['Ursula Creed','ASTRA MILITARUM','Tactical Genius'],
 ['Daemon Prince of Khorne','WORLD EATERS','Direct the Slaughter'],
 ['Chaos Lord','HERETIC ASTARTES','Lord of Chaos'],
 ['Chaos Lord in Terminator Armour','HERETIC ASTARTES','Lord of Chaos'],
 ['Chaos Lord with Jump Pack','HERETIC ASTARTES','Lord of Chaos'],
 ['Archon','DRUKHARI','Devious Mastermind'],
 ['Overlord','NECRONS','My Will Be Done'],
 ['Overlord with Translocation Shroud','NECRONS','My Will Be Done'],
 ['Canoness','ADEPTA SORORITAS','Sacred Command'],
 ['Canoness with Jump Pack','ADEPTA SORORITAS','Sacred Command'],
 ['Commander Farsight','T’AU EMPIRE','Puretide’s Teachings'],
 ['Kroot War Shaper','T’AU EMPIRE','War Leader'],
 ['Nexos','GENESTEALER CULTS','Battlefield Analysis'],
 ['Autarch','ASURYANI','Path of Command'],
 ['Autarch Wayleaper','ASURYANI','Path of Command'],
 ['Ynnari Archon','YNNARI','Reborn Mastermind'],
 ['Hive Tyrant','TYRANIDS','Will of the Hive Mind'],
 ['Winged Hive Tyrant','TYRANIDS','Will of the Hive Mind'],
 ['Ûthar the Destined','LEAGUES OF VOTANN','Grim Efficiency'],
 ['Grand Master','GREY KNIGHTS','Warrior Strategist'],
 ['Grand Master in Nemesis Dreadknight','GREY KNIGHTS','Warrior Strategist'],
 ['Daemon Prince of Nurgle','DEATH GUARD','Fevered Strategist'],
] as const;
test('22 replaced datasheet discounts identify Tactical Leader only in core context, even on an old saved profile',()=>{
 for(const owner of [1,2] as const)for(const [name,faction,legacy] of replacements)for(const rules of [[legacy],[legacy,tactical]]){
  const s=setup(owner,[card(name,faction,rules)]),id=s.models![0].id,unit=owner+'-0',opts=stratagemDiscounts(s,owner,id,'commandReroll');
  assert.deepEqual([...opts.keys()],['tacticalLeader:'+unit],name);
  assert.equal(opts.get('tacticalLeader:'+unit)?.usage,owner+':Tactical Leader');
  assert.equal(stratagemDiscounts(s,owner,id,'rosterStratagem').size,0,name);
 }
});
test('legacy once-per-round and per-model usage keys migrate into shared Tactical Leader period',()=>{
 for(const owner of [1,2] as const)for(const [name,faction,legacy] of replacements){
  const s=setup(owner,[card(name,faction,[legacy,tactical])]),id=s.models![0].id;
  const key=owner+':'+legacy.toLowerCase().replace(/’/g,"'")+(legacy==='Grim Efficiency'?':'+id:'');
  for(const oldPeriod of [1,2]){
   const current:Snapshot={...s,stratagemDiscountUses:{[key]:oldPeriod}};
   assert.equal(stratagemDiscounts(current,owner,id,'commandReroll').has('tacticalLeader:'+owner+'-0'),oldPeriod!==2,name);
  }
 }
});
test('current Lord of Chaos on Daemon Prince and current Rites of Battle on Excelsior are not remapped',()=>{
 for(const owner of [1,2] as const){
  const s=setup(owner,[card('Heretic Astartes Daemon Prince','HERETIC ASTARTES',['Lord of Chaos']),card('Chaos Lord','HERETIC ASTARTES',[tactical])]);
  const [dp,lord]=s.models!;
  assert.equal(stratagemDiscounts(s,owner,dp.id,'commandReroll').get(dp.id)?.name,'Lord of Chaos');
  s.stratagemDiscountUses={[owner+':lord of chaos']:2};
  assert.equal(stratagemDiscounts(s,owner,lord.id,'commandReroll').has('tacticalLeader:'+owner+'-1'),true);
  const exc=setup(owner,[card('Land Raider Excelsior','ADEPTUS ASTARTES',['Rites of Battle'])]);
  assert.equal(stratagemDiscounts(exc,owner,exc.models![0].id,'commandReroll').get(exc.models![0].id)?.name,'Rites of Battle');
 }
});
