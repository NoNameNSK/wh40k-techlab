import { execFile } from 'node:child_process';
import { cpus, freemem } from 'node:os';
import { statfsSync } from 'node:fs';
import { promisify } from 'node:util';
import type { TrainingJournal } from './journal.ts';

export type Sample = { cpu: number; ram: number; disk: number; peak: number; full: boolean };
const GiB = 1024 ** 3;

export function memoryByWorker(tree: { id: number; parent: number; bytes: number }[], roots: number[]) {
  const parents = new Map(tree.map(p => [p.id, p.parent]));
  const totals = new Map(roots.map(id => [id,0]));
  for (const row of tree) {
    let id: number | undefined = row.id;
    const visited = new Set<number>();
    while (id && !visited.has(id)) {
      if (totals.has(id)) { totals.set(id, totals.get(id)! + row.bytes); break; }
      visited.add(id);
      id = parents.get(id);
    }
  }
  return Math.max(0,...totals.values());
}

const usage = () => cpus().reduce(({idle,total},{times}) => ({
  idle:idle + times.idle, total:total + Object.values(times).reduce((x,y) => x+y,0)
}), {idle:0,total:0});

export function monitor(home: string) {
  let prev = usage(), peak = 0;
  return async (pids: number[], full: boolean): Promise<Sample> => {
    if (pids.length && process.platform === 'win32') {
      const script = 'ConvertTo-Json -Compress -InputObject @(Get-CimInstance Win32_Process | ' +
        'ForEach-Object { @{id=$_.ProcessId;parent=$_.ParentProcessId;bytes=[double]$_.WorkingSetSize} })';
      const {stdout} = await promisify(execFile)('powershell.exe',['-NoProfile','-NonInteractive','-Command',script],
        {windowsHide:true,timeout:4500});
      peak = Math.max(peak, memoryByWorker(JSON.parse(stdout),pids) / GiB);
    }
    const now = usage();
    const cpu = 100 * (1 - (now.idle-prev.idle)/Math.max(1,now.total-prev.total));
    prev = now;
    const fs = statfsSync(home);
    return {cpu,ram: freemem()/GiB,disk:fs.bavail*fs.bsize/GiB,peak,full};
  };
}

export class ResourceGate {
  limit = 1;
  private high = 0;
  private quiet = 0;
  sample(journal: TrainingJournal, sample: Sample, running: number) {
    const {cpu,ram,disk,peak,full} = sample;
    journal.set('resources',sample);
    this.high = cpu > 85 ? this.high + 1 : 0;
    const shortage = full ? 'quota' : disk < 10 ? 'disk' : ram < 4 ? 'memory' : this.high >= 6 ? 'cpu' : '';
    const safe = cpu < 60 && !shortage && ram >= 4 + Math.max(peak,2);
    this.quiet = safe ? this.quiet + 1 : 0;
    if (shortage) {
      this.limit = 1;
      journal.set('paused',shortage);
    }
    const manual = journal.get('manual',false);
    if (this.quiet >= 12) {
      if (journal.get('paused','')) journal.set('paused','');
      else if (!manual && running >= this.limit && peak > 0) this.limit = Math.min(4,this.limit+1);
      this.quiet = 0;
    }
    const reason = manual ? 'manual' : journal.get('paused','');
    const slots = reason ? 0 : Math.max(0, Math.min(this.limit-running, Math.floor((ram-4)/Math.max(peak,2))));
    return {slots,reason,limit:this.limit};
  }
}

export function stalled(lastProgress: number, now: number, paused: boolean) {
  return !paused && now-lastProgress >= 300_000;
}
