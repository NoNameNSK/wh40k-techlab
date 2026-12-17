import { totalPoints, type MatchEvent, type Seat, type Snapshot } from '@techlab/protocol';
import { effectiveControl, type Decision } from '../../apps/server/ai-policy.ts';

export const kinds=['control','vp','loss','attack','deployment','cp'] as const;
export type Kind=typeof kinds[number];
export type Signal={kind:Kind; index:number; event:number; through:number; actor:Seat; action:string; observed:number};
const shots=new Set(['proposeShot','recordFight']);
const maneuvers=new Set(['moveUnit','arriveUnit','reformUnit','rollCharge']);
const wounds=(s:Snapshot,a:Seat)=>(s.models??[]).reduce((n,m)=>n+(m.owner===a?Math.max(0,m.wounds):0),0);
const cp=(s:Snapshot,a:Seat)=>s.scores?.[a]?.cp??0;

// Observations identify windows worth replaying. They do not attribute blame:
// an opponent may have forced a loss, or spending CP may prevent a worse result.
export function signals(events:MatchEvent[],applied:Decision[]) {
  const rows:Signal[]=[];
  const ends:number[]=[];
  for(let i=events.length-1;i>=0;i--){
    const s=events[i].after,next=events[i+1]?.after;
    ends[i]=next && s.active===next.active && s.round===next.round?ends[i+1]:i;
  }
  const opening=events.findIndex(e=>e.after.firstPlayer && !e.after.preBattle);
  let roundEnd=events.length-1;
  while(roundEnd>=0 && events[roundEnd].after.round!==1) roundEnd--;
  for(let i=1;i<events.length;i++){
    const event=events[i],a=event.actor;
    if(!a || event.voided || !applied[i] || events[i-1].voided) continue;
    const before=events[i-1].after,now=event.after,action=applied[i].action;
    const other=a===1?2:1;
    const end=ends[i];
    const final=events[end].after;
    function flag(kind:Kind,observed:number,through=end){
      if(observed>0) rows.push({kind,index:i,event:events[i-1].version,through:events[through].version,
        actor:a as Seat,action:action.type,observed});
    }
    if(action.type==='deployGrid' && opening>=0 && roundEnd>=opening){
      const prefix=action.id.split('-').slice(0,2).join('-')+'-';
      const hp=(idx:number)=>(events[idx].after.models??[]).filter(m=>m.id.startsWith(prefix))
        .reduce((n,m)=>n+Math.max(0,m.wounds),0);
      flag('deployment',hp(opening)-hp(roundEnd),roundEnd);
    }
    if(!before.firstPlayer || before.preBattle) continue;
    if(maneuvers.has(action.type) && before.layout && final.layout){
      const later=effectiveControl(final);
      flag('control',effectiveControl(before).filter((goal,k)=>goal.controller===a && later[k]?.controller!==a).length);
      const replyEnd=ends[end+1]??end;
      flag('loss',wounds(before,a)-wounds(events[replyEnd].after,a),replyEnd);
      if(before.active===a && before.missions && totalPoints(final.scores?.[a])<=totalPoints(before.scores?.[a]))
        flag('vp',1);
    }
    if(shots.has(action.type)){
      let last=i;
      while(last<end && !shots.has(applied[last+1]?.action.type) && events[last+1].after.phase===now.phase) last++;
      if(wounds(before,other)>0 && wounds(events[last].after,other)>=wounds(before,other)) flag('attack',1,last);
    }
    if(cp(before,a)>cp(now,a) && totalPoints(final.scores?.[a])<=totalPoints(before.scores?.[a]) &&
      wounds(final,other)>=wounds(before,other)) flag('cp',cp(before,a)-cp(now,a));
  }
  return rows;
}
