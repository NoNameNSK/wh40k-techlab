import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {initial,unitLeadershipCharacteristic,battleShockLeadership,iconOfDespairApplies,boardModelProfile,movementPhaseKey,command,snapshot,cpTurn,type Seat,type Snapshot,type Roster} from '@techlab/protocol';
const gear=(name:string,number=1)=>({name,number});
const icon=()=>gear('Icon of Despair (Aura)');
const champ='Deathshroud Champion',marine='Plague Marine';
const death=(selected=true)=>({name:'Deathshroud Terminators',points:150,models:{models:{
  champ:{name:champ,number:1,weapons:[gear('Manreaper'),gear('Plaguespurt gauntlet',2),...(selected?[icon()]:[])]},
  other:{name:'Deathshroud Terminator',number:2,weapons:[gear('Manreaper'),gear('Plaguespurt gauntlet')]}}}});
const plague=(selected=true)=>({name:'Plague Marines',points:100,models:{models:{
  champ:{name:'Plague Champion',number:1,weapons:[gear('Boltgun'),gear('Plague knives')]},
  holder:{name:marine,number:1,weapons:[gear('Boltgun'),gear('Plague knives'),...(selected?[icon()]:[])]},
  other:{name:marine,number:3,weapons:[gear('Boltgun'),gear('Plague knives')]}}}});
