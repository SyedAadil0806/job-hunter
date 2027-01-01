import { useEffect, useState } from 'react';
import { api, LeadStatus, Outreach, StartupLead } from '../api';
import { DraftCard } from './ReachOut';

const FILTERS: { id: LeadStatus | 'OPEN'; label: string }[] = [
  { id: 'OPEN', label: 'To do' },
  { id: 'CONTACTED', label: 'Contacted' },
  { id: 'SKIPPED', label: 'Not interested' },
];

/** LinkedIn people search for a company's founders. A plain link you click. */
const foundersSearch = (company: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} founder OR CEO OR CTO`)}`;

/** UAE startups that just raised money. They often hire before posting jobs. */
export function Leads() {
  const [filter, setFilter] = useState<LeadStatus | 'OPEN'>('OPEN');
  const [items, setItems] = useState<StartupLead[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setItems(null);
    api
      .leads(filter === 'OPEN' ? undefined : filter)
      .then(setItems)
      .catch((e) => setError(e.message));
  }, [filter]);

  const changed = (lead: StartupLead) => setItems((all) => all?.map((l) => (l.id === lead.id ? { ...l, ...lead } : l)) ?? null);

  return (
    <section className="people">
      <p className="muted pad">
        Startups in the UAE that just raised money, found in the news once a day. A company that just got funding often needs developers before it
        posts a job. A short, friendly note to a founder can get you in early.
      </p>
      <div className="chips filter-chips">
        {FILTERS.map((f) => (
          <button key={f.id} className={filter === f.id ? 'chip active' : 'chip'} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {items === null && !error && <p className="muted pad">Loading…</p>}
      {items?.length === 0 && <p className="muted pad">No leads here yet. They appear after the daily run, once SearXNG finds funding news.</p>}
      <ul className="learn-list">
        {items?.map((l) => <LeadCard key={l.id} lead={l} onChange={changed} />)}
      </ul>
    </section>
  );
}

function LeadCard({ lead, onChange }: { lead: StartupLead; onChange: (l: StartupLead) => void }) {
  const [drafts, setDrafts] = useState<Outreach[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Load messages only for leads that have some, to keep the page light.
  useEffect(() => {
    if (lead._count.outreaches > 0) api.leadOutreach(lead.id).then(setDrafts).catch((e) => setError(e.message));
  }, [lead.id, lead._count.outreaches]);

  const draft = async () => {
    setBusy(true);
    setError('');
    try {
      const d = await api.draftLeadOutreach(lead.id);
      setDrafts((all) => [d, ...(all ?? [])]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = async (status: LeadStatus) => {
    try {
      onChange(await api.setLeadStatus(lead.id, status));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const money = [lead.amount, lead.round].filter(Boolean).join(' ');
  return (
    <li className="card">
      <div className="learn-head">
        <strong>{lead.company}</strong>
        {money && <span className="count">raised {money}</span>}
      </div>
      <p className="muted small">
        {[lead.sector, lead.location].filter(Boolean).join(' · ')}
        {' · found '}
        {new Date(lead.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
      </p>
      <p className="small">{lead.summary}</p>
      <p className="muted small">
        <a href={lead.sourceUrl} target="_blank" rel="noreferrer">
          Read the news ↗
        </a>
        {' · '}
        <a href={foundersSearch(lead.company)} target="_blank" rel="noreferrer">
          Find the founders on LinkedIn ↗
        </a>
      </p>
      <div className="actions wrap">
        <button className="btn primary small" disabled={busy} onClick={draft}>
          {busy ? 'Writing… (~1 min)' : 'Draft a note to a founder'}
        </button>
        {lead.status === 'SKIPPED' ? (
          <button className="btn ghost small" onClick={() => setStatus('NEW')}>
            Bring back
          </button>
        ) : (
          <button className="btn ghost small" onClick={() => setStatus('SKIPPED')}>
            Not interested
          </button>
        )}
      </div>
      {error && <p className="error small">{error}</p>}
      {drafts?.map((d) => (
        <DraftCard
          key={d.id}
          draft={d}
          onChange={(u) => {
            setDrafts((all) => all?.map((x) => (x.id === u.id ? { ...x, ...u, contact: x.contact } : x)) ?? null);
            if (u.status === 'SENT' && lead.status !== 'CONTACTED') onChange({ ...lead, status: 'CONTACTED' });
          }}
          onRemove={() => setDrafts((all) => all?.filter((x) => x.id !== d.id) ?? null)}
        />
      ))}
    </li>
  );
}
