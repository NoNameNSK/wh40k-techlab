import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { missionRulesDatasetUrl } from '@techlab/protocol';
import { useReportGameError } from './game-errors';

const deck = 'https://wahapedia.ru/wh40k11ed/the-rules/mission-deck-2026-27/';
type Tier = { when: string; mode?: string; max?: string | number; items: { vp: string | number; text: string }[] };
type MissionAction = { name: string; units?: string; start?: string; complete?: string; effect?: string; limit?: string; restriction?: string };
type Rules = { setup?: string; lore?: string; description?: string; whenDrawn?: string; action?: string; actions?: MissionAction[]; score: Tier[] };
const actionFields = [
  ['units', 'Кто выполняет'], ['start', 'Начало'], ['complete', 'Завершение'],
  ['effect', 'Эффект'], ['limit', 'Лимит'], ['restriction', 'Ограничения'],
] as const;
type Dataset = { version: string;
  primaries: { matrix: Record<string, Record<string, Rules & { mission: string }>> };
  secondaries: { cards: (Rules & { name: string })[] };
};
let cached: Promise<Dataset> | undefined;
let localCards: Promise<Record<'primary' | 'secondary', (Rules & { name: string })[]>> | undefined;

function loadLocalCards() {
  localCards ??= fetch('/api/mission-cards').then(response => {
    if (!response.ok) throw new Error('Mission rules unavailable');
    return response.json();
  }).catch(error => { localCards = undefined; throw error; });
  return localCards;
}

function loadRules() {
  cached ??= fetch(missionRulesDatasetUrl).then(response => {
    if (!response.ok) throw new Error('Mission rules unavailable');
    return response.json() as Promise<Dataset>;
  }).catch(error => { cached = undefined; throw error; });
  return cached;
}

export function MissionName({ name, version, kind, url, onAdjust }: {
  name: string; version?: string; kind: 'primary' | 'secondary'; url?: string; onAdjust?: (delta: 1 | -1) => void;
}) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null);
  const timer = useRef<number>(undefined);
  const [position, setPosition] = useState<{ left: number; edge: number; above: boolean }>();
  const [content, setContent] = useState<{ rules?: Rules }>();
  const reportError = useReportGameError();
  const open = !!position;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setContent(undefined);
    const rulesForCard = version?.startsWith('2026.12.09') ?
      loadLocalCards().then(cards => cards[kind].find(entry => entry.name.toLowerCase() === name.toLowerCase())) :
      loadRules().then(dataset => {
        if (version && dataset.version !== version) return;
        return kind === 'primary' ? Object.values(dataset.primaries.matrix).flatMap(row => Object.values(row))
          .find(entry => entry.mission.toLowerCase() === name.toLowerCase()) :
          dataset.secondaries.cards.find(entry => entry.name.toLowerCase() === name.toLowerCase());
      });
    rulesForCard.then(rules => { if (!cancelled) setContent({ rules }); })
      .catch(() => {
        if (cancelled) return;
        setContent({});
        reportError({ message: 'Не удалось загрузить правила миссии «' + name + '».' });
      });
    return () => { cancelled = true; };
  }, [open, kind, name, version, reportError]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  function show() {
    window.clearTimeout(timer.current);
    const bounds = anchor.current?.getBoundingClientRect();
    if (!bounds) return;
    const width = Math.min(420, window.innerWidth - 24);
    const above = bounds.top > window.innerHeight - bounds.bottom;
    setPosition({ left: Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12)),
      edge: above ? window.innerHeight - bounds.top : bounds.bottom, above });
  }
  function hideSoon() {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPosition(undefined), 160);
  }
  const rules = content?.rules;
  return <>
    <button type="button" className="mission-name" ref={anchor} aria-describedby={open ? id : undefined}
      onMouseEnter={show} onMouseLeave={hideSoon} onFocus={show} onBlur={hideSoon} title={onAdjust ? 'ЛКМ +1 VP · ПКМ −1 VP' : undefined}
      onClick={() => { show(); onAdjust?.(1); }} onContextMenu={onAdjust ? event => { event.preventDefault(); onAdjust(-1); } : undefined}
      onKeyDown={event => { if (event.key === 'Escape' && open) { event.preventDefault(); setPosition(undefined); } }}>
      {name}
    </button>
    {position && createPortal(<div id={id} role="tooltip" className="mission-tooltip"
      style={{ left: position.left, [position.above ? 'bottom' : 'top']: position.edge,
        maxHeight: Math.max(0, window.innerHeight - position.edge - 12) }}
      onMouseEnter={() => window.clearTimeout(timer.current)} onMouseLeave={hideSoon}>
      <strong>{name}</strong>
      {rules ? <>
        {rules.lore && <p className="muted">{rules.lore}</p>}
        {rules.description && <p>{rules.description}</p>}
        {rules.setup && <p>{rules.setup}</p>}
        {rules.whenDrawn && <p>{rules.whenDrawn}</p>}
        {rules.action && <p>{rules.action}</p>}
        {rules.actions?.map((action, index) => <section key={index}>
          <b>{action.name}</b>
          {actionFields.map(([field, label]) => action[field] &&
            <p key={field}><b>{label}</b> · {action[field]}</p>)}
        </section>)}
        {rules.score.map((tier, index) => <div key={index}>
          <b>{[tier.mode, tier.when, tier.max && 'Max ' + tier.max + ' VP'].filter(Boolean).join(' · ')}</b>
          <ul>{tier.items.map(({ vp, text }, row) => <li key={row}>{vp} VP · {text}</li>)}</ul>
        </div>)}
      </> : <p>{content ? 'Описание недоступно для этой карты.' : 'Загрузка правил…'}</p>}
      <a href={url ?? deck + '#:~:text=' + encodeURIComponent(name)} target="_blank" rel="noreferrer">Полный текст в колоде миссий</a>
    </div>, anchor.current?.closest('dialog[open]') ??
      anchor.current?.closest('.match-room:has(.strategy-stage) .score-card, .strategy-stage .table-drawer li') ??
      document.body)}
  </>;
}
