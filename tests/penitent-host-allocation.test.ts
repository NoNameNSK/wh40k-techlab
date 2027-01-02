import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, type Roster, type Seat } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';

const faction='Adepta Sororitas', det='Penitent Host';
const source=(name:string,keywords:string[],enhancement:string):Roster[number]=>({
 name,enhancements:[enhancement],models:[{name,count:1,wounds:3,movement:6,oc:1,save:3,toughness:3,leadership:7,
  footprint:{shape:'round',diameter:32},keywords:[faction,...keywords]}]
});
const allocate=(owner:Seat,unit:Roster[number],detachment=det)=>applyAction(initial,[],owner,{type:'setRoster',roster:[unit],armyFaction:faction,detachments:[detachment]}).state;
test('Penitent Host purchases validate source model eligibility and detachment on either seat',()=>{
 const cases=[
  ['Catechism of Divine Penitence',['CHARACTER','CANONESS'],['INFANTRY']],
  ['Refrain of Enduring Faith',['CHARACTER','PENITENT'],['CHARACTER','PALATINE']],
  ['Verse of Holy Piety',['CHARACTER','PENITENT'],['PENITENT']],
  ['Psalm of Righteous Judgement',['CHARACTER','PALATINE'],['INFANTRY']],
 ] as const;
 for(const owner of [1,2] as const)for(const [rule,valid,invalid] of cases){
  const candidate=source('Eligible',[...valid],rule);
  const s=allocate(owner,candidate);
  assert.deepEqual(s.rosterSources?.[owner]?.[0]?.enhancements??s.armies?.[owner]?.[0]?.enhancements,[rule]);
  assert.throws(()=>allocate(owner,source('Ineligible',[...invalid],rule)),new RegExp(rule));
  assert.throws(()=>allocate(owner,source('Epic',[...valid,'EPIC HERO'],rule)),new RegExp(rule));
  assert.throws(()=>allocate(owner,candidate,'Hallowed Martyrs'),/Penitent Host/);
  assert.throws(()=>applyAction(s,[],owner,{type:'setRosterDetachments',detachments:['Hallowed Martyrs']}),/Penitent Host/);
 }
});
