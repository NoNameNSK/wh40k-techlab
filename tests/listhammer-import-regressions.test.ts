import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importListhammerList} from '../apps/server/listhammer.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial, subterraneanTrygonOptions} from '@techlab/protocol';

function list(text:string){
  return {listUid:'synthetic-import-test',faction:'Necrons',eventUid:'sample-event',detachment:'Awakened Dynasty',
    disposition:'Take and Hold',startDate:'2026-12-05',listText:text};
}

test('Nekrosor export and catalogue aliases keep one Blade tail profile and its Extra Attacks keyword',async()=>{
 const {action}=await importListhammerList(list(`Necrons test

CHARACTERS

Nekrosor Ammentar (195 points)
• Warlord
• 1x Blade tail and whip coils
  1x Enmitic disintegrators
  1x Nullstone field generator
  1x Unmaker gauntlet
`),1);
 const m=action.roster[0].models[0];
 assert.deepEqual(m.unresolvedWeapons,['Nullstone Field Generator (Aura)']);
 assert.equal(m.weapons?.filter(w=>w.name==='Blade tail').length,1);
 assert.ok(m.weapons?.find(w=>w.name==='Blade tail')?.keywords.includes('Extra Attacks'));
 assert.equal(m.weapons?.length,3);
});

test('a Plasmacyte before a homogeneous Skorpekh model group is a unit token, not a fourth profile',async()=>{
 const {action}=await importListhammerList(list(`Necrons test

OTHER DATASHEETS

Skorpekh Destroyers (85 Points)
  • 1x Plasmacyte
  • 3x Skorpekh Destroyer
    • 3x Skorpekh hyperphase weapons
`),1);
 const unit=action.roster[0];
 assert.equal(unit.plasmacytes,1);
 assert.equal(unit.models.reduce((n,m)=>n+m.count,0),3);
 assert.equal(unit.models.some(m=>m.weapons?.some(w=>w.name==='Plasmacyte')),false);
 assert.equal(applyAction(initial,[],2,action).state.armies?.[2]?.[0].plasmacytes,1);
});

test('indented Wraith export keeps the six actual models and their weapons',async()=>{
 const {action}=await importListhammerList(list(`Necrons test

OTHER DATASHEETS

Canoptek Wraiths (220 points)
  • 6x Wraith
    • 6x Particle caster
      6x Vicious claws
`),1);
 const unit=action.roster[0];
 assert.equal(unit.models.reduce((n,m)=>n+m.count,0),6);
 assert.deepEqual(unit.models[0].weapons?.map(w=>w.name),['Particle caster','Vicious claws']);
 assert.equal(unit.models[0].unresolvedWeapons?.length??0,0);
});

test('Subterranean Assault Trygon Prime export accepts the printed Character marker without forging keywords',async()=>{
 const input=list(`Tyranids test

CHARACTERS

Trygon (155 points)
• Subterranean Assault Keywords: Character
• 1x Bio-electric pulse
1x Trygon scything talons
• Enhancement: Trygon Prime
`);
 input.faction='Tyranids'; input.detachment='Subterranean Assault';
 const {action}=await importListhammerList(input,1);
 assert.deepEqual(action.roster[0].enhancements,['Trygon Prime']);
 const state=applyAction(initial,[],2,action).state;
 assert.equal(subterraneanTrygonOptions(state,2)[0]?.required,true);
 input.listText=input.listText.replace('• Enhancement: Trygon Prime','');
 await assert.rejects(importListhammerList(input,1),/lacks a supported enhancement or Warlord/);
});

test('Screamer-Killer talons use the exported spelling and the catalogue melee profile',async()=>{
 const input=list(`Tyranids test

OTHER DATASHEETS

Screamer-Killer (125 Points)
• 1x Bio-plasmic scream
• 1x Screamer-Killer talons
`);
 input.faction='Tyranids'; input.detachment='Subterranean Assault';
 const {action}=await importListhammerList(input,1);
 const weapons=action.roster[0].models[0].weapons!;
 const melee=weapons.find(w=>w.name==='Screamer-Killer talons');
 assert.ok(melee);
 assert.deepEqual([melee.range,melee.attacks,melee.strength],[null,10,10]);
 assert.ok(weapons.some(w=>w.range!==null));
});

