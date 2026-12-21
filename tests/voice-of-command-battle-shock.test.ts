import assert from 'node:assert/strict';
import {test} from 'node:test';
import {guardUnitKeepsOrders,hasGuardOrder,initial,type Command,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../apps/server/match.ts';
import {prepareRoster} from '../apps/server/roster.ts';

const use=(s:Snapshot,seat:1|2,a:Command['action'])=>applyAction(s,[],seat,a).state;
test('Battle-shock ends the Order except for Grim Determination with a living Officer',async()=>{
  const w=(...names:string[])=>names.map(name=>({name,number:1}));
  const card=async(name:string,models:Record<string,{name:string;number:number;weapons:ReturnType<typeof w>}>)=>(await prepareRoster({armyData:{card:{name,models:{models}}}}))[0];
  const [cadians,krieg]=await Promise.all([
    card('Cadian Shock Troops',{s:{name:'Shock Trooper Sergeant',number:1,weapons:w('Laspistol','Chainsword')}, t:{name:'Shock Trooper',number:9,weapons:w('Lasgun','Close combat weapon')}}),
    card('Krieg Command Squad',{c:{name:'Lord Commissar',number:1,weapons:w('Plasma pistol','Power weapon')}, t:{name:'Veteran Guardsman',number:4,weapons:w('Lasgun','Close combat weapon')}}),
  ]);
  const ready=use(use(initial,1,{type:'setRoster',roster:[cadians,krieg]}),2,{type:'setRoster',roster:[cadians]});
  const s:Snapshot={...ready,round:2,firstPlayer:2,active:2,phase:2,
    guardOrders:{'1-0':['Take Cover!'],'1-1':['Take Cover!']},
    models:ready.models!.map((m,i)=>({...m,position:{x:12+i,y:m.owner===1?15:35}}))};
  const cad=s.models!.find(m=>m.id.startsWith('1-0-'))!;
  const kr=s.models!.filter(m=>m.id.startsWith('1-1-'));
  const officer=kr.find(m=>m.name==='Lord Commissar')!;
  const trooper=kr.find(m=>m!==officer)!;
  assert.ok(officer&&trooper&&guardUnitKeepsOrders(s,kr));
  const apply=(state:Snapshot,id:string,shocked:boolean)=>use(state,1,{type:'setBattleShock',id,shocked});
  const first=apply(s,cad.id,true);
  assert.equal(hasGuardOrder(first,cad,'Take Cover!'),false);
  assert.deepEqual(first.guardOrders?.['1-1'],['Take Cover!']);
  assert.equal(hasGuardOrder(apply(first,cad.id,false),cad,'Take Cover!'),false);
  const stubborn=apply(first,trooper.id,true);
  assert.equal(hasGuardOrder(stubborn,trooper,'Take Cover!'),true);
  const noOfficer=structuredClone(stubborn);
  noOfficer.models!.find(m=>m.id===officer.id)!.wounds=0;
  const after=apply(noOfficer,trooper.id,true);
  assert.equal(hasGuardOrder(after,trooper,'Take Cover!'),false);
});