const raw=(u:unknown)=>({order:['u'],armyData:{u}});
const d=await prepareRoster(raw(death())),dn=await prepareRoster(raw(death(false)));
const p=await prepareRoster(raw(plague())),pn=await prepareRoster(raw(plague(false)));
const holder=(r:Roster)=>r[0].models.find(m=>m.iconOfDespair)!;
const synthetic={name:'Synthetic target',count:5,movement:6,wounds:1,oc:1,toughness:4,save:3,leadership:6,footprint:{shape:'round' as const,diameter:25.4},keywords:['INFANTRY']};
function position(bearerSeat:Seat,roster:Roster,multi=false){
 const targetSeat=(3-bearerSeat) as Seat;
 let state=applyAction(initial,[],bearerSeat,{type:'setRoster',roster:[...structuredClone(roster),...(multi?structuredClone(roster):[])]}).state;
 state=applyAction(state,[],targetSeat,{type:'setRoster',roster:[{name:'Synthetic target',models:[structuredClone(synthetic)]}]}).state;
 state={...state,firstPlayer:targetSeat,active:targetSeat,phase:0,round:2};
 const members=state.models!.filter(m=>m.owner===targetSeat),sources=state.models!.filter(m=>m.owner===bearerSeat);
 const bearer=sources.find(m=>m.name===holder(roster)?.name || m.name===(roster[0].name==='Deathshroud Terminators'?champ:marine))!;
 bearer.position={x:15,y:20};
 const edge=15+bearer.diameter!/25.4/2+.5+6;
 members[0].position={x:edge,y:20};members[1].position={x:edge+1.5,y:20};for(const m of members.slice(2))m.wounds=0;
 if(multi){const second=sources.find(m=>m.id.startsWith(bearerSeat+'-1-')&&m.name===bearer.name)!;second.position={x:17,y:22};}
 return {state,bearer,targetSeat,members,sources,edge};
}
const resolve=(f:ReturnType<typeof position>)=>withRecordedMatchRandom([],()=>applyAction(f.state,[],f.targetSeat,{type:'rollBattleShock',id:f.members[0].id,dice:[3,3]})).state.battleShockResults!.at(-1)!;
test('selected legal exact optional kit, zero points, no phantom rules or weapon, idempotent',async()=>{
 for(const [yes,no,price] of [[d,dn,150],[p,pn,100]] as const){
  assert.equal(yes[0].points,price);assert.equal(no[0].points,price);
  assert.equal(yes[0].models.filter(m=>m.iconOfDespair).length,1);
  assert.ok(!yes[0].models.some(m=>m.unresolvedWeapons?.length));
  assert.ok(!no[0].models.some(m=>m.iconOfDespair));
  assert.deepEqual(yes[0].models.map(m=>m.weapons),no[0].models.map(m=>m.weapons));
  assert.deepEqual(await prepareRoster(yes),yes);
  const wire=command.shape.action.parse({type:'setRoster',roster:yes});
  assert.ok(wire.type==='setRoster'&&holder(wire.roster));
  const r=applyAction(initial,[],1,wire).state;
  assert.ok(holder((snapshot.parse(r).rosterSources?.[1]??snapshot.parse(r).armies?.[1])!));
 }
 assert.equal(holder(d).weapons?.find(w=>w.name==='Plaguespurt gauntlet')?.count,2);
});
test('strict pre-catch malformed quantities and fake profile never silently lose chosen icon',async()=>{
 for(const value of [0,1.5,2,101,'1','2',null,false]){
  const f=death();
  const w=f.models.models.champ.weapons.at(-1)!;
  (w as any).number=value;
  await assert.rejects(()=>prepareRoster(raw(f)),/Icon of Despair/);
 }
 for(const value of [0,1.5,2,101,'1','2',null,false]){
  const f=death();
  Object.assign(f.models.models.champ.weapons.at(-1)!,{count:value});
  await assert.rejects(()=>prepareRoster(raw(f)),/Icon of Despair/);
 }
 for(const variant of ['duplicate','fake','unrelatedMalformed','ambiguous','foreign','wrongHost','wrongMarine','champion','replaced','extraGun']){
  const f:any=['wrongMarine','champion','replaced','extraGun'].includes(variant)?plague():death();
  const target=f.models.models.champ;
  if(variant==='duplicate')target.weapons.push(icon());
  if(variant==='fake')Object.assign(target.weapons.at(-1),{attacks:1,range:12,strength:4,ap:0,damage:1,hit:3,keywords:[]});
  if(variant==='unrelatedMalformed')target.weapons[0].number=0;
  if(variant==='ambiguous')target.number=2;
  if(variant==='foreign')f.keywords=['ORKS'];
  if(variant==='wrongHost')f.name='Blightlord Terminators';
  if(variant==='wrongMarine')f.models.models.other.weapons.push(icon());
  if(variant==='champion'){f.models.models.holder.weapons.pop();target.weapons.push(icon());}
  if(variant==='replaced')f.models.models.holder.weapons[0]=gear('Plasma gun');
  if(variant==='extraGun')f.models.models.holder.weapons.push(gear('Plasma gun'));
  await assert.rejects(()=>prepareRoster(raw(f)),/Icon of Despair/);
 }
 for(const r of [d,p])for(const variant of ['count','foreign','wrongHost','source','duplicate','rawGear','wrongModel','missingBoltgun']){
  if(variant==='missingBoltgun'&&r===d)continue;
  const f=structuredClone(r),m=holder(f);
  if(variant==='count')m.count=2;
  if(variant==='foreign')m.keywords.push('ORKS');
  if(variant==='wrongHost')f[0].name='Blightlord Terminators';
  if(variant==='source')m.sourceUnit='Some other source';
  if(variant==='duplicate')f[0].models.push(structuredClone(m));
  if(variant==='rawGear')m.unresolvedWeapons=['Icon of Despair'];
  if(variant==='wrongModel')m.name=r===d?'Deathshroud Terminator':'Plague Champion';
  if(variant==='missingBoltgun')m.weapons=m.weapons?.filter(w=>w.name!=='Boltgun');
  await assert.rejects(()=>prepareRoster(f),/Icon of Despair/);
  for(const seat of [1,2] as const)assert.throws(()=>applyAction(initial,[],seat,{type:'setRoster',roster:f}),/Icon of Despair/);
 }
});
for(const bearerSeat of [1,2] as const)for(const [yes,no] of [[d,dn],[p,pn]] as const){
 test(`seat${bearerSeat} ${yes[0].name} actual Leadership and Battle-shock at boundary, no aura without live selected bearer`,()=>{
  for(const mode of ['near','far','height','dead','offboard','unselected','distantModel','multi','friendlyOnly'] as const){
   const f=position(bearerSeat,mode==='unselected'?no:yes,mode==='multi');
   if(mode==='far')f.members[0].position!.x+=.01;
   if(mode==='height')f.members[0].position!.z=1;
   if(mode==='dead')f.bearer.wounds=0;
   if(mode==='offboard')f.bearer.position=null;
   if(mode==='distantModel'){f.members[0].position!.x+=1.5;f.members[1].position!.x=f.edge;}
   if(mode==='friendlyOnly')f.bearer.owner=f.targetSeat;
   const expected=['near','distantModel','multi'].includes(mode)?7:6;
   assert.equal(iconOfDespairApplies(f.state,f.members),expected===7,mode);
   assert.equal(unitLeadershipCharacteristic(f.state,[f.members[1]]),expected,mode);
   assert.equal(battleShockLeadership(f.state,f.members.filter(m=>m.wounds>0)),expected,mode);
   const before=structuredClone(f.state),result=resolve(f);
   assert.equal(result.leadership,expected,mode);assert.equal(result.passed,expected===6,mode);
   assert.deepEqual(f.state,before);
  }
 });
 test(`seat${bearerSeat} ${yes[0].name} distinct aura stacks, clamp and ignore unchanged`,()=>{
  const f=position(bearerSeat,yes,true);
  // Synthetic additional distinct morale aura on a live nearby source, not an additional Icon.
  const other=f.sources.find(m=>m.id.startsWith(bearerSeat+'-1-')&&m.name===f.bearer.name)!;
  const [,u,p]=other.id.split('-').map(Number);
  f.state.armies![bearerSeat]![u].models[p].rules=['Fear Incarnate'];
  assert.equal(unitLeadershipCharacteristic(f.state,f.members.filter(m=>m.wounds>0)),8);
  f.state.armies![f.targetSeat]![0].models[0].leadership=8;
  assert.equal(unitLeadershipCharacteristic(f.state,f.members.filter(m=>m.wounds>0)),9);
  f.state.rosterStratagemEffects={['Machine Superiority:'+f.targetSeat+'-0']:String(cpTurn(f.state))};
  assert.equal(unitLeadershipCharacteristic(f.state,f.members.filter(m=>m.wounds>0)),8);
 });
}

