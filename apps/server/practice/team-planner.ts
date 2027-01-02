import {invalidMovementPositions,type Seat,type Snapshot} from '@techlab/protocol';
import {applyAction} from '../match.ts';
import {withEvaluationSeed} from '../match-random.ts';
import {fields,formation,utility,type TeamModel} from './team-position.ts';
import {unitKey} from './mission-outcome.ts';
import {buildTurnPlan} from './strategy.ts';
import {assessShot} from './probability-policy.ts';
import {contentHash,type Action} from './simulator.ts';

type Move=Extract<Action,{type:'reformUnit'}>;
export function project(s:Snapshot,seat:Seat,a:Move){
  try{
    const next=withEvaluationSeed(0x50524143,()=>applyAction(structuredClone(s),[],seat,a,
      s.layout?[s.layout]:[],s.missions?.pack).state);
    if(!next.pending&&!invalidMovementPositions(next,new Set(a.moves.map(m=>m.id))).length)return next;
  }catch{
    // The first move may have closed the second route.
  }
}
export function partners(original:Move,options:Action[],diverse=false){
  const moves=options.filter((a):a is Move=>a.type==='reformUnit');
  const second=moves.find(a=>unitKey(a.id)!==unitKey(original.id));
  if(!second)return;
  const group=(a:Move)=>{
    const ordered=[...new Map([a,...moves.filter(m=>m.id===a.id)].map(m=>[contentHash(m),m])).values()];
    if(!diverse||ordered.length<=4)return ordered.slice(0,4);
    return [ordered[0],ordered[1],ordered[Math.floor(ordered.length/2)],ordered.at(-1)!];
  };
  return [group(original),group(second)];
}

function search(s:Snapshot,seat:Seat,start:Snapshot,a:Move,options:Action[],model:TeamModel,diverse:boolean){
  const pair=partners(a,options,diverse);
  if(!pair)return;
  const results=[];
  for(const first of pair[0]){
    const middle=project(s,seat,first);
    if(!middle)continue;
    for(const second of pair[1]){
      const end=project(middle,seat,second);
      if(!end)continue;
      const features=formation(end,seat,start);
      results.push({first,second,...features,score:utility(model.weights,features.x)});
    }
  }
  const base=results.find(t=>t.first===a);
  if(!base||results.length<2)return;
  const eligible=diverse?results.filter(t=>coordinatedGain(base.x,t.x)):results;
  const best=eligible.reduce((b,t)=>t.score>b.score?t:b,base);
  return {base,best,count:results.length,gain:best.score-base.score};
}
// A change of the reserve label alone does not justify a new plan.
export function coordinatedGain(base:number[],alt:number[]){
  const delta=(name:typeof fields[number])=>{
    const i=fields.indexOf(name);
    return alt[i]-base[i];
  };
  return delta('secondary')+delta('primary')>=0&&(
    delta('secondary')>0||delta('primary')>0||delta('enemyFlags')<0||
    delta('covered')>.02||delta('screen')>.05||delta('focus')>0||
    delta('pressure')>.12||delta('spread')>0);
}
type Pair=NonNullable<ReturnType<typeof search>>;
export type TeamTrace={round:number;version:number;pair:Pair;accepted:boolean;executed?:number;cancelled?:string;
  fire?:{version:number;selected:Action;original:Action}};
export class TeamSession {
  constructor(coordinated=false,linked=false){this.coordinated=coordinated;this.linked=linked;}
  readonly linked:boolean;
  readonly coordinated:boolean;
  traces:TeamTrace[]=[];
  tried=new Set<number>();
  decide(s:Snapshot,seat:Seat,start:Snapshot,version:number,a:Action,options:Action[],model:TeamModel){
    if(s.active!==seat||s.preBattle||s.pending||start.round!==s.round)return a;
    const plan=this.traces.find(t=>t.accepted);
    if(plan){
      if(plan.cancelled)return a;
      const {second,focus}=plan.pair.best;
      if(!plan.executed){
        const flexible=this.linked&&(a.type==='rollAdvance'||a.type==='request');
        if(version!==plan.version+1||plan.round!==s.round||s.phase!==1||(!flexible&&a.type!=='reformUnit')||!project(s,seat,second)){
          plan.cancelled='window or route changed';
          return a;
        }
        plan.executed=version;
        return second;
      }
      if(!focus||plan.fire||plan.round!==s.round||s.phase!==2||a.type!=='proposeShot'||unitKey(a.target)===focus)return a;
      // Recheck threats from the current board. Only redirect a legal shot
      // of the same attacker and mode with comparable combat value.
      if(formation(s,seat,start).focus!==focus)return a;
      const current=buildTurnPlan(s,seat);
      const base=assessShot(s,seat,a,current,'expected');
      if(!base)return a;
      for(const shot of options){
        if(shot.type!=='proposeShot'||shot.attacker!==a.attacker||shot.mode!==a.mode||unitKey(shot.target)!==focus)continue;
        const alt=assessShot(s,seat,shot,current,'expected');
        if(alt&&alt.score>=base.score-.3){
          plan.fire={version,original:a,selected:shot};
          return shot;
        }
      }
      return a;
    }
    if(s.phase!==1||a.type!=='reformUnit'||this.tried.has(s.round))return a;
    const allies=this.coordinated?[...new Set(options.flatMap(m=>m.type==='reformUnit'&&unitKey(m.id)!==unitKey(a.id)?[unitKey(m.id)]:[]))].slice(0,3):[''];
    let pair:Pair|undefined;
    for(const id of allies){
      const group=id?options.filter(m=>m.type==='reformUnit'&&(m.id===a.id||unitKey(m.id)===id)):options;
      const candidate=search(s,seat,start,a,group,model,this.coordinated);
      if(candidate&&(!pair||candidate.gain>pair.gain))pair=candidate;
    }
    if(!pair)return a;
    this.tried.add(s.round);
    const accepted=pair.gain>(this.coordinated ? .3 : .6);
    this.traces.push({round:s.round,version,pair,accepted});
    return accepted?pair.best.first:a;
  }
}
