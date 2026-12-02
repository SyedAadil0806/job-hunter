import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, Contact, ContactDetail, NextStep, Outreach, OutreachStatus } from '../api';

const fullName = (c: { firstName: string; lastName: string }) => `${c.firstName} ${c.lastName}`.trim();
const day = (iso: string) => new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });

const STATUS_LABEL: Record<OutreachStatus, string> = { DRAFT: 'Draft', SENT: 'Sent', REPLIED: 'Replied 🎉', NO_REPLY: 'No reply' };

/** What to do next, in plain words. */
function nextText(n: NextStep): string | null {
  switch (n.step) {
    case 'send_draft':
      return '✉️ Your message is written but not sent yet';
    case 'follow_up':
      return '⏰ Time to send a short follow-up';
    case 'wait':
      return `⏳ Waiting for a reply (reminder on ${day(n.until)})`;
    case 'keep_talking':
      return '💬 They replied: keep the conversation going';
    case 'ask_referral':
      return `🙋 Ask for a referral: ${n.openJobs} open ${n.openJobs === 1 ? 'job' : 'jobs'} at their company`;
    default:
      return null;
  }
}

/** People you know, and every message you've written. */
export function People({ onOpenJob }: { onOpenJob: (jobId: string) => void }) {
  const [view, setView] = useState<'people' | 'messages'>('people');
  return (
    <section className="people">
      <div className="subtabs" role="tablist">
        <button role="tab" aria-selected={view === 'people'} className={view === 'people' ? 'tab active' : 'tab'} onClick={() => setView('people')}>
          People
        </button>
        <button role="tab" aria-selected={view === 'messages'} className={view === 'messages' ? 'tab active' : 'tab'} onClick={() => setView('messages')}>
          Messages
        </button>
      </div>
      {view === 'people' ? <PeopleList onOpenJob={onOpenJob} /> : <Messages onOpenJob={onOpenJob} />}
    </section>
  );
}

function PeopleList({ onOpenJob }: { onOpenJob: (jobId: string) => void }) {
  const [items, setItems] = useState<Contact[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    api
      .contacts(q || undefined)
      .then(setItems)
      .catch((e) => setError(e.message));
  }, [q]);

  useEffect(() => {
    const t = setTimeout(load, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, q]);

  const add = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '').trim() || undefined;
    try {
      await api.addContact({
        firstName: get('firstName')!,
        lastName: get('lastName'),
        company: get('company')!,
        position: get('position'),
        linkedinUrl: get('linkedinUrl'),
        howKnown: get('howKnown'),
      });
      setAdding(false);
      load();
    } catch (err) {
      setError((err as Error).message);
    }
  };

  const remove = async (c: Contact) => {
    if (!confirm(`Remove ${fullName(c)} from your people?`)) return;
    await api.removeContact(c.id).catch((e) => setError(e.message));
    setOpenId(null);
    load();
  };

  // People with something to do come first.
  const ordered = items && [...items].sort((a, b) => Number(b.next.step !== 'none') - Number(a.next.step !== 'none'));

  return (
    <>
      <ImportCard onDone={load} />

      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company or job title" aria-label="Search people" />
        <button className="btn ghost" onClick={() => setAdding((a) => !a)}>
          {adding ? 'Cancel' : '+ Add a person'}
        </button>
        <span className="muted">{items?.length ?? 0} people</span>
      </div>

      {adding && (
        <form className="card pad-card add-person" onSubmit={add}>
          <input name="firstName" placeholder="First name *" required />
          <input name="lastName" placeholder="Last name" />
          <input name="company" placeholder="Company *" required />
          <input name="position" placeholder="Their job title" />
          <input name="linkedinUrl" type="url" placeholder="LinkedIn link (https://…)" />
          <input name="howKnown" placeholder="How you know them (e.g. university friend)" />
          <button className="btn primary" type="submit">
            Save
          </button>
        </form>
      )}

      {error && <p className="error">{error}</p>}
      {items === null && !error && <p className="muted pad">Loading…</p>}
      {items?.length === 0 && <p className="muted pad">{q ? 'Nobody matches that search.' : 'No people yet. Upload your LinkedIn file above, or add someone by hand.'}</p>}

      <ul className="learn-list">
        {ordered?.map((c) => (
          <li key={c.id} className="card">
            <div className="learn-head">
              <button className="link-btn" onClick={() => setOpenId(openId === c.id ? null : c.id)} aria-expanded={openId === c.id}>
                <strong>{fullName(c)}</strong> <span className="muted">{openId === c.id ? '▲' : '▼'}</span>
              </button>
              {c._count.outreaches > 0 && <span className="count">{c._count.outreaches} msg</span>}
            </div>
            <p className="muted small">
              {[c.position, c.company].filter(Boolean).join(' at ')} · {c.howKnown}
            </p>
            {nextText(c.next) && <p className="next-step">{nextText(c.next)}</p>}
            {openId === c.id && <PersonDetail id={c.id} onOpenJob={onOpenJob} onSaved={load} onRemove={() => remove(c)} />}
          </li>
        ))}
      </ul>
    </>
  );
}

