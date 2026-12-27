import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,gscDetachmentBearer} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const det='Biosanctic Broodsurge',gsc='Genestealer Cults',rules=['Predatory Instincts','Biomorph Adaptation','Mutagenic Regeneration','Alien Majesty'];
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const entry=async(name:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}})))[0];
test('Biosanctic normal enhancements validate source, restricted bearer, detachment and duplicate',async()=>{
 const ab=await entry('Abominant',row('Abominant',1,'Power sledgehammer')),bp=await entry('Biophagus',row('Biophagus',1,'Chemical vials','Autopistol','Injector goad')),pat=await entry('Patriarch',row('Patriarch',1,'Patriarch’s claws')),prim=await entry('Primus',row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw')),host=await entry('Aberrants',row('Aberrant Hypermorph',1,'Aberrant weapons'),row('Aberrant',4,'Aberrant weapons'));
 const load=(roster:typeof ab[],d=det)=>applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[d],roster}).state;
 for(const rule of rules){
  const valid=[ab,pat,...(rule===rules[1]?[]:[bp])];
  for(const u of valid){const s=load([{...u,enhancements:[rule]}]);assert.equal(gscDetachmentBearer(s,s.models![0],det,rule,['ABOMINANT','BIOPHAGUS','PATRIARCH']),true);}
  for(const u of [host,prim,...(rule===rules[1]?[bp]:[])])assert.throws(()=>load([{...u,enhancements:[rule]}]),/улучшение/);
 }
 assert.throws(()=>load([{...ab,enhancements:[rules[0]]}],'Host of Ascension'),/Biosanctic/);
 assert.throws(()=>load([{...ab,enhancements:[rules[0]]},{...bp,enhancements:[rules[0]]}]),/одно/);
 assert.throws(()=>load([{...ab,enhancements:[rules[0],rules[2]]}]),/одно/);
 const s=load([host,{...ab,attachedTo:0,enhancements:[rules[0]]}]);
 assert.equal(gscDetachmentBearer(s,s.models!.find(x=>x.name==='Abominant')!,det,rules[0],['ABOMINANT','BIOPHAGUS','PATRIARCH']),true);
 assert.equal(gscDetachmentBearer(s,s.models!.find(x=>x.name!=='Abominant')!,det,rules[0],['ABOMINANT','BIOPHAGUS','PATRIARCH']),false);
});
