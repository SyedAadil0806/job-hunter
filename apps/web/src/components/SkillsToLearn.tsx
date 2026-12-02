import { useEffect, useState } from 'react';
import { api, SkillToLearn } from '../api';

/** Skills the AI put on your tailored CVs that your own CV doesn't have, most asked first. */
export function SkillsToLearn({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const [items, setItems] = useState<SkillToLearn[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api.skillsToLearn().then(setItems).catch((e) => setError(e.message));
  }, []);

  return (
    <section>
      <p className="muted pad">
        These skills were added to your tailored CVs because the jobs ask for them, but they aren't in your own CV. Learn the basics of the top
        ones, so you can talk about them in an interview.
      </p>
      {error && <p className="error">{error}</p>}
      {items === null && !error && <p className="muted pad">Loading…</p>}
      {items?.length === 0 && <p className="muted pad">Nothing yet. Skills appear here once CVs are tailored.</p>}
      <ul className="learn-list">
        {items?.map((s) => (
          <li key={s.skill} className="card">
            <div className="learn-head">
              <strong>{s.skill}</strong>
              <span className="count">{s.count} {s.count === 1 ? 'job' : 'jobs'}</span>
            </div>
            <p className="muted small">
              {s.jobs.slice(0, 5).map((j, i) => (
                <span key={j.id}>
                  {i > 0 && ' · '}
                  <button className="link-btn" onClick={() => onOpenJob(j.id)}>
                    {j.title} @ {j.company}
                  </button>
                </span>
              ))}
              {s.jobs.length > 5 && ` · and ${s.jobs.length - 5} more`}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
