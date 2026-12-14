import assert from 'node:assert/strict';
import {test} from 'node:test';
import {importListhammerList} from '../apps/server/listhammer.ts';
import {applyAction} from '../apps/server/match.ts';
import {automaticWeaponAbilities,boardModelProfile,initial} from '@techlab/protocol';
const squad=`Kroot Farstalkers (75 Points)
• 1x Kroot Kill-broker
• 1x Kroot pistol
1x Ritual blade
1x T’au-tech rifle
• 9x Kroot Farstalker
• 9x Close combat weapon
1x Dvorgite skinner
8x Farstalker firearm
9x Kroot pistol
1x Pech’ra
• 2x Kroot Hound
• 2x Ripping fangs`;
const plain=squad.replace('1x Dvorgite skinner\n8x Farstalker firearm','9x Farstalker firearm').replace('1x Pech’ra\n','');
function payload(text:string){ return {
 row:{listUid:0,faction:1,disposition:2,detachment:3,listText:4,eventUid:5,startDate:6},
 data:['synthetic-foo',"T'au Empire",'Take and Hold','Kroot Hunting Pack','Kroot import\n\nOTHER DATASHEETS\n\n'+text,'synthetic-event','2026-10-24']
};}
test('aggregate Farstalkers import with correct profiles and unit-wide Pech’ra only while its equipped model lives',async()=>{
 const {action}=await importListhammerList(payload(squad+'\n\n'+plain),1);
 const a=action.roster[0];
 assert.equal(a.models.reduce((n,m)=>n+m.count,0),12);
 assert.equal(a.models[0].name,'Kroot Kill-broker');
 assert.deepEqual(a.models[0].footprint,{shape:'round',diameter:32});
 assert.equal(a.models[0].movement,7);
 assert.ok(a.models.slice(1).every(m=>m.footprint?.shape==='round'&&m.footprint.diameter===28.5));
 const hounds=a.models.at(-1)!;
 assert.equal(hounds.oc,0); assert.equal(hounds.movement,12);
 const birdIdx=a.models.findIndex(m=>m.unresolvedWeapons?.some(w=>w.includes('Pech')));
 assert.ok(birdIdx>0);
 assert.equal(a.models[birdIdx].count,1);
 assert.ok(a.models[birdIdx].weapons?.some(w=>w.name==='Farstalker firearm'));
 assert.ok(!a.models[birdIdx].weapons?.some(w=>w.name==='Dvorgite skinner'));
 const state=applyAction(initial,[],1,action).state;
 const leader=state.models!.find(m=>m.id==='1-0-0-0')!, other=state.models!.find(m=>m.id==='1-1-0-0')!;
 const hasIgnore=(s:typeof state,m:typeof leader,ranged:boolean)=>boardModelProfile(s,m)?.weapons?.filter(w=>(w.range!==null)===ranged)
    .some(w=>automaticWeaponAbilities(w)?.ignoresCover)??false;
 assert.equal(hasIgnore(state,leader,true),true);
 assert.equal(hasIgnore(state,leader,false),false);
 assert.equal(hasIgnore(state,other,true),false);
 const without={...state,models:state.models!.map(m=>m.id===`1-0-${birdIdx}-0`?{...m,wounds:0}:m)};
 assert.equal(hasIgnore(without,leader,true),false);
});
test('does not guess the composition if aggregate Farstalker equipment overcounts its gunners',async()=>{
 await assert.rejects(()=>importListhammerList(payload(squad.replace('8x Farstalker firearm','7x Farstalker firearm')),1),
  /mixed equipment that needs individual assignment/);
});
