import { useEffect,useMemo,useState,type FormEvent } from 'react';
import { matchesMissionPair } from '@techlab/protocol';
import './practice.css';

type Preset={id:string;name:string;faction:string;detachment:string;disposition:string;units:string[];points:number};
type Config={presets:Preset[];dispositions:string[];primary:Record<string,Record<string,string>>;
  layouts:{id:string;name:string;missionPair?:[string,string];variant?:string}[];
  versions:{id:string;admission:'baseline'|'verified';rulesVersion:string;fingerprint:string}[];activeVersion:string};
export function PracticeLobby({enter}:{enter:(body:object)=>Promise<boolean>}){
  const [config,setConfig]=useState<Config>();
  const [error,setError]=useState('');
  const [one,setOne]=useState(''),[two,setTwo]=useState('');
  const [ownDisposition,setOwnDisposition]=useState(''),[otherDisposition,setOtherDisposition]=useState('');
  const [board,setBoard]=useState(''),[version,setVersion]=useState('');
  const [seat,setSeat]=useState<1|2>(1),[busy,setBusy]=useState(false);
  useEffect(()=>{
    const abort=new AbortController();
    fetch('/api/practice/config',{signal:abort.signal}).then(async response=>{
      if(!response.ok)throw Error('Локальная тренировка недоступна на сетевом сервере.');
      return response.json() as Promise<Config>;
    }).then(c=>{
      setConfig(c);setOne(c.presets[0]?.id??'');setTwo(c.presets[1]?.id??c.presets[0]?.id??'');
      setOwnDisposition(c.presets[0]?.disposition??c.dispositions[0]);
      setOtherDisposition((c.presets[1]??c.presets[0])?.disposition??c.dispositions[0]);
      setVersion(c.activeVersion);
    }).catch(e=>{if(!abort.signal.aborted)setError(e instanceof Error?e.message:'Не удалось загрузить локальные сценарии');});
    return ()=>abort.abort();
  },[]);
  const pair:[string,string]|undefined=config&&ownDisposition&&otherDisposition?
    [config.primary[ownDisposition]?.[otherDisposition],config.primary[otherDisposition]?.[ownDisposition]]:undefined;
  const fields=useMemo(()=>pair&&config?config.layouts.filter(l=>matchesMissionPair(l.missionPair,pair)):[],[config,ownDisposition,otherDisposition]);
  const layout=fields.some(l=>l.id===board)?board:fields[0]?.id??'';
  const first=config?.presets.find(p=>p.id===one),second=config?.presets.find(p=>p.id===two);
  async function start(event:FormEvent){
    event.preventDefault();if(!layout||busy)return;setBusy(true);setError('');
    try {await enter({humanRoster:one,botRoster:two,humanDisposition:ownDisposition,botDisposition:otherDisposition,
      layout,humanSeat:seat,modelVersion:version});}finally{setBusy(false);}
  }
  async function setDefault(){
    setBusy(true);setError('');
    try{
      const result=await fetch('/api/practice/models/active',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({version})});
      if(!result.ok)throw Error((await result.json()).error);
      setConfig(c=>c?{...c,activeVersion:version}:c);
    }catch(e){setError(e instanceof Error?e.message:'Не удалось выбрать версию');}finally{setBusy(false);}
  }
  return <div className="practice-setup">
    <div className="lobby-edition">Warhammer 40,000 · только этот компьютер</div>
    <h1>Тренировка против ИИ</h1>
    <p>Партия хранится локально, не занимает сетевую комнату и не публикуется в каталоге.</p>
    {error&&<p role="alert">{error}</p>}
    {!config?<p>{error?'Запустите отдельный локальный сервер.':'Загрузка поддерживаемых сценариев…'}</p>:<form onSubmit={start}>
      <div className="practice-rosters">
        <fieldset><legend>Моя армия</legend>
          <label>Мой ростер <select value={one} onChange={e=>setOne(e.target.value)}>
            {config.presets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.points} pts</option>)}
          </select></label>
          {first&&<p>{first.detachment} · {first.units.join(', ')}</p>}
          <label>Моя Force Disposition <select value={ownDisposition} onChange={e=>setOwnDisposition(e.target.value)}>
            {config.dispositions.map(d=><option key={d}>{d}</option>)}
          </select></label>
        </fieldset>
        <fieldset><legend>Армия соперника</legend>
          <label>Ростер соперника <select value={two} onChange={e=>setTwo(e.target.value)}>
            {config.presets.map(p=><option key={p.id} value={p.id}>{p.name} · {p.points} pts</option>)}
          </select></label>
          {second&&<p>{second.detachment} · {second.units.join(', ')}</p>}
          <label>Force Disposition соперника <select value={otherDisposition} onChange={e=>setOtherDisposition(e.target.value)}>
            {config.dispositions.map(d=><option key={d}>{d}</option>)}
          </select></label>
        </fieldset>
      </div>
      {pair&&<p role="status">Первичные миссии: {pair[0]} / {pair[1]}</p>}
      <label>Игровое поле <select value={layout} onChange={e=>setBoard(e.target.value)} required>
        {fields.map(l=><option key={l.id} value={l.id}>{l.name}{l.variant?' · '+l.variant:''}</option>)}
      </select></label>
      {!fields.length&&<p>Для этой пары миссий нет поддерживаемой раскладки.</p>}
      <label>Место игрока <select value={seat} onChange={e=>setSeat(Number(e.target.value) as 1|2)}>
        <option value={1}>Игрок 1</option><option value={2}>Игрок 2</option>
      </select></label>
      <label>Версия соперника <select value={version} onChange={e=>setVersion(e.target.value)}>
        {config.versions.map(v=><option key={v.id} value={v.id}>{v.id} · {v.admission==='baseline'?'базовая':'допущенная'}{v.id===config.activeVersion?' (по умолчанию)':''}</option>)}
      </select></label>
      <div className="actions"><button type="submit" disabled={busy||!layout||!version||!one||!two}>Начать тренировку</button>
        <button type="button" disabled={busy||version===config.activeVersion} onClick={()=>void setDefault()}>Использовать версию по умолчанию</button></div>
      <small>Начатая партия сохраняет свою версию при смене выбора и переподключении к работающему серверу. Перезапуск сервера очищает сеансы.</small>
    </form>}
  </div>;
}
