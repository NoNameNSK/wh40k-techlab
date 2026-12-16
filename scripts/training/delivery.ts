import { Rejected,type Status,type Exchange } from '../../apps/server/ai-channel.ts';
import type { Package } from '../../apps/server/ai-package.ts';
import type { TrainingJournal } from './journal.ts';

export function remember(j:TrainingJournal,s:Status){
  const last=j.get('serverSequence',0);
  for(const row of [...(s.transitions??[])].reverse()) {
    if(Number(row.seq)<=last) continue;
    j.log('transition',row.receipt);
    j.set('serverSequence',Number(row.seq));
  }
  j.set('server',{...s,time:Date.now()});
  j.set('offline',false);
  j.set('retry',0);
}
export async function deliver(j:TrainingJournal,exchange:Exchange,rules:string) {
  const paused=()=>j.get('manual',false)||j.get('paused','');
  const item=j.get<Package|null>('outbox',null);
  if(!item||paused()||j.get('retry',0)>Date.now()) return;
  let result:'confirmed'|'stale'|'rejected'='confirmed';
  try{
    let status=await exchange(item.id);
    if(status.receipt&&status.receipt.id!==item.id) throw Error('Mismatched receipt');
    remember(j,status);
    if(!status.receipt){
      if(status.generation!==item.generation||status.active!==item.base||item.rules!==rules||
        status.rules!==rules||status.serial>=item.serial) result='stale';
      else {
        if(paused()) return;
        status=await exchange(item.id,item);
        if(status.receipt?.id!==item.id) throw Error('Missing receipt');
        remember(j,status);
      }
    }
    if(status.receipt&&status.active!==status.receipt.active) result='stale';
  }catch(e){
    if(!(e instanceof Rejected)){
      j.set('offline',true);
      j.set('retry',Date.now()+60000);
      return;
    }
    j.log('refused',{id:item.id,reason:e.message});
    result='rejected';
  }
  j.log('delivery',{id:item.id,result,kind:item.kind});
  return result;
}
