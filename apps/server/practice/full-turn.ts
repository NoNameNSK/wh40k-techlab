import {cleanseOptions,type Snapshot,type Seat} from '@techlab/protocol';
import {buildTurnPlan,type TurnPlan} from './strategy.ts';
import {formation,utility} from './team-position.ts';
import {project} from './team-planner.ts';
import {unitKey} from './mission-outcome.ts';
import {comparable,tradeEvaluator,type Trade} from './strategic-trade.ts';
import {contentHash,type Action} from './simulator.ts';

export const styles=['aggressive','missions','control','defensive'] as const;
export type Style=typeof styles[number];
export type TurnModel={seeds:number[];fields:string[];phases:{phase:number;weights:number[]}[]};
type Move=Extract<Action,{type:'reformUnit'}>;
type Frame=ReturnType<typeof formation>;
type Scenario={style:Style;value:number;moves:Move[];x:number[];focus?:string};
type Revision={round:number;phase:number;version:number;reason:string;style:Style;forecast:number;
  jobs:Pick<TurnPlan['assignments'][number],'unit'|'task'|'objective'|'targetUnit'|'replacements'>[];
  scenarios?:Scenario[]};
type Decision={round:number;phase:number;version:number;style:Style;original:Action;selected:Action;gain:number};
export function preference(style:Style,x:number[]){
  const [,,,cards,primary,enemy,,risk,cover,screen,focus,reserve,pressure,spread]=x;
  switch(style){
    case 'aggressive':return 2*pressure+focus+.5*cover;
    case 'missions':return cards+.4*primary+.3*cover;
    case 'control':return primary-2*enemy+spread+screen;
    case 'defensive':return -2*risk+cover+screen+.4*reserve;
  }
}
export function priority(style:Style,t:Trade){
  const {primary,secondary,denied,enemyMaterial,ownMaterial,future}=t;
  const common=primary+secondary+denied+2*(enemyMaterial+ownMaterial)+.4*future;
  switch(style){
    case 'aggressive':return common+3*enemyMaterial;
    case 'missions':return common+secondary;
    case 'control':return common+primary+denied;
    case 'defensive':return common+2*ownMaterial+.5*future;
  }
}
function stylePlan(s:Snapshot,seat:Seat,style:Style,previous?:TurnPlan){
  return buildTurnPlan(s,seat,previous,style==='control'?'balanced':style,'role-aware-candidate');
}
function mark(s:Snapshot){
  return contentHash([s.round,s.phase,s.models,s.objectiveState,s.scores,s.missions?.players?.[s.active]?.active]);
}
export function optionsFor(a:Move,choices:Action[]){
  const groups=new Map<string,Move[]>();
  const seen=new Set<string>();
  for(const m of [a,...choices]){
    if(m.type!=='reformUnit')continue;
    const key=unitKey(m.id),hash=contentHash(m);
    if(seen.has(hash))continue;
    seen.add(hash);
    const group=groups.get(key)??[];
    group.push(m);
    groups.set(key,group);
  }
  return [...groups.values()].map(g=>g.length<=4?g:[g[0],g[1],g[Math.floor(g.length/2)],g.at(-1)!]);
}