function PersonDetail({ id, onOpenJob, onSaved, onRemove }: { id: string; onOpenJob: (jobId: string) => void; onSaved: () => void; onRemove: () => void }) {
  const [c, setC] = useState<ContactDetail | null>(null);
  const [notes, setNotes] = useState('');
  const [howKnown, setHowKnown] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api
      .contact(id)
      .then((d) => {
        setC(d);
        setNotes(d.notes ?? '');
        setHowKnown(d.howKnown);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  const save = async () => {
    setError('');
    try {
      await api.updateContact(id, { notes, howKnown: howKnown.trim() || 'LinkedIn connection' });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
      onSaved();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  if (error) return <p className="error small">{error}</p>;
  if (!c) return <p className="muted small">Loading…</p>;
  const edited = notes !== (c.notes ?? '') || howKnown !== c.howKnown;

  return (
    <div className="person-detail">
      {c.linkedinUrl && (
        <p className="small">
          <a href={c.linkedinUrl} target="_blank" rel="noreferrer">
            Open their LinkedIn ↗
          </a>
        </p>
      )}
      <label className="draft-label">
        How you know them
        <input value={howKnown} onChange={(e) => setHowKnown(e.target.value)} />
      </label>
      <label className="draft-label">
        Your notes (only you see these)
        <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. Met at the Dubai JS meetup, works on the payments team" />
      </label>
      <div className="actions">
        <button className="btn small" disabled={!edited} onClick={save}>
          {saved ? 'Saved ✓' : 'Save'}
        </button>
        <button className="btn ghost small" onClick={onRemove}>
          Remove person
        </button>
      </div>

      <h4>Open jobs at {c.company}</h4>
      {c.jobs.length === 0 ? (
        <p className="muted small">None right now. You'll see them here when Job Hunter finds one.</p>
      ) : (
        <ul className="contacts">
          {c.jobs.map((j) => (
            <li key={j.id}>
              <button className="link-btn underline" onClick={() => onOpenJob(j.id)}>
                {j.title}
              </button>
              <span className="muted">
                {j.score !== null && ` · ${j.score.toFixed(1)}/5`} · {j.status === 'APPLIED' ? 'applied' : j.status === 'READY' ? 'CV ready' : 'scored'}
              </span>
            </li>
          ))}
        </ul>
      )}

      <h4>Your messages to {c.firstName}</h4>
      {c.outreaches.length === 0 ? (
        <p className="muted small">None yet. Open one of their company's jobs and use "Ask for a referral".</p>
      ) : (
        <ul className="contacts">
          {c.outreaches.map((o) => (
            <li key={o.id}>
              <span className={`chip status-${o.status.toLowerCase()}`}>{STATUS_LABEL[o.status]}</span>{' '}
              {o.job ? (
                <button className="link-btn underline" onClick={() => onOpenJob(o.job!.id)}>
                  {o.job.title}
                </button>
              ) : (
                'No job'
              )}
              <span className="muted"> · {o.sentAt ? `sent ${day(o.sentAt)}` : `written ${day(o.createdAt)}`}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const FILTERS: { id: OutreachStatus | 'ALL'; label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'DRAFT', label: 'Drafts' },
  { id: 'SENT', label: 'Waiting' },
  { id: 'REPLIED', label: 'Replied' },
  { id: 'NO_REPLY', label: 'No reply' },
];

/** Every message you've written, newest first. Open the job to edit or copy it. */
function Messages({ onOpenJob }: { onOpenJob: (jobId: string) => void }) {
  const [filter, setFilter] = useState<OutreachStatus | 'ALL'>('ALL');
  const [items, setItems] = useState<Outreach[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setItems(null);
    api
      .allOutreach(filter === 'ALL' ? undefined : filter)
      .then(setItems)
      .catch((e) => setError(e.message));
  }, [filter]);

  return (
    <>
      <div className="chips filter-chips">
        {FILTERS.map((f) => (
          <button key={f.id} className={filter === f.id ? 'chip active' : 'chip'} onClick={() => setFilter(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {items === null && !error && <p className="muted pad">Loading…</p>}
      {items?.length === 0 && <p className="muted pad">No messages here yet. Open a job and use the Reach out buttons to write one.</p>}
      <ul className="learn-list">
        {items?.map((o) => (
          <li key={o.id} className="card">
            <div className="learn-head">
              <strong>{o.contact ? fullName(o.contact) : 'Someone new'}</strong>
              <span className={`chip status-${o.status.toLowerCase()}`}>{STATUS_LABEL[o.status]}</span>
            </div>
            <p className="muted small">
              {o.job ? (
                <button className="link-btn underline" onClick={() => onOpenJob(o.job!.id)}>
                  {o.job.title} @ {o.job.company}
                </button>
              ) : o.lead ? (
                `Startup lead: ${o.lead.company}`
              ) : (
                'No job linked'
              )}
              {' · '}
              {o.sentAt ? `sent ${day(o.sentAt)}` : `written ${day(o.createdAt)}`}
              {o.status === 'SENT' && o.followUpAt && ` · reminder ${day(o.followUpAt)}`}
            </p>
            <p className="small message-preview">{o.shortNote}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Upload LinkedIn's Connections.csv, with steps for getting it. */
function ImportCard({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await api.importContacts(await file.text());
      setNotice(`Done: ${r.added} people added, ${r.updated} updated (read ${r.read} with a company).`);
      onDone();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card pad-card">
      <h3>Bring in your LinkedIn connections</h3>
      <details>
        <summary>How do I get the file? (takes about 10 minutes)</summary>
        <ol>
          <li>On LinkedIn, click your photo, then <strong>Settings &amp; Privacy</strong>.</li>
          <li>
            Click <strong>Data privacy</strong>, then <strong>Get a copy of your data</strong>.
          </li>
          <li>
            Choose <strong>Want something in particular?</strong>, tick <strong>Connections</strong>, then <strong>Request archive</strong>.
          </li>
          <li>LinkedIn emails you a link, usually within 10 minutes. Download the file and unzip it if needed.</li>
          <li>
            Choose the file called <strong>Connections.csv</strong> below.
          </li>
        </ol>
        <p className="muted">
          The file stays in your own database. It never goes to GitHub or to the AI. You can upload a newer file any time: nobody gets added twice.
        </p>
      </details>
      <label className="btn primary file-btn">
        {busy ? 'Reading…' : 'Choose Connections.csv'}
        <input type="file" accept=".csv,text/csv" disabled={busy} onChange={(e) => importFile(e.target.files?.[0])} hidden />
      </label>
      {notice && <p className="ok-text">{notice}</p>}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
