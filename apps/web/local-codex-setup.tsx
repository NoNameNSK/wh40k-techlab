import { useEffect, useState } from 'react';
import { useGameError } from './game-errors';
import { armyFactionKeyword, detachmentNames, forceDisposition, rosterFactionOptions, type Command } from '@techlab/protocol';

type Roster = Extract<Command['action'], {type:'setRoster'}>;
export function LocalCodexSetup({create}: {create: (body: object) => Promise<boolean>}) {
  const [enabled, setEnabled] = useState(false);
  const [custom, setCustom] = useState(false);
  const [code, setCode] = useState('');
  const [draft, setDraft] = useState<Roster>();
  const [detachments, setDetachments] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useGameError();
  const [checkFailed, setCheckFailed] = useState(false);
  useEffect(() => {
    let ended = false;
    void fetch('/api/local-codex/enabled').then(r => {
      if (!r.ok) throw new Error('Не удалось проверить доступность режима Codex.');
      return r.json();
    }).then(r => {
      if (!ended) setEnabled(r.enabled === true);
    }).catch(() => { if (!ended) setCheckFailed(true); });
    return () => { ended = true; };
  }, []);
  if (checkFailed) return <span role="status">Не удалось проверить доступность режима Codex.</span>;
  if (!enabled) return null;

  async function run(work: () => Promise<unknown>) {
    setError(''); setBusy(true);
    try { await work(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : String(failure)); }
    finally { setBusy(false); }
  }
  async function load(file?: File) {
    if (file && file.size > 8_000_000) throw Error('Файл ростера больше 8 МБ');
    const body = file ? {source:'file', data: JSON.parse(await file.text())} : {source:'code', code};
    const r = await fetch('/api/self-play/import', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify(body)});
    const row = await r.json();
    if (!r.ok) throw Error(row.error ?? 'Ростер не загрузился');
    setDraft({...row, type:'setRoster'});
    setDetachments(row.detachments?.join(', ') ?? '');
  }
  return <details>
    <summary>Играть против локального Codex</summary>
    <p>Выберите армию соперника. После создания комнаты подключите к ней одну сессию Codex на этом ПК.</p>
    <button disabled={busy} onClick={() => void run(() => create({codex:true, opponent:{source:'random'}}))}>Случайный ростер с Listhammer</button>
    <button disabled={busy} onClick={() => setCustom(!custom)}>{custom ? 'Скрыть выбор ростера' : 'Выбрать ростер соперника'}</button>
    {custom && !draft && <fieldset disabled={busy}>
      <legend>Импорт ростера соперника</legend>
      <form onSubmit={e => { e.preventDefault(); void run(() => load()); }}>
        <label>Код YellowScribe <input value={code} onChange={e => setCode(e.target.value)} pattern="[0-9a-fA-F]{8}" required /></label>
        <button>Загрузить</button>
      </form>
      <label>Файл JSON <input aria-label="Файл ростера соперника" type="file" accept=".json,application/json" onChange={e => {
        const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) void run(() => load(file));
      }}/></label>
    </fieldset>}
    {custom && draft && <form onSubmit={e => { e.preventDefault(); void run(async () => {
      const picked = detachmentNames.safeParse(detachments.split(',').map(x => x.trim()).filter(Boolean));
      if (!picked.success || !picked.data.length || !draft.dispositions?.length) throw Error('Укажите детачмент и Force Disposition');
      await create({codex:true, opponent:{source:'selected', roster:{...draft, detachments:picked.data}}});
    }); }}>
      <fieldset disabled={busy}>
        <legend>Ростер соперника · {draft.roster.reduce((sum, unit) => sum + (unit.points ?? 0), 0)} очков · {draft.roster.length} отрядов</legend>
        <label>Army Faction <select value={draft.armyFaction ?? ''} required={rosterFactionOptions(draft.roster).length > 1} onChange={e =>
          setDraft({...draft, armyFaction:armyFactionKeyword.safeParse(e.target.value).data})}>
          <option value="">Авто</option>{rosterFactionOptions(draft.roster).map(f => <option key={f}>{f}</option>)}
        </select></label>
        <label>Детачменты (через запятую) <input required value={detachments} onChange={e => setDetachments(e.target.value)}/></label>
        <label>Force Disposition <select required value={draft.dispositions?.[0] ?? ''} onChange={e => {
          const parsed = forceDisposition.safeParse(e.target.value);
          setDraft({...draft, dispositions:parsed.success ? [parsed.data] : undefined});
        }}>
          <option value="">Выберите</option>{forceDisposition.options.map(name => <option key={name}>{name}</option>)}
        </select></label>
        <button>Создать партию с этим ростером</button>
        <button type="button" onClick={() => setDraft(undefined)}>Другой ростер</button>
      </fieldset>
    </form>}
    {busy && <p role="status">Загрузка ростера…</p>}
    {error && <p role="alert">{error}</p>}
  </details>;
}
