import { roomApiPath } from './practice-path';
import { useEffect, useState } from 'react';
import { detachmentNames, hasKeyword, type Command, type Room, type Seat } from '@techlab/protocol';
import { DecisionPrompt } from './decision-prompt';
import { useReportGameError } from './game-errors';

type Selection = { faction?: string; options: string[]; selected: string[]; invalid: string[]; conflicts?: string[]; ready: boolean; unavailable?: boolean };
type Catalogues = Record<Seat, Selection>;

export function useDetachmentSetup(room?: Room) {
  const code = room?.snapshot.firstPlayer ? undefined : room?.code;
  // Warlord selection changes only model designation, not the available
  // detachment catalogue. Avoid briefly unmounting the formation form and
  // losing its selected format and reserve/passenger draft.
  const key = code ? JSON.stringify([code, room?.snapshot.armies, room?.snapshot.rosterDetachments, room?.snapshot.armyFactions],
    (name, value) => name === 'warlordModel' ? undefined :
      name === 'keywords' && Array.isArray(value) ? value.filter(word => typeof word !== 'string' || !hasKeyword([word], 'WARLORD')) : value) : '';
  const [result, setResult] = useState<{ key: string; catalogues?: Catalogues }>();
  const [attempt, setAttempt] = useState(0);
  const reportError = useReportGameError();
  useEffect(() => {
    if (!code) return;
    const request = new AbortController();
    fetch(roomApiPath(code) + '/detachments', { signal: request.signal })
      .then(async response => {
        if (!response.ok) throw new Error('Catalogue unavailable');
        const catalogues: Catalogues = await response.json();
        if (!request.signal.aborted) setResult({ key, catalogues });
      }).catch(() => {
        if (!request.signal.aborted) {
          setResult({ key });
          reportError({ message: 'Не удалось загрузить каталог детачментов.' });
        }
      });
    return () => request.abort();
  }, [code, key, attempt, reportError]);
  const catalogues = result?.key === key ? result.catalogues : undefined;
  return { catalogues, ready: !!(catalogues?.[1].ready && catalogues?.[2].ready),
    failed: result?.key === key && !result.catalogues, retry: () => { setResult(undefined); setAttempt(n => n + 1); } };
}

export function DetachmentSetup({ setup, me, connected, act }: {
  setup: ReturnType<typeof useDetachmentSetup>; me: Seat; connected: boolean; act: (action: Command['action']) => void;
}) {
  const catalogue = setup.catalogues?.[me];
  if (!catalogue) return setup.failed ?
    <p role="alert">Не удалось загрузить каталог детачментов. <button onClick={setup.retry}>Повторить</button></p> :
    <p role="status">Загружаем детачменты…</p>;
  if (!catalogue.options.length) return <p role="alert">
    {catalogue.unavailable ? 'Каталог детачментов недоступен.' : 'Не удалось определить детачменты фракции.'}
    {' '}<button onClick={setup.retry}>Повторить</button>
  </p>;
  return <DetachmentForm key={JSON.stringify(catalogue)} catalogue={catalogue} waiting={!setup.ready}
    connected={connected} act={act} />;
}

function DetachmentForm({ catalogue, waiting, connected, act }: {
  catalogue: Selection; waiting: boolean; connected: boolean; act: (action: Command['action']) => void;
}) {
  const [selected, setSelected] = useState(catalogue.selected);
  const [editing, setEditing] = useState(false);
  const parsed = detachmentNames.safeParse(selected);
  const form = <form className="detachment-picker" onSubmit={event => {
    event.preventDefault();
    if (connected && parsed.success && selected.length) act({ type: 'setRosterDetachments', detachments: parsed.data });
  }}>
    <fieldset className="detachment-options">
      <legend>{catalogue.faction ?? 'Детачменты армии'}</legend>
      {catalogue.invalid.length > 0 && <p>Не найдены в каталоге: {catalogue.invalid.join(', ')}</p>}
      {!!catalogue.conflicts?.length && <p role="alert">Повторяются уникальные теги детачментов: {catalogue.conflicts.join('; ')}</p>}
      <div className="detachment-grid">{catalogue.options.map(name => <label key={name}>
        <input type="checkbox" checked={selected.includes(name)} onChange={event =>
          setSelected(event.target.checked ? [...selected, name] : selected.filter(choice => choice !== name))} />
        {name}
      </label>)}</div>
    </fieldset>
    <div className="prep-footer">
    <span role="status">Выбрано · {selected.length}</span>
    <button disabled={!connected || !parsed.success || !selected.length ||
      (catalogue.ready && selected.length === catalogue.selected.length && selected.every(name => catalogue.selected.includes(name)))}>
      Сохранить детачменты
    </button>
    </div>
  </form>;
  return catalogue.ready ? <div className="detachment-setup">
    <button type="button" disabled={!connected} onClick={() => setEditing(true)}>
      Детачменты · {catalogue.selected.join(', ')}
    </button>
    {connected && editing && <DecisionPrompt title="Измените детачменты">
      {form}
      <button type="button" onClick={() => { setSelected(catalogue.selected); setEditing(false); }}>Отмена</button>
    </DecisionPrompt>}
    {waiting && <p role="status">Ожидаем выбор детачментов оппонента.</p>}
  </div> : connected ? <DecisionPrompt title="Выберите детачменты" detail="Для начала партии каждой армии нужен хотя бы один детачмент.">
    {form}
  </DecisionPrompt> : null;
}
