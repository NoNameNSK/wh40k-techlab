import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { snapshot, chargeFor, chargeLimit, chargeTargetUnits, chargeDraftIssues, type Snapshot } from '@techlab/protocol';
import { candidates,playerView } from '../apps/server/ai-policy.ts';
import { applyAction } from '../apps/server/match.ts';
import { withEvaluationSeed } from '../apps/server/match-random.ts';

const data=JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/ai-confirmed-charge-completion.json.gz',import.meta.url))).toString());
const state=snapshot.parse(data.state), start=snapshot.parse(data.start);
const unit='2-6-0-0';
const calculate = (w: Snapshot) => candidates({state:playerView(w,2),actor:2,turnStart:playerView(start,2),
  layouts:[w.layout!],missions:w.missions!.pack,profile:'territory',autoFinish:true,automaticMissionScoring:true});

test('an already successful charge uses an engine-valid recovered route rather than standing still',()=>{
 const roll=chargeFor(state,unit)!;
 assert.equal(roll.dice[0]+roll.dice[1],10);
 const selected=calculate(state)[0];
 assert.equal(selected?.action.type,'reformUnit');
 assert.match(selected?.reason??'',/Восстановлен подтверждённый маршрут/);
 const next=withEvaluationSeed(0,()=>applyAction(state,[],2,selected.action,[state.layout!],state.missions!.pack));
 assert.equal(chargeFor(next.state,unit)?.moved,true);
 assert.notDeepEqual(next.state.models!.find(m=>m.id===unit)?.position,state.models!.find(m=>m.id===unit)?.position);
});
test('the fallback cannot use a wider route unless legal with the actual rolled dice',()=>{
 const key='2-6';
 const original=state.charges![key];
 const low={...state,charges:{...state.charges,[key]:{...original,dice:[4,5] as [number,number]}}};
 const choices=calculate(low);
 const after=chargeFor(low,unit)!;
 const members=(low.models??[]).filter(m=>m.id.startsWith(key+'-')&&m.position&&m.wounds>0) as Array<NonNullable<Snapshot['models']>[number] & {position:NonNullable<NonNullable<Snapshot['models']>[number]['position']>}>;
 for(const {action} of choices){
   if(action.type!=='reformUnit')continue;
   const draft=Object.fromEntries(action.moves.map(m=>[m.id,m]));
   assert.equal(chargeDraftIssues(low,members,chargeTargetUnits(after),chargeLimit(after),draft).issues.size,0);
 }
 assert.ok(!choices.some(x=>x.reason?.includes('Восстановлен подтверждённый маршрут')));
});

test('a full 12 inch roll revalidates recovered lower-budget routes with stronger endpoint duties',async()=>{
 const P=await import('@techlab/protocol');const {prepareRoster}=await import('../apps/server/roster.ts');
 const [pure,pat,cast]=await prepareRoster({units:{
  pure:{name:'Purestrain Genestealers',models:{models:{pure:{name:'Purestrain Genestealer',number:5}}}},
  pat:{name:'Patriarch',warlord:true,models:{models:{pat:{name:'Patriarch',number:1}}}},
  cast:{name:'Cadian Castellan',models:{models:{cast:{name:'Cadian Castellan',number:1}}}}
 }});
 let s=applyAction(P.initial,[],1,{type:'setRoster',roster:[pure,{...pat,attachedTo:0}],armyFaction:'Genestealer Cults',detachments:['Host of Ascension']}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[cast],armyFaction:'Astra Militarum',detachments:['Combined Arms']}).state;
 const mine=s.models!.filter(m=>m.owner===1),enemy=s.models!.find(m=>m.owner===2)!;
 mine.forEach((m,i)=>{m.angle=0;m.position={x:18+(i>=5?-1.8:0),y:16+1.7*(i>=5?2:i)};});
 enemy.angle=0;enemy.position={x:30,y:19.4};
 s={...s,round:2,active:1,firstPlayer:1,phase:3,phaseOpening:'2:1:3',layout:{id:'charge',name:'Charge',terrain:[],objectives:[]},charges:{'1-0':{phase:'2:1:3',dice:[6,6],targets:['2-0'],moved:false,chargeWeapons:[]}}};
 const rolls=candidates({state:s,turnStart:s,actor:1,layouts:[s.layout!]});
 const possible=rolls.filter(d=>d.action.type==='reformUnit');
 assert.ok(possible.length,'A legal charge move is still available at 12');
 for(const {action} of possible){
  if(action.type!=='reformUnit')continue;
  assert.equal(P.chargeDraftIssues(s,mine,['2-0'],12,Object.fromEntries(action.moves.map(m=>[m.id,m]))).issues.size,0);
 }
 const next=applyAction(s,[],1,possible[0].action,[s.layout!]).state;
 assert.equal(P.chargeFor(next,'1-0')?.moved,true);
 assert.ok(next.models!.some(m=>m.owner===1&&P.inMeleeRange(m,[enemy])));
});
