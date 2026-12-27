import assert from 'node:assert/strict';
import {test} from 'node:test';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
import {applyAction} from '../apps/server/match.ts';
import {initial, fixedAdvance, declareChargeIssue, cpTurn, type Snapshot} from '@techlab/protocol';

const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const card=async(name:string,...models:ReturnType<typeof row>[])=>(await prepareRoster({armyData:{card:{name,factionKeywords:['Aeldari'],models:{models:Object.fromEntries(models.map((m,i)=>[i,m]))}}}}))[0];
const banshee=()=>card('Howling Banshees',row('Howling Banshee Exarch',1,'Shuriken pistol','Banshee blade'),row('Howling Banshee',4,'Shuriken pistol','Banshee blade'));
const jain=()=>card('Jain Zar',row('Jain Zar',1,'Silent Death','Blade of Destruction'));
const spider=()=>card('Warp Spiders',row('Warp Spider Exarch',1,'Exarch’s death spinner','Close combat weapon'),row('Warp Spider',4,'Death spinner','Close combat weapon'));
const lhy=()=>card('Lhykhis',row('Lhykhis',1,'Brood Twain','Weaverender','Spider’s Fangs'));
async function registered(hero:'jain'|'lhy',mode:'leading'|'lost'|'dead'|'solo'){
 const leader=hero==='jain'?await jain():await lhy(),bodyguard=hero==='jain'?await banshee():await spider();
 const roster=await enrichRegisteredRoster(mode==='solo'?[leader]:[bodyguard,{...leader,attachedTo:0}]);
 const s:Snapshot={...applyAction(initial,[],1,{type:'setRoster',roster,armyFaction:'Asuryani'}).state,firstPlayer:1,active:1,phase:hero==='jain'?1:3};
 const m=s.models!.find(m=>m.name===leader.name)!;
 for(const [i,x] of s.models!.entries()){x.position={x:14+i,y:20};if(mode==='lost'&&x!==m||mode==='dead'&&x===m){x.position=null;x.wounds=0;}}
 return {s,m,alive:s.models!.filter(m=>m.wounds>0)};
}
test('Whirling Death retains fixed Advance for originally attached Jain Zar but not a solo or dead Leader',async()=>{
 for(const mode of ['leading','lost','dead','solo'] as const){
  const {s,alive}=await registered('jain',mode);
  assert.equal(fixedAdvance(s,alive[0].id)?.distance,mode==='leading'||mode==='lost'?6:undefined);
 }
});
test('Empyric Ambush permits Flickerjump Charge with originally attached living Lhykhis only',async()=>{
 for(const mode of ['leading','lost','dead','solo'] as const){
  const {s,alive}=await registered('lhy',mode);
  s.flickerjump={['1-0']:{turn:cpTurn(s),resolved:true}};
  const issue=declareChargeIssue(s,1,alive);
  if(mode==='leading'||mode==='lost')assert.notEqual(issue,'Flickerjump запрещает чардж до конца хода');
  else assert.equal(issue,'Flickerjump запрещает чардж до конца хода');
 }
});
