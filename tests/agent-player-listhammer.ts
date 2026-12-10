import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { roster, type ModelProfile, type Roster } from '@techlab/protocol';

type English = {en:string};
type GdcWeapon = {name:English; range:string; attacks:string; skill:string; strength:string; ap:string; damage:string; keywords:string[]};
type Sheet = {
  name:English; baseSize:English; stats:{name:English;m:string;t:string;sv:string;w:string;ld:string;oc:string}[];
  keywords:English[]; factions:string[]; modelKeywords?:{name:English;keywords:English[]}[];
  rangedWeapons:{profiles:GdcWeapon[]}[]; meleeWeapons:{profiles:GdcWeapon[]}[];
  abilities:{invul?:{value:string;info?:English};core?:{name:English}[];faction?:{name:English}[];other?:{name:English}[]};
  points:{models:string;cost:string;keyword?:English|null;faction?:English|null}[];additionalCost?:{cost:string;afterSelections:number};
  wargearOptions?:{options:{name:English;cost:string}[]}[];
};
type Book = {
  datasheets:Sheet[];
  detachments:{name:English;detachmentPoints:number;forceDispositions:{name:English}[]}[];
  enhancements:{name:English;cost:string;detachment:string}[];
};
type Source = {list:string;event:string;player:string;listUid:string;faction:string;playerName:string;detachment:string;disposition:string};
type Gear = { name:string; count:number };
type Listed = {name:string;points:number;gear:Gear[];enhancement?:string;warlord:boolean;models:number;allied:boolean};
const n = (value:string)=>Number.parseInt(value,10);
const canon=(value:string)=>value.toLowerCase().replace(/[’‘]/g,"'").replace(/[–—]/g,'-').replace(/\s+/g,' ').trim();
const stat=(value:string)=>value.includes('D') ? value : n(value);
const rosterSources=['tyranids-d2537efeae366d59b7','imperial-knights-7a64cb97dbe0b1e660'];
const aliases:Record<string,string>={
  'questoris multi-laser':'chainbreaker multi-laser',
  'screamer-killer talons':'scream-killer talons',
};
const nonWeaponGear=new Set(['blessed wardings']);

function readCatalogue(faction:string):Book {
  const path=join('data','gdc-11th');
  const revision=JSON.parse(readFileSync(join(path,'manifest.json'),'utf8')).commit;
  return JSON.parse(readFileSync(join(path,revision,faction+'.json'),'utf8'));
}

function parseRoster(source:Source):Listed[] {
  const rows=source.list.split(/\r?\n/);
  if(!/\(2,?000 points\)$/i.test(rows[0]) || !rows.some(r=>/^Strike Force \(2,?000 Points\)$/i.test(r))) {
    throw new Error('Не Strike Force ровно 2000: '+source.listUid);
  }
  const blocks:Listed[]=[];
  let active:Listed | undefined, allied=false;
  for(const row of rows.slice(1)){
    if(row==='ALLIED UNITS'){allied=true;continue;}
    const block=/^(.+?) \(([\d,]+) points\)$/i.exec(row);
    if(block&&block[1]!=='Strike Force'){
      active={name:block[1],points:Number(block[2].replaceAll(',','')),gear:[],warlord:false,allied,models:1};
      blocks.push(active);
    }
    if(!active)continue;
    const gear=/^(?:[•◦]\s*)?(\d+)x\s+(.+)$/.exec(row);
    if(gear) active.gear.push({name:gear[2],count:Number(gear[1])});
    if(/^• Warlord$/i.test(row))active.warlord=true;
    const enhancement=/^• Enhancements?: (.+)$/i.exec(row);
    if(enhancement)active.enhancement=enhancement[1].replace(/ \(Upgrade\)$/i,'');
  }
  for(const unit of blocks.filter(entry=>entry.name==='Zoanthropes')){
    const composition=unit.gear.filter(gear=>/^(Neurothrope|Zoanthrope)$/.test(gear.name));
    if(composition.length!==2||!composition.some(g=>g.name==='Neurothrope'&&g.count===1)||
      !composition.some(g=>g.name==='Zoanthrope'&&g.count===5))throw Error('Неожиданный состав Zoanthropes');
    const equipment=unit.gear.filter(gear=>!/^(Neurothrope|Zoanthrope)$/.test(gear.name));
    for(const weapon of ['Warp Blast','Chitinous claws and teeth']){
      const total=equipment.filter(g=>canon(g.name)===canon(weapon)).reduce((sum,g)=>sum+g.count,0);
      if(total!==6)throw Error('Неожиданный варгир Zoanthropes: '+weapon);
    }
    if(equipment.some(g=>!['Warp Blast','Chitinous claws and teeth'].includes(g.name)))throw Error('Неучтённый варгир Zoanthropes');
    unit.models=6;
  }
  if(blocks.reduce((sum,block)=>sum+block.points,0)!==2000 || blocks.filter(block=>block.warlord).length!==1) {
    throw new Error('Опубликованные очки или Warlord не сходятся: '+source.listUid);
  }
  return blocks;
}

