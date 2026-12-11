import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { test } from 'node:test';
import { initial, layout, missionPack, movementPhaseKey, snapshot, type Snapshot } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { candidates, missionTradeForecast, prioritizeFavorableTrades, strategicTrade, withoutTradeUnit, type Decision } from '../apps/server/ai-policy.ts';
import { awardMissionsAtTransition } from '../apps/server/mission-scoring.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';
import { activeTacticalPolicy, tacticalPolicySchema } from '../apps/server/ai-tactical-policy.ts';

const board=layout.parse({id:'trade',name:'trade',terrain:[],objectives:[{name:'Центральная цель',marker:{x:30,y:22}}]});
const pack=missionPack.parse({name:'test',dispositions:['A','B'],
  primary:{A:{A:'None',B:'None'},B:{A:'None',B:'None'}},
  scoring:{primaryMax:45,secondaryMax:45,secondaryPerRound:15},
  secondary:[{id:'cleanse',name:'Cleanse'},{id:'assassination',name:'Assassination'}]});
const model={name:'Unit',count:1,wounds:6,toughness:4,save:4,movement:7,oc:1,keywords:['INFANTRY'],
  footprint:{shape:'round' as const,diameter:32}};
const profile=(name:string,points:number,body:typeof model)=>({name,points,models:[{...body,name}]});
const policy=tacticalPolicySchema.parse(JSON.parse(readFileSync(new URL('../data/ai-aggression.json',import.meta.url),'utf8')));
const fixed=(cards:string[])=>({mode:'tactical' as const,active:cards,spent:[],earned:{},replaced:false,primary:'None'});

test('stopping a real assigned Cleanse is worth the unscored VP, but not once the same card paid',()=>{
  const a=applyAction(initial,[],1,{type:'setRoster',roster:[profile('Attacker',100,model)]}).state;
  const b=applyAction(a,[],2,{type:'setRoster',roster:[profile('Cleaner',40,model)]}).state;
  const state:Snapshot={...b,firstPlayer:1,active:2,round:5,phase:4,layout:board,
    models:b.models!.map(m=>({...m,position:{x:m.owner===2?30:18,y:22}})),unitActions:{'2-0':12},
    missions:{pack,queued:[],players:{1:fixed([]),2:{...fixed(['cleanse']),cleanse:{turn:12,actions:[{unit:'2-0',objective:0}]}}}}};
  const value=(s:Snapshot)=>missionTradeForecast({state:s,turnStart:state,actor:1,layouts:[board]})!(withoutTradeUnit(s,'2-0'));
  const effect=value(state);
  assert.deepEqual(effect,{vp:2,own:0,deniedVP:2,denied:['cleanse']});
  const awards=(s:Snapshot)=>awardMissionsAtTransition(structuredClone(s),'turn',[],state)
    .filter(x=>x.player===2&&x.category==='secondary').reduce((sum,x)=>sum+x.delta,0);
  assert.equal(awards(state)-awards(withoutTradeUnit(state,'2-0')),effect.deniedVP);
  const already=structuredClone(state);already.missions!.players![2]!.earned.cleanse=2;
  already.missions!.players![2]!.active=[];
  assert.equal(value(already).vp,0);
  assert.equal(value({...state,interruptedUnitActions:{'2-0':12}}).vp,0);
  const capped={...state,scores:{2:{primary:0,secondary:45,cp:0}}};
  assert.equal(value(capped).vp,0);
});

test('late Telemon is worth No Prisoners but cannot undo the opponent’s settled points',()=>{
  const f=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-late-telemon.json.gz',import.meta.url))).toString());
  const state=snapshot.parse(f.state), turnStart=snapshot.parse(f.turnStart);
  const effect=missionTradeForecast({state,turnStart,actor:1,layouts:[state.layout!]})!(withoutTradeUnit(state,f.target));
  assert.deepEqual(effect,{vp:2,own:2,deniedVP:0,denied:[]});
  assert.equal(state.scores?.[2]?.primary,45);
});

