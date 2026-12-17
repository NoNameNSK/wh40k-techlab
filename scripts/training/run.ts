import { readFileSync,existsSync } from 'node:fs';
import { constants,setPriority } from 'node:os';
import { resolve,join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { TrainingJournal } from './journal.ts';
import { monitor } from './resources.ts';
import { TrainingQueue } from './queue.ts';
import { Coordinator } from './coordinator.ts';
import { executor } from './executor.ts';
import { dashboard } from './dashboard.ts';
import { aiEvaluationVersion } from '../../apps/server/ai-evaluation-version.ts';
import { client } from '../../apps/server/ai-channel.ts';

setPriority(constants.priority.PRIORITY_BELOW_NORMAL);
const home=resolve(process.argv[2]??join(process.env.LOCALAPPDATA!,'NadvalCyberFly','Training'));
const file=join(home,'config.json');
const config=existsSync(file)?JSON.parse(readFileSync(file,'utf8').replace(/^\uFEFF/,'')):{};
const exchange=config.publish===true?client(config.origin,{privateKey:join(config.keys,'trainer.key'),
  peerKey:join(config.keys,'server.pub')}):undefined;
const {rulesFingerprint}=await aiEvaluationVersion();
const journal=new TrainingJournal(home);
const queue=new TrainingQueue(journal,executor(journal,home));
const trainer=new Coordinator(queue,rulesFingerprint,exchange);
if(config.repair===true && !exchange) {
  trainer.repairHomes=[home,...(Array.isArray(config.repairSources)
    ? config.repairSources.filter((path:unknown)=>typeof path==='string').map((path:string)=>resolve(home,path)) : [])];
}
const sample=monitor(home);
const server=dashboard(journal,home,config.port??4737);
let stopping=false;
for(const signal of ['SIGTERM','SIGINT'] as const) process.on(signal,()=>{stopping=true;});
try{
  journal.log('online',{rules:rulesFingerprint,publishing:!!exchange});
  if(trainer.repairHomes.length) journal.log('repair',{reason:'monitoring'});
  while(!stopping&&!existsSync(join(home,'stop'))){
    const time=Date.now();
    const resources=await sample(queue.pids(),journal.clean().full);
    await trainer.tick(resources);
    if(!queue.active.size) journal.set('saving',false);
    await sleep(Math.max(250,5000-(Date.now()-time)));
  }
}finally{
  server.close();
  queue.pause('shutdown');
  await Promise.allSettled([...queue.active.values()].map(w=>w.worker.result));
  journal.log('stopped',{});
  journal.close();
}
