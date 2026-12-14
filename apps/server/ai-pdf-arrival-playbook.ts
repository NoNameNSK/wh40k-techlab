import { normalizeKeyword, type Seat, type Snapshot } from '@techlab/protocol';
import type { Decision } from './ai-policy.ts';

function unitIndex(id: string) {
  return Number(id.split('-')[1]);
}

// An experimental offline playbook for the owner's exact Tyranids list
// (Tyranids-11ed-2000, pages 14–15), not a new general rule. Only order
// already generated reserve options; the match reducer remains authoritative.
export function orderTyranidGuideArrivals(state: Snapshot, actor: Seat, choices: Decision[]) {
  if (!state.firstPlayer || state.preBattle || state.phase !== 1 || state.active !== actor || state.pending ||
      !state.rosterDetachments?.[actor]?.some(x => normalizeKeyword(x) === 'subterranean assault') ||
      !['arriveUnit','request'].includes(choices[0]?.action.type ?? '')) return choices;
  const roster = state.armies?.[actor] ?? [];
  const signature = [
    [0,'Hive Tyrant'],[1,'Trygon'],[2,'Trygon'],[3,'Mawloc'],[4,'The Red Terror'],
    [5,'Raveners'],[6,'Haruspex'],[9,'Biovores'],[13,'Maleceptor'],
  ] as const;
  if(roster.length!==14 || signature.some(([i,name]) => normalizeKeyword(roster[i]?.name ?? '') !== normalizeKeyword(name)) ||
     !roster[2]?.enhancements?.some(x => normalizeKeyword(x) === 'vanguard intellect')) return choices;
  const eligible = (predicate: (a: Extract<Decision['action'],{type:'arriveUnit'}>) => boolean) =>
    choices.find(d => d.action.type === 'arriveUnit' && predicate(d.action));
  let preferred: Decision | undefined, why: string | undefined;
  if (state.round === 1) {
    preferred = eligible(a=>unitIndex(a.id)===2 && a.mode!=='aggressive' && !a.tunnelMarker);
    why='План Tyr06 · первый выход Vanguard Intellect';
  } else if (state.round === 2) {
    const wasHere = (i: number) => {
      const a=state.arrivals?.[actor+'-'+i];
      return !!a && a.round===state.round && a.active===actor;
    };
    if(!wasHere(3)){
      preferred=eligible(a=>unitIndex(a.id)===3 && !a.tunnelMarker);
      why='План Tyr06 · сначала обычный выход Mawloc';
    } else if(!wasHere(6)){
      preferred=eligible(a=>unitIndex(a.id)===6 && !!a.tunnelMarker);
      why='План Tyr06 · Haruspex через подтверждённый тоннель';
    }
  }
  if(!preferred||!why||preferred===choices[0])return choices;
  return [{...preferred,reason:[preferred.reason,why].filter(Boolean).join(' · ')},...choices.filter(x=>x!==preferred)];
}
