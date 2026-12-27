import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, boardModelProfile, hasKeyword, firingDeckSelections, unitDoctrineOptions, type Roster, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const f='Dark Angels',det='Wrath of the Rock';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,...ms:ReturnType<typeof row>[])=> (await prepareRoster({armyData:{u:{name,factionKeywords:[f],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
const inter=()=>card('Intercessor Squad',row('Intercessor Sergeant',1,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'),row('Intercessor',4,'Bolt Pistol','Bolt Rifle – Focused Fire','Knives and Fists'));
const az=()=>card('Azrael',row('Azrael',1,"Lion's Wrath",'The Sword of Secrets'));
for(const owner of [1,2] as const)test('Azrael grants sustained and 4++ only to his current living unit, not deck seat '+owner,async()=>{
 const roster=await enrichRegisteredRoster([await card('Impulsor',row('Impulsor',1,'Storm Bolters','Armoured Hull')),await inter(),{...await az(),attachedTo:1},await inter()]);
 const s=applyAction(initial,[],owner,{type:'setRoster',roster,armyFaction:f,detachments:[det]}).state;
 s.round=2;s.active=owner;s.firstPlayer=owner;s.phase=2;
 const units=s.models!.filter(m=>m.owner===owner),leader=units.find(m=>m.name==='Azrael')!,carrier=units.find(m=>m.name==='Impulsor')!;
 const key=(id:string)=>id.split('-').slice(0,2).join('-');
 const attached=units.find(m=>m.name==='Intercessor'&&key(m.id)===key(leader.id))!,other=units.find(m=>m.name==='Intercessor'&&key(m.id)!==key(leader.id))!;
 assert.ok(attached);assert.ok(other);
 units.forEach((m,i)=>m.position={x:10+1.5*(i%5),y:15+1.5*Math.floor(i/5)});
 const get=(m:typeof attached)=>boardModelProfile(s,m)!;
 for(const m of [attached,leader]){assert.equal(get(m).invulnerable,4);assert.ok(get(m).weapons!.every(w=>hasKeyword(w.keywords,'Sustained Hits 1')));}
 assert.notEqual(get(other).invulnerable,4);assert.ok(get(other).weapons!.every(w=>!hasKeyword(w.keywords,'Sustained Hits 1')));
 assert.notEqual(get(carrier).invulnerable,4);assert.ok(get(carrier).weapons!.every(w=>!hasKeyword(w.keywords,'Sustained Hits 1')));
 s.setup={defender:owner,sideWinner:owner,ready:[1,2],formations:{[owner]:{reserves:[],deepStrike:[],passengers:[{unit:Number(key(leader.id).split('-')[1]),transport:carrier.id}]}}};
 for(const m of units.filter(m=>key(m.id)===key(leader.id)))m.position=null;
 const deck=firingDeckSelections(s,owner,carrier.id);assert.equal(deck.limit,7);
 const borrowed=deck.weapons.find(w=>w.model.id===attached.id&&w.weapon.name==='Bolt Rifle – Focused Fire');assert.ok(borrowed);assert.equal(hasKeyword(borrowed.weapon.keywords,'Sustained Hits 1'),false);
 s.phase=1;assert.equal(unitDoctrineOptions(s,owner,leader.id),undefined);
 leader.wounds=0;assert.notEqual(get(attached).invulnerable,4);assert.ok(get(attached).weapons!.every(w=>!hasKeyword(w.keywords,'Sustained Hits 1')));
});

for(const spelling of ["Lion's Wrath","Lion’s Wrath"])test('Azrael mandatory ranged weapon resolves '+spelling,async()=>{
 const input=await card('Azrael',row('Azrael',1,spelling,'The Sword of Secrets'));
 const native=input.models[0].weapons?.find(w=>w.range!==null);
 assert.equal(native?.name,"Lion's Wrath");assert.equal(native?.strength,8);assert.equal(native?.attacks,2);assert.equal(native?.range,24);
 assert.equal(input.models[0].unresolvedWeapons?.includes(spelling)??false,false);
 // Previously materialised older roster with this unresolved spelling.
 const old={...input,models:input.models.map(m=>({...m,weapons:m.weapons?.filter(w=>w.range===null),unresolvedWeapons:[spelling]}))};
 const [repaired]=await enrichRegisteredRoster([old]);
 assert.equal(repaired.models[0].weapons?.filter(w=>w.range!==null).length,1);
 assert.equal(repaired.models[0].weapons?.find(w=>w.range!==null)?.name,"Lion's Wrath");
 assert.equal(repaired.models[0].unresolvedWeapons?.length??0,0);
});
