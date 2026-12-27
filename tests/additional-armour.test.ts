import assert from 'node:assert/strict';
import {test} from 'node:test';
import {activeAttackDefenceStratagem,initial,type Command,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {withRecordedMatchRandom} from '../apps/server/match-random.ts';
import {prepareRoster} from '../apps/server/roster.ts';

const use=(s:Snapshot,seat:1|2,a:Command['action'])=>applyAction(s,[],seat,a).state;
test('Additional Armour protects the selected unit against a second shooter in the same phase',async()=>{
  const w=(...names:string[])=>names.map(name=>({name,number:1}));
  const card=async(name:string,models:Record<string,{name:string;number:number;weapons:ReturnType<typeof w>}>)=>(await prepareRoster({
    armyData:{card:{name,models:{models}}},
  }))[0];
  const [warriors,cadians]=await Promise.all([
    card('Tyranid Warriors with Ranged Bio-weapons',{x:{name:'Tyranid Warrior',number:3,weapons:w('Deathspitter','Tyranid Warrior claws and talons')}}),
    card('Cadian Shock Troops',{s:{name:'Shock Trooper Sergeant',number:1,weapons:w('Laspistol','Chainsword')},
      x:{name:'Shock Trooper',number:9,weapons:w('Lasgun','Close combat weapon')}}),
  ]);
  const ready=use(use(initial,1,{type:'setRoster',roster:[warriors,warriors]}),2,{type:'setRoster',roster:[cadians]});
  const s:Snapshot={...ready,round:2,phase:2,firstPlayer:1,active:1,phaseOpening:'2:1:2',rosterDetachments:{2:['Grizzled Company']},
    scores:{2:{cp:3,primary:0,secondary:0}},models:ready.models!.map((m,i)=>({...m,position:i<6?{x:17,y:14+i*2.05}:{x:35+i%2*1.45,y:14+Math.floor((i-6)/2)*1.45}}))};
  const enemy='2-0-0-0', rule='Additional Armour';
  const propose=(state:Snapshot,id:string)=>use(state,1,{type:'proposeShot',attacker:id,target:enemy,weapon:0,weaponCount:1});
  const approve=(state:Snapshot)=>{
    let after=withRecordedMatchRandom([4,1,1,3,5],()=>use(state,2,{type:'approve'}),true);
    if(after.attackRollWindow?.stage==='casualty'){
      const window=after.attackRollWindow;
      after=use(after,window.owner,{type:'resolveAttackRoll',choice:{casualtyTarget:window.casualtyTargets![0]}});
    }
    return after;
  };
  assert.throws(()=>use(s,2,{type:'useRosterStratagem',rule,units:['2-0']}),/Additional Armour/);
  const manual=use(s,1,{type:'declareManualAttack',id:'1-0-0-0',targets:['2-0']});
  const manualPaid=use(manual,2,{type:'useRosterStratagem',rule,units:['2-0']});
  assert.equal(manualPaid.scores?.[2]?.cp,2);
  assert.equal(activeAttackDefenceStratagem(manualPaid,enemy)?.apPenalty,'phase');
  const open=propose(s,'1-0-0-0');
  const paid=use(open,2,{type:'useRosterStratagem',rule,units:['2-0']});
  assert.equal(paid.scores?.[2]?.cp,2);
  const first=approve(paid);
  assert.equal(first.lastShot?.dicePools?.[0]?.saves[0]?.saved,true);
  const second=approve(propose(first,'1-1-0-0'));
  assert.equal(second.models!.find(m=>m.id===enemy)?.wounds,1);
  assert.deepEqual(second.lastShot?.dicePools?.[0]?.saves.map(a=>[a.ap,a.threshold,a.saved]),[[0,5,true]]);
  assert.equal(second.scores?.[2]?.cp,2);
  assert.equal(activeAttackDefenceStratagem({...second,phase:3},enemy),undefined);
});

test('Deft Manoeuvring is available after an opposing external shooting declaration and lasts the phase',async()=>{
  const w=(...names:string[])=>names.map(name=>({name,number:1}));
  const card=async(name:string,models:Record<string,{name:string;number:number;weapons:ReturnType<typeof w>}>)=>(await prepareRoster({
    armyData:{card:{name,models:{models}}},
  }))[0];
  const [sentinel,ridge]=await Promise.all([
    card('Armoured Sentinels',{x:{name:'Armoured Sentinel',number:1,weapons:w('Lascannon','Close combat weapon')}}),
    card('Achilles Ridgerunners',{x:{name:'Achilles Ridgerunner',number:1,weapons:w('Achilles missile launcher','Twin heavy stubber','Armoured hull')}}),
  ]);
  const ready=use(use(initial,1,{type:'setRoster',roster:[sentinel]}),2,{type:'setRoster',roster:[ridge,ridge]});
  const s:Snapshot={...ready,round:2,phase:2,firstPlayer:1,active:1,phaseOpening:'2:1:2',rosterDetachments:{2:['Outlander Claw']},
    scores:{2:{cp:2,primary:0,secondary:0}},models:ready.models!.map((m,i)=>({...m,position:{x:i===0?10:25,y:12+i*7}}))};
  const pay={type:'useRosterStratagem' as const,rule:'Deft Manoeuvring' as const,units:['2-0']};
  assert.throws(()=>use(s,2,pay),/Deft Manoeuvring/);
  const declared=use(s,1,{type:'declareManualAttack',id:'1-0-0-0',targets:['2-0']});
  assert.throws(()=>use(declared,2,{...pay,units:['2-1']}),/Deft Manoeuvring/);
  const paid=use(declared,2,pay);
  assert.equal(paid.scores?.[2]?.cp,1);
  assert.equal(activeAttackDefenceStratagem(paid,'2-0-0-0')?.invulnerable,4);
  assert.equal(activeAttackDefenceStratagem(paid,'2-1-0-0'),undefined);
  assert.throws(()=>use(paid,2,pay),/Deft Manoeuvring/);
  assert.equal(activeAttackDefenceStratagem({...paid,phase:3},'2-0-0-0'),undefined);
});
