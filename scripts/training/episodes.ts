// Local dry run. Rebuild isolated positions from roster data only. No saved
// policy, previous game state, coordinator or tournament can enter this path.
import { DatabaseSync } from 'node:sqlite';
import { join, resolve } from 'node:path';
import { initial, layout, type MatchEvent, type Roster, type Snapshot } from '@techlab/protocol';
import { activeTacticalPolicy as base } from '../../apps/server/ai-tactical-policy.ts';
import { candidates } from '../../apps/server/ai-policy.ts';
import { shotMenu } from '../../apps/server/ai-shooting-policy.ts';
import { applyAction } from '../../apps/server/match.ts';
import { withEvaluationSeed } from '../../apps/server/match-random.ts';
import { aiEvaluationVersion, policyFingerprint as hash } from '../../apps/server/ai-evaluation-version.ts';
import { rosterDateWindow } from '../../apps/server/listhammer.ts';
import { transferScenario } from '../ai-transfer.ts';
import { readObject } from './archive.ts';
import { type Example, parseArmy } from './corpus.ts';
import { learn, visibleFrame, type Trace } from './learning.ts';

function readLists(home:string) {
  const db=new DatabaseSync(join(home,'training.sqlite'),{readOnly:true});
  try {
    const row=db.prepare("SELECT value FROM settings WHERE name='lists'").get();
    if(!row) throw Error('В каталоге нет исходных ростеров Listhammer');
    const {earliest,today}=rosterDateWindow(new Date());
    return Object.entries<string>(JSON.parse(String(row.value))).sort(([a],[b])=>a.localeCompare(b))
      .flatMap(([id,h])=>{
        const {source,roster}=readObject(home,h,false) as Example;
        if(source.id!==id) throw Error('Идентификатор ростера не совпадает');
        if(source.date<earliest || source.date>today) return [];
        const army=parseArmy(roster);
        // Single-model units fit on the exercise board without a formation planner.
        const units=army.roster.filter(u=>u.attachedTo==null && !u.enhancements?.length && u.points &&
          u.models.length===1 && u.models[0].count===1 && u.models[0].footprint?.shape==='round' &&
          u.models[0].footprint.diameter<=100);
        return units.length && army.armyFaction ? [{faction:army.armyFaction,units}] : [];
      });
  } finally {db.close();}
}

const board=layout.parse({id:'practice-range',name:'Учебное поле',terrain:[],objectives:[]});
function exercise(left:Roster,right:Roster,factions:Snapshot['armyFactions'],index:number):Trace|undefined {
  let roster=applyAction(initial,[],1,{type:'setRoster',roster:left},[board]).state;
  roster=applyAction(roster,[],2,{type:'setRoster',roster:right},[board]).state;
  const state:Snapshot={...roster,layout:board,round:5,firstPlayer:2,active:1,phase:2,pending:null,
    armyFactions:factions,setup:{sideWinner:1,defender:1,ready:[],declared:[]},
    scores:{1:{primary:0,secondary:0,cp:0},2:{primary:0,secondary:0,cp:0}},
    models:roster.models!.map(m=>({...m,position:{
      x:m.owner===1?20:34,
      y:(m.owner===1?left:right).length===1?20:m.id.split('-')[1]==='0'?16:24,
    }}))};
  const version=100+index;
  const events:MatchEvent[]=[{actor:1,version,after:state,voided:false,label:'Учебная позиция'}];
  const menu=shotMenu(candidates({...visibleFrame(state,events,1),tacticalPolicy:base}));
  const ids=menu.map(({action:a})=>a.type==='proposeShot'?(left.length===1?a.target:a.attacker):undefined);
  if(new Set(ids).size<2 || new Set(menu.map(d=>hash(d.aim))).size<2) return;
  const first=menu[0];
  const result=withEvaluationSeed(version,()=>applyAction(state,events,1,first.action,[board]));
  events.push({actor:1,version:version+1,after:result.state,voided:false,label:result.label});
  const applied:Trace['applied']=[];
  applied[1]=first;
  return {events,applied,scenario:transferScenario(state),hash:hash(events)};
}

const home=resolve(process.argv[2]??join(process.env.LOCALAPPDATA!,'NadvalCyberFly','Training'));
const lists=readLists(home);
const train:Trace[]=[];
const seen=new Set<string>();
const counts={shooter:0,target:0};
const armed=(u:Roster[number])=>u.models[0].weapons?.some(w=>(w.range??0)>=18);
for(const kind of ['target','shooter'] as const){
  for(let i=0;i<lists.length && counts[kind]<6;i++){
    const own=lists[i], guns=own.units.filter(armed);
    const left=guns.slice(0,kind==='target'?1:2);
    if(left.length!==(kind==='target'?1:2)) continue;
    const rival=lists.slice(i+1).concat(lists.slice(0,i)).find(r=>r.faction!==own.faction &&
      r.units.length>=(kind==='target'?2:1));
    if(!rival) continue;
    const right=rival.units.slice(0,kind==='target'?2:1);
    const key=hash([own.faction,left,rival.faction,right]);
    if(seen.has(key)) continue;
    seen.add(key);
    const trace=exercise(left,right,{1:own.faction,2:rival.faction},train.length);
    if(trace){train.push(trace);counts[kind]++;}
  }
}
if(!train.length) throw Error('Нет подходящих пар для учебной стрельбы');
const result=learn('shootingWeights',base,train,[]);
console.log(JSON.stringify({mode:'practice',rules:(await aiEvaluationVersion()).rulesFingerprint,
  base:base.version,counts,positions:result.samples.length,
  rollouts:result.samples.reduce((s,p)=>s+p.options.length*3,0),
  informative:result.samples.filter(p=>p.verdict!=='tie').length,
  candidate:result.candidate.version,weights:result.candidate.shootingWeights,
  complete:result.evidence.complete,accepted:result.accepted},null,2));
if(!result.evidence.complete) process.exitCode=1;
