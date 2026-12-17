import { randomUUID } from 'node:crypto';
import { policyFingerprint as hash } from '../../apps/server/ai-evaluation-version.ts';
import { activeTacticalPolicy as builtin,type TacticalPolicy } from '../../apps/server/ai-tactical-policy.ts';
import { listFactions } from '../../apps/server/listhammer.ts';
import type { Exchange,Status } from '../../apps/server/ai-channel.ts';
import { eligible, packageSchema,policyVariant } from '../../apps/server/ai-package.ts';
import { auditTournament,scenarioSchema,tournamentSchema } from '../ai-tournament.ts';
import { collectPage,coverage,eligiblePairs,loadExamples,prioritizeMatchups,splitCorpus,trainingPack,type Scenario } from './corpus.ts';
import { type Fit,type Plan,type Result,hypothesis,results,schedule } from './cycle.ts';
import { type Stage,type TrainingJournal } from './journal.ts';
import { groups } from './learning.ts';
import { deliver,remember } from './delivery.ts';
import type { TrainingQueue } from './queue.ts';
import { checkRepairs, preferRepair, scheduledRepair } from './repair.ts';
import type { Sample } from './resources.ts';

type Cycle={id:number;manifest:string;stage:Stage;rules:string};
export function latest(j:TrainingJournal){
  return j.db.prepare('SELECT * FROM cycles ORDER BY id DESC LIMIT 1').get() as Cycle|undefined;
}
export function activeBase(j:TrainingJournal) {
  const server=j.get<Status|null>('server',null);
  return {base:server?.policy??builtin,generation:server?.generation??0};
}
function end(j:TrainingJournal,cycle:number,reason:string,stage:Stage='rejected') {
  j.log('outcome',{cycle,reason});
  j.stage(cycle,stage);
  j.set('wait',reason);
}
function finishTournament(j:TrainingJournal,plan:Plan,stage:'tournament'|'verify',connected:boolean) {
  const cycle=plan.cycle;
  const fit=results<Fit>(j,cycle,'fit')[0];
  const reverse=stage==='verify';
  const candidate=reverse?plan.base:fit.candidate,baseline=reverse?fit.candidate:plan.base;
  const schedule=reverse?plan.audit:plan.final;
  const matches=results<Result>(j,cycle,stage).map(r=>r.match);
  for(const match of matches) j.read(match.replayHash);
  const tournament=tournamentSchema.parse({matches,schedule,training:reverse?
    plan.training.concat(plan.final.map(e=>e.scenario)):plan.training});
  const initial=j.get('elo:'+hash(baseline),1000);
  const verdict=auditTournament(tournament,candidate,baseline,plan.rules,initial);
  const report=j.save(JSON.stringify({tournament,candidate,baseline,rules:plan.rules,initial,verdict}),'result');
  j.transaction(()=>{
    if(verdict.valid){
      j.set('elo:'+hash(candidate),verdict.elo.candidate);
      j.set('elo:'+hash(baseline),verdict.elo.baseline);
    }
    j.log('tournament',{cycle,stage,report,passed:verdict.passed,failures:verdict.failures,
      elo:verdict.valid?verdict.elo:undefined});
    if(!verdict.valid||!reverse&&!verdict.passed) return end(j,cycle,verdict.failures.join(','));
    if(!connected) return end(j,cycle,'diagnostic-only','finished');
    const server=j.get<Status|null>('server',null)!;
    const item=packageSchema.parse({id:randomUUID(),generation:plan.generation+Number(reverse),
      serial:server.serial+1,rules:plan.rules,base:hash(baseline),target:hash(candidate),tournament,
      ...(reverse?{kind:'audit'}:{kind:'release',evidence:fit.evidence,change:{group:fit.group,value:candidate[fit.group]}})});
    j.set('outbox',item);
    j.stage(cycle,'publish');
  });
}

export function tournamentBlock(plan:Plan,fit:Fit) {
  if(fit.group!==plan.group || fit.base!==plan.base.version) return 'incompatible-base';
  if(!fit.evidence.complete) return 'simulation-incomplete';
  if(!fit.evidence.changed || hash(fit.candidate)===hash(plan.base)) return 'unchanged';
  if(fit.evidence.train<4 || fit.independent.length<4) return 'positions';
  const measurements=fit.independent.map(({replay,before,after})=>({replay,before,after}));
  if(fit.evidence.train!==fit.samples.length || hash(measurements)!==hash(fit.evidence.independent)) return 'invalid-validation';
  if(!fit.accepted || !eligible(fit.evidence)) return 'no-gain';
  const expected=policyVariant(plan.base,fit.group,fit.candidate[fit.group]);
  if(hash(expected)!==hash(fit.candidate)) return 'incompatible-candidate';
}

export function activateTournament(j:TrainingJournal,plan:Plan,stage:'tournament'|'verify'){
  const scenarios=(stage==='verify'?plan.audit:plan.final).map(p=>p.scenario);
  j.set('disclosed',[...j.get<Scenario[]>('disclosed',[]),...scenarios]);
  j.stage(plan.cycle,stage);
}

