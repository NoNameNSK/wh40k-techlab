import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';
import {attachmentAllowed} from '../apps/web/imported-leaders.ts';
const faction='Death Guard',detachments=['Paragons of Putrescence','Shamblerot Vectorium'];
const source=JSON.parse(readFileSync(new URL('./fixtures/practice-dg-distinct-leaders-real.json',import.meta.url),'utf8'));
const prepared=prepareRoster(source);
function register(roster:P.Roster,seat:P.Seat=1){return applyAction(P.initial,[],seat,{type:'setRoster',roster,armyFaction:faction,detachments,dispositions:['Priority Assets']}).state;}
const total=(roster:P.Roster)=>roster.reduce((n,u)=>n+(u.points??0),0);
const physical=(roster:P.Roster)=>roster.reduce((n,u)=>n+u.models.reduce((m,x)=>m+x.count,0),0);
const model=(name:string,number:number,weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
async function card(name:string,models:ReturnType<typeof model>[]){return (await prepareRoster({armyData:{x:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];}
const marine=()=>card('Plague Marines',[model('Plague Champion',1,['Boltgun','Plague knives']),model('Plague Marine',4,['Boltgun','Plague knives'])]);
const lord=()=>card('Lord of Poxes',[model('Lord of Poxes',1,['Plasma pistol','Great plague blade'])]);
const caster=()=>card('Malignant Plaguecaster',[model('Malignant Plaguecaster',1,['Bolt pistol','Plague Wind','Corrupted staff'])]);
const group=(host:P.Roster[number],...leaders:P.Roster):P.Roster=>[{...host,attachedTo:undefined},...leaders.map(x=>({...x,attachedTo:0}))];
test('exact cached 2000-point DG roster keeps Noxious and Typhus with twenty Poxwalkers, both order/seat orientations',async()=>{
 const roster=await prepared;const original=structuredClone(roster);const [noxious,typhus,host]=roster;
 assert.equal(total(roster),2000);assert.equal(noxious.attachedTo,2);assert.equal(typhus.attachedTo,2);assert.equal(host.name,'Poxwalkers');
 for(const seat of [1,2] as const)for(const order of [[noxious,typhus],[typhus,noxious]]){
  const input=[...order,...roster.slice(2)];const state=register(input,seat),army=state.armies![seat]!;
  assert.deepEqual(state.rosterSources?.[seat],input);assert.equal(total(army),2000);assert.equal(physical(army),physical(roster));
  const attached=army.find(x=>x.name==='Poxwalkers'&&x.models.some(m=>m.sourceUnit==='Typhus'))!;assert.ok(attached);assert.equal(attached.points,325);
  assert.equal(attached.models.reduce((sum,m)=>sum+m.count,0),22);assert.deepEqual(attached.enhancements,['Rejuvenating Swarm']);
  for(const leader of [noxious,typhus]){
   const copied=attached.models.find(m=>m.sourceUnit===leader.name)!;assert.ok(copied);assert.equal(copied.count,1);assert.deepEqual(copied.weapons,leader.models[0].weapons);assert.deepEqual(copied.wounds,leader.models[0].wounds);
  }
  assert.equal(army.length,roster.length-2);
  assert.ok(attachmentAllowed(input,0,2));assert.ok(attachmentAllowed(input,1,2));
 }
 assert.deepEqual(roster,original);
});
test('Noxious can join the two published hosts with one catalogue-valid distinct companion, either order',async()=>{
 const [noxious,typhus,pox]=await prepared;const [marines,plagueLord,plagueCaster]=await Promise.all([marine(),lord(),caster()]);
 for(const [host,partner] of [[pox,typhus],[pox,plagueCaster],[marines,plagueLord],[marines,plagueCaster]]){
  for(const ordered of [[noxious,partner],[partner,noxious]]){
   const roster=group(host,...ordered);assert.equal(P.rosterAttachmentIssue(ordered[0],host,[ordered[1]]),undefined);
   const state=register(roster);assert.equal(state.armies?.[1]?.length,1);assert.deepEqual(state.armies?.[1]?.[0].models.filter(m=>m.sourceUnit).map(m=>m.sourceUnit).sort(),ordered.map(x=>x.name).sort());
  }
 }
});
test('exact distinct-Leader exception preserves third/duplicate, other pair, host, faction, identity, target and enhancement restrictions',async()=>{
 const [noxious,typhus,pox]=await prepared;const [marines,plagueLord,plagueCaster]=await Promise.all([marine(),lord(),caster()]);
 const noEnhancement={...noxious,enhancements:[]};
 const cases:[P.Roster[number],P.Roster][]=[
  [pox,[noEnhancement,noEnhancement]],[pox,[noxious,typhus,plagueCaster]],[pox,[typhus,plagueCaster]],
  [marines,[plagueLord,plagueCaster]],[marines,[noxious,typhus]],[marines,[noxious,plagueLord,plagueCaster]],
  [{...pox,name:'Alien host'},[noxious,typhus]],
  [{...pox,models:pox.models.map(m=>({...m,keywords:m.keywords.filter(k=>!P.hasKeyword([k],faction))}))},[noxious,typhus]],
  [pox,[{...noxious,models:noxious.models.map(m=>({...m,name:'Spoof'}))},typhus]],
  [pox,[{...noxious,models:noxious.models.map(m=>({...m,keywords:m.keywords.filter(k=>!P.hasKeyword([k],faction))}))},typhus]],
  [pox,[{...noxious,attachmentTargets:undefined},typhus]],
  [pox,[{...noxious,attachmentTargets:{datasheets:[],allKeywords:['POXWALKERS']}},typhus]],
  [pox,[noxious,{...plagueLord,attachmentTargets:{datasheets:['POXWALKERS'],allKeywords:[]}}]],
  [pox,[{...noxious,models:noxious.models.map(m=>({...m,count:2}))},typhus]],
  [pox,[{...noxious,models:noxious.models.map(m=>({...m,sourceUnit:'Noxious Blightbringer'}))},typhus]],
  [pox,[noxious,{...plagueCaster,enhancements:['Witherbone Pipes']}]],
 ];
 for(const [host,leaders] of cases){
  // Test both permutations of any pair. For three leaders, the second may
  // be legal but the final third may not; registration must remain atomic.
  for(const ordered of [leaders,[...leaders].reverse()]){
   const joined:P.Roster=[];let issue:string|undefined;
   for(const leader of ordered){issue=P.rosterAttachmentIssue(leader,host,joined);if(issue)break;joined.push(leader);}
   assert.ok(issue,`${host.name} / ${ordered.map(x=>x.name).join(',')}`);
   assert.throws(()=>register(group(host,...ordered)),`${host.name} / ${ordered.map(x=>x.name).join(',')}`);
  }
 }
 // Support is independent: no extra same-role Support permitted.
 const support=(entry:P.Roster[number])=>({...entry,models:entry.models.map(m=>({...m,rules:(m.rules??[]).filter(x=>x!=='Leader').concat('Support')}))});
 assert.match(P.rosterAttachmentIssue(support(plagueCaster),pox,[support(noxious)])!,/не больше одного Support/);
});

test('exhaustive published Death Guard host pair matrix: six Plague Marine exceptions, only Noxious for Poxwalkers',async()=>{
 const [noxious,typhus,pox]=await prepared;
 const [marines,plagueLord,plagueCaster,biologus,foul,icon,surgeon,tallyman]=await Promise.all([
  marine(),lord(),caster(),card('Biologus Putrifier',[model('Biologus Putrifier',1,['Hyper blight grenades','Injector pistol','Plague knives'])]),
  card('Foul Blightspawn',[model('Foul Blightspawn',1,['Plague sprayer','Close combat weapon'])]),
  card('Icon Bearer',[model('Icon Bearer',1,['Boltgun','Plague knife'])]),
  card('Plague Surgeon',[model('Plague Surgeon',1,['Bolt pistol','Balesword'])]),
  card('Tallyman',[model('Tallyman',1,['Plasma pistol','Close combat weapon'])]),
 ]);
 const noEnhancement={...noxious,enhancements:[]};
 const marineEligible=[noEnhancement,biologus,foul,icon,surgeon,tallyman,plagueLord,plagueCaster];
 const poxEligible=[noEnhancement,plagueCaster,typhus];
 for(const [host,eligible,exceptions] of [[marines,marineEligible,new Set(marineEligible.slice(0,6).map(x=>x.name))],
   [pox,poxEligible,new Set([noxious.name])]] as const){
  const names=new Set(eligible.map(x=>P.normalizeKeyword(x.name)));
  assert.equal(names.size,eligible.length);
  for(const a of eligible)for(const b of eligible){
   assert.ok(a.attachmentTargets?.datasheets.some(x=>P.normalizeKeyword(x)===P.normalizeKeyword(host.name)));
   assert.ok(P.hasModelRule(a.models[0],'Leader')&&!P.hasModelRule(a.models[0],'Support'));
   const allowed=a.name!==b.name&&(exceptions.has(a.name)||exceptions.has(b.name));
   assert.equal(!P.rosterAttachmentIssue(a,host,[b]),allowed,`${host.name}: ${a.name} + ${b.name}`);
   // Source fixtures use no uncertain attachment recommendation; the input
   // explicitly gives both links and registrar validates each actual seat.
   const roster=group(host,a,b);
   // UI explicit join into existing first Leader must use the same rule.
   const manual=[roster[0],roster[1],{...roster[2],attachedTo:undefined}];
   assert.equal(attachmentAllowed(manual,2,0),allowed);
   for(const seat of [1,2] as const){
    if(!allowed){assert.throws(()=>register(roster,seat));continue;}
    const state=register(roster,seat);assert.equal(state.armies?.[seat]?.length,1);
    assert.deepEqual(state.armies?.[seat]?.[0].models.filter(m=>m.sourceUnit).map(m=>m.sourceUnit).sort(),[a.name,b.name].sort());
   }
  }
 }
 for(const leader of [biologus,foul,icon,surgeon,tallyman,plagueLord]){
  assert.ok(P.rosterAttachmentIssue(leader,pox,[noxious]));
  // Even a fabricated Poxwalkers target cannot grant a Plague Marine-only exception.
  const spoof={...leader,attachmentTargets:{datasheets:['Poxwalkers'],allKeywords:[]}};
  assert.ok(P.rosterAttachmentIssue(spoof,pox,[noxious]));assert.ok(P.rosterAttachmentIssue(noxious,pox,[spoof]));
 }
});
