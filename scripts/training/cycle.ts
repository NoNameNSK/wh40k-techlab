import { evaluationAssignment } from '../ai-match-assignment.ts';
import { assignments, scenarioSchema, type Entry, type Game } from '../ai-tournament.ts';
import { policyFingerprint as hash, searchBudget } from '../../apps/server/ai-evaluation-version.ts';
import type { TacticalPolicy as Policy } from '../../apps/server/ai-tactical-policy.ts';
import type { Example,Pair,Scenario,splitCorpus } from './corpus.ts';
import { cycleState, trainingOpponents, type Group, type learn } from './learning.ts';
import type { Task, TrainingJournal } from './journal.ts';
import type { SelfPlayCycle } from '../ai-plateau.ts';

type Split=ReturnType<typeof splitCorpus>;
export type MatchTask=Task & {game:number;pair:Pair;opponent?:Policy};
export type Plan={rules:string;cycle:number;base:Policy;generation:number;current:Policy;group:Group;
  lists:Record<string,string>;training:Scenario[];final:Entry[];audit:Entry[];budget:ReturnType<typeof searchBudget>};
export type Result={match:Game;actions?:string};
export type Fit=ReturnType<typeof learn>;

export function schedule(j:TrainingJournal,split:Split,data:Example[],cycle:number,rules:string,
    base:Policy,generation:number,group:Group,current=base,previous?:Policy) {
  if(!split.ready) throw Error('Not enough independent matches');
  const lists:Plan['lists']={};
  const used=new Set([...split.train,...split.validation,...split.final,...split.audit].flatMap(p=>p.ids));
  const byId=new Map(data.map(x=>[x.source.id,x]));
  for(const id of used) lists[id]=j.save(JSON.stringify(byId.get(id)!),'input');
  function entry(pair:Pair):Entry {
    const [a,b]=pair.ids.map(id=>byId.get(id)!);
    return {scenario:scenarioSchema.parse(pair.scenario),armies:[hash(a.roster),hash(b.roster)],points:[a.source.points,b.source.points]};
  }
  const plan:Plan={rules,cycle,base,generation,current,group,lists,budget:searchBudget(),
    training:[...j.get<Scenario[]>('disclosed',[]),...split.train.concat(split.validation).map(p=>p.scenario)],
    final:split.final.map(entry),audit:split.audit.map(entry)};
  const tasks:Task[]=[];
  function game(stage:Task['stage'],pair:Pair,game:number,opponent?:Policy) {
    const {candidateSeat:seat,candidateArmy:army,seed}=evaluationAssignment(game-1,true);
    const task:MatchTask={cycle,stage,pair,game,scenario:hash([pair.scenario,opponent?.version]),seat,army,seed,opponent};
    tasks.push(task);
  }
  let n=0;
  for(const opponent of trainingOpponents(current,base,previous))
    for(const pair of split.train) game('replay',pair,++n,opponent);
  for(const [i,pair] of split.validation.entries())
    for(const gameNo of [2*i+1,2*i+2]) game('validate',pair,gameNo,previous??base);
  tasks.push({cycle,stage:'fit',scenario:hash(plan),army:0,seat:0,seed:0});
  for(const stage of ['tournament','verify'] as const) {
    const audit=stage==='verify';
    for(const item of assignments(audit?plan.audit:plan.final)){
      game(stage,(audit?split.audit:split.final)[Math.floor((item.game-1)/4)],item.game);
    }
  }
  j.schedule(rules,plan,tasks);
  return plan;
}

export function results<T>(j:TrainingJournal,cycle:number,stage:Task['stage']) {
  return j.jobs(cycle).filter(r=>r.stage===stage && r.output).map(r=>JSON.parse(j.read(r.output!).toString()) as T);
}

export function hypothesis(j:TrainingJournal,plan:Plan,fit:Fit) {
  const matches=results<Result>(j,plan.cycle,'replay').map(x=>x.match);
  const gainMatches=results<Result>(j,plan.cycle,'validate').map(x=>x.match);
  const history=j.get<SelfPlayCycle[]>('cycles',[]);
  const findings=fit.samples.filter(p=>p.verdict==='generation'||p.verdict==='evaluation').map(p=>{
    const alternative=p.options[p.preferred];
    const vp=(idx:number)=>p.options[idx].outcomes.reduce((n,o)=>n+o.vp,0)/p.options[idx].outcomes.length;
    return {key:hash([p.scenario,p.event,alternative.decision.action]),replay:p.replay,event:p.event,
      severity:'minor' as const,state:'open' as const,status:'confirmed' as const,
      alternative:alternative.decision.action.type,measuredDeltaVP:vp(p.preferred)-vp(p.baseline??0)};
  });
  history.push({index:plan.cycle,complete:fit.evidence.complete,findings,matches,gainMatches,
    expectedMatches:j.jobs(plan.cycle).filter(r=>r.stage==='replay').length});
  const state=cycleState(history,plan.base.version,plan.generation>0);
  j.set('cycles',history);
  j.set('previous',plan.current);
  j.set('current',fit.candidate);
  j.set('plateau',state.audit.reached);
  j.log('hypothesis',{cycle:plan.cycle,group:plan.group,base:plan.base.version,current:plan.current.version,
    opponents:state.audit.results.at(-1)?.opponents,candidate:fit.candidate.version,evidence:fit.evidence,
    findings,accepted:fit.accepted,next:state.next});
}
