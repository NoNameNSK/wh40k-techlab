import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { normalizeDetachmentName, standardBattleSizes, type ReferenceCard } from '@techlab/protocol';
import { PactPointBonuses } from './pact-point-bonuses';
import { useReportGameError } from './game-errors';

type Catalog = typeof import('virtual:gdc-rule-text').default;
let catalogRequest: Promise<Catalog> | undefined;

function ruleText(text: string) {
  return text.replace(/\\r\\n|\\n|\\r/g, '\n').replace(/<br\s*\/?\s*>|<\/(?:p|li|div)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ').replace(/<[^>]+>|\*{1,3}/g, '').trim();
}

export function ArmyRuleCard({ card, detachment }: { card: ReferenceCard; detachment?: string }) {
  const id = useId();
  const anchor = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; edge: number; above: boolean }>();
  const [catalog, setCatalog] = useState<Catalog | null>();
  const reportError = useReportGameError();
  const faction = card.url.match(/\/([a-z_]+)\.json(?:$|[?#])/)?.[1];
  const reference = faction && catalog?.[faction];
  const detachmentKey = detachment && reference && Object.keys(reference.detachments).find(name =>
    normalizeDetachmentName(name) === normalizeDetachmentName(detachment));
  const sections = reference ? (detachmentKey ? reference.detachments[detachmentKey] : reference.army)[card.name] : undefined;
  const fields = [
    ['Когда', card.when], ['Цель', card.target], ['Эффект', card.effect], ['Ограничения', card.restrictions],
  ] as const;
  const needsCatalog = !!faction && !fields.some(([, text]) => text);
  const open = !!position;
  useEffect(() => {
    if (!open || !needsCatalog || catalog !== undefined) return;
    let cancelled = false;
    catalogRequest ??= import('virtual:gdc-rule-text').then(module => module.default).catch(error => {
      catalogRequest = undefined;
      throw error;
    });
    catalogRequest.then(data => { if (!cancelled) setCatalog(data); })
      .catch(() => {
        if (cancelled) return;
        setCatalog(null);
        reportError({ message: 'Не удалось загрузить правила армии.' });
      });
    return () => { cancelled = true; };
  }, [open, needsCatalog, catalog, reportError]);

  function toggle() {
    if (open) return setPosition(undefined);
    const bounds = anchor.current?.getBoundingClientRect();
    if (!bounds) return;
    const width = Math.min(420, window.innerWidth - 24);
    const above = bounds.top > window.innerHeight - bounds.bottom;
    setPosition({ left: Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12)),
      edge: above ? window.innerHeight - bounds.top : bounds.bottom, above });
  }
  useEffect(() => {
    if (!open) return;
    const close = () => setPosition(undefined);
    const closeOutside = (event: Event) => {
      if (event.target instanceof Node && (anchor.current?.contains(event.target) || popup.current?.contains(event.target))) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    document.addEventListener('pointerdown', closeOutside, true);
    document.addEventListener('focusin', closeOutside, true);
    document.addEventListener('scroll', closeOutside, true);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', closeOutside, true);
      document.removeEventListener('focusin', closeOutside, true);
      document.removeEventListener('scroll', closeOutside, true);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const tooltip = position && <div ref={popup} id={id} role="tooltip" className="mission-tooltip army-rule-tooltip"
      style={{ left: position.left, [position.above ? 'bottom' : 'top']: position.edge,
        maxHeight: Math.max(0, window.innerHeight - position.edge - 12) }}>
      <strong>{card.name}{card.cost === undefined ? '' : ` · ${card.cost} CP`}</strong>
      {fields.map(([label, text]) => text && <p key={label}><b>{label}</b><br />{ruleText(text)}</p>)}
      {sections?.map((block, index) => <div key={index}>
        {block.title && <b>{ruleText(block.title)}</b>}
        {block.subtitle && <p>{ruleText(block.subtitle)}</p>}
        {block.text && (block.heading ? <b>{ruleText(block.text)}</b> : <p>{ruleText(block.text)}</p>)}
      </div>)}
      {card.name === 'Pledges to the Dark Prince' && <PactPointBonuses />}
      {card.name === 'Assigned Agents' && <ul>
        {standardBattleSizes.map(({ name, agentSlots: [retinue, characters, requisitioned] }) =>
          <li key={name}>{name} · Retinue {retinue} · Character {characters} · Requisitioned {requisitioned}</li>)}
      </ul>}
      {card.name === 'Gate of Infinity' && <ul>
        {standardBattleSizes.map(({ name, gateUnits }) => <li key={name}>{name} · до {gateUnits} отрядов</li>)}
      </ul>}
      {card.name === 'Battle Focus' && <ul>
        {standardBattleSizes.map(({ name, battleFocus }) => <li key={name}>{name} · {battleFocus} жетонов</li>)}
      </ul>}
      {!fields.some(([, text]) => text) && !sections?.length && <p>{needsCatalog && catalog === undefined
        ? 'Загрузка правил…' : 'Текст правила в справочнике отсутствует.'}</p>}
    </div>;
  return <>
    <button ref={anchor} type="button" className="army-rule-card" aria-describedby={position ? id : undefined}
      aria-expanded={open} onClick={toggle}>
      <strong>{card.name}</strong>
      {card.cost !== undefined && <span>{card.cost} CP</span>}
      {!!card.phases?.length && <small>{card.phases.join(' · ')}</small>}
    </button>
    {tooltip && (anchor.current?.closest('.strategy-stage .table-drawer') ? tooltip : createPortal(tooltip, document.body))}
  </>;
}
