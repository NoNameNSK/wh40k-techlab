import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,gscDetachmentBearer,gscUnitEnhancement} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const det='Xenocult Masses',gsc='Genestealer Cults',rule='Inspired to Greatness';
const row=(name:string,count:number,...weapons:string[])=>({name,number:count,weapons:weapons.map(name=>({name,number:1}))});
const entry=async(name:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}})))[0];
test('Inspired to Greatness validates original named Character, detachment and uniqueness',async()=>{
 const [mag,prim,kel,aco]=await Promise.all([
 entry('Magus',row('Magus',1,'Autopistol','Force stave')),
 entry('Primus',row('Primus',1,'Scoped needle pistol','Cult bonesword','Toxin injector claw')),
 entry('Kelermorph',row('Kelermorph',1,'Liberator autostubs','Close combat weapon')),
 entry('Acolyte Hybrids with Autopistols',row('Acolyte Leader',1,'Autopistol','Cult claws and knife'),row('Acolyte Hybrid',4,'Autopistol','Cult claws and knife'))]);
 const load=(roster:typeof mag[],d=det)=>applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[d],roster}).state;
 for(const u of [mag,prim]){const s=load([{...u,enhancements:[rule]}]);assert.equal(gscDetachmentBearer(s,s.models![0],det,rule,['MAGUS','PRIMUS']),true);}
 for(const u of [kel,aco])assert.throws(()=>load([{...u,enhancements:[rule]}]),/улучшение/);
 assert.throws(()=>load([{...aco,enhancements:[rule]},{...prim,attachedTo:0}]),/улучшение/);
 assert.throws(()=>load([{...mag,enhancements:[rule]}],'Host of Ascension'),/Xenocult/);
 assert.throws(()=>load([{...mag,enhancements:[rule]},{...prim,enhancements:[rule]}]),/одно/);
 assert.throws(()=>load([{...mag,enhancements:[rule,rule]}]),/одно/);
 const s=load([aco,{...prim,attachedTo:0,enhancements:[rule]}]);const bearer=s.models!.find(m=>m.name==='Primus')!,body=s.models!.find(m=>m.name==='Acolyte Leader')!;
 assert.equal(gscDetachmentBearer(s,body,det,rule,['MAGUS','PRIMUS']),false);
 assert.equal(gscUnitEnhancement(s,body.id,det,rule,['MAGUS','PRIMUS']),true);
 bearer.wounds=0;
 assert.equal(gscUnitEnhancement(s,body.id,det,rule,['MAGUS','PRIMUS']),false);
});
