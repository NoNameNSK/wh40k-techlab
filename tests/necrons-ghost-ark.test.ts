import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,baseDistance,transportCapacityAvailable,transportAcceptsRoster,type Seat,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const faction='Necrons',name='Ghost Ark',flayer='Gauss flayer array',bulk='Armoured bulk';
const row=(name:string,number:number,items:(string|[string,number])[]=[],base?:unknown)=>({name,number,base,weapons:items.map(w=>typeof w==='string'?{name:w,number:1}:{name:w[0],number:w[1]})});
const preview=async(name:string,models:ReturnType<typeof row>[],f=faction)=>prepareRoster({armyData:{unit:{name,factionKeywords:[f],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}});
const load=async(name:string,...models:ReturnType<typeof row>[])=>enrichRegisteredRoster(await preview(name,models));
const hull={shape:'hull',w:80,h:180};
const arkRow=(items:(string|[string,number])[]=[])=>row(name,1,items,hull);
test('Ghost Ark has exactly two arrays and mandatory bulk, one bearer',async()=>{
 for(const items of [[],[flayer],[bulk],[flayer,flayer,bulk],[[flayer,2],bulk]] as (string|[string,number])[][]){
  const [u]=await load(name,arkRow(items));assert.deepEqual(u.models[0].weapons?.map(w=>[w.name,w.count]),[[flayer,2],[bulk,1]]);
  assert.deepEqual(u.models[0].footprint,{shape:'hull',width:80,length:180});
 }
 for(const rows of [[row(name,2,[],hull)],[arkRow(),arkRow()],[row('Canoptek Wraith',1,[],hull)],[arkRow([[flayer,3]])],
  [arkRow([flayer,flayer,flayer])],[arkRow([bulk,bulk])],[arkRow(['Doomsday cannon'])],[arkRow(['Heat ray'])]])
  await assert.rejects(()=>load(name,...rows),/Ghost Ark/);
});
test('Ghost Ark FRAME requires actual supplied hull rather than round stand',async()=>{
 for(const base of [undefined,{shape:'round',w:60,h:60}]){
  const r=await preview(name,[row(name,1,[],base)]);assert.equal(r[0].models[0].footprint,null);assert.equal(r[0].models[0].footprintHint,'hull');
  await assert.rejects(()=>enrichRegisteredRoster(r),/Ghost Ark.*FRAME/);
 }
 const [u]=await load(name,row(name,1,[],{shape:'hull',w:85,h:185}));assert.deepEqual(u.models[0].footprint,{shape:'hull',width:85,length:185});
});
test('Ghost Ark transport uses ten Warriors plus one eligible Necrons infantry character',async()=>{
 const [u]=await load(name,arkRow());const p=u.models[0],t=p.transport!;
 assert.equal(t.capacity,10);assert.deepEqual(t.additionalBays,[{capacity:1,requiresAny:[['NECRONS','INFANTRY','CHARACTER']]}]);
 const [wars]=await load('Necron Warriors',row('Necron Warrior',10,['Gauss flayer','Close combat weapon']));
 const [lead]=await load('Royal Warden',row('Royal Warden',1,['Relic gauss blaster','Close combat weapon']));
 const [imm]=await load('Immortals',row('Immortal',5,['Gauss blaster','Close combat weapon']));
 assert.equal(transportAcceptsRoster(t,p.keywords,wars.name,wars.models),true);
 assert.equal(transportAcceptsRoster(t,p.keywords,lead.name,lead.models),true);
 assert.equal(transportAcceptsRoster(t,p.keywords,imm.name,imm.models),false);
 const ps=[{...wars.models[0],group:'1-1',unit:wars.name},{...lead.models[0],group:'1-2',unit:lead.name}];
 assert.equal(transportCapacityAvailable(t,ps),true);assert.equal(transportCapacityAvailable(t,[ps[0],{...ps[1],count:2}]),false);
 assert.equal(transportCapacityAvailable(t,[{...ps[0],count:20}]),false);
});
test('Repair Barge exact 3 inch inclusive after actual external damage, excludes 3.05',async()=>{
 const [ark]=await load(name,arkRow()),[wars]=await load('Necron Warriors',row('Necron Warrior',10,['Gauss flayer','Close combat weapon']));
 const enemy=await preview('Techmarine',[row('Techmarine',1,['Forge bolter','Grav-pistol','Omnissian Power Axe and Servo-arm'])],'Adeptus Astartes');
 for(const gap of [3,3.05]){
  let s=applyAction(initial,[],1,{type:'setRoster',roster:[ark,wars],armyFaction:faction}).state;
  s=applyAction(s,[],2,{type:'setRoster',roster:enemy,armyFaction:'Adeptus Astartes'}).state;
  const carrier=s.models!.find(m=>m.unit===name)!,ws=s.models!.filter(m=>m.owner===1&&m.unit===wars.name),enemyModel=s.models!.find(m=>m.owner===2)!;
  carrier.position={x:17,y:20};carrier.angle=0;let l=0,h=40;
  const anchor=ws[1];anchor.angle=0;
  for(let i=0;i<70;i++){const x=(l+h)/2;anchor.position={x:17+x,y:20};if(baseDistance(carrier,anchor)<gap)l=x;else h=x;}
  const x=17+(l+h)/2+(gap===3?1e-12:0);ws.forEach((m,i)=>{m.position={x:x+(i===0?1.4:1.4*Math.floor(i/5)),y:20+(i===1?0:(i%5)*1.5)};m.angle=0;});
  ws[0].position={x:x+1.4,y:18.5};enemyModel.position={x:35,y:20};
  s={...s,round:2,firstPlayer:2,active:2,phase:2,layout:{id:'qa',name:'QA',terrain:[],objectives:[]}};
  const unit='1-1';
  s=applyAction(s,[],2,{type:'declareManualAttack',id:enemyModel.id,targets:[unit]}).state;
  s=applyAction(s,[],2,{type:'proposeManualShooting',attacker:enemyModel.id,targets:[{unit,hit:true}],remaining:[{id:ws[0].id,wounds:0}]}).state;
  s=applyAction(s,[],1,{type:'approve'}).state;
  assert.equal(s.models!.find(m=>m.id===ws[0].id)!.wounds,0);
  assert.deepEqual(s.repairBarge?.options,gap===3?[{id:carrier.id,units:[unit]}]:undefined);
 }
});
