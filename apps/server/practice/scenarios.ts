import {readFile} from 'node:fs/promises';
import {initial,type Layout,type MissionPack,type Roster,type Seat,type Snapshot,type Command} from '@techlab/protocol';
import {prepareRoster,enrichRegisteredRoster,loadMovementTraits} from '../roster.ts';
import {loadConfiguration} from '../configuration.ts';
import {detachmentSelection} from '../army-reference.ts';
import {type PracticeConfig,PracticeSimulator} from './simulator.ts';

type RegisterRoster=Extract<Command['action'],{type:'setRoster'}>;
export type ScenarioArmy={roster:Roster; faction:NonNullable<RegisterRoster['armyFaction']>; detachment:string; disposition:NonNullable<RegisterRoster['dispositions']>[number]};
export type PracticeScenario={id:string;config:PracticeConfig;seats:Record<Seat,ScenarioArmy>;layouts:Layout[];missionPack:MissionPack};
// These are actual catalogue names and loadouts from the Armageddon player
// fixture. They are a bounded 11e smoke scenario, not tournament rosters.
const selections = [
  {faction:'Tyranids',detachment:'Talons of the Norn Queen',disposition:'Take and Hold',units:[
    ['The Swarmlord',210,'Synaptic pulse','Bone sabres'],
    ['Psychophage',110,'Psychoclastic torrent','Talons and betentacled maw'],
    ['Exocrine',135,'Bio-plasmic cannon','Powerful limbs'],
  ]},
  {faction:'Emperor’s Children',detachment:'Elegant Brutes',disposition:'Take and Hold',units:[
    ['Lord Exultant',95,'Bolt Pistol','Plasma pistol – Standard','Plasma pistol – Supercharge','Phoenix power spear','Close combat weapon'],
    ['Lucius the Eternal',130,'Blade of the Laer','Lash of Torment'],
    ['Maulerfiend',120,'Maulerfiend fists','Lasher tendrils'],
    ['Lord Exultant',95,'Bolt Pistol','Plasma pistol – Standard','Plasma pistol – Supercharge','Phoenix power spear','Close combat weapon'],
  ]},
] as const;
async function importArmy(which:0|1,lineup:number):Promise<ScenarioArmy>{
  const selected=selections[which];
  const manifest=JSON.parse(await readFile('data/gdc-11th/manifest.json','utf8')) as {commit:string};
  const catalogue=JSON.parse(await readFile('data/gdc-11th/'+manifest.commit+'/'+(which===0?'tyranids':'emperors_children')+'.json','utf8'));
  const entries:readonly (readonly [string,number,...string[]])[]=lineup===0?selected.units:
    (which===0?(lineup===1?[0,1,1]:[0,2,2]):(lineup===1?[0,1,2,2]:[0,2,2,3])).map(i=>selected.units[i]);
  const cards=await Promise.all(entries.map(async ([name,points,...weapons])=>{
    const [parsed]=await prepareRoster({armyData:{card:{name,factionKeywords:[selected.faction],points,
      models:{models:{0:{name,number:1,weapons:weapons.map(name=>({name,number:1}))}}}}}});
    if(!parsed||!parsed.models.length)throw Error('Catalogue could not import '+name);
    // The generic importer leaves the EC Maulerfiend fists unresolved even
    // though the faction card specifies them in the default loadout. Resolve
    // only explicitly selected profiles from this exact local catalogue card.
    const card=catalogue.datasheets.find((c:any)=>c.name.en===name);
    if(!card)throw Error('No exact faction card for '+name);
    const physical=parsed.models[0];
    const expected=new Set(weapons);
    for(const missing of weapons.filter(w=>!physical.weapons?.some(x=>x.name===w))){
      const exact=[...(card.rangedWeapons??[]).flatMap((g:any)=>g.profiles.map((p:any)=>({...p,melee:false}))),
        ...(card.meleeWeapons??[]).flatMap((g:any)=>g.profiles.map((p:any)=>({...p,melee:true})))].find((p:any)=>p.name.en===missing);
      if(!exact)throw Error('Unresolved catalogue weapon '+name+' / '+missing);
      const characteristic=(value:string)=>value.includes('D')?value:Number.parseInt(value,10);
      (physical.weapons??=[]).push({name:missing,count:1,range:exact.melee?null:Number.parseInt(exact.range,10),
        attacks:characteristic(exact.attacks),hit:Number.parseInt(exact.skill,10)||null,strength:Number.parseInt(exact.strength,10),
        ap:Number.parseInt(exact.ap,10),damage:characteristic(exact.damage),keywords:exact.keywords});
      physical.unresolvedWeapons=physical.unresolvedWeapons?.filter(w=>w!==missing);
    }
    if(physical.unresolvedWeapons?.length||[...expected].some(w=>!physical.weapons?.some(x=>x.name===w)))throw Error('Incomplete exact loadout '+name);
    return {...parsed,points:parsed.points??points};
  }));
  const roster=await enrichRegisteredRoster(cards);
  for(let i=0;i<roster.length;i++)if(entries[i].slice(2).some(w=>!roster[i].models[0].weapons?.some(x=>x.name===w)))
    throw Error('Registration lost a selected catalogue weapon: '+roster[i].name);
  const check=await detachmentSelection(roster,[selected.detachment],selected.faction);
  if(!check.ready)throw Error('Detached roster rejected: '+selected.faction+' '+JSON.stringify(check));
  return {roster,faction:selected.faction,detachment:selected.detachment,disposition:selected.disposition};
}
export async function loadPracticeScenario(lineup:0|1|2=0):Promise<PracticeScenario>{
  const {layouts,missions}=await loadConfiguration('data/armageddon-layout-v1.4.json','data/armageddon-mission-pack-2026-27.json');
  if(!missions)throw Error('Armageddon mission pack missing');
  const movementTraits=await loadMovementTraits();
  const manifest=JSON.parse(await readFile('data/gdc-11th/manifest.json','utf8')) as {commit:string};
  const [one,two]=await Promise.all([importArmy(0,lineup),importArmy(1,lineup)]);
  return {id:'armageddon-small-catalogue-v1'+(lineup?'-'+lineup:''),config:{rulesVersion:'f27bc41:'+manifest.commit,layouts,missionPack:missions,withMovementTraits:movementTraits},seats:{1:one,2:two},layouts,missionPack:missions};
}
export async function bootstrapPractice(scenario:PracticeScenario,seed:number,swap=false, initialState:Snapshot=initial){
  const sim=new PracticeSimulator(scenario.config,initialState,seed);
  for(const seat of [1,2] as const){
    const src=scenario.seats[swap?(seat===1?2:1):seat];
    await sim.dispatch(seat,{type:'setRoster',roster:src.roster,armyFaction:src.faction,detachments:[src.detachment],dispositions:[src.disposition]},{human:true});
  }
  return sim;
}
