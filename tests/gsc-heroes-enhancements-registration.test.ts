import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,gscDetachmentBearer,gscUnitEnhancement,boardModelProfile} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const det='Heroes of the Uprising',gsc='Genestealer Cults',mun='Contraband Munitions',tox='Gene-tailored Toxins';
const row=(name:string,count:number,...weapons:string[])=>({name,number:count,weapons:weapons.map(name=>({name,number:1}))});
const entry=async(name:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}})))[0];
test('Heroes of the Uprising ordinary enhancements validate original named Character, detachment and uniqueness',async()=>{
 const [kel,red,loc,san,prim,aco]=await Promise.all([
 entry('Kelermorph',row('Kelermorph',1,'Liberator autostubs','Close combat weapon')),
 entry('Reductus Saboteur',row('Reductus Saboteur',1,'Autopistol','Remote explosives','Demolition charges','Close combat weapon')),
 entry('Locus',row('Locus',1,'Locus blades')),
 entry('Sanctus',row('Sanctus',1,'Sanctus bio-dagger')),
 entry('Primus',row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw')),
 entry('Acolyte Hybrids with Autopistols',row('Acolyte Leader',1,'Autopistol','Cult claws and knife'),row('Acolyte Hybrid',4,'Autopistol','Cult claws and knife'))
 ]);
 const load=(roster:typeof kel[],d=det)=>applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[d],roster}).state;
 for(const [rule,good,bad,keywords] of [[mun,[kel,red],[loc,san,prim,aco],['KELERMORPH','REDUCTUS SABOTEUR']],[tox,[loc,san],[kel,red,prim,aco],['LOCUS','SANCTUS']]] as const){
  for(const u of good){const s=load([{...u,enhancements:[rule]}]);assert.equal(gscDetachmentBearer(s,s.models![0],det,rule,[...keywords]),true);}
  for(const u of bad)assert.throws(()=>load([{...u,enhancements:[rule]}]),/улучшение/);
  assert.throws(()=>load([{...good[0],enhancements:[rule]}],'Host of Ascension'),/Heroes/);
  assert.throws(()=>load([{...good[0],enhancements:[rule]},{...good[1],enhancements:[rule]}]),/одно/);
 }
 assert.throws(()=>load([{...loc,enhancements:[tox,mun]}]),/одно/);
 const s=load([aco,{...prim,attachedTo:0},{...loc,attachedTo:0,enhancements:[tox]}]);
 const locModel=s.models!.find(m=>m.name==='Locus')!,other=s.models!.find(m=>m.name==='Primus')!;
 assert.equal(gscDetachmentBearer(s,locModel,det,tox,['LOCUS','SANCTUS']),true);
 assert.equal(gscDetachmentBearer(s,other,det,tox,['LOCUS','SANCTUS']),false);
 assert.equal(boardModelProfile(s,locModel)!.weapons!.find(w=>w.name==='Locus blades')!.damage,3);
 assert.equal(boardModelProfile(s,other)!.weapons!.find(w=>w.name==='Cult bonesword')!.damage,1);
 const k=load([{...kel,enhancements:[mun]}]),km=k.models![0];
 assert.equal(boardModelProfile(k,km)!.weapons!.find(w=>w.name==='Liberator autostubs')!.strength,8);
 assert.equal(boardModelProfile(k,km)!.weapons!.find(w=>w.name==='Close combat weapon')!.strength,3);
 km.wounds=0;assert.equal(gscUnitEnhancement(k,km.id,det,mun,['KELERMORPH','REDUCTUS SABOTEUR']),false);
});
