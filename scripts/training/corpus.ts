import { parseEnv } from 'node:util';
import { readFile } from 'node:fs/promises';
import { command, initial, matchesMissionPair, type Layout, type MissionPack } from '@techlab/protocol';
import { loadConfiguration } from '../../apps/server/configuration.ts';
import { importListhammerList, listhammerRows, rosterDateWindow, validTrainingPoints } from '../../apps/server/listhammer.ts';
import { applyAction } from '../../apps/server/match.ts';
import { transferNovelty, transferScenario } from '../ai-transfer.ts';
import { hasAutomatedPrimaryMission } from '../ai-primary-coverage.ts';
import { digest, type TrainingJournal } from './journal.ts';

type Entry = Awaited<ReturnType<typeof listhammerRows>>[number];
export type Army = Awaited<ReturnType<typeof importListhammerList>>['action'];
export type Scenario = ReturnType<typeof transferScenario>;
export type Pair = { scenario: Scenario; ids: [string,string] };
export type Source = { id:string; date:string; faction:string; points:number };
export type Example = { roster: Army; source: Source };

export async function acceptList(entry: Entry, now: Date, importer = importListhammerList): Promise<Example> {
  const { earliest,today } = rosterDateWindow(now);
  if (entry.startDate < earliest || entry.startDate > today) throw Error('Дата турнира вне окна');
  const {action,source}=await importer(entry,1900);
  const points = action.roster.reduce((sum,unit)=>sum+(unit.points??0),0);
  if (!validTrainingPoints(points) || points!==source.points || !action.armyFaction ||
      !action.detachments?.length || action.dispositions?.length!==1) throw Error('Неполный состав или стоимость');
  applyAction(initial,[],2,action);
  return {roster:action,source:{id:digest(entry.listUid),date:entry.startDate,faction:entry.faction,points}};
}

export async function collectPage(journal: TrainingJournal, now: Date, faction?: string) {
  const keys=journal.get<Record<string,string>>('lists',{});
  const time = now.getTime();
  if (time < journal.get('nextFetch',0)) return;
  try {
    const rows=await listhammerRows(faction,true);
    const before=Object.keys(keys).length;
    for (const row of rows) {
      const id=digest(row.listUid);
      if (Object.hasOwn(keys,id)) continue;
      let sample;
      try { sample=await acceptList(row,now); }
      catch { continue; }
      keys[id]=journal.save(JSON.stringify(sample),'input');
    }
    journal.set('lists',keys);
    journal.log('collect',{added:Object.keys(keys).length-before});
    journal.set('fetchDelay',0);
    journal.set('nextFetch',time+60_000);
  } catch (e) {
    const delay=Math.min(3_600_000,Math.max(60_000,journal.get('fetchDelay',0)*2));
    journal.set('fetchDelay',delay);
    journal.set('nextFetch',time+delay);
    journal.log('fetch-wait',{delay,reason:e instanceof Error ? e.name : 'unknown'});
  }
}

export function loadExamples(journal: TrainingJournal, now:Date) {
  const {earliest,today}=rosterDateWindow(now);
  return Object.values(journal.get<Record<string,string>>('lists',{}))
    .map(h=>JSON.parse(journal.read(h).toString()) as Example)
    .filter(e=>e.source.date>=earliest && e.source.date<=today);
}

export function coverage(examples:Example[],layouts:Layout[], played:Scenario[]) {
  const counts = (values:string[]) => {
    const map = new Map<string,number>();
    for(const v of values) map.set(v,(map.get(v)??0)+1);
    return Object.fromEntries(map);
  };
  // An operational group, derived only from roster keywords and model count.
  function archetype({roster}:Army) {
    const models=roster.flatMap(u=>u.models);
    const count=models.reduce((s,m)=>s+m.count,0);
    if (count >= 80) return 'mass';
    if (models.filter(m=>m.keywords?.includes('VEHICLE')).reduce((s,m)=>s+m.count,0)*2>=count) return 'mechanized';
    return count<=30 ? 'elite' : 'mixed';
  }
  return {factions:counts(examples.map(x=>x.source.faction)),
    detachments:counts(examples.flatMap(x=>x.roster.detachments??[])),
    archetypes:counts(examples.map(x=>archetype(x.roster))),
    layouts:Object.fromEntries(layouts.map(l=>[l.id,played.filter(s=>s.layout===l.id).length]))};
}

export async function trainingPack() {
  const env=parseEnv(await readFile(new URL('../../data/armageddon.env', import.meta.url),'utf8'));
  const {layouts,missions}=await loadConfiguration(env.TECHLAB_LAYOUTS_FILE,env.TECHLAB_MISSIONS_FILE);
  if(!missions) throw Error('Нет пакета миссий');
  return {layouts,missions};
}

