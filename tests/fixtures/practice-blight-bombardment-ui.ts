import * as P from '@techlab/protocol';
import {applyAction} from '../../apps/server/match.ts';
const roster=(name:string,count=1,rule?:string):P.Roster=>[{name,models:[{name,count,movement:6,wounds:4,toughness:4,save:3,leadership:7,oc:1,keywords:rule?['DEATH GUARD','INFANTRY']:['INFANTRY'],rules:rule?[rule]:[],footprint:{shape:'round',diameter:32},weapons:[]}]}];
const wall=[{x:14,y:6},{x:16,y:6},{x:16,y:18},{x:14,y:18}];
export function blightUiFixture(seat:P.Seat,hidden=false){
 const enemy=seat===1?2:1;
 let s=applyAction(P.initial,[],seat,{type:'setRoster',roster:roster('Lord of Virulence',1,'Blight Bombardment')}).state;
 s=applyAction(s,[],enemy,{type:'setRoster',roster:[...roster('Hidden'),...roster('Visible'),...roster('Mixed',2),...roster('Far'),...roster('Dead'),...roster('Reserve')]}).state;
 const positions=[{x:20,y:12},{x:20,y:30},{x:20,y:13},{x:20,y:43},{x:50,y:40},{x:10,y:30},null];
 let ix=0;
 const snapshot={...s,firstPlayer:seat,active:seat,round:2,phase:2,phaseOpening:'2:'+seat+':2',pending:null,layout:{id:'wall',name:'Wall',objectives:[],terrain:[{name:'Wall',category:'dense',height:5,polygon:wall,platforms:[],solids:[{polygon:wall,bottom:0,top:5}]}]},
   models:s.models!.map(m=>m.owner===seat?{...m,position:{x:10,y:12}}:{...m,position:positions[ix++],wounds:m.id.startsWith(enemy+'-4-')?0:m.wounds})} as P.Snapshot;
 if(hidden)for(const m of snapshot.models!)if(m.owner===enemy&&(m.id.startsWith(enemy+'-1-')||m.id===enemy+'-2-0-1'))m.position={x:20,y:12};
 return snapshot;
}
export const blightUiOption=(s:P.Snapshot,seat:P.Seat)=>P.timedEnemyMarkOptions(s,seat,seat+'-0-0-0').find(o=>o.rule.rule==='Blight Bombardment')!;
