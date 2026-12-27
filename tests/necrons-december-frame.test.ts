import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const cases=[
 ['Annihilation Barge',100],['Catacomb Command Barge',120],['Monolith',420],['Obelisk',280],['Tesseract Vault',465]
] as const;
const payload=(name:string,points:number,base?:any)=>({armyData:{unit:{name,points,factionKeywords:['Necrons'],models:{models:{0:{name,number:1,...(base?{base}:{})}}}}}});
test('December FRAME vehicles without a sourced frame require a measured outline, preserve explicit dimensions',async()=>{
 for(const [name,points] of cases){
  for(const base of [undefined,{shape:'round',w:60,h:60},{shape:'oval',w:92,h:120}]) {
   const [u]=await prepareRoster(payload(name,points,base));
   assert.equal(u.models[0].footprint,null,name);assert.equal(u.models[0].footprintHint,'hull',name);
   await assert.rejects(enrichRegisteredRoster([u]),/FRAME/);
  }
  const [u]=await prepareRoster(payload(name,points,{shape:'hull',w:200,h:210}));
  assert.deepEqual(u.models[0].footprint,{shape:'hull',width:200,length:210});assert.equal(u.models[0].footprintHint,undefined);
  const [registered]=await enrichRegisteredRoster([u]);assert.deepEqual(registered.models[0].footprint,u.models[0].footprint);
 }
});
test('Known FRAME outlines retain attributed fallback instead of a bogus exported stand',async()=>{
 for(const [name,points,width,length] of [['Convergence of Dominion',60,54,77],['Seraptek Heavy Construct',540,227,296],['Triarch Stalker',110,94,118]] as const){
  for(const base of [undefined,{shape:'round',w:60,h:60}]){
   const [u]=await prepareRoster(payload(name,points,base));const p=u.models[0];
   assert.deepEqual(p.footprint,{shape:'hull',width,length},name);assert.match(p.footprintSource??'',/40kdc-data/);
   const [r]=await enrichRegisteredRoster([u]);assert.deepEqual(r.models[0].footprint,p.footprint);
   const [stale]=await enrichRegisteredRoster([{...u,models:[{...p,footprint:{shape:'round',diameter:60},footprintSource:undefined}]}]);
   assert.deepEqual(stale.models[0].footprint,p.footprint);assert.equal(stale.models[0].footprintSource,p.footprintSource);
  }
  const [custom]=await prepareRoster(payload(name,points,{shape:'hull',w:width+1,h:length+1}));
  assert.equal(custom.models[0].footprintSource,undefined);
  assert.deepEqual(custom.models[0].footprint,{shape:'hull',width:width+1,length:length+1});
 }
});