export class Coordinator {
  j:TrainingJournal;
  queue:TrainingQueue;
  rules:string;
  exchange?:Exchange;
  repairHomes:string[]=[];
  pack=trainingPack();
  constructor(queue:TrainingQueue,rules:string,exchange?:Exchange){
    this.j=queue.journal;this.queue=queue;this.rules=rules;this.exchange=exchange;
  }
  async collect(cycle:number) {
    const {j,exchange,rules}=this;
    if(j.get('retry',0)>Date.now()) return;
    if(this.repairHomes.length) {
      await checkRepairs(j,rules,this.repairHomes);
      if(j.get('manual',false)||j.get('paused','')) return;
    }
    const now=new Date();
    if(now.getTime()>=j.get('nextFetch',0)){
      const index=j.get('faction',0);
      await collectPage(j,now,listFactions[index%listFactions.length]);
      j.set('faction',index+1);
    }
    if(exchange){
      try{
        const s=await exchange();
        remember(j,s);
        if(s.rules!==rules||s.awaiting){
          j.set('wait',s.awaiting?'audit-required':'rules-mismatch');
          j.set('retry',Date.now()+60000);
          return;
        }
      }catch{j.set('offline',true);j.set('retry',Date.now()+60000);return;}
    }
    const data=loadExamples(j,now);
    const {layouts,missions}=await this.pack;
    const history=j.get<Scenario[]>('disclosed',[]);
    const played=j.get<Scenario[]>('played',[]);
    const pairs=eligiblePairs(data,layouts,missions);
    const known=new Set(played.map(s=>hash(s)));
    // A failed series is terminal. Never start the same failing opening in a new cycle.
    const failed=j.db.prepare("SELECT input FROM jobs WHERE status='failed'").all();
    for(const row of failed) {
      const pair=JSON.parse(String(row.input)).pair;
      if(pair) known.add(hash(pair.scenario));
    }
    const fresh=pairs.filter(p=>!known.has(hash(p.scenario)));
    const preferred=this.repairHomes.length ? preferRepair(j,fresh) : {pairs:fresh,regular:fresh};
    const ordered=preferred.retry?preferred.pairs:prioritizeMatchups(preferred.regular,played);
    let split=splitCorpus(ordered,history);
    if(!split.ready) split=splitCorpus(preferred.regular,history);
    j.set('coverage',coverage(data,layouts,played));
    j.set('missing',split.missing);
    const dataset=hash(data.map(x=>x.source.id).sort());
    if(!split.ready || j.get('plateau',false)&&j.get('dataset','')===dataset){
      j.set('wait',split.ready?'plateau':'data');
      j.set('retry',j.get('nextFetch',Date.now()+60000));
      return;
    }
    const {base,generation}=activeBase(j);
    const same=j.get('reference','')===hash(base);
    const current=same?j.get<TacticalPolicy>('current',base):base;
    const previous=same?j.get<TacticalPolicy|undefined>('previous',undefined):undefined;
    const group=groups[j.get('cycles',[]).length%groups.length];
    const plan=schedule(j,split,data,cycle,rules,base,generation,group,current,previous);
    const retry=preferred.retry;
    if(retry && hash(split.train[retry.game-1])===hash(retry.pair)) scheduledRepair(j,retry,cycle);
    j.set('reference',hash(base));
    j.set('dataset',dataset);
    j.set('plateau',false);
    j.set('wait','');
    j.log('start',{cycle,group,base:base.version,current:current.version,previous:previous?.version,
      generation,manifest:hash(plan)});
  }
  async tick(sample:Sample) {
    const {j,queue,rules,exchange}=this;
    const c=latest(j);
    const idle=!c||['finished','failed','rejected'].includes(c.stage);
    if(!idle&&c.rules!==rules) {queue.pause('shutdown');j.set('wait','rules-mismatch');return;}
    queue.tick(idle?0:c!.id,rules,sample);
    if(queue.active.size||j.get('manual',false)||j.get('paused','')) return;
    if(!c||idle) return this.collect((c?.id??0)+1);
    const plan:Plan=JSON.parse(j.read(c.manifest).toString());
    if(c.stage==='publish'){
      if(!exchange){j.set('wait','offline');return;}
      const delivery=await deliver(j,exchange,rules);
      if(!delivery) return;
      j.transaction(()=>{
        const kind=j.get('outbox',{kind:''}).kind;
        j.set('outbox',null);
        if(delivery==='confirmed'&&kind==='release') activateTournament(j,plan,'verify');
        else end(j,c.id,delivery,'finished');
      });
      return;
    }
    if(j.jobs(c.id).some(t=>t.stage===c.stage&&t.status!=='complete')) return;
    if(c.stage==='tournament'||c.stage==='verify') return finishTournament(j,plan,c.stage,!!exchange);
    j.transaction(()=>{
      if(c.stage==='replay'||c.stage==='validate'){
        const played=results<Result>(j,c.id,c.stage).map(x=>x.match.scenario);
        j.set('played',j.get<Scenario[]>('played',[]).concat(played));
        j.stage(c.id,c.stage==='replay'?'validate':'fit');
      } else if(c.stage==='fit'){
        const fit=results<Fit>(j,c.id,'fit')[0];
        const block=tournamentBlock(plan,fit);
        if(block && fit.accepted) return end(j,c.id,block,'failed');
        hypothesis(j,plan,fit);
        j.set('disclosed',plan.training.map(s=>scenarioSchema.parse(s)));
        if(block) return end(j,c.id,block);
        activateTournament(j,plan,'tournament');
      }
    });
  }
}
