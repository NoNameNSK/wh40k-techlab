import {test} from 'node:test';
import assert from 'node:assert/strict';
import {prepareRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {initial,boardModelProfile,movementPhaseKey,kustomForceFieldSave,command,snapshot,type Snapshot,type Seat} from '@techlab/protocol';
const gear=(name:string,number=1)=>({name,number});
const raw=(field=1,attached=true,name='Big Mek in Mega Armour',conflict=false)=>({order:['leader','bodyguard'],armyData:{leader:{name,points:90,keywords:['ORKS','CHARACTER'],attachedTo:attached?'bodyguard':undefined,models:{models:{mek:{name,number:1,weapons:[gear('Kustom Mega-blasta'),gear('Power Klaw'),...(conflict?[gear('Tellyport Blasta')]:[]),...(field?[gear('Kustom Force Field',field)]:[])]}}}},bodyguard:{name:'Meganobz',points:70,keywords:['ORKS'],models:{models:{body:{name:'Meganob',number:2,weapons:[gear('Kustom Shoota'),gear('Power Klaw')]}}}}}});
const equipped=await prepareRoster(raw()),plain=await prepareRoster(raw(0)),unattached=await prepareRoster(raw(1,false));
const gun={name:'Synthetic shot',count:1,range:30,attacks:1,hit:3,strength:12,ap:-4,damage:1,keywords:[]};
const attackerProfile={name:'Source infantry',count:1,movement:6,wounds:3,oc:1,toughness:4,save:3,leadership:7,footprint:{shape:'round' as const,diameter:25.4},keywords:['INFANTRY'],weapons:[gun,{...gun,name:'Synthetic melee',range:null}]};
function battle(defender:Seat, roster=equipped, melee=false, kill=false, aimLeader=false, strong=false, precision=false){
 const active=(3-defender) as Seat;
 let state=applyAction(initial,[],defender,{type:'setRoster',roster:structuredClone(roster)}).state;
 const first=structuredClone(precision?{...attackerProfile,weapons:[{...gun,name:'Precision shot',damage:5,keywords:['Precision']},{...gun,name:'Follow-up shot'}]}:attackerProfile);
 state=applyAction(state,[],active,{type:'setRoster',roster:[{name:'Synthetic enemy',models:[first]},...(precision?[{name:'Second attacker',models:[structuredClone(attackerProfile)]}]:[])]}).state;
 state={...state,firstPlayer:active,active,phase:melee?4:2,round:1};
 const source=state.models!.find(m=>m.owner===active)!; const second=precision?state.models!.find(m=>m.id===`${active}-1-0-0`):undefined;
 const bearer=state.models!.find(m=>m.owner===defender && m.name==='Big Mek in Mega Armour')!;
 const body=state.models!.filter(m=>m.owner===defender && m.name==='Meganob');assert.equal(body.length,2);
 const target=aimLeader?bearer:body[0];body[0].position={x:20,y:20};body[1].position={x:20,y:21.7};bearer.position=aimLeader?{x:20,y:26}:roster===unattached?{x:26,y:20}:{x:20,y:23.4};
 if(kill)bearer.wounds=0;source.position={x:melee?18:13,y:target.position!.y};if(second)second.position={x:13,y:18};
 const targetUnit=target.id.split('-').slice(0,2).join('-');
 if(strong)state.phaseDefences={'synthetic-existing-3plus':{source:target.id,phase:movementPhaseKey(state),save:3,unit:targetUnit}};
 if(melee){state.charges={[`${active}-0`]:{phase:`1:${active}:3`,targets:[targetUnit],dice:[5,5],successful:true,moved:true,movedModels:[source.id]}};state.fightMovement={phase:movementPhaseKey(state),pileIn:{passes:[1,2],moved:[]},consolidate:{passes:[],moved:[]}};}
 return {state,active,defender,source,second,target,bearer,body,melee,targetUnit};
}
function attack(f:ReturnType<typeof battle>){const draft=applyAction(f.state,[],f.active,{type:'proposeShot',mode:f.melee?'melee':undefined,attacker:f.source.id,target:f.target.id,weapon:f.melee?1:0}).state;
 return withRecordedMatchRandom([6,6,4],()=>applyAction(draft,[],f.defender,{type:'approve'})).state;}

test('exact optional physical KFF source registers typed, no phantom weapon, no unconditional invul, points/kit/idempotence',async()=>{
 const m=equipped[0].models[0];assert.equal(m.kustomForceField,true);assert.equal(m.invulnerable,undefined);assert.equal(equipped[0].points,90);assert.equal(equipped[0].attachedTo,1);
 assert.equal(plain[0].models[0].kustomForceField,undefined);assert.ok(!m.unresolvedWeapons?.length);assert.deepEqual(m.weapons,plain[0].models[0].weapons);
 assert.deepEqual(await prepareRoster(equipped),equipped);assert.deepEqual(await prepareRoster(plain),plain);
 const wire=command.shape.action.parse({type:'setRoster',roster:equipped});assert.ok(wire.type==='setRoster'&&wire.roster[0].models[0].kustomForceField);
 const telly=await prepareRoster(raw(0,true,'Big Mek in Mega Armour',true));assert.equal(telly[0].models[0].kustomForceField,undefined);assert.ok(telly[0].models[0].weapons?.some(w=>w.name==='Tellyport Blasta'));
 for(const p of [raw(2),raw(1,false,'Warboss'),raw(1,true,'Big Mek in Mega Armour',true)])await assert.rejects(prepareRoster(p),/Kustom Force Field/);
 const foreign=raw();foreign.armyData.leader.keywords=['ORKS','AELDARI'];await assert.rejects(prepareRoster(foreign),/Kustom Force Field/);
 for(const altered of [{keywords:['AELDARI']},{sourceUnit:'Warboss'},{count:2},{wargear:['Kustom Force Field']},{rules:['Tellyport Blasta']}]){
  const invalid=structuredClone(equipped);Object.assign(invalid[0].models[0],altered);await assert.rejects(prepareRoster(invalid),/Kustom Force Field/);assert.throws(()=>applyAction(initial,[],2,{type:'setRoster',roster:invalid}),/Kustom Force Field/);
 }
 const dup=structuredClone(equipped);dup[0].models.push(dup[0].models[0]);assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:dup}),/Kustom Force Field/);
 const fake=structuredClone(plain);fake[0].models[0].weapons!.push({...fake[0].models[0].weapons![0],name:'Kustom Force Field'});await assert.rejects(prepareRoster(fake),/Kustom Force Field/);assert.throws(()=>applyAction(initial,[],2,{type:'setRoster',roster:fake}),/Kustom Force Field/);
 const unresolved=structuredClone(plain);unresolved[0].models[0].unresolvedWeapons=['Kustom Force Field'];await assert.rejects(prepareRoster(unresolved),/Kustom Force Field/);assert.throws(()=>applyAction(initial,[],1,{type:'setRoster',roster:unresolved}),/Kustom Force Field/);
});
test('explicit KFF raw malformed quantity/fake profile/duplicate/invalid unrelated item checked before parser can discard',async()=>{
 const replace=(entry:unknown)=>{const p=raw();const ws=p.armyData.leader.models.models.mek.weapons;ws[ws.length-1]=entry as typeof ws[number];return p;};const name='Kustom Force Field';
 for(const k of ['number','count'])for(const v of [0,1.5,2,'1','2',101,-1,null,undefined])await assert.rejects(prepareRoster(replace({name,[k]:v})),/Kustom Force Field/);
 for(const v of [{name},{name,number:1},{name,count:1},{name,number:1,count:1}]){const p=await prepareRoster(replace(v));assert.ok(p[0].models[0].kustomForceField);assert.deepEqual(p[0].models[0].weapons,plain[0].models[0].weapons);}
 for(const bad of [{name,number:1,count:2},{name,count:1,range:12,attacks:1,hit:3,strength:4,ap:0,damage:1,keywords:[]},{name,number:1,attacks:1},name,{name:{en:name},number:1}])await assert.rejects(prepareRoster(replace(bad)),/Kustom Force Field/);
 const duplicate=raw();duplicate.armyData.leader.models.models.mek.weapons.push(gear(name));await assert.rejects(prepareRoster(duplicate),/Kustom Force Field/);
 const invalid=raw();invalid.armyData.leader.models.models.mek.weapons.push(gear('Power Klaw',0));await assert.rejects(prepareRoster(invalid),/Kustom Force Field/);
});
for(const defender of [1,2] as const){
 test(`seat${defender} native exact merged unit ranged save4, melee unchanged, dead/unattached/no-field and stronger3+`,()=>{
  for(const [roster,kill,aimLeader,strong,expectedRange] of [[equipped,false,false,false,4],[plain,false,false,false,6],[equipped,true,false,false,6],[unattached,false,false,false,6],[unattached,false,true,false,4],[equipped,false,false,true,3]] as const)for(const melee of [false,true]){
   const f=battle(defender,roster,melee,kill,aimLeader,strong);const expected=strong?3:melee?6:expectedRange;
   if(roster===equipped){assert.equal(boardModelProfile(f.state,f.bearer)?.sourceUnit,'Big Mek in Mega Armour');assert.equal(f.bearer.id.split('-').slice(0,2).join('-'),f.targetUnit);assert.equal(snapshot.parse(f.state).armies?.[defender]?.[0]?.models[1]?.kustomForceField,true);}
   const resolved=attack(f),save=resolved.lastShot?.dicePools?.[0]?.saves[0];assert.equal(save?.threshold,expected);assert.equal(save?.saved,expected<=4);assert.equal(resolved.models!.find(m=>m.id===f.target.id)!.wounds,f.target.wounds-Number(expected>4));
  }
  const f=battle(defender,plain);f.state.armies![defender]![0].models[1].rules=['Kustom Force Field'];assert.equal(kustomForceFieldSave(f.state,f.target,false),undefined);assert.equal(attack(f).lastShot?.dicePools?.[0]?.saves[0]?.threshold,6);
  const offboard=battle(defender,equipped);offboard.bearer.position=null;assert.equal(kustomForceFieldSave(offboard.state,offboard.target,false),undefined);
  const solo=battle(defender,equipped,false,false,true);for(const member of solo.body)member.wounds=0;assert.equal(kustomForceFieldSave(solo.state,solo.target,false),4);assert.equal(attack(solo).lastShot?.dicePools?.[0]?.saves[0]?.threshold,4);
  const armour=battle(defender,equipped);armour.state.armies![armour.active]![0].models[0].weapons![0].ap=0;const draft=applyAction(armour.state,[],armour.active,{type:'proposeShot',attacker:armour.source.id,target:armour.target.id,weapon:0}).state;const result=withRecordedMatchRandom([6,6,3],()=>applyAction(draft,[],armour.defender,{type:'approve'})).state;assert.equal(result.lastShot?.dicePools?.[0]?.saves[0]?.threshold,2);assert.equal(result.lastShot?.dicePools?.[0]?.saves[0]?.saved,true);
 });
 test(`seat${defender} Core 19.04 precision kills equipped bearer, same incoming unit retains protection, next shooter loses it`,()=>{
  const f=battle(defender,equipped,false,false,false,false,true);const proposal={type:'proposeShot' as const,attacker:f.source.id,target:f.target.id,weapon:0,precisionTarget:f.bearer.id,additionalWeapons:[{attacker:f.source.id,weapon:1,target:f.target.id}]};
  const draft=applyAction(f.state,[],f.active,proposal).state;
  const resolved=withRecordedMatchRandom([6,6,1,6,6,4],()=>applyAction(draft,[],f.defender,{type:'approve'})).state;
  assert.equal(resolved.models!.find(m=>m.id===f.bearer.id)!.wounds,0);assert.equal(resolved.models!.find(m=>m.id===f.target.id)!.wounds,f.target.wounds);
  const pools=resolved.lastShot?.dicePools;assert.equal(pools?.length,2);assert.equal(pools?.[0]?.saves[0]?.threshold,4);assert.equal(pools?.[1]?.saves[0]?.threshold,4);assert.equal(pools?.[1]?.saves[0]?.saved,true);
  const next=applyAction(resolved,[],f.active,{type:'proposeShot',attacker:f.second!.id,target:f.target.id,weapon:0}).state;
  const hit=withRecordedMatchRandom([6,6,4],()=>applyAction(next,[],f.defender,{type:'approve'})).state;assert.equal(hit.lastShot?.dicePools?.[0]?.saves[0]?.threshold,6);assert.equal(hit.models!.find(m=>m.id===f.target.id)!.wounds,f.target.wounds-1);
 });
}
