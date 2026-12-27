import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,boardModelProfile,cpTurn,type Snapshot,type Seat} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const faction='Necrons',name='Doomsday Ark',cannon='Doomsday cannon',flayer='Gauss flayer array',bulk='Armoured bulk';
const row=(name:string,number:number,items:(string|[string,number])[]=[],base:unknown={shape:'hull',w:80,h:180})=>({
 name,number,base,weapons:items.map(w=>typeof w==='string'?{name:w,number:1}:{name:w[0],number:w[1]})});
const preview=async(...models:ReturnType<typeof row>[])=>prepareRoster({armyData:{unit:{name,factionKeywords:[faction],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}});
const load=async(...models:ReturnType<typeof row>[])=>enrichRegisteredRoster(await preview(...models));
test('Doomsday Ark has one cannon, two flayer arrays, one melee profile',async()=>{
 for(const items of [[],[cannon],[flayer],[bulk],[cannon,flayer,flayer,bulk],[cannon,[flayer,2],bulk]] as (string|[string,number])[][]){
  const [u]=await load(row(name,1,items));assert.deepEqual(u.models[0].weapons?.map(w=>[w.name,w.count]),[[cannon,1],[flayer,2],[bulk,1]]);
  assert.deepEqual(u.models[0].footprint,{shape:'hull',width:80,length:180});
 }
 for(const rows of [[row(name,2)],[row(name,1),row(name,1)],[row('Canoptek Wraith',1)],[row(name,1,[[flayer,3]])],
  [row(name,1,[flayer,flayer,flayer])],[row(name,1,[cannon,cannon])],[row(name,1,[bulk,bulk])],[row(name,1,['Heat ray'])]])
  await assert.rejects(()=>load(...rows),/Doomsday Ark/);
});
test('Doomsday Ark FRAME refuses the flying stand and preserves supplied dimensions',async()=>{
 for(const base of [null,{shape:'round',w:60,h:60}]){
  const model=row(name,1,[]);if(base===null)delete (model as Partial<typeof model>).base;else model.base=base;
  const r=await preview(model);assert.equal(r[0].models[0].footprint,null);assert.equal(r[0].models[0].footprintHint,'hull');
  await assert.rejects(()=>enrichRegisteredRoster(r),/Doomsday Ark.*FRAME/);
 }
 const [u]=await load(row(name,1,[],{shape:'hull',w:85,h:185}));assert.deepEqual(u.models[0].footprint,{shape:'hull',width:85,length:185});
});
test('Overwhelming Obliteration affects only cannon following own stationary Movement and expires by turn',async()=>{
 const [u]=await load(row(name,1));
 for(const owner of [1,2] as Seat[]){
  const rival:Seat=owner===1?2:1;
  let s=applyAction(initial,[],owner,{type:'setRoster',roster:[u],armyFaction:faction}).state;
  s=applyAction(s,[],rival,{type:'setRoster',roster:[u],armyFaction:faction}).state;
  s={...s,round:2,firstPlayer:owner,active:owner,phase:1,models:s.models!.map(m=>({...m,position:{x:m.owner===1?15:45,y:20}})),
   layout:{id:'test',name:'test',terrain:[],objectives:[]},scores:{1:{cp:0,primary:0,secondary:0},2:{cp:0,primary:0,secondary:0}},
   setup:{defender:owner,sideWinner:owner,ready:[1,2],formations:{1:{reserves:[],deepStrike:[],passengers:[]},2:{reserves:[],deepStrike:[],passengers:[]}}}};
  const src=s.models!.find(m=>m.owner===owner)!;const key=src.id+':Overwhelming Obliteration';
  const dev=(state:Snapshot,weapon=cannon)=>boardModelProfile(state,state.models!.find(m=>m.id===src.id)!)!.weapons!.find(w=>w.name===weapon)!.keywords.includes('Devastating Wounds');
  const end=(x:Snapshot)=>{let r=applyAction(x,[],owner,{type:'request'}).state;if(r.pending?.type==='transition'&&r.pending.reaction)r=applyAction(r,[],r.pending.reaction,{type:'finishReaction'}).state;
   for(const a of [1,2] as Seat[])if(r.pending?.type==='transition'&&!r.pending.approvals.includes(a))r=applyAction(r,[],a,{type:'approve'}).state;return r;};
  assert.equal(dev(s),false);const granted=end(s);assert.equal(granted.phase,2);assert.equal(granted.attackAbilityUses?.[key],String(cpTurn(s)));assert.equal(dev(granted),true);
  assert.equal(dev(granted,flayer),false);assert.equal(dev(granted,bulk),false);assert.equal(dev({...granted,active:rival}),false);assert.equal(dev({...granted,round:3}),false);
  const moved={...s,models:s.models!.map(m=>m.id===src.id?{...m,movedOnTurn:cpTurn(s),movementUsed:{phase:'2:'+owner+':1',distance:3}}:m)};
  assert.equal(dev(end(moved)),false);
  const arrived={...s,arrivals:{[owner+'-0']:{round:2,active:owner,method:'reserve' as const}}};
  assert.equal(dev(end(arrived)),false);
 }
});
