import { useEffect,useState } from 'react';
import { createRoot } from 'react-dom/client';
import { phases,totalPoints,type Snapshot } from '@techlab/protocol';
import { Board } from '../../../apps/web/battlefield';
import type { state } from '../dashboard';
import '../../../apps/web/style.css';
import './theme.css';

type Status=ReturnType<typeof state>&{csrf:string};
type Frame={state?:Snapshot;event:number;labels:string[];total?:number;removed?:boolean};
const titles:Record<string,string>={replay:'Обучающие партии',validate:'Проверочные партии',fit:'Подбор параметров',
  verify:'После выпуска',publish:'Подтверждение VPS',tournament:'Контрольный турнир',failed:'Ошибка',finished:'Завершён',
  rejected:'Отклонён',movementWeights:'Оценка перемещений',deploymentPressure:'Давление при расстановке',
  attackPressure:'Подготовка атаки при движении',shootingWeights:'Выбор стрелка и цели',
  shot:'Одна атака',turn:'До конца хода',reply:'С ответом соперника',
  memory:'Нехватка памяти',disk:'Нехватка места',cpu:'Высокая загрузка процессора',
  quota:'Лимит повторов',data:'Сбор ростеров',plateau:'Ожидание новых позиций','rules-mismatch':'Изменились правила',
  'audit-required':'Нужна проверка выпуска',offline:'Ожидание подключения',generation:'Пропущенный вариант',
  evaluation:'Ошибка оценки',best:'Лучший выбор',tie:'Равноценные варианты',outcome:'Итог',hypothesis:'Гипотеза',
  transition:'Версия VPS',critical:'Аварийный откат',audit:'Проверка после выпуска',release:'Выпуск',
  delivery:'Доставка',refused:'Отказ',diagnosis:'Диагностика',start:'Начало',complete:'Сохранён результат',collect:'Сбор данных',
  online:'Запуск',pause:'Пауза',resume:'Продолжение','worker-error':'Сбой расчёта','no-gain':'Нет прироста',
  repair:'Проверка исправлений',monitoring:'Включена',advanced:'Позиция пройдена',
  blocked:'Сбой воспроизводится',unavailable:'Не удалось проверить снимок',
  'missing-journal':'Не удалось открыть журнал','retry-scheduled':'Назначена повторная партия',
  stalled:'Пять минут без подтверждённого действия',engine:'Ошибка симуляции',
  'preflight-roster-mismatch':'Не совпал состав армии',
  'incompatible-base':'Изменилась базовая версия','incompatible-candidate':'Профиль изменён вне выбранной группы',
  'invalid-validation':'Проверка не совпала с измерениями',unchanged:'Без изменений',positions:'Мало примеров','simulation-incomplete':'Неполная симуляция'};
const title=(key?:string)=>key?titles[key]??key:'—';
const when=(time:unknown)=>time?new Date(Number(time)).toLocaleString('ru-RU'):'—';
async function request(path:string,headers?:Record<string,string>){
  const r=await fetch(path,headers?{method:'POST',headers}:{});
  if(!r.ok) throw Error('Локальная сессия недоступна. Откройте open.url из каталога тренера.');
  return r.json();
}
function Watch({id,start}:{id:string;start?:number}){
  const [frame,set]=useState<Frame>();
  const [index,seek]=useState(start);
  const [zoom,setZoom]=useState(100);
  useEffect(()=>{
    let active=true;
    let timer:number;
    async function read(){
      try{
        const next=await request('/watch/'+id+(index?'/'+index:''));
        if(active) set(next);
        if(next.removed||next.total) return;
      }catch{}
      if(active) timer=window.setTimeout(read,2000);
    }
    void read();
    return ()=>{active=false;clearTimeout(timer);};
  },[id,index]);
  const s=frame?.state;
  if(frame?.removed) return <p>Повтор удалён при очистке старых файлов. Итог матча сохранён.</p>;
  if(!s) return <p>Ожидание первого события…</p>;
  return <div className="spectate">
    <h2>Раунд {s.round} · Ход {s.active} · {phases[s.phase]} · {totalPoints(s.scores?.[1])} – {totalPoints(s.scores?.[2])} VP</h2>
    <p>Событие {frame.event} {frame.total&&' из '+frame.total}</p>
    {frame.total&&<input aria-label="Событие" type="range" min={1} max={frame.total} value={index??frame.total}
      onChange={e=>seek(+e.target.value)} />}
    <div className="map-grid"><div className="board-scroll"><Board snapshot={s} models={s.models} layout={s.layout} zoom={zoom} onZoom={setZoom}/></div>
      <ol>{frame.labels.slice().reverse().map((label,i)=><li key={i}>{label}</li>)}</ol></div>
  </div>;
}
type Totals=Pick<Status['progress'],'games'|'training'|'validation'>;
function completed(s:Status,stage?:string){
  return s.games.filter(g=>g.status==='complete'&&(!stage||g.stage===stage)).length;
}

