import { readFileSync,writeFileSync } from 'node:fs';
import { zstdDecompressSync } from 'node:zlib';
import { counteroffensiveOptions, counteroffensiveOwner, fightOrder } from '@techlab/protocol';
import { MatchError, applyAction } from '../apps/server/match.ts';
import { UnrecordedMatchRoll, withRecordedMatchRandom } from '../apps/server/match-random.ts';

const [prefix,...files]=process.argv.slice(2);
const results=[];
for(const file of files){
 const es=JSON.parse(zstdDecompressSync(readFileSync(file))).events.filter(e=>!e.voided);
 const key=id=>typeof id==='string'?id.split('-').slice(0,2).join('-'):'';
 const short=file.split('/').slice(-2).join('/');
 for(const [i,e] of es.entries()){
  if(!i||!e.label.startsWith('Counteroffensive · пропуск'))continue;
  const before=es[i-1],s=before.after,actor=counteroffensiveOwner(s);
  if(actor!==e.actor||s.phase!==4)continue;
  const order=fightOrder(s),plan=counteroffensiveOptions(s,actor);
  const opponentsActFirst=order.next===3-actor;
  const rest=es.slice(i+1);
  const fight=rest.slice(0,rest.findIndex(x=>x.after.round!==s.round||x.after.active!==s.active||x.after.phase!==4)===-1?rest.length:
    rest.findIndex(x=>x.after.round!==s.round||x.after.active!==s.active||x.after.phase!==4));
  const variants=[];
  const row={file:short,at:before.version,event:e.version,actor,active:s.active,round:s.round,cp:s.scores?.[actor]?.cp??0,
    first:order.next??null,opponentsActFirst,variants};
  for(const choice of plan?.choices??[]){
   const ordinary=choice.costs.some(c=>c.cost===2&&!c.ability&&!c.discount&&!c.stratagem);
   if(!ordinary)continue;
   const id=choice.unit;
   const initial=s.models.filter(m=>key(m.id)===id&&m.wounds>0&&m.position);
   const loss=fight.find(q=>!q.after.models.some(m=>key(m.id)===id&&m.wounds>0&&m.position));
   const used=fight.find(q=>q.after.fighting?.used.includes(id));
   const action={type:'resolveCounteroffensive',id:choice.source.id};
   let witness,error;
   try {const r=withRecordedMatchRandom([],()=>applyAction(s,es.slice(0,i),actor,action,[s.layout],s.missions.pack),true);witness=r.label;}
   catch(e){if(!(e instanceof MatchError||e instanceof UnrecordedMatchRoll))throw e;error=e.message;}
   variants.push({id,name:choice.source.unit,models:initial.length,hp:initial.reduce((z,m)=>z+m.wounds,0),
     naturalActivation:used?.version??null,removedAt:loss?.version??null,
     diedBeforeActivation:!!loss&&(!used||loss.version<used.version),witness,error,action});
  }
  results.push(row);
  const target=opponentsActFirst&&variants.filter(x=>x.witness&&x.diedBeforeActivation).sort((a,b)=>a.hp-b.hp)[0];
  if(target&&prefix!=='-'){
   const tag=short.split('/')[0];
   writeFileSync(`${prefix}-${tag}-${before.version}.json`,JSON.stringify({version:before.version,actor,
     best:{eight:{decision:{action:{type:'resolveCounteroffensive'},reason:'Исходный пропуск'} }},
     primaryReference:{all:{decision:{action:target.action,reason:'Проверить прерывание до потери отряда'}}}},null,2)+'\n');
  }
 }
}
console.log(JSON.stringify(results,null,2));
