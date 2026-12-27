import assert from 'node:assert/strict';
import test from 'node:test';
import {initial,canChargeAfterAdvance,boardModelProfile,hasModelRule,type Roster} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster,enrichRegisteredRoster} from '../apps/server/roster.ts';
const faction='Adepta Sororitas';
const row=(name:string,number:number,...weapons:string[])=>({name,number,weapons:weapons.map(name=>({name,number:1}))});
const get=async(name:string,...ms:ReturnType<typeof row>[])=>enrichRegisteredRoster(await prepareRoster({armyData:{u:{name,factionKeywords:[faction],models:{models:Object.fromEntries(ms.map((m,i)=>[i,m]))}}}}));
test('Endless Suffering allows regular advance and charge for actual Penitent Engines independently of Lash',async()=>{
 const own:Roster=[...await get('Penitent Engines',row('Penitent Engines',1,'Penitent flamers','Twin penitent buzz-blades')),
 ...await get('Repentia Squad',row('Repentia Superior',1,'Bolt pistol','Neural whips'),row('Sister Repentia',4,'Penitent eviscerator'))];
 for(const seat of [1,2] as const){
  const s=applyAction(initial,[],seat,{type:'setRoster',roster:own,armyFaction:faction,detachments:['Hallowed Martyrs']}).state;
  const e=s.models!.filter(m=>m.owner===seat&&m.id.startsWith(seat+'-0-')),r=s.models!.filter(m=>m.owner===seat&&m.id.startsWith(seat+'-1-'));e[0].position={x:12,y:12};
  assert.ok(hasModelRule(boardModelProfile(s,e[0])!,'Endless Suffering'));
  assert.equal(canChargeAfterAdvance(s,seat,e,true),true);assert.equal(canChargeAfterAdvance(s,seat,e),true);
  assert.equal(canChargeAfterAdvance(s,seat,r,true),false);assert.equal(canChargeAfterAdvance(s,seat===1?2:1,e),false);
  e[0].wounds=0;assert.equal(canChargeAfterAdvance(s,seat,e),false);
 }
});