export function eligiblePairs(data: Example[], layouts:Layout[], missions:MissionPack) {
  const found = new Map<string,Pair>();
  // Match setup normalizes units before transferScenario fingerprints their composition.
  const prepared=data.flatMap(example=>{
    try {
      const state=applyAction(initial,[],1,example.roster).state;
      return [{...example,units:state.armies![1]}];
    } catch {return [];}
  });
  for (const [i,a] of prepared.entries()) for(const b of prepared.slice(i+1)) {
    const first=a.roster, second=b.roster;
    const x=first.dispositions?.[0], y=second.dispositions?.[0];
    if (!x || !y || a.source.id===b.source.id) continue;
    const left=missions.primary[x]?.[y], right=missions.primary[y]?.[x];
    if (!left || !right || ![left,right].every(hasAutomatedPrimaryMission)) continue;
    const maps=layouts.filter(m=>matchesMissionPair(m.missionPair,[left,right]));
    if(!maps.length) continue;
    const identity=transferScenario({...initial,layout:maps[0],armies:{1:a.units,2:b.units},
      armyFactions:{1:first.armyFaction,2:second.armyFaction},rosterDetachments:{1:first.detachments,2:second.detachments}});
    for(const layout of maps) {
      const scenario={...identity,layout:layout.id};
      if(transferNovelty(scenario,[]).independent) found.set(JSON.stringify(scenario),{scenario,ids:[a.source.id,b.source.id]});
    }
  }
  return [...found.values()];
}

// eligiblePairs is grouped by the first roster. Choosing distinct faction pairs
// in that order can still put the same faction in every game across cycles.
export function prioritizeMatchups(pairs:Pair[],played:Scenario[]) {
  const factions=new Map<string,number>(), matchups=new Map<string,number>();
  const sides=(s:Scenario):string[]=>{
    if(!s.factions) return [];
    try {
      const names=JSON.parse(s.factions);
      if(Array.isArray(names)&&names.length===2&&names.every(x=>typeof x==='string')) return names;
    } catch { /* Older records may have a single opaque matchup label. */ }
    return [s.factions];
  };
  for(const s of played) {
    if(s.factions) matchups.set(s.factions,(matchups.get(s.factions)??0)+1);
    for(const side of sides(s)) factions.set(side,(factions.get(side)??0)+1);
  }
  const ranked=pairs.map(pair=>{
    const names=sides(pair.scenario);
    const counts=names.map(name=>factions.get(name)??0);
    return {pair,names,peak:Math.max(0,...counts),total:counts.reduce((a,b)=>a+b,0),
      repeats:matchups.get(pair.scenario.factions!)??0};
  }).sort((a,b)=>a.peak-b.peak||a.repeats-b.repeats||a.total-b.total);
  const selected:Pair[]=[];
  const used=new Set<string>();
  // Prefer four disjoint matchups when available. Leave every other candidate
  // in the pool for splitCorpus to enforce all holdout and mission constraints.
  for(const {pair,names} of ranked) {
    if(names.length!==2||names[0]===names[1]||names.some(name=>used.has(name))) continue;
    if(selected.length>=2&&!transferNovelty(pair.scenario,selected.slice(0,2).map(p=>p.scenario)).independent) continue;
    selected.push(pair);
    for(const name of names) used.add(name);
    if(selected.length===4) break;
  }
  return selected.concat(ranked.map(r=>r.pair).filter(p=>!selected.includes(p)));
}

export function splitCorpus(pairs:Pair[], history:Scenario[]) {
  const distinct = [...new Map(pairs.map(p=>[JSON.stringify(p.scenario),p])).values()];
  const take = (n:number, excluded:Scenario[], reserved?:string) => {
    const allowed = distinct.filter(p=>p.scenario.missions!==reserved && transferNovelty(p.scenario,excluded).independent);
    // Spread each cohort over different matchups before taking another map of the same matchup.
    const first = new Map<string,Pair>();
    for(const p of allowed) if(!first.has(p.scenario.factions!)) first.set(p.scenario.factions!,p);
    return [...new Set([...first.values(),...allowed])].slice(0,n);
  };
  const train=take(2,[]);
  const validation=take(2,train.map(p=>p.scenario));
  const seen=[...history,...train.concat(validation).map(p=>p.scenario)];
  // Reserve a mission family for the second tournament before the first can exhaust it.
  const available = distinct.filter(p=>transferNovelty(p.scenario,seen).independent);
  const missions = [...new Set(available.map(p=>p.scenario.missions))];
  const possibilities = [undefined,...missions].map(reserved => {
    const final = take(25,seen,reserved);
    const audit = take(25,seen.concat(final.map(p=>p.scenario)));
    return {final,audit};
  });
  const {final,audit}=possibilities.sort((a,b)=>b.final.length+b.audit.length-a.final.length-a.audit.length)[0];
  const missing=[2-train.length,2-validation.length,25-final.length,25-audit.length];
  return {train,validation,final,audit,missing,ready:missing.every(n=>n===0)};
}

export function reveal(journal:TrainingJournal, pairs:Pair[]) {
  const history=journal.get<Scenario[]>('disclosed',[]);
  journal.set('disclosed',Array.from(new Map([...history,...pairs.map(p=>p.scenario)].map(p=>[JSON.stringify(p),p])).values()));
}

export function parseArmy(raw:unknown) {
  const action=command.shape.action.parse(raw);
  if(action.type!=='setRoster') throw Error('Ожидался ростер');
  return action;
}
