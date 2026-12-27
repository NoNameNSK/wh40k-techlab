import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, hasKeyword, boardModelProfile } from '@techlab/protocol';
import { applyAction } from '../apps/server/match.ts';
import { prepareRoster,enrichRegisteredRoster } from '../apps/server/roster.ts';
const f='Emperor’s Children',det='Court of the Phoenician',rule='Spiritsliver';
const mk=async(wing:boolean,withCard:boolean)=>{
 const name='Daemon Prince of Slaanesh'+(wing?' with Wings':'');
 return enrichRegisteredRoster(await prepareRoster({armyData:{u:{name,factionKeywords:[f],enhancements:withCard?[rule]:[],models:{models:{m:{name,number:1,weapons:['Infernal cannon','Hellforged weapons – Strike','Hellforged weapons – Sweep'].map(name=>({name,number:1}))}}}}}}));
};
for(const owner of [1,2] as const)test('Spiritsliver requires exact Daemon Prince keyword seat '+owner,async()=>{
 const exact=await mk(false,true),compound=await mk(true,true);
 assert.equal(hasKeyword(exact[0].models[0].keywords,'DAEMON PRINCE'),true);
 assert.equal(hasKeyword(compound[0].models[0].keywords,'DAEMON PRINCE'),false);
 assert.equal(hasKeyword(compound[0].models[0].keywords,'DAEMON PRINCE WITH WINGS'),true);
 const action=(roster:typeof exact,detachments=[det])=>({type:'setRoster' as const,roster,armyFaction:f,detachments});
 const s=applyAction(initial,[],owner,action(exact)).state;
 const weapon=boardModelProfile(s,s.models![0])!.weapons!.find(w=>w.name==='Hellforged weapons – Strike')!;
 assert.equal(weapon.attacks,7);assert.equal(weapon.strength,9);
 assert.throws(()=>applyAction(initial,[],owner,action(compound)),/Spiritsliver.*DAEMON PRINCE/);
 assert.throws(()=>applyAction(initial,[],owner,action(exact,['Peerless Bladesmen'])),/Spiritsliver.*Court/);
 assert.throws(()=>applyAction(s,[],owner,{type:'setRosterDetachments',detachments:['Peerless Bladesmen']}),/Spiritsliver/);
 const plain=applyAction(initial,[],owner,action(await mk(true,false))).state;
 assert.equal(boardModelProfile(plain,plain.models![0])!.weapons!.find(w=>w.name==='Hellforged weapons – Strike')!.attacks,6);
});
