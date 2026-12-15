import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { chapters } from './guide-chapters';
import './game-guide.css';

function BookIcon() {
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true">
    <path d="M12 6Q8 3 2 4v15q6-1 10 2 4-3 10-2V4q-6-1-10 2v15" />
    <path d="M5 8q2-.3 4 1m6 0q2-1.3 4-1" />
  </svg>;
}

const normalize = (s: string) => s.toLowerCase().replaceAll('ё', 'е').replace(/\s*\+\s*/g, '+');

export function GameGuide() {
  const [chapter, setChapter] = useState(0);
  const [open, setOpen] = useState(false);
  return <>
    <button type="button" className="guide-trigger" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <BookIcon />Инструкция
    </button>
    {open && createPortal(<GuideReader chapter={chapter} select={setChapter} close={() => setOpen(false)} />, document.body)}
  </>;
}

function GuideReader({ chapter, select, close }: { chapter: number; select: (index: number) => void; close: () => void }) {
  const [query, setQuery] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const content = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  useLayoutEffect(() => { content.current?.scrollTo(0, 0); }, [query, chapter]);
  const words = normalize(query).trim().split(/\s+/);
  const searching = !!query.trim();
  const results = chapters.flatMap(({ title, entries, shortcuts }, index) => {
    if (!searching) return index === chapter ? [{ title, entries, shortcuts, index }] : [];
    const matches = entries.filter(entry => {
      const text = normalize([title, ...entry].join(' '));
      return words.every(word => text.includes(word));
    });
    return matches.length ? [{ title, entries: matches, shortcuts, index }] : [];
  });
  function choose(index: number) {
    if (content.current?.contains(document.activeElement)) content.current.focus();
    setQuery('');
    select(index);
  }
  return <dialog ref={dialog} className="game-guide" aria-label="Инструкция"
    onKeyDown={event => event.stopPropagation()} onClose={close}
    onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
    <div className="guide-reader">
      <div className="guide-bar">
        <h2><BookIcon />Инструкция</h2>
        <button type="button" className="guide-close" aria-label="Закрыть инструкцию" onClick={() => dialog.current?.close()}>×</button>
        <div className="guide-search">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="10" cy="10" r="7" /><path d="m15 15 6 6" />
          </svg>
          <input ref={search} aria-label="Поиск по инструкции" placeholder="Поиск по инструкции" value={query}
            onChange={event => setQuery(event.target.value)} />
          {query && <button type="button" aria-label="Очистить поиск" onClick={() => {
            setQuery('');
            search.current?.focus();
          }}>×</button>}
        </div>
      </div>
      <nav aria-label="Разделы инструкции">
        {chapters.map(({ title }, index) => <button key={title} type="button"
          aria-current={!searching && index === chapter ? 'page' : undefined} onClick={() => choose(index)}>
          <span aria-hidden="true">{String(index + 1).padStart(2, '0')}</span>{title}
        </button>)}
      </nav>
      <select aria-label="Раздел инструкции" value={searching ? '' : chapter} onChange={event => choose(Number(event.target.value))}>
        {searching && <option value="" disabled>Результаты поиска</option>}
        {chapters.map(({ title }, index) => <option key={title} value={index}>{title}</option>)}
      </select>
      <div ref={content} className="guide-content" tabIndex={0} role="region" aria-label="Текст инструкции">
        {searching && <p role="status">{results.length ? 'Найдено разделов — ' + results.length :
          'Совпадений нет. Попробуйте «ростер», «стрельба» или «Ctrl+Z».'}</p>}
        {results.map(({ title, entries, shortcuts, index }) => <article key={title}>
          <h3>{searching ? <button type="button" onClick={() => choose(index)}>{title} →</button> : title}</h3>
          <dl className={shortcuts ? 'guide-shortcuts' : undefined}>
            {entries.map(([label, text]) => <div key={label}>
              <dt>{shortcuts ? <kbd>{label}</kbd> : label}</dt>
              <dd>{text}</dd>
            </div>)}
          </dl>
        </article>)}
        {!searching && <div className="guide-pager">
          {chapter > 0 && <button type="button" onClick={() => choose(chapter - 1)}>← Назад</button>}
          {chapter + 1 < chapters.length && <button type="button" onClick={() => choose(chapter + 1)}>
            {chapters[chapter + 1].title} →
          </button>}
        </div>}
      </div>
    </div>
  </dialog>;
}