test('Hyperadapted Raveners import assigns one Venom bolt to one non-Prime model',async()=>{
 const input=list(`Tyranids test

OTHER DATASHEETS

Hyperadapted Raveners (165 points)
• 1x Ravener Prime
• 1x Prime claws and talons
• 4x Raveners
• 4x Ravener heavy claws and talons
  1x Venom bolt
`);
 input.faction='Tyranids'; input.detachment='Subterranean Assault';
 const {action}=await importListhammerList(input,1);
 const models=action.roster[0].models;
 assert.equal(models.reduce((n,m)=>n+m.count,0),5);
 const bearer=models.filter(m=>m.weapons?.some(w=>w.name==='Venom bolt'));
 assert.equal(bearer.length,1);
 assert.equal(bearer[0].count,1);
 assert.ok(!bearer[0].name.includes('Prime'));
 assert.equal(bearer[0].weapons?.find(w=>w.name==='Venom bolt')?.count,1);
 input.listText=input.listText.replace('4x Raveners','4x Ravener');
 const alternate=await importListhammerList(input,1);
 assert.deepEqual(alternate.action.roster[0].models,models);
 input.listText=input.listText.replace('1x Venom bolt','2x Venom bolt');
 await assert.rejects(importListhammerList(input,1),/mixed equipment/);
});

test('Carnifex count and the distinct Neurogaunt Nodebeast base survive the export',async()=>{
 const input=list(`Tyranids test

OTHER DATASHEETS

Carnifexes (180 points)
• 2x Carnifex
• 2x Carnifex extra scything talons
2x Carnifex scything talons
2x Chitinous claws and teeth

Neurogaunts (45 points)
• 1x Neurogaunt Nodebeast
• 1x Chitinous claws and teeth
• 10x Neurogaunt
• 10x Chitinous claws and teeth
`);
 input.faction='Tyranids'; input.detachment='Subterranean Assault';
 const {action}=await importListhammerList(input,1);
 assert.equal(action.roster[0].models[0].count,2);
 const models=action.roster[1].models;
 assert.equal(models.reduce((n,m)=>n+m.count,0),11);
 assert.deepEqual(models.find(m=>m.name.endsWith('Nodebeast'))?.footprint,{shape:'round',diameter:28.5});
 assert.deepEqual(models.find(m=>m.name==='Neurogaunt')?.footprint,{shape:'round',diameter:25});
});

test('Von Ryan’s Leaper singular export resolves the common profile for three models',async()=>{
 const input=list(`Tyranids test

OTHER DATASHEETS

Von Ryan’s Leapers (55 points)
• 3x Von Ryan’s Leaper
◦ 3x Leaper’s talons
`);
 input.faction='Tyranids'; input.detachment='Subterranean Assault';
 const {action}=await importListhammerList(input,1);
 assert.equal(action.roster[0].models[0].count,3);
 assert.equal(action.roster[0].models[0].weapons?.[0].range,null);
 assert.equal(action.roster[0].models[0].unresolvedWeapons?.length??0,0);
});

test('flat Necron model groups retain distinct Lokhust guns and Warrior model counts',async()=>{
 const {action}=await importListhammerList(list(`Necrons test

OTHER DATASHEETS

Necron Warriors (85 points)
• 10x Warrior
• 10x Close combat weapon
10x Gauss reaper

Lokhust Heavy Destroyers (100 points)
• 2x Destroyer
• 2x Close combat weapon
1x Enmitic exterminator
1x Gauss destructor
`),1);
 const [warriors,lokhusts]=action.roster;
 assert.equal(warriors.models.reduce((n,m)=>n+m.count,0),10);
 assert.equal(warriors.models[0].weapons?.find(w=>w.name==='Gauss reaper')?.count,1);
 assert.equal(lokhusts.models.reduce((n,m)=>n+m.count,0),2);
 const ranged=lokhusts.models.map(m=>m.weapons?.filter(w=>w.range!==null).map(w=>w.name));
 assert.deepEqual(ranged.sort(),[['Enmitic exterminator'],['Gauss destructor']]);
 assert.equal(lokhusts.models.every(m=>m.weapons?.some(w=>w.name==='Close combat weapon')),true);
});