// A coordinator already playing a match can serve the new UI before its next restart.
// Fetch its finished cycles only once, and never cache a running cycle.
const archived=new Map<number,Totals>();
async function getStatus(cycle:string):Promise<Status>{
  const s:Status=await request('/status'+(cycle?'/'+cycle:''));
  if(!s.progress){
    const counts=(row:Status)=>({games:completed(row),training:completed(row,'replay'),validation:completed(row,'validate')});
    const totals=counts(s);
    for(const c of s.cycles){
      const id=Number(c.id);
      if(id===s.id) continue;
      let past=archived.get(id);
      if(!past){
        past=counts(await request('/status/'+id));
        if(['failed','rejected','finished'].includes(String(c.stage))) archived.set(id,past);
      }
      totals.games+=past.games;
      totals.training+=past.training;
      totals.validation+=past.validation;
    }
    // Old responses contain only started games, so don't guess the size of a pending cohort.
    const started=(stage:string)=>s.games.filter(g=>g.stage===stage).length;
    s.progress={...totals,replay:started('replay'),validate:started('validate'),
      fit:s.stage==='fit'?'running':s.positions?'complete':undefined,accepted:undefined,
      positions:s.positions?.length,independent:undefined,failures:[]};
  }
  s.history=s.history.filter(e=>e.details.cycle===s.id||['transition','delivery','refused'].includes(e.event));
  return s;
}