test('actual attached Deathshroud bearers affect entire opposing attached unit even for distant individual model tests; no aura after bearer death',async()=>{
 const leader={name:'Lord of Contagion',points:110,attachedTo:'u',models:{models:{lord:{name:'Lord of Contagion',number:1,weapons:[gear('Manreaper')]}}}};
 const source=await prepareRoster({order:['leader','u'],armyData:{leader,u:death()}});
 const target=await prepareRoster({order:['leader','u'],armyData:{leader,u:death(false)}});
 for(const seat of [1,2] as const){
  const enemy=(3-seat) as Seat;
  let state=applyAction(initial,[],seat,{type:'setRoster',roster:structuredClone(source)}).state;
  state=applyAction(state,[],enemy,{type:'setRoster',roster:structuredClone(target)}).state;
  state={...state,firstPlayer:enemy,active:enemy,phase:0,round:2};
  const own=state.models!.filter(m=>m.owner===seat),other=state.models!.filter(m=>m.owner===enemy);
  assert.equal(own.length,4);assert.equal(other.length,4);
  const bearer=own.find(m=>m.name===champ)!,ownLeader=own.find(m=>m.name==='Lord of Contagion')!,targetLeader=other.find(m=>m.name==='Lord of Contagion')!,targetBody=other.find(m=>m.name===champ)!;
  bearer.position={x:15,y:20};ownLeader.position={x:15,y:23};
  targetBody.position={x:15+bearer.diameter!/25.4/2+targetBody.diameter!/25.4/2+6,y:20};
  targetLeader.position={x:targetBody.position.x+2,y:20};
  assert.equal(bearer.id.split('-').slice(0,2).join('-'),ownLeader.id.split('-').slice(0,2).join('-'));
  assert.equal(targetBody.id.split('-').slice(0,2).join('-'),targetLeader.id.split('-').slice(0,2).join('-'));
  const base=boardModelProfile(state,targetLeader)!.leadership!;
  assert.equal(iconOfDespairApplies(state,[targetLeader]),true);
  assert.equal(unitLeadershipCharacteristic(state,[targetLeader]),Math.min(9,base+1));
  bearer.wounds=0;
  assert.equal(iconOfDespairApplies(state,[targetLeader]),false);
  assert.equal(unitLeadershipCharacteristic(state,[targetLeader]),base);
  // Unselected nearby leader has no aura and cannot inherit a selected dead bodyguard's gear.
  assert.equal(boardModelProfile(state,ownLeader)?.iconOfDespair,undefined);
 }
});
