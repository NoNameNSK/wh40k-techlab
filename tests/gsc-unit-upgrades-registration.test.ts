import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,boardModelProfile,gscBodyguardUpgradeActive,increasedDetectionRange} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const gsc='Genestealer Cults',neo='Neophyte Hybrids',pure='Purestrain Genestealers',disguise='Devious Disguises (Upgrade)',mark='Mark of the Star Children (Upgrade)';
const row=(name:string,count:number,...weapons:string[])=>({name,number:count,weapons:weapons.map(name=>({name,number:1}))});
const entry=async(name:string,...models:ReturnType<typeof row>[]) => (await enrichRegisteredRoster(await prepareRoster({armyData:{unit:{name,factionKeywords:[gsc],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}})))[0];
test('GSC unit upgrades validate original non-Character bodyguards, detachment and three-copy maximum',async()=>{
 const [n,p,mag,pat,aco]=await Promise.all([
 entry(neo,row('Neophyte Leader',1,'Autopistol','Hybrid firearm','Close combat weapon'),row('Neophyte Hybrid',9,'Autopistol','Hybrid firearm','Close combat weapon')),
 entry(pure,row('Purestrain Genestealer',5,'Cult claws and talons')),
 entry('Magus',row('Magus',1,'Autopistol','Force stave')),
 entry('Patriarch',row('Patriarch',1,'Patriarch’s claws')),
 entry('Acolyte Hybrids with Autopistols',row('Acolyte Leader',1,'Autopistol','Cult claws and knife'),row('Acolyte Hybrid',4,'Autopistol','Cult claws and knife'))]);
 for(const [unit,leader,rule,det] of [[n,mag,disguise,'Xenocult Masses'],[p,pat,mark,'Purestrain Broodswarm']] as const){
  const load=(roster:typeof n[],d=det)=>applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[d],roster}).state;
  const enhanced={...unit,enhancements:[rule]};
  for(const count of [1,2,3]) assert.doesNotThrow(()=>load(Array.from({length:count},()=>structuredClone(enhanced))));
  assert.throws(()=>load(Array.from({length:4},()=>structuredClone(enhanced))),/три/);
  assert.throws(()=>load([{...aco,enhancements:[rule]}]),/улучшение/);
  assert.throws(()=>load([{...leader,enhancements:[rule]}]),/улучшение/);
  assert.throws(()=>load([unit,{...leader,enhancements:[rule],attachedTo:0}]),/улучшение/);
  assert.throws(()=>load([enhanced],'Host of Ascension' as typeof det),/детачмент/);
  assert.throws(()=>load([{...unit,enhancements:[rule,rule]}]),/одно/);
  const s=load([enhanced,{...leader,attachedTo:0}]);const l=s.models!.find(x=>x.name===leader.name)!;
  const bodies=s.models!.filter(x=>x!==l);
  assert.equal(gscBodyguardUpgradeActive(s,l,rule),true);
  if(rule===disguise)assert.equal(increasedDetectionRange(s,2,l),-3);
  else assert.equal(boardModelProfile(s,l)!.toughness,6);
  bodies.forEach(m=>m.wounds=0);
  assert.equal(gscBodyguardUpgradeActive(s,l,rule),false);
  if(rule===disguise)assert.equal(increasedDetectionRange(s,2,l),0);
  else assert.equal(boardModelProfile(s,l)!.toughness,5);
  bodies[0].wounds=1;assert.equal(gscBodyguardUpgradeActive(s,l,rule),true);
  // Old saved, illegally purchased leader upgrade must not affect the host.
  s.rosterSources![1]![0].enhancements=undefined;s.rosterSources![1]![1].enhancements=[rule];
  assert.equal(gscBodyguardUpgradeActive(s,l,rule),false);
 }
});
test('Cult Ambush replacements preserve unit detection and stat upgrades without double application',async()=>{
 const n=await entry(neo,row('Neophyte Leader',1,'Autopistol','Hybrid firearm','Close combat weapon'),row('Neophyte Hybrid',9,'Autopistol','Hybrid firearm','Close combat weapon'));
 const p=await entry(pure,row('Purestrain Genestealer',5,'Cult claws and talons'));
 for(const [unit,rule,det] of [[n,disguise,'Xenocult Masses'],[p,mark,'Purestrain Broodswarm']] as const){
  let s=applyAction(initial,[],1,{type:'setRoster',armyFaction:gsc,detachments:[det],roster:[{...unit,enhancements:[rule]}]}).state;
  s={...s,round:2,firstPlayer:1,active:2,phase:2,layout:{id:'qa',name:'QA',terrain:[],objectives:[]},
    setup:{defender:1,sideWinner:1,ready:[1,2],formations:{1:{reserves:[],deepStrike:[],passengers:[]},2:{reserves:[],deepStrike:[],passengers:[]}}},
    cultAmbush:{points:{1:4},units:{},markers:{},offers:[]}};
  let key='1-0';
  for(let i=0;i<2;i++){
    for(const m of s.models!.filter(x=>x.id.startsWith(key+'-'))){m.wounds=0;m.position=null;}
    s.cultAmbush!.offers=[{owner:1,unit:key,cost:2}];
    const previous=new Set(Object.keys(s.cultAmbush!.units));
    s=applyAction(s,[],1,{type:'resolveCultAmbush',unit:key,use:true,marker:{x:20+i*4,y:20}}).state;
    key=Object.keys(s.cultAmbush!.units).find(k=>!previous.has(k))!;
    const body=s.models!.find(x=>x.id.startsWith(key+'-'))!;
    if(rule===disguise){
      assert.equal(increasedDetectionRange(s,2,body),-3);
      assert.equal(s.spawnedProfiles![body.id].rules!.filter(r=>r===rule).length,1);
    }else{
      const stats=boardModelProfile(s,body)!;
      assert.deepEqual([stats.toughness,stats.save,stats.weapons![0].strength],[5,4,7]);
    }
  }
 }
});
