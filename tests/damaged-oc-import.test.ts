import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const entries=[
 ['Monolith','Necrons',7,4,{shape:'hull',w:185,h:190}],
 ['Obelisk','Necrons',8,4,{shape:'hull',w:155,h:160}],
 ['Seraptek Heavy Construct','Necrons',9,5,{shape:'hull',w:227,h:296}],
 ['Tesseract Vault','Necrons',8,4,{shape:'hull',w:210,h:225}],
 ['Armiger Warglaive','Imperial Knights',5,3,{shape:'round',w:100,h:100}],
 ['Stormsurge','T’au Empire',5,3,{shape:'oval',w:109,h:170}],
 ['Canis Rex','Imperial Knights',9,5,{shape:'oval',w:109,h:170}],
 ['Baneblade','Astra Militarum',8,4,{shape:'hull',w:145,h:240}]
] as const;
test('GDC damaged OC descriptions accept its, this model’s and the source typo this models, without duplicate penalties',async()=>{
 for(const [name,faction,threshold,minus,base] of entries){
  const [preview]=await prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:{0:{name,number:1,weapons:[],base}}}}}});
  const [registered]=await enrichRegisteredRoster([preview]);
  for(const source of [preview,registered]){
   const rules=source.models[0].rules??[];
   assert.equal(rules.filter(rule=>rule==='Damaged '+threshold+' OC -'+minus).length,1,name+' '+JSON.stringify(rules));
   if(name!=='Tesseract Vault')assert.ok(rules.includes('Damaged '+threshold),name);
   else assert.ok(!rules.includes('Damaged '+threshold),'Vault has no Hit penalty in damaged text');
  }
 }
});
