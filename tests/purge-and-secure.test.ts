import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { initial, missionPack, modelInObjectiveRange, mortalWoundTargets, watcherDamageOption, type Snapshot } from '@techlab/protocol';
import { prepareRoster } from '../apps/server/roster.ts';
import { applyAction } from '../apps/server/match.ts';
import { withRecordedMatchRandom } from '../apps/server/match-random.ts';
import { primaryScoringOption } from '../apps/server/mission-options.ts';
test('Purge and Secure attributes immediate, allocated and Watcher-resolved Explosives kills to the unit on the objective',async()=>{
 const card=async(name:string,faction:string,model:string,count:number,weapons:string[]) =>
  (await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:{0:{name:model,number:count,weapons:weapons.map(name=>({name,number:1}))}}}}}}))[0];
 const [red,lic,war,azrael]=await Promise.all([
  card('Reductus Saboteur','Genestealer Cults','Reductus Saboteur',1,['Remote explosives','Close combat weapon']),
  card('Lictor','Tyranids','Lictor',1,['Lictor claws and talons']),
  card('Tyranid Warriors with Melee Bio-weapons','Tyranids','Tyranid Warrior',3,['Tyranid Warrior claws and talons']),
  card('Azrael','Dark Angels','Azrael',1,["Lion’s Wrath",'The Sword of Secrets']),
 ]);
 const pack=missionPack.parse(JSON.parse(readFileSync(new URL('../data/armageddon-mission-pack-2026-27.json',import.meta.url),'utf8')));
 const p=(primary:string)=>({primary,mode:'fixed' as const,active:[],spent:[],earned:{},drawn:[],replaced:false,lastDraw:3});
 const layout={id:'test',name:'Board',terrain:[],objectives:[{name:'Центральная цель 1',marker:{x:24,y:13}}]};
 const form={reserves:[],deepStrike:[],passengers:[]};
 for(const mode of ['immediate','allocated','outside','partial','watcher decline','watcher save'] as const){
  const watcher=mode.startsWith('watcher'),multi=mode==='allocated'||mode==='partial'||mode==='outside';
  let base=applyAction(initial,[],1,{type:'setRoster',roster:[red],armyFaction:'Genestealer Cults',detachments:[]}).state;
  base=applyAction(base,[],2,{type:'setRoster',roster:[watcher?azrael:multi?war:lic],armyFaction:watcher?'Dark Angels':'Tyranids',detachments:[]}).state;
  const [source,...targets]=base.models!;
  source.position=mode==='outside'?{x:22,y:18}:{x:24,y:13};
  targets.forEach((m,i)=>{m.position=i<2?{x:30,y:17+i*2}:null;m.wounds=i<2?(mode==='partial'&&i===1?2:1):0;});
  const state:Snapshot={...base,round:1,active:1,firstPlayer:1,phase:2,phaseOpening:'1:1:2',layout,setup:{defender:1,sideWinner:1,ready:[1,2],formations:{1:form,2:form}},scores:{1:{cp:2,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},missions:{pack,queued:[],players:{1:p('Purge and Secure'),2:p('Reconnaissance Sweep')},dispositions:{1:'Take and Hold',2:'Reconnaissance'}}};
  assert.equal(modelInObjectiveRange(source,layout.objectives[0]),mode!=='outside');
  assert.ok(targets.filter(m=>m.position).every(m=>!modelInObjectiveRange(m,layout.objectives[0])));
  let res=withRecordedMatchRandom(mode==='partial'||watcher?[6,1,1,1,1,1]:[6,6,6,6,6,6],()=>applyAction(state,[],1,{type:'useExplosives',id:source.id,target:'2-0',option:'native',visible:true}).state,true);
  if(multi||watcher){assert.equal(res.primaryObjectiveKillTurn,undefined);assert.equal(res.floatingDeathDamage?.creditedUnit,'1-0');}
  let loops=0;
  while(res.floatingDeathDamage&&loops++<8){
    const w=watcherDamageOption(res);
    if(w){res=withRecordedMatchRandom([6],()=>applyAction(res,[],2,{type:'resolveWatcher',use:mode==='watcher save'}).state,true);continue;}
    const m=mortalWoundTargets(res,res.floatingDeathDamage.target,res.floatingDeathDamage.offboard)[0];
    assert.ok(m);res=applyAction(res,[],2,{type:'allocateFloatingDeath',id:m.id}).state;
  }
  const success=mode==='immediate'||mode==='allocated'||mode==='watcher decline';
  assert.equal(res.primaryObjectiveKillTurn,success?3:undefined,mode);
  assert.equal(res.floatingDeathDamage,undefined,mode);
  const forecast=primaryScoringOption({...res,phase:4},1,state);
  assert.equal(forecast?.value??0,success?3:0,mode);
 }
});