test('C’tan names copied with a straight apostrophe get playable catalogue profiles',async()=>{
 const {action}=await importListhammerList(list(`Necrons test

CHARACTERS

Overlord (85 points)
• Warlord
• 1x Overlord's blade
1x Resurrection orb

C'tan Shard of the Deceiver (330 points)
• 1x Cosmic insanity
1x Golden fists

C'tan Shard of the Nightbringer (360 points)
• 1x Gaze of death
1x Scythe of the Nightbringer

C'tan Shard of the Void Dragon (345 points)
• 1x Canoptek tail blades
1x Spear of the Void Dragon
1x Voltaic storm
`),1);
 const state=applyAction(initial,[],2,action).state;
 const army=state.armies?.[2];
 assert.equal(army?.length,4);
 for(const unit of (army??[]).slice(1)){
  const model=unit.models[0];
  assert.ok(model.footprint && model.wounds && model.movement && model.oc);
  assert.ok(model.weapons?.some(w=>w.range!==null));
  assert.ok(model.weapons?.some(w=>w.range===null));
 }
});

const ratlingsList=(rows:string)=>({...list(`Astra Militarum\n\nOTHER DATASHEETS\n\nRatlings (100 Points)\n${rows}\n`),
  faction:'Astra Militarum',detachment:'Abhuman Auxiliaries'});
const ratlingGroup=(models:number,snipers:number,tankstoppers:number,extra:string[]=[])=>[
  '• '+models+'x Ratling Sniper','◦ '+models+'x Close combat weapon',
  ...extra.map(item=>'◦ '+item),...(snipers?['◦ '+snipers+'x Sniper rifle']:[]),
  ...(tankstoppers?['◦ '+tankstoppers+'x Tankstopper rifle']:[]),
].join('\n');

test('aggregated Ratlings keep distinct bases and the Battlemutt as a unit token',async()=>{
  for(const extra of [[],['1x Ratling Battlemutt']]){
    const {action}=await importListhammerList(ratlingsList(ratlingGroup(10,9,1,extra)),1);
    const unit=action.roster[0];
    assert.equal(!!unit.ratlingBattlemutt,!!extra.length);
    assert.deepEqual(unit.models.map(m=>[m.count,m.footprint,m.weapons?.find(w=>w.range!==null)?.name]),[
      [9,{shape:'round',diameter:25},'Sniper rifle'],[1,{shape:'round',diameter:28.5},'Tankstopper rifle'],
    ]);
    const models=applyAction(initial,[],2,action).state.models!;
    assert.equal(models.length,10);
    assert.equal(models.filter(m=>m.width===28.5).length,1);
  }
});

test('Ratlings allow Demolition Gear only where the export identifies its rifle group',async()=>{
  for (const onTankstopper of [false,true]) {
    const input=ratlingsList([
      '• 1x Ratling Battlemutt',ratlingGroup(9,9,0,onTankstopper?[]:['1x Demolition Gear']),
      ratlingGroup(1,0,1,onTankstopper?['1x Demolition Gear']:[]),
    ].join('\n'));
    const {action}=await importListhammerList(input,1);
    const [unit]=action.roster;
    const bearer=unit.models.find(m=>m.unresolvedWeapons?.includes('Demolition Gear'));
    assert.equal(bearer?.count,1);
    assert.equal(bearer?.weapons?.find(w=>w.range!==null)?.name,onTankstopper?'Tankstopper rifle':'Sniper rifle');
    assert.equal(unit.ratlingBattlemutt,true);
  }
  await assert.rejects(importListhammerList(ratlingsList(ratlingGroup(10,9,1,
    ['1x Demolition Gear','1x Ratling Battlemutt'])),1),/Demolition Gear needs individual assignment/);
});

test('Ratlings reject excess or understrength optional equipment even with separate profiles',async()=>{
  for(const input of [
    ratlingGroup(5,4,1), ratlingGroup(10,8,2), ratlingGroup(5,0,5),
    [ratlingGroup(4,4,0),ratlingGroup(1,0,1)].join('\n'),
    [ratlingGroup(8,8,0),ratlingGroup(1,0,1),ratlingGroup(1,0,1)].join('\n'),
    ratlingGroup(5,5,0,['1x Ratling Battlemutt']),ratlingGroup(10,10,0,['2x Ratling Battlemutt']),
    ratlingGroup(10,10,0,['2x Demolition Gear']),
  ])await assert.rejects(importListhammerList(ratlingsList(input),1),/require exactly 10/);
  const {action}=await importListhammerList(ratlingsList(ratlingGroup(5,5,0)),1);
  assert.equal(action.roster[0].models[0].count,5);
  await assert.rejects(importListhammerList(ratlingsList(ratlingGroup(10,10,1)),1),/exactly one rifle/);
});
