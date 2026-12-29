import { useEffect, useState } from 'react';
import { api, JobDetail } from '../api';
import { bandFor, FACTOR_LABELS } from '../score';
import { ScoreBadge } from './JobCard';
import { ReachOut } from './ReachOut';

interface Props {
  id: string;
  sourceLabel: (source: string) => string;
  onClose: () => void;
  onChange: () => void;
}

export function JobDrawer({ id, sourceLabel, onClose, onChange }: Props) {
  const [job, setJob] = useState<JobDetail | null>(null);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = () => api.job(id).then(setJob).catch((e) => setError(e.message));

  useEffect(() => {
    load();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const latest = job?.cvVersions[0];

  const copy = async () => {
    if (!latest) return;
    try {
      await navigator.clipboard.writeText(latest.coverLetter);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setError('Could not copy. Select the text and copy it by hand.');
    }
  };

  const remake = async () => {
    setBusy(true);
    setError('');
    try {
      await api.tailor(id);
      await load();
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside className="drawer" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Job details">
        <button className="btn ghost small close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        {error && <p className="error">{error}</p>}
        {!job && !error && <p className="muted">Loading…</p>}
        {job && (
          <>
            <div className="job-head">
              <ScoreBadge score={job.score} hardStop={job.hardStop} />
              <div>
                <h2>{job.title}</h2>
                <p className="muted">
                  {job.company} · {job.location} ·{' '}
                  <a href={job.url} target="_blank" rel="noreferrer">
                    Open on {sourceLabel(job.source)} ↗
                  </a>
                </p>
              </div>
            </div>

            {job.contacts.length > 0 && (
              <>
                <h4>People you know here</h4>
                <p className="muted">Ask one of them for a referral before you apply. A referral is often worth more than the CV.</p>
                <ul className="contacts">
                  {job.contacts.map((c) => (
                    <li key={c.id}>
                      <strong>{`${c.firstName} ${c.lastName}`.trim()}</strong>
                      {c.position && <span className="muted">, {c.position}</span>}
                      <span className="muted"> · {c.howKnown}</span>
                      {c.linkedinUrl && (
                        <>
                          {' · '}
                          <a href={c.linkedinUrl} target="_blank" rel="noreferrer">
                            LinkedIn ↗
                          </a>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </>
            )}

            {job.score !== null && (
              <>
                <h4>
                  {bandFor(job.score, job.hardStop)?.label}: {job.score.toFixed(1)} / 5
                  {job.scoreConfidence && <span className="muted"> · {job.scoreConfidence} confidence</span>}
                </h4>
                {job.scoreReason && <p>{job.scoreReason}</p>}
                {job.scoreFactors && (
                  <table className="factors">
                    <tbody>
                      {Object.entries(job.scoreFactors).map(([k, f]) => (
                        <tr key={k}>
                          <th>{FACTOR_LABELS[k] ?? k}</th>
                          <td>{f.score ?? '?'}</td>
                          <td className="muted">{f.note}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </>
            )}

            <h4>Cover letter</h4>
            {latest ? (
              <>
                <pre className="letter">{latest.coverLetter}</pre>
                <div className="actions">
                  <button className="btn" onClick={copy}>
                    {copied ? 'Copied ✓' : 'Copy cover letter'}
                  </button>
                  <button className="btn ghost" onClick={() => api.downloadCv(job.id, 'pdf').catch((e) => setError(e.message))}>
                    CV (PDF)
                  </button>
                  <button className="btn ghost" onClick={() => api.downloadCv(job.id, 'docx').catch((e) => setError(e.message))}>
                    CV (Word)
                  </button>
                  <button className="btn ghost" disabled={busy} onClick={remake}>
                    {busy ? 'Remaking…' : 'Remake CV'}
                  </button>
                </div>
                {job.ats?.percent != null && (
                  <>
                    <h4>ATS keywords: {job.ats.percent}%</h4>
                    <p className="muted">
                      {job.ats.found.length} of {job.ats.found.length + job.ats.missing.length} job keywords are in the CV
                      {job.ats.missing.length ? `. Not in it: ${job.ats.missing.join(', ')}` : ''}.
                    </p>
                  </>
                )}
                {!!latest.content.addedSkills?.length && (
                  <>
                    <h4>Skills to learn</h4>
                    <p className="muted">
                      Added to this CV because the job asks for them, but not in your own CV. Learn the basics before an interview:{' '}
                      {latest.content.addedSkills.join(', ')}.
                    </p>
                  </>
                )}
                <h4>Tailored summary</h4>
                {latest.content.title && <p><strong>{latest.content.title}</strong></p>}
                <p>{latest.content.summary}</p>
              </>
            ) : (
              <button className="btn primary" disabled={busy} onClick={remake}>
                {busy ? 'Tailoring… (~3 min)' : 'Make CV and cover letter'}
              </button>
            )}

            <ReachOut job={job} />

            <h4>Job description</h4>
            <div className="description">{job.description}</div>
          </>
        )}
      </aside>
    </div>
  );
}
