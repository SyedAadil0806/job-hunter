import { FormEvent, useCallback, useEffect, useState } from 'react';
import { api, Contact } from '../api';

const fullName = (c: Pick<Contact, 'firstName' | 'lastName'>) => `${c.firstName} ${c.lastName}`.trim();

/** People you know. Jobs at their companies show "You know ..." so you can ask for a referral. */
export function People() {
  const [items, setItems] = useState<Contact[] | null>(null);
  const [q, setQ] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);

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

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const r = await api.importContacts(await file.text());
      setNotice(`Done: ${r.added} people added, ${r.updated} updated (read ${r.read} with a company).`);
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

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
    load();
  };

  return (
    <section className="people">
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
      </div>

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
        {items?.map((c) => (
          <li key={c.id} className="card">
            <div className="learn-head">
              <strong>{fullName(c)}</strong>
              <button className="btn ghost small" onClick={() => remove(c)} aria-label={`Remove ${fullName(c)}`}>
                Remove
              </button>
            </div>
            <p className="muted small">
              {[c.position, c.company].filter(Boolean).join(' at ')} · {c.howKnown}
              {c.linkedinUrl && (
                <>
                  {' · '}
                  <a href={c.linkedinUrl} target="_blank" rel="noreferrer">
                    LinkedIn ↗
                  </a>
                </>
              )}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
