import { useState } from 'react';
import { api, JobSummary } from '../api';
import { bandFor } from '../score';

export function ScoreBadge({ score, hardStop = false }: { score: number | null; hardStop?: boolean }) {
  const band = bandFor(score, hardStop);
  if (score === null || !band) return <span className="score none">–</span>;
  const tone = band.id === 'strong_apply' || band.id === 'apply' ? 'high' : band.id === 'maybe' ? 'mid' : 'low';
  return (
    <span className={`score ${tone}`} title={`${band.label}${hardStop ? ' (deal-breaker)' : ''}: ${score.toFixed(1)} out of 5`}>
      {score.toFixed(1)}
    </span>
  );
}

export const timeAgo = (iso: string | null) => {
  if (!iso) return '';
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 8.64e7);
  return days <= 0 ? 'today' : days === 1 ? '1 day ago' : `${days} days ago`;
};

interface Props {
  job: JobSummary;
  sourceLabel: string;
  onOpen: () => void;
  onChange: () => void;
}

export function JobCard({ job, sourceLabel, onOpen, onChange }: Props) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState('');
  const hasCv = job._count.cvVersions > 0;

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(label);
    setError('');
    try {
      await fn();
      if (label !== 'download') onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <article className="card job">
      <div className="job-head">
        <ScoreBadge score={job.score} hardStop={job.hardStop} />
        <div className="job-title">
          <button className="link-btn" onClick={onOpen}>
            <h3>{job.title}</h3>
          </button>
          <p className="muted">
            {job.company} · {job.location}
            {job.isRemote && <span className="chip remote">Remote</span>}
            {job.tags.includes('urgent') && <span className="chip remote" title="The post says they are hiring urgently">Urgent</span>}
            {job.tags.includes('startup') && <span className="chip remote" title="A startup: often open to juniors">Startup</span>}
          </p>
        </div>
      </div>

      {job.contacts.length > 0 && (
        <button className="know" onClick={onOpen} title="Open the job to see who, and ask them for a referral">
          👥 You know {`${job.contacts[0].firstName} ${job.contacts[0].lastName}`.trim()}
          {job.contacts.length > 1 ? ` and ${job.contacts.length - 1} more` : ''} here
        </button>
      )}

      {job.scoreReason && <p className="reason">{job.scoreReason}</p>}

      <div className="chips">
        {job.matchedSkills.slice(0, 6).map((s) => (
          <span key={s} className="chip ok">
            {s}
          </span>
        ))}
        {job.missingSkills.slice(0, 4).map((s) => (
          <span key={s} className="chip miss" title="You don't have this one">
            {s}
          </span>
        ))}
      </div>
      {job.redFlags.length > 0 && <p className="flags">⚠ {job.redFlags.join(' · ')}</p>}

      <p className="meta">
        <a href={job.url} target="_blank" rel="noreferrer">
          View on {sourceLabel} ↗
        </a>
        <span>{job.postedAt ? `posted ${timeAgo(job.postedAt)}` : `no posting date, found ${timeAgo(job.createdAt)}`}</span>
        {job.salary && <span>{job.salary}</span>}
      </p>

      {error && <p className="error small">{error}</p>}

      <div className="actions">
        {hasCv ? (
          <button className="btn" disabled={!!busy} onClick={() => run('download', () => api.downloadCv(job.id, 'pdf'))}>
            {busy === 'download' ? 'Downloading…' : 'Download CV'}
          </button>
        ) : (
          <button className="btn" disabled={!!busy} onClick={() => run('tailor', () => api.tailor(job.id))}>
            {busy === 'tailor' ? 'Tailoring… (~3 min)' : 'Make CV'}
          </button>
        )}
        <button className="btn ghost" onClick={onOpen}>
          Cover letter
        </button>
        {job.status === 'SKIPPED' ? (
          <button className="btn ghost" disabled={!!busy} onClick={() => run('unskip', () => api.unskip(job.id))}>
            Restore
          </button>
        ) : (
          <>
            <button className="btn ghost" disabled={!!busy} onClick={() => run('skip', () => api.skip(job.id))}>
              Skip
            </button>
            <button className="btn primary" disabled={!!busy} onClick={() => run('apply', () => api.apply(job.id))} title="Click after you submit the application">
              I applied ✓
            </button>
          </>
        )}
      </div>
    </article>
  );
}
