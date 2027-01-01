import { useEffect, useState } from 'react';
import { api, Audience, JobDetail, Outreach, OutreachStatus } from '../api';

const SHORT_MAX = 300;

/** LinkedIn people search links. You click them; nothing is read from LinkedIn automatically. */
const peopleSearch = (company: string, words: string) =>
  `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${company} ${words}`)}`;

const AUDIENCES: { id: Audience; label: string; search: string }[] = [
  { id: 'founder', label: 'a founder / CTO', search: 'founder OR CTO' },
  { id: 'engineer', label: 'an engineer', search: 'software engineer' },
  { id: 'recruiter', label: 'a recruiter', search: 'recruiter OR talent' },
];

const STATUS_LABEL: Record<OutreachStatus, string> = { DRAFT: 'Draft', SENT: 'Sent', REPLIED: 'Replied 🎉', NO_REPLY: 'No reply' };

/** Same text as the API's nudgeText: a short follow-up written without the AI. */
const nudge = (o: Outreach) =>
  `Hi ${o.contact?.firstName ?? '[Name]'}, just bringing this back to the top of your inbox in case it got buried. No pressure at all, and thanks either way!`;

const who = (o: Outreach) => (o.contact ? `${o.contact.firstName} ${o.contact.lastName}`.trim() : 'someone new');

/** Draft a referral ask or a short note for this job, then copy it and send it yourself. */
export function ReachOut({ job }: { job: JobDetail }) {
  const [drafts, setDrafts] = useState<Outreach[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .outreach(job.id)
      .then(setDrafts)
      .catch((e) => setError(e.message));
  }, [job.id]);

  const draft = async (key: string, body: { contactId?: string; audience?: Audience }) => {
    setBusy(key);
    setError('');
    try {
      const d = await api.draftOutreach(job.id, body);
      setDrafts((all) => [d, ...(all ?? [])]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const replace = (d: Outreach) => setDrafts((all) => all?.map((x) => (x.id === d.id ? { ...x, ...d, contact: x.contact } : x)) ?? null);

  return (
    <>
      <h4>Reach out</h4>
      <p className="muted">
        A message to a real person gets answers far more often than an application alone. Write one here, then copy it and send it yourself on
        LinkedIn or by email.
      </p>
      <div className="actions wrap">
        {job.contacts.map((c) => (
          <button key={c.id} className="btn primary" disabled={!!busy} onClick={() => draft(c.id, { contactId: c.id })}>
            {busy === c.id ? 'Writing… (~1 min)' : `Ask ${c.firstName} for a referral`}
          </button>
        ))}
        {AUDIENCES.map((a) => (
          <button key={a.id} className="btn ghost" disabled={!!busy} onClick={() => draft(a.id, { audience: a.id })}>
            {busy === a.id ? 'Writing… (~1 min)' : `Note to ${a.label}`}
          </button>
        ))}
      </div>
      <p className="muted small">
        Find the right person on LinkedIn:{' '}
        {AUDIENCES.map((a, i) => (
          <span key={a.id}>
            {i > 0 && ' · '}
            <a href={peopleSearch(job.company, a.search)} target="_blank" rel="noreferrer">
              {a.label.replace(/^an? /, '')}s ↗
            </a>
          </span>
        ))}
      </p>
      {error && <p className="error small">{error}</p>}
      {drafts?.map((d) => <DraftCard key={d.id} draft={d} onChange={replace} onRemove={() => setDrafts((all) => all?.filter((x) => x.id !== d.id) ?? null)} />)}
    </>
  );
}

export function DraftCard({ draft, onChange, onRemove }: { draft: Outreach; onChange: (d: Outreach) => void; onRemove: () => void }) {
  const [shortNote, setShortNote] = useState(draft.shortNote);
  const [message, setMessage] = useState(draft.message);
  const [copied, setCopied] = useState('');
  const [error, setError] = useState('');
  const edited = shortNote !== draft.shortNote || message !== draft.message;

  const copy = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(label);
      setTimeout(() => setCopied(''), 1500);
    } catch {
      setError('Could not copy. Select the text and copy it by hand.');
    }
  };

  const save = async (body: { shortNote?: string; message?: string; status?: OutreachStatus }) => {
    setError('');
    try {
      onChange(await api.updateOutreach(draft.id, body));
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = async () => {
    if (!confirm('Delete this message?')) return;
    await api.removeOutreach(draft.id).catch((e) => setError(e.message));
    onRemove();
  };

  return (
    <div className="card draft">
      <div className="learn-head">
        <strong>To {who(draft)}</strong>
        <span className={`chip status-${draft.status.toLowerCase()}`}>{STATUS_LABEL[draft.status]}</span>
      </div>

      <label className="draft-label">
        Short note, for a LinkedIn connection request ({shortNote.length}/{SHORT_MAX})
        <textarea value={shortNote} rows={3} maxLength={SHORT_MAX} onChange={(e) => setShortNote(e.target.value)} />
      </label>
      <label className="draft-label">
        Full message, for a LinkedIn message or email
        <textarea value={message} rows={8} onChange={(e) => setMessage(e.target.value)} />
      </label>
      {message.includes('[Name]') && <p className="muted small">Replace [Name] with their first name before sending.</p>}

      <div className="actions wrap">
        <button className="btn ghost small" onClick={() => copy('short', shortNote)}>
          {copied === 'short' ? 'Copied ✓' : 'Copy short note'}
        </button>
        <button className="btn ghost small" onClick={() => copy('message', message)}>
          {copied === 'message' ? 'Copied ✓' : 'Copy message'}
        </button>
        {edited && (
          <button className="btn small" onClick={() => save({ shortNote, message })}>
            Save changes
          </button>
        )}
        {draft.status === 'DRAFT' && (
          <button className="btn primary small" onClick={() => save({ shortNote, message, status: 'SENT' })} title="Click after you send it. You'll get a reminder in 5 days if there's no reply.">
            I sent it ✓
          </button>
        )}
        {draft.status === 'SENT' && (
          <>
            <button className="btn primary small" onClick={() => save({ status: 'REPLIED' })}>
              They replied
            </button>
            <button className="btn ghost small" onClick={() => copy('nudge', nudge(draft))} title="A short, polite reminder to send if they haven't replied">
              {copied === 'nudge' ? 'Copied ✓' : 'Copy a follow-up'}
            </button>
            <button className="btn ghost small" onClick={() => save({ status: 'NO_REPLY' })}>
              Stop reminding me
            </button>
          </>
        )}
        <button className="btn ghost small" onClick={remove}>
          Delete
        </button>
      </div>
      {draft.status === 'SENT' && draft.followUpAt && (
        <p className="muted small">If they don't reply, Telegram will remind you on {new Date(draft.followUpAt).toLocaleDateString()}.</p>
      )}
      {error && <p className="error small">{error}</p>}
    </div>
  );
}