function profileChoices(sheet:Sheet,gear:Gear[]){
  const entries=[...sheet.rangedWeapons.flatMap(w=>w.profiles).map(w=>({w,melee:false})),
    ...sheet.meleeWeapons.flatMap(w=>w.profiles).map(w=>({w,melee:true}))];
  const entriesByProfile=new Map<string,{name:string;count:number;range:number|null;attacks:number|string;hit:number|null;
    strength:number;ap:number;damage:number|string;keywords:string[]}>();
  for(const {name,count} of gear){
    const raw=canon(name);
    if(nonWeaponGear.has(raw))continue;
    const normalized=aliases[raw]??raw;
    const selected=entries.filter(({w})=>canon(w.name.en)===normalized||canon(w.name.en).startsWith(normalized+' - '));
    if(!selected.length)throw Error('В GDC нет выбранного оружия '+sheet.name.en+' / '+name);
    for(const {w,melee} of selected){
      const previous=entriesByProfile.get(w.name.en);
      entriesByProfile.set(w.name.en,{name:w.name.en,count:count+(previous?.count??0),range:melee?null:n(w.range),
        attacks:stat(w.attacks),hit:n(w.skill)||null,strength:n(w.strength),ap:w.ap==='-'?0:n(w.ap),
        damage:stat(w.damage),keywords:w.keywords});
    }
  }
  return [...entriesByProfile.values()] as unknown as ModelProfile['weapons'];
}

export function leaguePair() {
  const factions=['tyranids','imperialknights'];
  return rosterSources.map((name,index)=>{
    const source=JSON.parse(readFileSync(join('playtest','league','sources',name+'.json'),'utf8')) as Source;
    const block=parseRoster(source);
    const book=readCatalogue(factions[index]);
    const allies=readCatalogue('agents');
    const detachments=source.detachment.split(' | ');
    const picked=detachments.map(name=>{
      const entry=book.detachments.find(x=>canon(x.name.en)===canon(name));
      if(!entry)throw Error('Нет проверенного детачмента '+name);
      return entry;
    });
    if(picked.reduce((sum,d)=>sum+d.detachmentPoints,0)!==3 ||
      !picked.some(d=>d.forceDispositions.some(a=>a.name.en===source.disposition)))throw Error('DP/Disposition: '+source.listUid);
    const copies=new Map<string,number>();
    const audit:string[]=[];
    const built=block.map(entry=>{
      const sheet=(entry.allied?allies:book).datasheets.find(x=>canon(x.name.en)===canon(entry.name));
      if(!sheet)throw Error('Не найден даташит '+entry.name);
      const count=(copies.get(entry.name)??0)+1;
      copies.set(entry.name,count);
      const base=sheet.points.find(p=>n(p.models)===entry.models&&(entry.allied?p.keyword?.en==='Imperium':!p.keyword));
      const enhancement=entry.enhancement&&book.enhancements.find(e=>
        canon(e.name.en.replace(/ \(Upgrade\)$/i,''))===canon(entry.enhancement!));
      if(entry.enhancement&&!enhancement)throw Error('Нет enhancement '+entry.enhancement);
      if(enhancement&&!detachments.includes(enhancement.detachment))throw Error('Enhancement без детачмента '+entry.enhancement);
      const increment=sheet.additionalCost&&count>sheet.additionalCost.afterSelections?n(sheet.additionalCost.cost):0;
      const wargear=entry.gear.reduce((total,choice)=>total+choice.count*Number(sheet.wargearOptions?.flatMap(x=>x.options)
        .find(item=>canon(item.name.en)===canon(choice.name))?.cost??0),0);
      const matching=base&&n(base.cost)+increment+wargear+(enhancement?n(enhancement.cost):0);
      if(matching!==entry.points)throw Error('Очки расходятся: '+entry.name+' №'+count+', опубликовано '+entry.points+', расчёт '+matching);
      const nums=sheet.baseSize.en.match(/\d+/g)!.map(Number);
      const [s]=sheet.stats;
      const keywords=[...sheet.keywords.map(x=>x.en),...sheet.factions,...entry.warlord?['Warlord']:[]];
      const rules=[...sheet.abilities.core??[],...sheet.abilities.faction??[],...sheet.abilities.other??[]].map(k=>k.name.en);
      if(entry.enhancement)rules.push(entry.enhancement);
      if(sheet.abilities.invul?.info?.en.toLowerCase().includes('ranged attacks only'))rules.push('Invulnerable save against ranged attacks only');
      const options=entry.name==='Zoanthropes'
        ? [{name:'Neurothrope',count:1,gear:[{name:'Warp Blast',count:1},{name:'Chitinous claws and teeth',count:1}]},
           {name:'Zoanthrope',count:5,gear:[{name:'Warp Blast',count:1},{name:'Chitinous claws and teeth',count:1}]}]
        : [{name:s.name.en,count:1,gear:entry.gear}];
      const models=options.map(m=>({
        name:m.name,count:m.count,movement:n(s.m),toughness:n(s.t),save:n(s.sv),wounds:n(s.w),leadership:n(s.ld),oc:n(s.oc),
        invulnerable:entry.enhancement==='Synaptoprescience'?4:sheet.abilities.invul?n(sheet.abilities.invul.value):undefined,
        footprint:nums.length===1?{shape:'round',diameter:nums[0]}:{shape:'oval',width:nums[1],length:nums[0]},
        keywords,rules,weapons:profileChoices(sheet,m.gear),
      }));
      audit.push(entry.name+' #'+count+' · '+entry.points+' pt · '+models.flatMap(m=>m.weapons?.map(w=>w.count+'× '+w.name)??[]).join(', '));
      return {name:entry.name,points:entry.points,models};
    });
    const checked:Roster=roster.parse(built);
    return {source,roster:checked,dispositions:[source.disposition],detachments,audit};
  });
}

if(process.argv[2]==='--export'){
  for(const list of leaguePair()){
    writeFileSync(join('playtest','league',list.source.listUid+'.json'),JSON.stringify(list,null,2)+'\n');
    console.log(list.source.playerName,list.roster.length,list.roster.reduce((sum,u)=>sum+u.points!,0),list.audit.join('\n'));
  }
}