// One unit can perform one action. Two different objectives require two units.
export function cleanseBudget(options:number[][]){
  for(const [i,a] of options.entries())for(const b of options.slice(i+1)){
    if(a.some(x=>b.some(y=>x!==y)))return 5;
  }
  return options.some(g=>g.length)?2:0;
}
export function cleanseOpportunity(s:Snapshot,seat:Seat){
  const mission=s.missions?.players?.[seat];
  if(!mission?.active.includes('cleanse')||mission.earned.cleanse)return 0;
  const shooting={...s,phase:2};
  const units=new Set(s.models?.filter(m=>m.owner===seat&&m.wounds>0).map(m=>unitKey(m.id)));
  return cleanseBudget([...units].map(id=>cleanseOptions(shooting,seat,id)));
}
// Each style builds a compatible sequence. Projection only touches masked copies.
// Share the single-move evaluations across styles, then recheck routes in sequence.
function search(s:Snapshot,seat:Seat,start:Snapshot,original:Move,choices:Action[],model:TurnModel,adaptive:boolean,forced?:Style){
  const w=model.phases[1].weights;
  const groups=optionsFor(original,choices).map(group=>group.flatMap(move=>{
    const end=project(s,seat,move);
    if(!end)return [];
    const {x}=formation(end,seat,start);
    return [{move,x,value:utility(w,x)+(adaptive?cleanseOpportunity(end,seat):0)}];
  })).filter(g=>g.length);
  if(!groups.length||groups[0][0].move!==original)return;
  function path(style?:Style){
    let state=s;
    const moves:Move[]=[],marks:string[]=[];
    for(const g of groups){
      const rank=(c:typeof g[number])=>(forced ? .25:1)*c.value+(style?1.4*preference(style,c.x):0);
      const candidates=style?[...g].sort((a,b)=>rank(b)-rank(a)):g;
      for(const c of candidates){
        const end=project(state,seat,c.move);
        if(!end)continue;
        marks.push(mark(state));
        moves.push(c.move);
        state=end;
        break;
      }
    }
    const {x,focus}=formation(state,seat,start);
    const cleanse=adaptive?cleanseOpportunity(state,seat):0;
    return {x,focus,value:utility(w,x)+cleanse,cleanse,moves,marks};
  }
  const baseline=path();
  const scenarios=(forced?[forced]:styles).map(style=>({style,...path(style)}));
  return {baseline,scenarios};
}

