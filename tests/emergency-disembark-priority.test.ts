import assert from 'node:assert/strict';
import {test} from 'node:test';
import {initial,baseDistance,coherence,overlapsAt,emergencyCircularLanding,emergencyDisembarkPlacementIssue,emergencyDisembarkPriorityIssue,inMeleeRange,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,faction:string,...ms:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}))[0];
async function fixture(){
 const [chim,cast,gen]=await Promise.all([card('Chimera','Astra Militarum',row('Chimera',1,'Multi-laser','Heavy bolter','Armoured tracks')),card('Cadian Castellan','Astra Militarum',row('Cadian Castellan',1,'Laspistol','Chainsword')),card('Genestealers','Tyranids',row('Genestealer',5,'Genestealers claws and talons'))]);
 let s=applyAction(initial,[],1,{type:'setRoster',roster:[chim,cast]}).state;
 s=applyAction(s,[],2,{type:'setRoster',roster:[gen,gen,gen]}).state;
 s={...s,firstPlayer:1,round:2,active:2,phase:2,layout:{id:'test',name:'test',terrain:[],objectives:[]}};
 const carrier=s.models!.find(m=>m.name==='Chimera')!,pass=s.models!.find(m=>m.name==='Cadian Castellan')!,en=s.models!.filter(m=>m.name==='Genestealer');
 carrier.position={x:30,y:20};carrier.angle=0;carrier.wounds=0;pass.position=null;pass.angle=0;
 const x=carrier.width/50.8+.9,y=carrier.length/50.8+.9;
 const ring=[...Array(4)].map((_,i)=>({x:30-x+i*2*x/3,y:20-y})).concat([...Array(4)].map((_,i)=>({x:30+x,y:20-y+(i+1)*2*y/5})),[...Array(4)].map((_,i)=>({x:30+x-i*2*x/3,y:20+y})),[...Array(4)].map((_,i)=>({x:30-x,y:20+y-(i+1)*2*y/5})));
 en.forEach((m,i)=>{m.position=ring[i+1];m.angle=0;});
 assert.ok(!en.some(m=>overlapsAt(m,m.position!,0,[{...carrier,wounds:1},...en.filter(n=>n!==m)])));
 for(let i=0;i<15;i+=5)assert.ok(coherence(en.slice(i,i+5)));
 return {s,carrier,pass,en};
}
test('Emergency Disembark prioritizes actual hull-edge distance, not nearest centre',async()=>{
 const {s,carrier,pass,en}=await fixture();
 const farther={...pass,position:{x:35.73938017918709,y:20.000000000000004}},nearer={...pass,position:{x:25.60000000000005,y:15.399999999999988}};
 assert.ok(baseDistance(farther,carrier)>3);assert.ok(baseDistance(nearer,carrier)<3);
 for(const placed of [farther,nearer]){
  assert.equal(emergencyDisembarkPlacementIssue(placed,placed.position,0,carrier),undefined);
  assert.equal(inMeleeRange(placed,en),false);
  assert.ok(!overlapsAt(placed,placed.position,0,en));
 }
 const hint=emergencyCircularLanding(s,pass,carrier);
 assert.ok(hint);assert.equal(hint.engaged,false);assert.ok(baseDistance({...pass,position:hint.position},carrier)<=3+1e-7);
 assert.match(emergencyDisembarkPriorityIssue(s,carrier,[farther])??'',/3″/);
 assert.equal(emergencyDisembarkPriorityIssue(s,carrier,[nearer]),undefined);
});
test('Emergency Disembark suggests and validates a rotated Carnifex, including for the bot',async()=>{
 const [tyr,carn,fex]=await Promise.all([card('Tyrannocyte','Tyranids',row('Tyrannocyte',1,'Flensing whips')),card('Carnifexes','Tyranids',row('Carnifex',1,'Carnifex scything talons')),card('Tyrannofex','Tyranids',row('Tyrannofex',1,'Rupture cannon','Powerful limbs'))]);
 let s=applyAction(applyAction(initial,[],1,{type:'setRoster',roster:[tyr,carn]}).state,[],2,{type:'setRoster',roster:[fex]}).state;
 const [carrier,pass,foe]=s.models!;
 carrier.position={x:30,y:20};carrier.angle=0;carrier.wounds=0;pass.position=null;pass.angle=0;foe.position={x:46,y:20};foe.angle=0;
 const rect=(x:number,y:number,w:number,h:number)=>[{x,y},{x:x+w,y},{x:x+w,y:y+h},{x,y:y+h}];
 const solid=(name:string,x:number,y:number,w:number,h:number)=>({name,category:'dense' as const,height:4,polygon:rect(x,y,w,h),platforms:[]});
 const layout={id:'test',name:'test',objectives:[],terrain:[solid('west',20,10,7.95,20),solid('north',27.95,10,4.1,7.95),solid('south',27.95,22.05,4.1,7.95),solid('upper',32.05,10,3.35,8.55),solid('lower',32.05,21.45,3.35,8.55)]};
 s={...s,firstPlayer:1,round:2,active:2,phase:2,layout,deadlyDemise:[carrier.id],emergencyDisembarkHazards:{[carrier.id+':1-1']:true},setup:{defender:1,sideWinner:1,ready:[1,2],formations:{1:{reserves:[],deepStrike:[],passengers:[{unit:1,transport:carrier.id}]},2:{reserves:[],deepStrike:[],passengers:[]}}}};
 const near={...pass,position:{x:34.1,y:20},angle:90},far={...pass,position:{x:36.4,y:20},angle:0};
 assert.ok(baseDistance(near,carrier)<3);assert.ok(baseDistance(far,carrier)>3);
 const hint=emergencyCircularLanding(s,pass,carrier);assert.ok(hint);assert.equal(hint.angle,90);assert.ok(baseDistance({...pass,position:hint.position,angle:hint.angle},carrier)<=3);
 assert.match(emergencyDisembarkPriorityIssue(s,carrier,[far])??'',/3″/);
 const {candidates}=await import('../apps/server/ai-policy.ts');
 const decision=candidates({state:s,turnStart:s,actor:1,layouts:[layout]}).find(c=>c.action.type==='arriveUnit');
 assert.ok(decision&&decision.action.type==='arriveUnit');
 assert.equal(decision.action.placements[0].angle,90);
 const landed=applyAction(s,[],1,decision.action).state;
 assert.equal(landed.models?.find(m=>m.id===pass.id)?.angle,90);
});