test('the attacker chooses a loss-making character kill while it still unlocks Assassination',()=>{
  const gun={...model,weapons:[{name:'Gun',range:24,attacks:7,hit:3,strength:8,ap:0,damage:2,count:1,keywords:[]}]};
  const a=applyAction(initial,[],1,{type:'setRoster',roster:[profile('Attacker',200,gun)]}).state;
  const b=applyAction(a,[],2,{type:'setRoster',roster:[profile('Officer',40,{...model,keywords:['INFANTRY','CHARACTER']}),
    profile('Body',120,model)]}).state;
  const positions:Record<string,number>={'1-0-0-0':18,'2-0-0-0':31,'2-1-0-0':32};
  const state:Snapshot={...b,firstPlayer:1,active:1,round:2,phase:2,layout:board,
    models:b.models!.map(m=>({...m,position:{x:positions[m.id],y:m.id==='2-1-0-0'?25:22}})),
    missions:{pack,queued:[],players:{1:fixed(['assassination']),2:fixed([])}}};
  const rank=(s:Snapshot)=>candidates({state:s,turnStart:state,actor:1,layouts:[board],profile:'territory',tacticalPolicy:policy});
  const attack=rank(state).find(d=>d.action.type==='proposeShot');
  assert.ok(attack?.action.type==='proposeShot'&&attack.action.target.startsWith('2-0'));
  assert.ok((attack.trade??0)>0 && (attack.missionSwing??0)>0);
  assert.ok((attack.trade??0) - 40*(attack.missionSwing??0) < 0);
  assert.doesNotThrow(()=>applyAction(state,[],1,attack.action,[board],pack));
  const paid={...state,missions:{...state.missions!,players:{1:fixed([]),2:fixed([])}}};
  const later=rank(paid).find(d=>d.action.type==='proposeShot');
  assert.ok(later?.action.type==='proposeShot'&&later.action.target.startsWith('2-1'));
  assert.equal(later.missionSwing,0);
});

test('the candidate cannot count its own mission action and its attack from the same unit',()=>{
  const mission:Decision={action:{type:'beginPlunder',unit:'1-0',area:0}};
  const shot:Decision={action:{type:'proposeShot',attacker:'1-0-0-0',weapon:0,target:'2-0-0-0'},
    trade:strategicTrade(-60,4),missionSwing:4};
  assert.deepEqual(prioritizeFavorableTrades([mission,shot]),[mission,shot]);
  const better={...shot,trade:strategicTrade(-30,7),missionSwing:7};
  assert.deepEqual(prioritizeFavorableTrades([mission,better]),[better,mission]);
});

test('a legal-position projection can deny the opponent’s upcoming command VP without assuming a kill',()=>{
  const a=applyAction(initial,[],1,{type:'setRoster',roster:[profile('Contester',60,{...model,oc:3})]}).state;
  const b=applyAction(a,[],2,{type:'setRoster',roster:[profile('Guard',100,model)]}).state;
  const state:Snapshot={...b,firstPlayer:1,active:1,round:2,phase:3,layout:board,
    models:b.models!.map(m=>({...m,position:{x:m.owner===1?24:30,y:22}})),
    missions:{pack,queued:[],players:{1:fixed([]),2:{...fixed([]),primary:'Immovable Object'}}}};
  const projected={...state,models:state.models!.map(m=>m.owner===1?{...m,position:{x:28,y:22}}:m)};
  const compare=missionTradeForecast({state,turnStart:state,actor:1,layouts:[board]})!;
  assert.deepEqual(compare(state),{vp:0,own:0,deniedVP:0,denied:[]});
  assert.deepEqual(compare(projected),{vp:3.75,own:0,deniedVP:3.75,denied:[]});
  const cap={...state,scores:{2:{primary:45,secondary:0,cp:0}}};
  assert.equal(missionTradeForecast({state:cap,turnStart:cap,actor:1,layouts:[board]})!({...projected,scores:cap.scores}).vp,0);
});

