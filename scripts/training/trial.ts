// One local experiment. Never collect more data, start another cycle or publish.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { constants,setPriority } from 'node:os';
import { join,resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { aiEvaluationVersion, policyFingerprint as hash } from '../../apps/server/ai-evaluation-version.ts';
import { activeTacticalPolicy as stock } from '../../apps/server/ai-tactical-policy.ts';
import { rosterDateWindow } from '../../apps/server/listhammer.ts';
import { assignments } from '../ai-tournament.ts';
import { readObject } from './archive.ts';
import { Coordinator,latest } from './coordinator.ts';
import { type Example, type Scenario, eligiblePairs,splitCorpus,trainingPack } from './corpus.ts';
import { schedule, type Plan } from './cycle.ts';
import { dashboard,state } from './dashboard.ts';
import { executor } from './executor.ts';
import { TrainingJournal } from './journal.ts';
import { TrainingQueue } from './queue.ts';
import { monitor } from './resources.ts';

function inputs(source:string) {
  const db=new DatabaseSync(join(source,'training.sqlite'),{readOnly:true});
  try {
    const get=(name:string)=>JSON.parse(String(db.prepare('SELECT value FROM settings WHERE name=?').get(name)?.value));
    const {earliest,today}=rosterDateWindow(new Date());
    const examples=Object.values<string>(get('lists')).map(h=>readObject(source,h,false) as Example)
      .filter(x=>x.source.date>=earliest && x.source.date<=today);
    const previous:Scenario[]=[...get('played'),...get('disclosed')];
    for(const {input} of db.prepare("SELECT input FROM jobs WHERE stage IN ('replay','validate')").all()){
      const scenario=JSON.parse(String(input)).pair?.scenario;
      if(scenario) previous.push(scenario);
    }
    return {examples,previous};
  } finally { db.close(); }
}

async function prepare(source:string,home:string,rules:string) {
  if(existsSync(home)) throw Error('Для нового эксперимента нужен новый каталог');
  const {examples,previous}=inputs(source);
  const {layouts,missions}=await trainingPack();
  const seen=new Set(previous.map(s=>hash(s)));
  const pairs=eligiblePairs(examples,layouts,missions).filter(p=>!seen.has(hash(p.scenario)));
  const split=splitCorpus(pairs,previous);
  if(!split.ready) throw Error('Недостаточно данных '+split.missing.join('/'));
  mkdirSync(home,{recursive:true});
  const journal=new TrainingJournal(home);
  try{
    journal.set('disclosed',previous);
    const plan=schedule(journal,split,examples,1,rules,stock,0,'attackPressure');
    const games=assignments(plan.final);
    const manifest=hash(plan);
    journal.set('experiment',manifest);
    journal.log('start',{cycle:1,group:plan.group,base:stock.version,manifest});
    writeFileSync(join(home,'schedule.json'),JSON.stringify({rules,manifest,base:hash(stock),games},null,2));
    console.log({home,examples:examples.length,manifest,games:games.length});
  } finally { journal.close(); }
}

async function run(home:string,rules:string) {
  if(!existsSync(join(home,'schedule.json'))) throw Error('Нет расписания эксперимента');
  const journal=new TrainingJournal(home);
  try {
    const cycle=latest(journal);
    if(!cycle || cycle.id!==1 || cycle.rules!==rules || cycle.manifest!==journal.get('experiment',''))
      throw Error('Несовместимый эксперимент');
    const plan:Plan=JSON.parse(journal.read(cycle.manifest).toString());
    if(hash(plan.base)!==hash(stock)) throw Error('Изменился штатный профиль');
    const queue=new TrainingQueue(journal,executor(journal,home));
    const coordinator=new Coordinator(queue,rules);
    const sample=monitor(home);
    const server=dashboard(journal,home,0);
    const stop=()=>{stopping=true;};
    let stopping=false;
    process.once('SIGINT',stop);
    process.once('SIGTERM',stop);
    try {
      let stage='';
      while(!stopping && !existsSync(join(home,'stop'))){
        const row=latest(journal)!;
        if(row.stage!==stage) {
          stage=row.stage;
          console.log(new Date().toISOString(),stage);
        }
        if(['finished','failed','rejected'].includes(stage)) break;
        if(!['replay','validate','fit','tournament'].includes(stage)) throw Error('Недопустимый этап');
        const resources=await sample(queue.pids(),journal.clean().full);
        if(latest(journal)?.stage!==stage) continue;
        await coordinator.tick(resources);
        if(!queue.active.size) journal.set('saving',false);
        await sleep(5000);
      }
    } finally {
      server.close();
      queue.pause('shutdown');
      await Promise.allSettled([...queue.active.values()].map(w=>w.worker.result));
      const result=state(journal,1);
      writeFileSync(join(home,'result.json'),JSON.stringify(result,null,2));
      console.log(result.stage,result.scores??result.progress);
      if(result.stage==='failed') process.exitCode=1;
    }
  } finally { journal.close(); }
}

const [mode,directory,source]=process.argv.slice(2);
if(!directory || !['prepare','run'].includes(mode)) throw Error('Укажите prepare или run и каталог');
setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
const {rulesFingerprint}=await aiEvaluationVersion();
if(mode==='prepare' && source) await prepare(realpathSync(source),resolve(directory),rulesFingerprint);
else if(mode==='run') await run(resolve(directory),rulesFingerprint);
else throw Error('Укажите каталог с исходными ростерами');
