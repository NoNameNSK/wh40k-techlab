import { ResourceGate, stalled, type Sample } from './resources.ts';
import { type TrainingJournal, type Interruption } from './journal.ts';

export type Assignment = NonNullable<ReturnType<TrainingJournal['claim']>>;
export type Executor = {
  pid: number;
  result: Promise<{ data: unknown; replay?: Buffer }>;
  stop: (reason: Interruption) => void;
};
export type Launch = (job: Assignment, progress: () => void) => Executor;

export class TrainingQueue {
  journal: TrainingJournal;
  launch: Launch;
  gate = new ResourceGate();
  active = new Map<string,{ worker: Executor; progress: number; stop?: Interruption }>();
  constructor(journal: TrainingJournal, launch: Launch) {
    this.journal = journal;
    this.launch = launch;
  }
  pids() { return Array.from(this.active.values(), row => row.worker.pid); }
  stop(id: string, reason: Interruption) {
    const row = this.active.get(id);
    if (!row || row.stop) return;
    row.stop = reason;
    this.journal.interrupt(id,reason);
    row.worker.stop(reason);
  }
  pause(reason: Interruption) {
    if (reason === 'manual') this.journal.set('manual',true);
    for (const id of this.active.keys()) this.stop(id,reason);
  }
  tick(cycle: number, rules: string, sample: Sample, now = Date.now()) {
    const journal = this.journal;
    const {slots,reason,limit} = this.gate.sample(journal,sample,this.active.size);
    journal.set('limit',limit);
    for (const [id,row] of this.active) {
      if (stalled(row.progress,now,false)) this.stop(id,'stalled');
      else if (reason) this.stop(id,reason === 'manual' ? 'manual' : 'resources');
    }
    if(!cycle) return;
    for (let n=0; n<slots; n++) {
      const job = journal.claim(cycle,rules);
      if (!job) break;
      const id = job.id;
      try {
        const worker = this.launch(job, () => {
          const entry = this.active.get(id);
          if (entry) entry.progress = Date.now();
        });
        const row: {worker: Executor; progress: number; stop?: Interruption} = {worker,progress:now};
        this.active.set(id,row);
        void worker.result.then(({data,replay}) => {
          if (!row.stop) journal.finish(id,data,replay);
        }).catch(error => {
          if (!row.stop) {
            journal.interrupt(id,'engine');
            journal.log('worker-error',{id,code:error instanceof Error ? error.name : 'error'});
          }
        }).finally(()=>this.active.delete(id));
      } catch (e) {
        journal.interrupt(id,'engine');
        throw e;
      }
    }
  }
}
