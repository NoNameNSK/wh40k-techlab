import {mkdir,writeFile,readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {loadPracticeScenario} from '../../apps/server/practice/scenarios.ts';
import {runPracticeGame} from '../../apps/server/practice/runner.ts';
import {contentHash,replayTape} from '../../apps/server/practice/simulator.ts';
import {labPolicy,refineDecision} from './probability-bot.ts';
import {challenger,planConsequences,type SearchSession} from './consequence-bot.ts';

import {tacticalPair} from './tactical.ts';
import {acceptTactic,predict,type Specialists,type Tactic} from '../../apps/server/practice/specialists.ts';
import type {Action} from '../../apps/server/practice/simulator.ts';
import {invalidMovementPositions} from '@techlab/protocol';
import {CounterSession,inputs,type CounterModel} from '../../apps/server/practice/turn-choice.ts';
import {FullTurn,type TurnModel} from '../../apps/server/practice/full-turn.ts';
import {TeamSession} from '../../apps/server/practice/team-planner.ts';
import {fields as teamFields,type TeamModel} from '../../apps/server/practice/team-position.ts';
import {selectOutcome,type OutcomeModel} from '../../apps/server/practice/mission-outcome.ts';
import type {Snapshot} from '@techlab/protocol';
import {selectTrade,type TradeModel} from '../../apps/server/practice/strategic-trade.ts';
import {protectMover} from '../../apps/server/practice/foresight.ts';
import type {ResponseModel} from '../../apps/server/practice/preservation.ts';
import {executeOpening,exploreOpening,rankOpening} from './mission-openings.ts';
import {pairedDecision,type EffectSession} from './counterfactual.ts';

const [variant,seedArg,page,side]=process.argv.slice(2);
const seed=Number(seedArg),seat=Number(side);
assert.ok(['control','pilot','revised','adaptive','tuned','confirmed','modeled','calibrated','paired','stable','guarded','streams','risk','specialists','adjusted','evidence','explore','mission','prepared','anticipate','steward','sentinel','exchange','bargain','forecast','verified','closing','squad','coordinated','linked','turn','adaptiveTurn','selectiveTurn','counterTurn','robustTurn','replyTurn'].includes(variant)&&Number.isSafeInteger(seed)&&seed>=0&&seed<=0xffffffff&&
  (seat===1||seat===2)&&['9','10','11'].includes(page));
const chooser:CounterModel|undefined=['counterTurn','robustTurn','replyTurn'].includes(variant)?
  JSON.parse(await readFile(variant==='replyTurn'?'scripts/practice/reply-model.json':variant==='robustTurn'?'scripts/practice/turn-choice-robust.json':'scripts/practice/turn-choice-model.json','utf8')):undefined;
const executor:TurnModel|undefined=chooser?JSON.parse(await readFile('scripts/practice/turn-model.json','utf8')):undefined;
const prices:ResponseModel|undefined=chooser?JSON.parse(await readFile('scripts/practice/preservation-model.json','utf8')):undefined;
const counter=new CounterSession();
if(chooser){
  assert.deepEqual(chooser.inputs,inputs);
  assert.equal(!!chooser.reply,variant==='replyTurn');
  assert.ok(variant==='robustTurn'?(chooser.streams?.length??0)>=2:!chooser.streams);
  assert.ok(!chooser.seeds.includes(seed)&&!executor!.seeds.includes(seed));
  assert.equal(chooser.model,contentHash(executor));
  assert.equal(chooser.values,contentHash(prices));
}
const ordinal=Number(process.argv[6]);
if(variant==='explore')assert.ok(Number.isSafeInteger(ordinal)&&ordinal>=0,'explore needs an opening ordinal');
const lineup=variant==='explore'?0:Number(process.argv[6]??0);
assert.ok(lineup===0||lineup===1||lineup===2);
const scenario=await loadPracticeScenario(lineup);
const board=scenario.layouts.find(l=>l.id.endsWith('-p'+page));
assert.ok(board);
scenario.config.layouts=scenario.layouts=[board];
const dir='.practice-artifacts/consequences/';
await mkdir(dir,{recursive:true});
const name=[variant,seed,page,seat].join('-')+(lineup?'-'+lineup:'');
type Trace=NonNullable<Awaited<ReturnType<typeof planConsequences>>['trace']>;
const trace:(Trace&{version:number;changed:boolean})[]=[];
const session:SearchSession|undefined=variant==='modeled'||variant==='calibrated'
  ?{used:new Set<string>(),mode:variant,model:JSON.parse(await readFile('scripts/practice/v5-model.json','utf8'))[variant==='modeled'?'model':'calibrated']}
  :variant==='adaptive'||variant==='tuned'||variant==='confirmed'?{used:new Set<string>(),mode:variant}:undefined;
if(session&&'model' in session){
  const {model}=session;
  assert.ok(model.format===1&&model.weights.length===11&&model.weights.every(Number.isFinite));
  assert.ok(![...model.training,...model.validation].includes(seed),'model evaluation requires a fresh seed');
}
const paired:EffectSession|undefined=variant==='streams'||variant==='risk'
  ?{used:new Set(),mode:variant,model:JSON.parse(await readFile('scripts/practice/stream-model.json','utf8')).model}
  :variant==='paired'||variant==='stable'||variant==='guarded'
  ?{used:new Set(),mode:variant,model:JSON.parse(await readFile('scripts/practice/paired-model.json','utf8'))[variant==='paired'?'model':'stable']}:undefined;
if(paired){
  const model='value' in paired.model?paired.model.value:paired.model;
  assert.ok(![...model.training,...model.validation].includes(seed),'counterfactual evaluation requires a fresh seed');
}
type Effect=NonNullable<ReturnType<typeof pairedDecision>['trace']>;
const effects:(Effect&{version:number})[]=[];
const specialists:Specialists|undefined=variant==='specialists'||variant==='adjusted'||variant==='evidence'
  ?JSON.parse(await readFile('scripts/practice/tactical-model.json','utf8')).model:undefined;
if(specialists)assert.ok(![...specialists.training,...specialists.validation].includes(seed));
const tactical:{version:number;kind:Tactic;round:number;x:number[];gain:number;changed:boolean}[]=[];
const used=new Set<string>();
const prepared=variant==='prepared';
const trade=variant==='sentinel';
const team:TeamModel|undefined=['squad','coordinated','linked','turn','adaptiveTurn','selectiveTurn'].includes(variant)?JSON.parse(await readFile('scripts/practice/team-model.json','utf8')):undefined;
if(team){
  assert.deepEqual(team.fields,teamFields);
  assert.ok(!team.seeds.includes(seed));
}
const turnModel:TurnModel|undefined=['turn','adaptiveTurn','selectiveTurn'].includes(variant)?JSON.parse(await readFile(variant==='adaptiveTurn'?'scripts/practice/turn-adaptive.json':'scripts/practice/turn-model.json','utf8')):undefined;
if(turnModel){
  assert.deepEqual(turnModel.fields,teamFields);
  assert.ok(!turnModel.seeds.includes(seed));
}
const general:TurnModel|undefined=variant==='selectiveTurn'?JSON.parse(await readFile('scripts/practice/turn-adaptive.json','utf8')):undefined;
if(general)assert.deepEqual(general.seeds,turnModel?.seeds);
const full=turnModel?new FullTurn(turnModel,variant!=='turn',general):undefined;
let turnStart:Snapshot|undefined;
const planner=new TeamSession(variant==='coordinated'||variant==='linked',variant==='linked');
const outcome:OutcomeModel|undefined=['forecast','verified','closing','squad','coordinated','linked','turn','adaptiveTurn','selectiveTurn'].includes(variant)?JSON.parse(await readFile('scripts/practice/outcome-model.json','utf8')):undefined;
if(outcome)assert.ok(!outcome.seeds.includes(seed));
let start:Snapshot|undefined;
const forecasts:(NonNullable<ReturnType<typeof selectOutcome>>['trace']&{version:number;original:Action;selected:Action})[]=[];
const exchange:TradeModel|undefined=outcome||variant==='exchange'||variant==='bargain'?JSON.parse(await readFile('scripts/practice/trade-model.json','utf8')):undefined;
const trades:(NonNullable<ReturnType<typeof selectTrade>>['trace']&{version:number;original:Action;selected:Action})[]=[];
const correctedMoves:number[]=[];
const balanced=variant==='steward'||trade||!!exchange;
const response:ResponseModel|undefined=variant==='anticipate'||balanced?
  JSON.parse(await readFile('scripts/practice/preservation-model.json','utf8')):undefined;
if(response)assert.ok(![...response.training,...response.validation].includes(seed));
if(exchange)assert.ok(exchange.valueHash===contentHash(response)&&![...exchange.training,...exchange.validation].includes(seed));
const preservation:(NonNullable<ReturnType<typeof protectMover>>['trace']&{version:number})[]=[];
const assignments:(NonNullable<ReturnType<typeof executeOpening>>['trace']&{version:number})[]=[];
const opening=variant==='mission'||prepared||response?JSON.parse(await readFile('scripts/practice/mission-model.json','utf8')):undefined;
if(opening)assert.ok(!opening.sources.some(([id]:number[])=>id===seed));
const openings:(NonNullable<ReturnType<typeof rankOpening>>['trace']&{version:number})[]=[];
let placements=0,intervened=false;
const game=await runPracticeGame(scenario,{seed,policies:{1:labPolicy(),2:labPolicy(),
  [seat]:{...labPolicy(),collectAlternatives:!!session||!!paired||!!specialists||prepared||!!response||!!chooser}},maxGameMs:1200000,maxCommands:2000,
  async onDecision(sim,actor,d){
    const view=sim.observe(actor);
    if(chooser&&executor&&prices){
      const selectedBeforeRefinement=d.action;
      const base=refineDecision(view,actor,d,'control').action;
      d.action=base;
      if(view.active===seat){
        counter.begin(actor===seat?view:sim.observe(seat),seat,sim.version,chooser,executor,{page:Number(page),lineup});
        if(actor!==seat)counter.plan?.interrupted();
        else d.action=counter.decide(view,actor,sim.version,base,[selectedBeforeRefinement,...d.alternatives??[]],prices.weights);
      }
      return;
    }
    if(outcome&&view.active===seat&&!view.preBattle&&view.phase===0&&start?.round!==view.round)start=sim.observe(seat);
    if(full&&view.firstPlayer&&!view.preBattle&&view.active===seat){
      if(view.phase===0&&turnStart?.round!==view.round)turnStart=sim.observe(seat);
      if(actor!==seat)full.interrupted();
    }
    if(variant==='control'||actor!==seat){d.action=refineDecision(view,actor,d,'control').action;return;}
    if(opening){
      const a=refineDecision(view,actor,d,'control').action;
      d.action=a;
      if(!intervened&&a.type==='deployGrid'){
        const result=rankOpening(view,actor,a,opening.weights,prepared,response,balanced,trade);
        if(result){
          openings.push({...result.trace,version:sim.version});
          d.action=result.action;
          intervened=result.trace.changed;
        }
      }else if(response&&a.type==='reformUnit'&&!preservation.some(t=>t.changed)){
        const choice=protectMover(view,actor,a,d.alternatives??[],response,balanced,trade);
        if(choice){
          preservation.push({...choice.trace,version:sim.version});
          d.action=choice.action;
        }
      }else if(prepared&&a.type==='reformUnit'){
        const movement=executeOpening(view,actor,a,d.alternatives??[]);
        if(movement){
          assignments.push({...movement.trace,version:sim.version});
          d.action=movement.action;
        }
      }
      if(exchange&&response&&!trades.some(t=>t.kind===a.type&&t.changed)){
        const original=d.action;
        const choices=[a,...d.alternatives??[]].filter(c=>c!==original);
        const decision=selectTrade(view,actor,original,choices,exchange,response.weights,variant==='bargain');
        if(decision){
          d.action=decision.action;
          trades.push({...decision.trace,version:sim.version,original,selected:d.action});
        }
      }
      if(outcome&&response&&start&&start.round===view.round&&d.action.type==='reformUnit'&&!forecasts.some(f=>f.changed)){
        const original=d.action;
        const pick=trades.at(-1);
        const protect=variant!=='forecast'&&pick?.version===sim.version&&pick.changed&&pick.best.enemyMaterial>pick.base.enemyMaterial;
        const choice=selectOutcome(view,actor,start,original,[a,...d.alternatives??[]],outcome,response.weights,protect,variant==='closing'||!!team);
        if(choice){
          d.action=choice.action;
          forecasts.push({...choice.trace,version:sim.version,original,selected:d.action});
        }
      }
      if(team&&start){
        d.action=planner.decide(view,actor,start,sim.version,d.action,[a,...d.alternatives??[]],team);
      }
      if(full&&response&&turnStart){
        const link=planner.traces.at(-1);
        const locked=!!link?.accepted&&[link.version,link.executed,link.fire?.version].includes(sim.version);
        d.action=full.decide(view,actor,turnStart,sim.version,d.action,[a,...d.alternatives??[]],response.weights,locked);
      }
      // A reform can be accepted provisionally yet make phase completion impossible.
      if((variant==='bargain'||outcome)&&d.action.type==='reformUnit'&&view.phase===1){
        const valid=async(action:Extract<Action,{type:'reformUnit'}>)=>{
          const step=await sim.fork().dispatch(actor,action);
          return !invalidMovementPositions(step.after,new Set(action.moves.map(m=>m.id))).length;
        };
        if(!await valid(d.action)){
          const rejected=d.action;
          for(const other of [a,...d.alternatives??[]]){
            if(other.type==='reformUnit'&&other.id===rejected.id&&await valid(other)){
              d.action=other;
              break;
            }
          }
          if(d.action===rejected)throw Error('No phase-safe reform for '+rejected.id);
          correctedMoves.push(sim.version);
          if(full){
            full.interrupted();
            if(full.changes.at(-1)?.version===sim.version)full.changes.pop();
          }
          if(trades.at(-1)?.version===sim.version)trades.pop();
          if(forecasts.at(-1)?.version===sim.version)forecasts.pop();
        }
      }
      return;
    }
    if(variant==='explore'){
      const a=refineDecision(view,actor,d,'control').action;
      d.action=a;
      if(!intervened&&a.type==='deployGrid'){
        d.action=exploreOpening(view,actor,a,placements++,ordinal);
        intervened=d.action!==a;
      }
      return;
    }
    if(specialists){
      const original=refineDecision(view,actor,d,'control').action;
      const alternative=challenger(original,[d.action,...d.alternatives??[]]);
      d.action=original;
      if(!alternative||used.has(original.type))return;
      const pair=tacticalPair(view,actor,d.plan,original,alternative);
      if(!pair)return;
      const {kind,x}=pair,gain=predict(specialists.weights[kind],x);
      const changed=acceptTactic(kind,x,gain,variant!=='specialists',variant==='evidence');
      tactical.push({version:sim.version,kind,round:view.round,x,gain,changed});
      if(changed){d.action=alternative;used.add(kind);}
      return;
    }
    if(paired){
      const result=pairedDecision(view,actor,d,paired);
      d.action=result.action;
      if(result.trace)effects.push({...result.trace,version:sim.version});
      return;
    }
    const result=await planConsequences(view,actor,d,2,variant!=='pilot',session);
    d.action=result.action;
    if(!result.trace)return;
    const changed=contentHash(result.trace.original)!==contentHash(d.action);
    trace.push({...result.trace,version:sim.version,changed});
    console.log(name,sim.version,result.trace.kind,result.trace.reason,result.trace.failure??'',changed);
  }
});
const replay=await replayTape(scenario.config,game.tape);
const points=([1,2] as const).map(i=>{
  const p=game.state.scores?.[i];return (p?.primary??0)+(p?.secondary??0)+(p?.battleReady??0);
});
const report={name,lineup,...(chooser?{chooserHash:contentHash(chooser),plans:counter.choices,adjustments:counter.changes}:{}),...(full?{turnHash:contentHash(turnModel),generalHash:general?contentHash(general):undefined,turns:full.revisions,turnChanges:full.changes,turnEvaluated:full.evaluated}:{}),...(team?{teamHash:contentHash(team),teams:planner.traces}:{}),...(outcome?{forecasts,outcomeHash:contentHash(outcome)}:{}),variant,seed,page,seat,...(exchange?{trades,correctedMoves,tradeHash:contentHash(exchange)}:{}),...(response?{preservation,responseHash:contentHash(response)}:{}),...(opening?{openings,assignments,modelHash:contentHash(opening)}:{}),...(specialists?{tactical,modelHash:contentHash(specialists)}:{}),...(paired?{effects,modelHash:contentHash(paired.model)}:{}),...(session&&'model' in session?{modelHash:contentHash(session.model)}:{}),first:game.state.firstPlayer,layout:game.state.layout?.id,points,
  digest:game.digest,commands:game.metrics.commands,finished:game.finished,round:game.state.round,illegal:game.illegal,
  failure:game.failure,fallback:game.decisions.filter(d=>d.fallback).length,replay:replay.ok,trace};
export type MatchReport=typeof report;
await writeFile(dir+name+'.json',JSON.stringify({report,tape:game.tape}));
assert.ok(replay.ok&&game.finished&&game.state.round===5&&!game.illegal&&!game.failure,game.failure);
console.log(name,points,game.metrics.commands);
