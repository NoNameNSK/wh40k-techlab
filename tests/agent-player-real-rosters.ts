import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { roster, type Roster } from '@techlab/protocol';

type GdcWeapon = { name:{en:string}; range:string; attacks:string; skill:string; strength:string; ap:string; damage:string; keywords:string[] };
type Sheet = {
  name:{en:string}; baseSize:{en:string}; stats:{m:string;t:string;sv:string;w:string;ld:string;oc:string}[];
  keywords:{en:string}[]; rangedWeapons:{profiles:GdcWeapon[]}[]; meleeWeapons:{profiles:GdcWeapon[]}[];
  abilities:{invul?:{value:string}; core?:{name:{en:string}}[]; faction?:{name:{en:string}}[]; other?:{name:{en:string}}[]};
};
type Choice = {unit:string;points:number;weapons:Record<string,number>;warlord?:true;extra?:string[]};
const n=(value:string)=>Number.parseInt(value,10);
const characteristic=(value:string)=>value.includes('D') ? value : n(value);

const selections: Choice[][] = [
  [
    {unit:'The Swarmlord',points:210,warlord:true,weapons:{'Synaptic pulse':1,'Bone sabres':1}},
    {unit:'Psychophage',points:110,weapons:{'Psychoclastic torrent':1,'Talons and betentacled maw':1}},
    {unit:'Haruspex',points:125,weapons:{'Grasping tongue':1,'Ravenous maw':1,'Shovelling claws':1}},
    {unit:'Tyrannofex',points:180,weapons:{'Acid spray':1,'Stinger salvoes':1,'Powerful limbs':1}},
    {unit:'Carnifexes',points:90,weapons:{'Carnifex scything talons':1,'Carnifex extra scything talons':1,'Chitinous claws and teeth':1}},
    {unit:'Exocrine',points:135,weapons:{'Bio-plasmic cannon':1,'Powerful limbs':1}},
    {unit:'Exocrine',points:135,weapons:{'Bio-plasmic cannon':1,'Powerful limbs':1}},
  ],
  [
    {unit:'Lord Exultant',points:95,weapons:{'Bolt Pistol':1,'Plasma pistol – Standard':1,'Plasma pistol – Supercharge':1,'Phoenix power spear':1,'Close combat weapon':1}},
    {unit:'Lucius the Eternal',points:130,warlord:true,extra:['Fights First'],weapons:{'Blade of the Laer':1,'Lash of Torment':1}},
    {unit:'Maulerfiend',points:120,weapons:{'Maulerfiend fists':1,'Lasher tendrils':1}},
    ...[300,350].map(points=>({unit:'Defiler',points,weapons:{'Hades battle cannon':1,'Excruciator cannon':2,
      'Heavy missile launcher – Frag':1,'Heavy missile launcher – Krak':1,'Heavy baleflamer':1,
      'Shearing Claws – Sweep':1,'Shearing Claws – Strike':1}})),
  ],
];

export const realDetachments=['Talons of the Norn Queen','Elegant Brutes'];

export function realArmies(): Roster[] {
  const path=join('data','gdc-11th');
  const version=JSON.parse(readFileSync(join(path,'manifest.json'),'utf8')).commit as string;
  return ['tyranids','emperors_children'].map((faction,index)=>{
    const file=JSON.parse(readFileSync(join(path,version,faction+'.json'),'utf8')) as {datasheets:Sheet[]};
    const units=selections[index].map(choice=>{
      const sheet=file.datasheets.find(s=>s.name.en===choice.unit)!;
      const numbers=sheet.baseSize.en.match(/\d+/g)!.map(Number);
      const [stats]=sheet.stats;
      const keywords=[...sheet.keywords.map(k=>k.en),...choice.extra??[],...choice.warlord?['Warlord']:[]];
      const rules=[...sheet.abilities.core??[],...sheet.abilities.faction??[],...sheet.abilities.other??[]].map(k=>k.name.en);
      const catalogue=[...sheet.rangedWeapons.flatMap(x=>x.profiles).map(x=>({x,melee:false})),
        ...sheet.meleeWeapons.flatMap(x=>x.profiles).map(x=>({x,melee:true}))];
      const weapons=Object.entries(choice.weapons).map(([name,count])=>{
        const record=catalogue.find(w=>w.x.name.en===name);
        if(!record)throw new Error('Missing GDC weapon: '+choice.unit+' '+name);
        const {x,melee}=record;
        return {name,count,range:melee?null:n(x.range),attacks:characteristic(x.attacks),
          hit:n(x.skill)||null,strength:n(x.strength),ap:n(x.ap),damage:characteristic(x.damage),keywords:x.keywords};
      });
      return {name:choice.unit,points:choice.points,models:[{name:choice.unit,count:1,movement:n(stats.m),toughness:n(stats.t),
        save:n(stats.sv),wounds:n(stats.w),leadership:n(stats.ld),oc:n(stats.oc),invulnerable:sheet.abilities.invul?n(sheet.abilities.invul.value):undefined,
        footprint:numbers.length===1?{shape:'round',diameter:numbers[0]}:{shape:'oval',width:numbers[1],length:numbers[0]},keywords,rules,weapons}]};
    });
    const parsed=roster.parse(units);
    if(parsed.reduce((sum,u)=>sum+u.points!,0)>1000)throw new Error('Incursion cap violated: '+faction);
    return parsed;
  });
}