test('fight choice versus a live Cleanse and on the identical board without it',()=>{
 const blade={...model,oc:0,weapons:[{name:'Blade',range:null,attacks:12,hit:2,strength:10,ap:-3,damage:2,count:1,keywords:[]}]};
 const a=applyAction(initial,[],1,{type:'setRoster',roster:[profile('Attacker',200,blade)]}).state;
 const b=applyAction(a,[],2,{type:'setRoster',roster:[profile('Cleaner',40,model),profile('Body',105,{...model,oc:0})]}).state;
 const pos:Record<string,number>={'1-0-0-0':28.5,'2-0-0-0':30,'2-1-0-0':27};
 const opening:Snapshot={...b,firstPlayer:1,active:2,round:5,phase:4,layout:board,models:b.models!.map(m=>({...m,position:{x:pos[m.id],y:22}})),
   missions:{pack,queued:[],players:{1:fixed([]),2:fixed(['cleanse'])}}};
 const phase=movementPhaseKey(opening);
 const state={...opening,phaseOpening:phase,fightActivation:{unit:'1-0',phase},
   fightMovement:{phase,pileIn:{passes:[1,2] as (1|2)[],moved:[]},consolidate:{passes:[],moved:[]}}};
 const live={...state,unitActions:{'2-0':12},missions:{...state.missions!,players:{1:fixed([]),
   2:{...fixed(['cleanse']),cleanse:{turn:12,actions:[{unit:'2-0',objective:0}]}}}}};
 const rank=(s:Snapshot, missionExecution=true)=>candidates({state:s,turnStart:s,actor:1,layouts:[board],profile:'territory',tacticalPolicy:{...activeTacticalPolicy,missionExecution}});
 const awards=(s:Snapshot)=>awardMissionsAtTransition(structuredClone(s),'turn',[],live)
   .filter(x=>x.player===2&&x.category==='secondary').reduce((sum,x)=>sum+x.delta,0);
 const forceKill=(s:Snapshot,target:string)=>withEvaluationSeed(1717,()=>{
   const proposal=rank(s).find(d=>d.action.type==='proposeShot'&&d.action.target.startsWith(target))?.action;
   assert.ok(proposal);
   const after=applyAction(s,[],1,proposal,[board],pack).state;
   const killed=applyAction(after,[],2,{type:'approve'},[board],pack).state;
   return {targetWounds:killed.models?.find(m=>m.id.startsWith(target))?.wounds,
     vp:awards(killed),pending:killed.pending?.type};
 });
 const observed={before:awards(live),liveCleaner:forceKill(live,'2-0'),liveBody:forceKill(live,'2-1'),
   absentCleaner:forceKill(state,'2-0'),absentBody:forceKill(state,'2-1')};
 assert.equal(observed.before,2);
 assert.equal(observed.liveCleaner.vp,0);
 assert.equal(observed.liveBody.vp,2);
 assert.equal(observed.absentCleaner.vp,0);
 assert.equal(observed.absentBody.vp,0);
 for(const result of [observed.liveCleaner,observed.liveBody,observed.absentCleaner,observed.absentBody])
   assert.equal(result.targetWounds,0);
 const topTarget=(s:Snapshot)=>rank(s).find(d=>d.action.type==='proposeShot')?.action;
 assert.equal((topTarget(state) as {target:string}).target,'2-1-0-0');
 const cleanerOption=rank(live).find(d=>d.action.type==='proposeShot'&&d.action.target==='2-0-0-0');
 assert.equal(cleanerOption?.missionSwing,2);
 assert.equal(cleanerOption?.trade,120);
 const chosen=(current:Snapshot, use=true)=>rank(current,use).find(d=>d.action.type==='proposeShot')?.action;
 assert.equal((chosen(live) as { target:string }).target,'2-0-0-0');
 assert.equal((chosen(live,false) as { target:string }).target,'2-1-0-0');
 const capped={...live,scores:{2:{primary:0,secondary:45,cp:0}}};
 assert.equal((chosen(capped) as { target:string }).target,'2-1-0-0');
 const stale={...live,interruptedUnitActions:{'2-0':12}};
 assert.equal((chosen(stale) as { target:string }).target,'2-1-0-0');
});
