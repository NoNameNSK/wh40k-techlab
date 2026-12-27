import assert from 'node:assert/strict';
import {test} from 'node:test';
import {equippedWeapon, roster, woundThreshold} from '@techlab/protocol';
import {weaponFromStats,prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const raw={name:'custom strength',count:1,range:12,attacks:2,hit:3,ap:0,damage:1,keywords:[]};
test('Core 02.04.01 explicit dash/null/marked absence canonicalizes to S1 and preserves marker',async()=>{
 for(const value of ['-','–','—','−',null]){
  const w=equippedWeapon.parse({...raw,strength:value});assert.equal(w.strength,1);assert.equal(w.noStrength,true);
  assert.deepEqual(equippedWeapon.parse(w),w);assert.equal(woundThreshold(w.strength,3),6);
 }
 const w=equippedWeapon.parse({...raw,noStrength:true});assert.equal(w.strength,1);assert.equal(w.noStrength,true);
 assert.equal(equippedWeapon.safeParse(raw).success,false);assert.equal(equippedWeapon.safeParse({...raw,strength:'abc'}).success,false);
 assert.equal(equippedWeapon.safeParse({...raw,strength:4,noStrength:true}).success,false);
 assert.deepEqual(equippedWeapon.parse({...raw,strength:4}),{...raw,strength:4});
 const imported=weaponFromStats({range:'12"',attacks:'2',skill:'3+',strength:'-',ap:'0',damage:'1',keywords:[]},raw.name,1);
 assert.equal(imported?.strength,1);assert.equal(imported?.noStrength,true);
 const fixed=weaponFromStats({range:'12"',attacks:'2',skill:'3+',strength:'4',s:null,ap:'0',damage:'1',keywords:[]},raw.name,1);
 assert.equal(fixed?.strength,4);assert.equal(fixed?.noStrength,undefined);
 const unit={name:'Test custom unit',models:[{name:'Test custom model',count:1,movement:6,wounds:1,oc:1,save:6,toughness:3,leadership:7,keywords:['INFANTRY'],footprint:{shape:'round',diameter:25},weapons:[{...raw,strength:'-'}]}]};
 const prepared=await prepareRoster([unit]);const registered=await enrichRegisteredRoster(prepared);
 assert.equal(registered[0].models[0].weapons?.[0].noStrength,true);assert.equal(registered[0].models[0].weapons?.[0].strength,1);assert.deepEqual(roster.parse(registered),registered);
});
