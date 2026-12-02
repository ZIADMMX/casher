import { useEffect, useMemo, useRef, useState } from 'react';
import * as legalApi from '../../api/legal.js';
import '../../styles/legalQuickSearch.css';

// Ctrl+K (or Cmd+K): jump to a case by its number, subject or client, or to the clients page.
// Cases are searched by the server across parties, notes, sessions, tasks, documents and money lines; clients come from one overview call kept while the box is open.
export default function LegalQuickSearch({ onNavigate }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [cases, setCases] = useState([]);
  const [clients, setClients] = useState([]);
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);

  useEffect(() => {
    function onKey(event) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((value) => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return undefined;
    setQuery('');
    setActive(0);
    inputRef.current?.focus();
    let cancelled = false;
    legalApi.getLegalClientsOverview()
      .then((data) => { if (!cancelled) setClients(data?.clients || []); })
      .catch(() => { if (!cancelled) setClients([]); });
    return () => { cancelled = true; };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const text = query.trim();
    if (!text) { setCases([]); return undefined; }
    let cancelled = false;
    const timer = setTimeout(() => {
      legalApi.searchLegal(text)
        .then((rows) => { if (!cancelled) setCases(Array.isArray(rows) ? rows.slice(0, 8) : []); })
        .catch(() => { if (!cancelled) setCases([]); });
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [open, query]);

  const results = useMemo(() => {
    const text = query.trim().toLowerCase();
    if (!text) return [];
    const matchedClients = clients
      .filter((client) => `${client.name || ''} ${client.phone || ''}`.toLowerCase().includes(text))
      .slice(0, 5)
      .map((client) => ({ key: `client-${client.id}`, group: 'الموكلون', title: client.name, hint: `${client.cases_count || 0} قضايا`, go: () => onNavigate('customers') }));
    const matchedCases = cases.map((row) => ({
      key: `case-${row.id}`,
      group: 'القضايا',
      title: row.case_number,
      hint: [row.client_name, row.subject, row.found_in?.length ? `وُجد في: ${row.found_in.join('، ')}` : null].filter(Boolean).join(' · '),
      go: () => onNavigate('cases', { caseId: row.id }),
    }));
    return [...matchedClients, ...matchedCases];
  }, [query, clients, cases, onNavigate]);

  useEffect(() => { setActive(0); }, [results.length]);

  if (!open) return null;

  function choose(item) {
    setOpen(false);
    item?.go();
  }

  function onInputKey(event) {
    if (event.key === 'Escape') setOpen(false);
    else if (event.key === 'ArrowDown') { event.preventDefault(); setActive((value) => Math.min(value + 1, results.length - 1)); }
    else if (event.key === 'ArrowUp') { event.preventDefault(); setActive((value) => Math.max(value - 1, 0)); }
    else if (event.key === 'Enter' && results[active]) { event.preventDefault(); choose(results[active]); }
  }

  let lastGroup = null;
  return (
    <div className="lqs-overlay" onMouseDown={() => setOpen(false)}>
      <div className="lqs-panel" role="dialog" aria-modal="true" aria-label="بحث سريع" onMouseDown={(event) => event.stopPropagation()}>
        <label className="lqs-field">
          <span className="lqs-sr">ابحث برقم القضية أو اسم العميل</span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={onInputKey}
            placeholder="ابحث برقم القضية أو اسم العميل"
            autoComplete="off"
          />
          <kbd dir="ltr">Esc</kbd>
        </label>
        <div className="lqs-results" role="listbox" aria-label="النتائج">
          {!query.trim() && <div className="lqs-empty">اكتب رقم قضية أو اسم موكّل أو رقم هاتف.</div>}
          {query.trim() && results.length === 0 && <div className="lqs-empty">مفيش نتائج مطابقة.</div>}
          {results.map((item, index) => {
            const heading = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.key}>
                {heading && <div className="lqs-group">{heading}</div>}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === active}
                  className={`lqs-item${index === active ? ' is-active' : ''}`}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(item)}
                >
                  <span className="lqs-item-title">{item.title}</span>
                  <span className="lqs-item-hint">{item.hint}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
