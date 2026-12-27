import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial,boardModelProfile,automaticWeaponAbilities} from '@techlab/protocol';
const name='Benefictus',gsc='Genestealer Cults',witch='Psionic Cascade – Witchfire',focus='Psionic Cascade – Focused witchfire',cc='Close combat weapon';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(unitName:string,...rows:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name:unitName,factionKeywords:[gsc],models:{models:Object.fromEntries(rows.map((m,i)=>[i,m]))}}}}));
test('Benefictus fixed loadout with two modes canonical, idempotent and rejects illegal',async()=>{
 for(const gear of [[],[cc],[witch],['Psionic Cascade',cc],[focus,witch,cc]]) {
  const [r]=await get(name,row(name,1,...gear)),m=r.models[0];
  assert.deepEqual(m.weapons!.map(w=>w.name),[witch,focus,cc]);assert.ok(m.weapons![0].modeGroup);assert.equal(m.weapons![0].modeGroup,m.weapons![1].modeGroup);
  assert.deepEqual(await enrichRegisteredRoster([r]),[r]);
 }
 for(const rows of [[row(name,2,cc)],[row(name,1,cc),row(name,1,cc)],[row('Magus',1,cc)],[row(name,1,cc,cc)],[row(name,1,witch,witch)],[row(name,1,'Mining laser')]])await assert.rejects(get(name,...rows),/Benefictus/);
});
test('Bio-horror Disruption adds ranged Lethal Hits only, including self if originally attached, not standalone or dead source',async()=>{
 const [source]=await get(name,row(name,1));
 const [body]=await get('Acolyte Hybrids with Autopistols',row('Acolyte Leader',1),row('Acolyte Hybrid',4));
 const state=applyAction(initial,[],1,{type:'setRoster',roster:[body,{...source,attachedTo:0}],armyFaction:gsc,detachments:['Host of Ascension']}).state;
 const models=state.models!,ben=models.find(m=>m.name===name)!,bodyguard=models.find(m=>m.name==='Acolyte Hybrid')!;
 const lethal=(s:typeof state,m:typeof ben)=>boardModelProfile(s,m)!.weapons!.map(w=>!!automaticWeaponAbilities(w)?.lethalHits);
 assert.deepEqual(lethal(state,ben),[true,true,false]);
 assert.deepEqual(lethal(state,bodyguard),[true,false]);
 assert.ok(!boardModelProfile(state,bodyguard)!.weapons![0].keywords.includes('Psychic'));
 assert.deepEqual(lethal({...state,models:models.map(m=>m===ben?{...m,wounds:0}:m)},bodyguard),[false,false]);
 assert.deepEqual(lethal({...state,models:models.map(m=>m!==ben?{...m,wounds:0}:m)},ben),[true,true,false]);
 const solo=applyAction(initial,[],1,{type:'setRoster',roster:[source],armyFaction:gsc,detachments:['Host of Ascension']}).state;
 assert.deepEqual(lethal(solo,solo.models![0]),[false,false,false]);
});

test('Neophyte Leader in ordinary legal unit uses shared 25mm base and complete catalogue characteristics',async()=>{
 const [body]=await get('Neophyte Hybrids',row('Neophyte Leader',1,'Autopistol','Hybrid firearm','Close combat weapon'),row('Neophyte Hybrid',9,'Autopistol','Hybrid firearm','Close combat weapon'));
 const lead=body.models[0];
 assert.deepEqual(lead.footprint,{shape:'round',diameter:25});assert.equal(lead.movement,6);assert.equal(lead.toughness,3);assert.equal(lead.wounds,1);assert.equal(lead.oc,2);
 const [source]=await get(name,row(name,1));
 const state=applyAction(initial,[],1,{type:'setRoster',roster:[body,{...source,attachedTo:0}],armyFaction:gsc,detachments:['Host of Ascension']}).state;
 assert.equal(state.models!.length,11);assert.equal(state.models!.find(x=>x.name==='Neophyte Leader')!.diameter,25);
});
