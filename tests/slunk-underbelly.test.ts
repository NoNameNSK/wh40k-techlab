import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initial, snapshot, touchesZone, fitsZone, rosterStratagemTargets, rosterStratagemActive, boardModelProfile, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster } from '../apps/server/roster.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';

test('Slunk from the Underbelly uses intersecting bases and supports external target declarations',async()=>{
 const card=async(name:string,faction:string,model:string,count:number,weapons:string[]) =>
  (await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{0:{name:model,number:count,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
 const [neo,sen]=await Promise.all([
  card('Neophyte Hybrids','Genestealer Cults','Neophyte Hybrid',10,['Hybrid firearm','Autopistol','Close combat weapon']),
  card('Armoured Sentinels','Astra Militarum','Armoured Sentinel',1,['Heavy flamer','Close combat weapon'])
 ]);
 const rule='Slunk from the Underbelly';
 const area=[{x:24,y:14},{x:32,y:14},{x:32,y:24},{x:24,y:24}];
 for(const mode of ['partial','tangent','outside','external','external late'] as const){
  let state=applyAction(initial,[],1,{type:'setRoster',roster:[neo],armyFaction:'Genestealer Cults',detachments:['Xenocult Masses']}).state;
  state=applyAction(state,[],2,{type:'setRoster',roster:[sen],armyFaction:'Astra Militarum',detachments:[]}).state;
  const [target,member,...others]=state.models!;const source=others.find(m=>m.owner===2)!;
  target.position={x:mode==='partial'?23.9:mode==='tangent'?24-target.width/50.8:mode==='outside'?24-target.width/50.8-0.05:26,y:18};
  member.position={x:mode.startsWith('external')?27.4:25.1,y:18};
  for(const m of others)if(m!==source){m.position=null;m.wounds=0;}
  source.position={x:16,y:18};for(const m of state.models!)m.angle=0;
  const form={reserves:[],deepStrike:[],passengers:[]};
  state={...state,round:2,active:2,firstPlayer:2,phase:2,phaseOpening:'2:2:2',scores:{1:{cp:2,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},
    setup:{defender:1,sideWinner:2,ready:[1,2],formations:{1:form,2:form}},layout:{id:'test',name:'Board',terrain:[],terrainAreas:[area],objectives:[]}};
  const pay={type:'useRosterStratagem' as const,rule,units:['1-0']};
  const wp=boardModelProfile(state,source)!.weapons!.findIndex(w=>w.name==='Heavy flamer');assert.ok(wp>=0);
  assert.equal(rosterStratagemTargets(state,1,rule).length,0);
  if(mode==='partial'||mode==='tangent'){assert.equal(touchesZone(target,target.position!,0,area),true);assert.equal(fitsZone(target,target.position!,0,area),false);}
  const declared=mode.startsWith('external')?applyAction(state,[],2,{type:'declareManualAttack',id:source.id,targets:['1-0']}).state:
    applyAction(state,[],2,{type:'proposeShot',attacker:source.id,target:target.id,weapon:wp,weaponCount:1}).state;
  if(mode==='outside'){assert.equal(touchesZone(target,target.position!,0,area),false);assert.throws(()=>applyAction(declared,[],1,pay),/Slunk from the Underbelly/);continue;}
  if(mode==='external late'){const pending=applyAction(declared,[],2,{type:'proposeManualShooting',attacker:source.id,targets:[{unit:'1-0',hit:false}],remaining:[]}).state;assert.throws(()=>applyAction(pending,[],1,pay),/Slunk from the Underbelly/);continue;}
  assert.equal(rosterStratagemTargets(declared,1,rule).length,1);
  const paid=snapshot.parse(applyAction(declared,[],1,pay).state);
  assert.equal(paid.scores?.[1]?.cp,1);
  assert.equal(rosterStratagemActive(paid,rule,'1-0'),true);
  assert.throws(()=>applyAction(paid,[],1,pay),/Slunk from the Underbelly/);
  if(mode==='external'){assert.equal(rosterStratagemActive({...paid,round:3,active:1,phase:2},rule,'1-0'),true);continue;}
  const hit=withRecordedMatchRandom([1,6,5],()=>applyAction(paid,[],1,{type:'approve'}).state,true);
  assert.equal(hit.lastShot?.dicePools?.[0].saves?.[0].ap,0);
  assert.equal(hit.lastShot?.dicePools?.[0].saves?.[0].saved,true);
 }
});
