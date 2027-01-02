import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as P from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withEvaluationSeed,withCommandMatchRandom} from '../apps/server/match-random.ts';
const cards=[
 ['Grab It','Wreckas'],['Phantasmal Mirage','Twilight Flickers'],['Nomads of the Hidden Way','Path of the Outcast'],['Into the Breach','Corsair Coterie'],
 ['Fire and Fade','Warhost'],['First Concern','Hearthfyre Arsenal'],['The Torchstar Gambit','Retaliation Cadre'],['Devastating Reprise','Chorus of Condemnation'],
 ['Skyborne Surveillance','Darkflight Pursuit'],['Purgation Push','Gravis Linebreaker Force'],['Suppressed Weapons','Shadowmark Talon'],['Low Profile','Abhuman Auxiliaries'],
 ['Leash of the Masters','Hunting Warpack'],['Honoured to Serve','Throne-bonded Outriders'],['Exemplar’s Wisdom','Spearhead-at-Arms'],['Shadows’ Reach','Kabalite Agonysts']
] as const;
const rule='Leash of the Masters' as const,decline={type:'declineShootingCompletionStratagem'} as const;
type A=P.Command['action'];
const act=(s:P.Snapshot,seat:P.Seat,a:A)=>applyAction(structuredClone(s),[],seat,a,s.layout?[s.layout]:[],s.missions?.pack).state;
for(const seat of [1,2] as const){
 const foe=seat===1?2:1;
 test('completion capability exact published base detachment scopes, seat '+seat,()=>{
  const actual=P.attackBoostStratagemNames.filter(n=>P.attackBoostStratagem(n)?.onShootingCompletion).sort();
  assert.deepEqual(actual,[...cards.map(c=>c[0])].sort());
  for(const [card,detachment] of cards){
   const profile=P.attackBoostStratagem(card)!;
   assert.equal(profile.detachment,detachment);assert.ok(!profile.variants?.length,'new registered variant needs an exact fixture');
   const own=(d:string[]|undefined):P.Snapshot=>({...P.initial,rosterDetachments:{[seat]:d,[foe]:['Invasion Fleet']}});
   assert.equal(P.hasShootingCompletionStratagem(own([detachment]),seat),true,card);
   assert.equal(P.hasShootingCompletionStratagem(own(['Invasion Fleet',detachment.toUpperCase().replace(/’/g,"'")]),seat),true,card+' normalized/multi');
   assert.equal(P.hasShootingCompletionStratagem(own([detachment]),foe),false,card+' owner');
   assert.equal(P.hasShootingCompletionStratagem(own([detachment+' extra']),seat),false,card+' no prefix match');
   assert.equal(P.attackBoostProfile(['Invasion Fleet'],card)?.detachment,detachment,'base profile still inspectable outside scope');
  }
  for(const d of [undefined,[],['Invasion Fleet'],['Paragons of Putrescence','Shamblerot Vectorium'],['Iconoclast Fiefdom']])assert.equal(P.hasShootingCompletionStratagem({ ...P.initial,rosterDetachments:{[seat]:d,[foe]:['Hunting Warpack']} },seat),false);
 });
}
function roster(name:string,keywords:string[]):P.Roster{return [{name,models:[{name,count:1,movement:8,wounds:12,toughness:10,save:3,leadership:7,oc:3,keywords,footprint:{shape:'round',diameter:100},weapons:[{name:'Stubber',range:24,attacks:1,hit:3,strength:4,ap:0,damage:1,count:1,keywords:[]}]}]}];}
function fixture(seat:P.Seat,detachment:string){
 const foe=seat===1?2:1;
 let s=act(P.initial,seat,{type:'setRoster',detachments:[detachment],roster:roster('War Dog witness',['CHAOS KNIGHTS','WAR DOG'])});
 s=act(s,foe,{type:'setRoster',detachments:['Hunting Warpack'],roster:roster('Enemy witness',['CHAOS KNIGHTS','WAR DOG'])});
 return {...s,firstPlayer:seat,active:seat,round:1,phase:2,pending:null,scores:{1:{primary:0,secondary:0,cp:1},2:{primary:0,secondary:0,cp:1}},layout:{id:'clear',name:'Clear',terrain:[],objectives:[]},models:s.models!.map(m=>({...m,position:{x:m.owner===seat?20:30,y:20}}))} satisfies P.Snapshot;
}
function shoot(s:P.Snapshot,seat:P.Seat,mode:'ordinary'|'manual-hit'|'manual-miss'){
 const foe=seat===1?2:1,id=seat+'-0-0-0',victim=foe+'-0-0-0';
 const pending=mode==='ordinary'?act(s,seat,{type:'proposeShot',attacker:id,target:victim,weapon:0}):act(s,seat,{type:'proposeManualShooting',attacker:id,targets:[{unit:foe+'-0',hit:mode==='manual-hit',...(mode==='manual-hit'?{weapons:[{model:id,index:0}]}:{})}],remaining:[]});
 return withEvaluationSeed(1104,()=>act(pending,foe,{type:'approve'}));
}
for(const seat of [1,2] as const)for(const mode of ['ordinary','manual-hit','manual-miss'] as const)test('completion marker created only by actor configured family '+seat+' '+mode,()=>{
 const foe=seat===1?2:1;
 const wrong=fixture(seat,'Iconoclast Fiefdom'),wrongBefore=structuredClone(wrong),bad=shoot(wrong,seat,mode);
 assert.deepEqual(wrong,wrongBefore);assert.equal(bad.shootingCompletionStratagemWindow,undefined);
 assert.deepEqual(P.shootingCompletionStratagemOptions(bad,seat),[]);assert.deepEqual(P.shootingCompletionStratagemOptions(bad,foe),[]);
 assert.throws(()=>act(bad,seat,decline),/Нет доступной стратагемы после стрельбы/);
 const good=shoot(fixture(seat,'Hunting Warpack'),seat,mode);
 assert.equal(good.shootingCompletionStratagemWindow?.unit,seat+'-0');
 assert.equal(good.shootingCompletionStratagemWindow?.phase,'1:'+seat+':2');
 if(mode==='manual-hit')assert.deepEqual(good.shootingCompletionStratagemWindow?.hits,[foe+'-0']);
 if(mode==='manual-miss')assert.deepEqual(good.shootingCompletionStratagemWindow?.hits,[]);
 const opts=P.shootingCompletionStratagemOptions(good,seat);
 assert.deepEqual(opts.map(x=>[x.rule,x.target.unit,x.payment.label]),[[rule,seat+'-0','1 CP']]);assert.deepEqual(P.shootingCompletionStratagemOptions(good,foe),[]);
 const noCP=structuredClone(good);noCP.scores![seat]!.cp=0;assert.ok(P.hasShootingCompletionStratagem(noCP,seat));assert.deepEqual(P.shootingCompletionStratagemOptions(noCP,seat),[]);
 assert.throws(()=>act(noCP,seat,decline));assert.throws(()=>act(good,foe,decline));const tape:number[]=[];
 const skipped=withCommandMatchRandom(tape,()=>act(good,seat,decline));assert.deepEqual(tape,[]);assert.equal(skipped.shootingCompletionStratagemWindow,undefined);assert.deepEqual(skipped.scores,good.scores);
});