export function consensus(phase:number[],general:number[],base:number[],alt:number[]){
  const gain=(w:number[])=>utility(w,alt)-utility(w,base);
  return alt[3]+alt[4]>=base[3]+base[4]&&Math.min(gain(phase),gain(general))>1;
}
export class FullTurn {
  model:TurnModel;
  revisions:Revision[]=[];
  changes:Decision[]=[];
  evaluated=[0,0,0,0,0];
  current?:TurnPlan;
  style:Style='control';
  queue:{move:Move;before:string;gain:number}[]=[];
  last='';
  reaction=false;
  objectiveCount=0;
  health=0;
  adaptive:boolean;
  // Fixed intent, recomputed legal execution at every decision in a training arm.
  forced?:Style;
  general?:TurnModel;
  constructor(model:TurnModel,adaptive=false,general?:TurnModel){
    this.model=model;this.adaptive=adaptive;this.general=general;
  }
  interrupted(){this.reaction=true;this.queue=[];}
  revise(s:Snapshot,seat:Seat,version:number,reason:string,frame:Frame,style:Style,scenarios?:Scenario[]){
    const previous=this.current?.round===s.round?this.current:undefined;
    style=this.forced??style;
    this.current=stylePlan(s,seat,style,previous);
    this.style=style;
    this.revisions.push({round:s.round,phase:s.phase,version,reason,style,
      forecast:utility(this.model.phases[s.phase].weights,frame.x),
      jobs:this.current.assignments.map(({unit,task,objective,targetUnit,replacements})=>
        ({unit,task,objective,targetUnit,replacements})),scenarios});
  }
  decide(s:Snapshot,seat:Seat,start:Snapshot,version:number,a:Action,choices:Action[],values:number[],locked:boolean){
    if(s.preBattle||s.pending||s.active!==seat||s.round!==start.round||s.phase>4||s.finished)return a;
    const key=s.round+'-'+s.phase;
    const phase=this.last!==key;
    const reaction=this.reaction;
    this.reaction=false;
    this.last=key;
    const movement=s.phase===1&&a.type==='reformUnit';
    const attack=a.type==='proposeShot'||a.type==='rollCharge';
    if(!phase&&!reaction&&!movement&&!attack)return a;
    const frame=formation(s,seat,start);
    const hp=(s.models??[]).reduce((v,m)=>v+m.wounds,0);
    const changed=hp!==this.health||frame.x[5]!==this.objectiveCount;
    this.health=hp;
    this.objectiveCount=frame.x[5];
    if(phase||reaction||changed){
      this.queue=[];
      const margin=buildTurnPlan(s,seat).score.margin;
      const style:Style=s.round>=4&&margin>4?'defensive':frame.x[3]>0?'missions':
        margin<0&&frame.x[12]>.25?'aggressive':frame.x[5]>frame.x[13]?'control':
        (s.phase===0||!this.current?'control':this.style);
      this.revise(s,seat,version,reaction?'reaction':phase?'phase':'board',frame,style);
    }
    if(locked){this.queue=[];return a;}
    const use=(selected:Action,gain:number)=>{
      if(contentHash(selected)!==contentHash(a))this.changes.push({round:s.round,phase:s.phase,version,style:this.style,original:a,selected,gain});
      return selected;
    };
    if(movement){
      this.evaluated[1]++;
      const next=this.queue[0];
      if(next&&next.before===mark(s)&&unitKey(next.move.id)===unitKey(a.id)&&project(s,seat,next.move)){
        this.queue.shift();
        return use(next.move,next.gain);
      }
      this.queue=[];
      const paths=search(s,seat,start,a,choices,this.model,this.adaptive,this.forced);
      if(!paths)return a;
      const {baseline,scenarios}=paths;
      const best=scenarios.reduce((b,t)=>t.value>b.value?t:b,scenarios.find(t=>t.style===this.style)!);
      const gain=this.forced ? .25*(best.value-baseline.value)+
        1.4*(preference(this.forced,best.x)-preference(this.forced,baseline.x)):best.value-baseline.value;
      this.revise(s,seat,version,'formation',frame,best.style,scenarios.map(({marks,...t})=>t));
      const preserves=!this.adaptive||(best.cleanse>=baseline.cleanse&&
        (s.round!==5||best.x[3]+best.x[4]>=baseline.x[3]+baseline.x[4]));
      const agreed=!this.general||consensus(this.model.phases[1].weights,this.general.phases[1].weights,baseline.x,best.x);
      if(agreed&&preserves&&gain>(this.forced ? .05 : this.adaptive ? .65 : .45)&&best.moves.length>=baseline.moves.length){
        this.queue=best.moves.slice(1).map((move,i)=>({move,before:best.marks[i+1],gain}));
        return use(best.moves[0],gain);
      }
    }
    if(attack){
      this.evaluated[s.phase]++;
      const options=choices.filter(c=>comparable(a,c)&&contentHash(c)!==contentHash(a)).slice(0,6);
      if(!options.length)return a;
      const evaluate=tradeEvaluator(s,seat,values);
      const base=evaluate(a);
      if(!base)return a;
      let action:Action=a,gain=0;
      const w=this.model.phases[s.phase].weights;
      const actor=unitKey(a.type==='proposeShot'?a.attacker:a.id);
      const assigned=this.current?.assignments.find(job=>job.unit===actor)?.targetUnit;
      const targetOf=(c:Action)=>c.type==='proposeShot'?unitKey(c.target):c.type==='rollCharge'?c.targets?.[0]:undefined;
      const support=(c:Action)=>{
        const target=targetOf(c);
        return target&&target===frame.focus ? .35 : target&&target===assigned ? .2 : 0;
      };
      const score=(t:Trade)=>priority(this.style,t)+.3*(w[3]*t.secondary+w[4]*t.primary+w[6]*(t.enemyMaterial+t.ownMaterial));
      for(const c of options){
        const alt=evaluate(c);
        if(!alt)continue;
        const delta=score(alt)-score(base)+support(c)-support(a);
        if(delta>gain){gain=delta;action=c;}
      }
      if(gain>(this.forced ? .15 : .55))return use(action,gain);
    }
    return a;
  }
}