function LiveScore({id}:{id:string}){
  const [label,setLabel]=useState('Подготовка поля');
  useEffect(()=>{
    let active=true,timer:number;
    async function refresh(){
      try{
        const frame:Frame=await request('/watch/'+id);
        const board=frame.state;
        if(active&&board){
          const round=board.firstPlayer?'Раунд '+board.round+' из 5':'Расстановка';
          setLabel([round,'Событие '+frame.event,
            totalPoints(board.scores?.[1])+' – '+totalPoints(board.scores?.[2])+' VP'].join(' · '));
        }
      }catch{if(active)setLabel('Ожидание обновления поля');}
      if(active)timer=window.setTimeout(refresh,10000);
    }
    void refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[id]);
  return <small>{label}</small>;
}

function Progress({s}:{s:Status}){
  const p=s.progress;
  const stats=s.fitProgress;
  const series=s.scores;
  const running=s.games.filter(g=>g.status==='running').length;
  const training=completed(s,'replay'),validation=completed(s,'validate');
  const outcome=s.history.find(e=>e.event==='outcome'||e.event==='match-refused');
  const failure=p.failures[0];
  const ended=['failed','rejected','finished'].includes(s.stage);
  const fit=p.fit==='running'?'Идёт расчёт':p.fit==='failed'?'Ошибка':p.fit==='complete'?
    (p.accepted?'Пройден':s.stage==='rejected'?'Отклонён':'Завершён'):'Ожидает';
  const tournament=s.stage==='tournament'||s.stage==='verify'||series;
  return <section className="cycle-progress">
    <div className="cycle-title"><b>{s.id?'Цикл '+s.id:'Подготовка'}</b>
      <span>Всего завершено партий · {p.games} <small>({p.training} обучающих, {p.validation} проверочных)</small></span>
    </div>
    {s.id?<div className="steps">
      {(['replay','validate'] as const).map(key=>{
        const n=key==='replay'?training:validation;
        const total=p[key];
        return <div key={key}><span>{title(key)}</span>
          <strong>{total?n+' из '+total:'Ожидают'}{s.games.some(g=>g.stage===key&&g.status==='running')?' · идут матчи':''}</strong>
          {total>0&&<progress aria-label={title(key)} value={n} max={total}/>}</div>;
      })}
      <div><span>Подбор параметров</span><strong>{fit}</strong>
        {stats && stats.total>0 && <>
          <small>{stats.phase==='train'?'Учебная':'Проверочная'} выборка · просмотрено {Math.floor(100*stats.completed/stats.total)}%
            {stats.event>0?' · событие '+stats.event:''}</small>
          <progress aria-label="Просмотр позиций" value={stats.completed} max={stats.total}/>
          <small>Симуляций · {stats.computed} новых · {stats.reused} из кэша</small>
          <small>Пропущено позиций · {stats.skipped}</small>
          {p.fit==='running' && <small>{stats.perMinute?stats.perMinute.toFixed(2)+' сим./мин':'Сбор статистики'}
            {stats.remainingMs!==undefined?' · до конца этапа ≈ '+Math.max(1,Math.ceil(stats.remainingMs/60000))+' мин':''}</small>}
        </>}
        {p.positions!==undefined&&<small>Позиций · {p.positions}{p.independent!==undefined?' + '+p.independent+' проверочных':''}</small>}</div>
    </div>:<h2>Нет результатов</h2>}
    {failure&&<p role="alert">{title(failure.stage)} · {title(failure.reason??undefined)}</p>}
    {outcome&&<p>{title(outcome.event)} · {title(outcome.details.reason)}</p>}
    {ended&&!failure&&!outcome&&<p>{title(s.stage)}</p>}
    {tournament?<div className="series">
      <b>{s.stage==='verify'||s.games.some(g=>g.stage==='verify')?'Проверка выпуска':'Контрольный турнир'}</b>
      <h2>{series?(series.n<100?'Предварительно · ':'')+series.n+' / 100':'Ожидание первого результата'}</h2>
      <progress aria-label="Турнир" value={series?.n??0} max="100"/>
      {series&&<p>Победы {series.wins} · Ничьи {series.draws} · Поражения {series.losses} · {(100*series.wins/series.n).toFixed(1)}% побед · Средняя разница {series.mean.toFixed(2)} VP</p>}
    </div>:<p>Контрольный турнир · {ended?'не проводился':'после допуска кандидата'}</p>}
    <small>Активных партий · {running} {s.last&&Number(s.cycles[0]?.id)===s.id&&' · '+title(String(s.last.event))+' · '+when(s.last.time)}
      {s.retry>Date.now()&&' · Следующая попытка '+when(s.retry)}</small>
    {s.wait==='data'&&<p>Не хватает сценариев для обучения, проверки, турнира и повторной серии · {s.missing.join(' / ')}</p>}
  </section>;
}

function App(){
  const [s,set]=useState<Status>();
  const [error,fail]=useState('');
  const [cycle,choose]=useState('');
  const [busy,save]=useState(false);
  const [watch,open]=useState<{id:string;start?:number}>();
  useEffect(()=>{
    let live=true,timer:number;
    async function refresh(){
      try{
        if(location.hash){
          const key=location.hash.slice(1);
          history.replaceState(null,'','/');
          await request('/session',{'x-open':key});
        }
        const data=await getStatus(cycle);
        if(live){set(data);fail('');}
      }catch(e){if(live)fail(String((e as Error).message));}
      if(live)timer=window.setTimeout(refresh,1200);
    }
    void refresh();
    return ()=>{live=false;clearTimeout(timer);};
  },[cycle]);
  async function control(){
    if(!s||busy)return;
    save(true);
    try{
      await request(s.manual?'/resume':'/pause',{'x-csrf':s.csrf});
      set(await getStatus(cycle));
    }catch(e){fail((e as Error).message);}
    finally{save(false);}
  }
  const games=s?.games.slice().sort((a,b)=>Number(b.status==='running')-Number(a.status==='running'));
  return <main>
    <header><span className="sigil"/><div><b>NADVALCYBERFLY</b><h1>Обучение бота</h1></div>
      {s&&<button className="control" disabled={busy||s.saving} onClick={control}>{busy||s.saving?'Сохранение…':s.manual?'Продолжить':'Пауза'}</button>}</header>
    {error&&<p role="alert">{error}</p>}
    {s&&<>
      <div className="bar"><strong>{s.saving?'Сохранение…':s.manual?'На паузе':title(s.paused||s.wait||String(s.stage??'data'))}</strong>
        <select aria-label="История циклов" value={cycle} onChange={e=>{choose(e.target.value);open(undefined);}}>
          <option value="">Текущий цикл {String(s.cycles[0]?.id??'')}</option>
          {s.cycles.map(c=><option key={String(c.id)} value={String(c.id)}>Цикл {String(c.id)} · {title(String(c.stage))}</option>)}
        </select></div>
      <div className="summary">
        <article><b>Гипотеза</b><h2>{title(s.group)}</h2>{s.base??'—'}{s.candidate!==s.base&&' → '+s.candidate}
          {s.value!==undefined&&<p>{JSON.stringify(s.old)} → {JSON.stringify(s.value)}</p>}</article>
        <article><b>Связь с VPS</b><h2>{s.offline?'Нет связи':s.server?.version??'Не подключён'}</h2>
          {s.server&&<span>{s.server.version} · {when(s.server.time)}</span>}</article>
        <article><b>Ресурсы ПК</b><h2>CPU {s.resources.cpu.toFixed(0)}% · {s.resources.ram.toFixed(1)} ГБ свободно</h2>
          Пик на партию {s.resources.peak.toFixed(2)} ГБ · Диск {s.resources.disk.toFixed(0)} ГБ</article>
      </div>
      <Progress s={s}/>
      {watch&&<section><button onClick={()=>open(undefined)}>Закрыть просмотр</button>
        <Watch key={watch.id+'-'+watch.start} {...watch}/></section>}
      <section><h2>Матчи</h2><div className="games">
        {games?.map(g=><div key={g.id}><span>{title(g.stage)} №{g.game}
          {g.status==='running'?<LiveScore id={g.id}/>:<small>{[g.opponent,g.scenario?.layout,g.score?.join(' – ')].filter(Boolean).join(' · ')}</small>}</span>
          <button onClick={()=>open({id:g.id})}>{g.status==='running'?'Смотреть матч':'Повтор'}</button></div>)}
        {!games?.length&&'Партии ещё не начались'}</div></section>
      <section><h2>Разбор решений</h2>
        {s.positions?.map(p=><details key={p.replay+p.event}><summary>{title(p.verdict)} · Событие {p.event}{p.horizon && ' · '+title(p.horizon)}</summary>
          {p.options.map((o,i)=><p key={i}>{p.preferred===i?'✓ ':''}{o.shot??o.action}{p.baseline===i?' (исходный выбор)':''} · {o.reward.toFixed(2)} · {o.outcomes.map(x=>x.vp+' VP / '+x.materialDelta.toFixed(1)+' очк.').join(' · ')}</p>)}
          <button onClick={()=>{const g=games?.find(x=>x.replay===p.replay);if(g)open({id:g.id,start:p.event});}}>К событию</button></details>)}
        {s.history.map((e,i)=><div className="record" key={i}>{when(e.time)} · {title(e.event)} · {title(e.details.reason??e.details.result??e.details.failures?.join(', ')??e.details.group)}
          {e.event==='repair'&&e.details.game&&' · Цикл '+e.details.cycle+' · Партия №'+e.details.game}
          {e.event==='transition'&&' · '+title(e.details.kind)+(e.details.kind==='audit'&&e.details.changed?' · Откат по результатам':'')+' · '+String(e.details.active).slice(0,12)}
          {e.details.elo&&' · Elo '+e.details.elo.candidate.toFixed(1)+' / '+e.details.elo.baseline.toFixed(1)}</div>)}
      </section>
    </>}
  </main>;
}
createRoot(document.getElementById('trainer')!).render(<App/>);
