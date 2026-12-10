import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { missionRulesDatasetUrl } from '@techlab/protocol';

const deck = 'https://wahapedia.ru/wh40k11ed/the-rules/mission-deck-2026-27/';
type Tier = { when: string; mode?: string; max?: string | number; items: { vp: string | number; text: string }[] };
type Rules = { setup?: string; whenDrawn?: string; action?: string; score: Tier[] };
type Dataset = { version: string;
  primaries: { matrix: Record<string, Record<string, Rules & { mission: string }>> };
  secondaries: { cards: (Rules & { name: string })[] };
};
let cached: Promise<Dataset> | undefined;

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
  const open = !!position;
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setContent(undefined);
    loadRules().then(dataset => {
      const rules = version && dataset.version !== version ? undefined :
        kind === 'primary' ? Object.values(dataset.primaries.matrix).flatMap(row => Object.values(row))
          .find(entry => entry.mission.toLowerCase() === name.toLowerCase()) :
          dataset.secondaries.cards.find(entry => entry.name.toLowerCase() === name.toLowerCase());
      if (!cancelled) setContent({ rules });
    }).catch(() => { if (!cancelled) setContent({}); });
    return () => { cancelled = true; };
  }, [open, kind, name, version]);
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
        {rules.setup && <p>{rules.setup}</p>}
        {rules.whenDrawn && <p>{rules.whenDrawn}</p>}
        {rules.action && <p>{rules.action}</p>}
        {rules.score.map((tier, index) => <div key={index}>
          <b>{[tier.mode, tier.when, tier.max && 'Max ' + tier.max + ' VP'].filter(Boolean).join(' · ')}</b>
          <ul>{tier.items.map(({ vp, text }, row) => <li key={row}>{vp} VP · {text}</li>)}</ul>
        </div>)}
      </> : <p>{content ? 'Описание недоступно для этой карты.' : 'Загрузка правил…'}</p>}
      <a href={url ?? deck + '#:~:text=' + encodeURIComponent(name)} target="_blank" rel="noreferrer">Полный текст в колоде миссий</a>
    </div>, anchor.current?.closest('dialog[open]') ?? document.body)}
  </>;
}
